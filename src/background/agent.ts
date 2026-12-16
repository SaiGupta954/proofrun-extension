import { checkNoErrors, matchAssertion, verifyEvidence } from '@/agent/assertions';
import { needsConfirmation } from '@/agent/safety';
import type { Decision, DecisionContext, HistoryEntry, Plan } from '@/agent/schemas';
import { providers } from '@/llm/providers';
import type { Usage } from '@/llm/types';
import { supportsVision } from '@/llm/vision';
import { isBrowserAction, type Action } from '@/shared/actions';
import { isUrlAllowed } from '@/shared/domains';
import { getControl, IDLE, setControl } from '@/shared/control';
import { getMedia, putScreenshot, saveRun } from '@/shared/db';
import { describeAction } from '@/shared/describe';
import { fitObservation, formatObservation, type Observation } from '@/shared/dom';
import { fingerprint } from '@/shared/fingerprint';
import { getTest, updateReplayCache, validCache } from '@/shared/library';
import { cacheKey } from '@/shared/replay';
import { sendToTab } from '@/shared/messages';
import {
  getActiveRun,
  type RunMeta,
  setActiveRun,
  type AssertionResult,
  type RunRecord,
  type RunStatus,
  type RunStep,
} from '@/shared/run';
import { loadSecrets, makeMasker, maskDeep, substitute } from '@/shared/secrets';
import { loadSettings, saveSettings, type Settings } from '@/shared/settings';
import { runSentence, say } from '@/shared/voice';
import { isSeriousNetwork, issuesForModel, formatConsole, formatNetwork } from '@/shared/telemetry';
import { runAction } from './executor';
import { replayNext } from './replay';
import { startRecording, stopRecording } from './recorder';
import { blobToBase64, captureShot } from './screenshot';
import {
  drainNewIssues,
  setTelemetryStep,
  startTelemetry,
  stopTelemetry,
  telemetrySnapshot,
} from './telemetry';
import { ensureInjected, waitForLoad } from './tabs';

/**
 * The agent orchestrator: observe → decide → act, until done / fail / the
 * step limit / a user stop. Every state change is persisted, so if Chrome
 * restarts the service worker mid-run, resumeRunIfNeeded() picks it up.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let loopActive = false;
/** A run started while the previous loop was still unwinding (suites). */
let loopRequested = false;
let onRunFinished: ((run: RunRecord) => void | Promise<void>) | null = null;

/** Lets the suite runner react when a run ends (kept as a hook to avoid an import cycle). */
export function setRunFinishedHook(fn: typeof onRunFinished) {
  onRunFinished = fn;
}

function providerConfig(settings: Settings, run: Pick<RunRecord, 'provider' | 'model'>) {
  return { ...settings.providers[run.provider], model: run.model };
}

/** Page text budgets (about 3.5 characters per token). Ollama runs with an 8k-token context. */
const LOCAL_PAGE_CHARS = 12_000;
const CLOUD_PAGE_CHARS = 60_000;

/** Fingerprints of the last few decisions (action + page), to notice a model going in circles. */
let recentSigs: string[] = [];

/** True when most of the quote's words appear together in one element of the page. */
export function isQuotedFromPage(quote: string, obs: Observation): boolean {
  const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  const q = [...new Set(words(quote))];
  if (q.length < 2) return false;
  return obs.elements.some((e) => {
    const have = new Set(words(`${e.name} ${e.value ?? ''}`));
    return q.filter((w) => have.has(w)).length / q.length >= 0.7;
  });
}

/** Masks secret values for the current run (set when the loop starts). */
let mask: (s: string) => string = (t) => t;

export async function planTest(tabId: number, test: string, projectId?: string) {
  const settings = await loadSettings();
  const tab = await chrome.tabs.get(tabId);
  // The model only learns the address of a page the user allowed.
  const visible = !!tab.url && isUrlAllowed(tab.url, settings.allowedDomains);
  const id = settings.activeProvider;
  const cfg = settings.providers[id];
  // A secret value pasted straight into the test still never reaches the model.
  const m = makeMasker(await loadSecrets(projectId));
  return providers[id].extractPlan(cfg, m(test), {
    url: visible ? m(tab.url ?? '') : 'a new tab',
    title: visible ? m(tab.title ?? '') : '',
  });
}

export async function startRun(
  tabId: number,
  test: string,
  plan: Plan,
  planUsage?: Usage,
  streamId?: string,
  { startUrl, replay, ...meta }: RunMeta & { startUrl?: string; replay?: boolean } = {},
): Promise<RunRecord> {
  const existing = await getActiveRun();
  if (existing?.status === 'running') throw new Error('A test is already running. Stop it first.');
  const settings = await loadSettings();
  // Any tab may start a run, but only an allowed page is used as it is.
  const tab = await chrome.tabs.get(tabId);
  const provider = settings.activeProvider;
  const model = settings.providers[provider].model;
  if (!model) throw new Error('Choose a model in Settings first.');

  const here = tab.url ?? '';
  const startable = /^https?:/.test(here) && isUrlAllowed(here, settings.allowedDomains);
  if (!startable) {
    if (/^(chrome:\/\/newtab\/?|chrome:\/\/new-tab-page\/?|about:blank(#.*)?)?$/.test(here)) {
      // An empty tab cannot be debugged or read as it is: start it blank.
      await chrome.tabs.update(tabId, { url: 'about:blank' });
    } else {
      // The user's page is on a site they have not allowed (their inbox, say):
      // leave it alone and unread, and work in a new tab next to it.
      const fresh = await chrome.tabs.create({
        url: 'about:blank',
        active: true,
        windowId: tab.windowId,
        index: tab.index + 1,
      });
      tabId = fresh.id!;
      streamId = undefined; // the video stream belonged to the other tab
    }
    await waitForLoad(tabId, 3000).catch(() => {});
  }

  const run: RunRecord = {
    ...meta,
    id: crypto.randomUUID(),
    test,
    plan,
    tabId,
    // The address of a page the agent may not read is not recorded either.
    startUrl: startable ? here : '',
    status: 'running',
    startedAt: Date.now(),
    provider,
    model,
    // Local models read screenshots slowly (about 30 s each), so they are opt-in there.
    vision: supportsVision(provider, model) && (provider !== 'ollama' || settings.localScreenshots),
    maxSteps: settings.maxSteps,
    steps: [],
    assertions: [],
    usage: { input: planUsage?.input ?? 0, output: planUsage?.output ?? 0 },
    llmCalls: planUsage ? 1 : 0,
    injectionFlags: [],
    console: [],
    network: [],
    telemetry: settings.captureTelemetry ? 'on' : 'off',
  };
  if (settings.captureTelemetry) {
    try {
      await startTelemetry(tabId);
    } catch (err) {
      run.telemetry = 'failed';
      run.telemetryError = /already attached/i.test(String(err))
        ? 'DevTools (or another debugger) is attached to this tab. Close it to capture console and network.'
        : (err as Error).message;
    }
  }
  if (streamId) {
    try {
      run.recording = await startRecording(run.id, streamId);
    } catch (err) {
      run.videoError = `Video not recorded: ${(err as Error).message}`;
    }
  }
  if (meta.testId && settings.replayCache && replay !== false) {
    const saved = await getTest(meta.testId).catch(() => undefined);
    const cache = saved && validCache(saved);
    if (cache && cache.key === cacheKey(test, plan))
      run.replay = { steps: cache.steps, cursor: 0, active: true, replayed: 0, aiChecks: 0 };
  }
  // Open the test's start page only now, so capture sees errors during page load.
  if (startUrl) {
    if (!isUrlAllowed(startUrl, settings.allowedDomains)) {
      stopTelemetry();
      if (run.recording) await stopRecording().catch(() => {});
      throw new Error(`${new URL(startUrl).host} is not on your allowed domains.`);
    }
    await chrome.tabs.update(tabId, { url: startUrl, active: true });
    await sleep(100);
    await waitForLoad(tabId);
    run.startUrl = startUrl;
  }
  await persist(run);
  await setControl({
    status: 'running',
    tabId,
    source: 'run',
    label: 'Starting…',
    step: 0,
    maxSteps: run.maxSteps,
  });
  void loop();
  return run;
}

/** Called when the service worker starts: continue a run that was interrupted. */
export async function resumeRunIfNeeded(): Promise<void> {
  const run = await getActiveRun();
  if (run?.status !== 'running') return;
  const last = run.steps.at(-1);
  if (last && (last.status === 'thinking' || last.status === 'running')) {
    last.status = 'failed';
    last.message = 'Interrupted: the extension restarted during this step.';
    last.endedAt = Date.now();
    await persist(run);
  }
  if (run.telemetry === 'on') {
    await startTelemetry(run.tabId, { console: run.console, network: run.network }).catch(() => {
      run.telemetry = 'lost';
    });
    await persist(run);
  }
  void loop();
}

export async function answerConfirm(approve: boolean): Promise<void> {
  const run = await getActiveRun();
  if (!run?.pendingConfirm) return;
  run.pendingConfirm.answer = approve;
  await persist(run);
}

export async function dismissRun(): Promise<void> {
  const run = await getActiveRun();
  if (run?.status === 'running') throw new Error('Stop the run first.');
  const suite = (await chrome.storage.session.get('proofrun:suite'))['proofrun:suite'] as
    { status?: string } | undefined;
  if (suite?.status === 'running') throw new Error('A suite is running. Stop the suite first.');
  await setActiveRun(null);
}

async function loop(): Promise<void> {
  if (loopActive) {
    loopRequested = true;
    return;
  }
  loopActive = true;
  // Extension API calls keep the MV3 service worker alive during long runs.
  const keepAlive = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  try {
    await runLoop();
  } catch (err) {
    const run = await getActiveRun();
    if (run?.status === 'running')
      await finish(run, 'error', err instanceof Error ? err.message : String(err));
  } finally {
    clearInterval(keepAlive);
    loopActive = false;
    if (loopRequested) {
      loopRequested = false;
      void loop();
    }
  }
}

async function runLoop(): Promise<void> {
  const settings = await loadSettings();
  const first = await getActiveRun();
  const secrets = await loadSecrets(first?.projectId);
  mask = makeMasker(secrets);
  recentSigs = [];
  const secretValues = Object.values(secrets).filter((v) => v.length >= 3);
  for (;;) {
    let run = await getActiveRun();
    if (!run || run.status !== 'running') return;

    // Pause / stop are read before every step.
    const control = await getControl();
    if (control.status === 'stopping' || control.status === 'idle')
      return finish(run, 'stopped', 'Stopped by you.');
    if (control.status === 'paused') {
      await sleep(300);
      continue;
    }
    if (run.steps.length >= run.maxSteps)
      return finish(run, 'failed', `Reached the ${run.maxSteps}-step limit before finishing.`);

    // OBSERVE: only pages on allowed sites are read; others look blank to the model.
    const access = await pageAccess(run);
    if (access === 'stopped') return;
    run = (await getActiveRun()) ?? run;
    if (run.status !== 'running') return;
    let obs: Observation;
    let shot: Awaited<ReturnType<typeof captureShot>> | undefined;
    if (access.readable) {
      await ensureInjected(run.tabId);
      // Local models have a small context; big pages are trimmed to fit it.
      obs = fitObservation(
        maskDeep(await sendToTab(run.tabId, 'dom:observe', {}), mask),
        run.provider === 'ollama' ? LOCAL_PAGE_CHARS : CLOUD_PAGE_CHARS,
      );
      try {
        shot = await captureShot(run.tabId, 1024, secretValues);
      } catch {
        /* tab not visible: continue without a screenshot */
      }
    } else obs = blankObservation(access.url, access.note);
    const screenshotId = shot ? await putScreenshot(run.id, shot.full, shot.thumb) : undefined;

    const newIssues = drainNewIssues();
    const step: RunStep = {
      index: run.steps.length + 1,
      label: 'Thinking…',
      status: 'thinking',
      startedAt: Date.now(),
      screenshotId,
      url: obs.url,
      source: 'ai',
    };
    run.steps.push(step);
    setTelemetryStep(step.index);
    run.lastPageText = formatObservation(obs);

    // DECIDE: from the replay cache when the page still matches, otherwise the model.
    let decision: Decision | undefined;
    let checkHandoff = false;
    if (run.replay?.active) {
      const next = replayNext(run.replay, obs);
      if (next.kind === 'replay') {
        decision = next.decision;
        step.source = 'replay';
        run.replay.cursor++;
        run.replay.replayed++;
      } else if (next.kind === 'check') {
        checkHandoff = true;
        step.healed = next.reason;
      } else {
        run.replay.active = false;
        run.replay.healed = { step: step.index, reason: next.reason };
        step.healed = next.reason;
      }
    }
    await persist(run);
    await setControl({
      ...(await getControl()),
      label: decision ? 'Replaying…' : 'Thinking…',
      step: step.index,
    });

    if (!decision) {
      const ctx: DecisionContext = {
        test: run.test,
        plan: run.plan,
        history: historyOf(run),
        observation: obs,
        screenshot: run.vision ? shot?.base64 : undefined,
        step: step.index,
        maxSteps: run.maxSteps,
        assertionStatus: assertionStatus(run),
        newIssues: issuesForModel(newIssues.console, newIssues.network).map(mask),
      };
      try {
        const res = await providers[run.provider].decideNextAction(
          providerConfig(settings, run),
          ctx,
        );
        decision = res.decision;
        run = (await getActiveRun()) ?? run;
        run.usage.input += res.usage.input;
        run.usage.output += res.usage.output;
        run.llmCalls += res.retried ? 2 : 1;
        run.steps.at(-1)!.retried = res.retried || undefined;
      } catch (err) {
        run = (await getActiveRun()) ?? run;
        const s = run.steps.at(-1)!;
        s.status = 'failed';
        s.label = 'Model error';
        s.message = (err as Error).message;
        s.endedAt = Date.now();
        return finish(run, 'error', `Model call failed: ${(err as Error).message}`);
      }
      if (checkHandoff && run.replay) {
        // A check leaves the page as it is, so replay can carry on afterwards.
        if (decision.action.type === 'assert') {
          run.replay.cursor++;
          run.replay.aiChecks++;
        } else {
          run.replay.active = false;
          run.replay.healed = {
            step: step.index,
            reason: 'While re-checking, the AI chose a different action; it continues from here.',
          };
        }
      }
    }

    const current = run.steps.at(-1)!;
    const action = decision.action;
    const target =
      'ref' in action && action.ref ? obs.elements.find((e) => e.ref === action.ref) : undefined;
    current.action = action;
    current.thought = decision.thought;
    current.label = describeAction(action, target?.name);
    // Fingerprints let a later run find the same elements again (replay cache).
    current.target = target ? fingerprint(target, obs) : undefined;
    if (action.type === 'assert')
      current.evidenceTargets = action.evidenceRefs
        .map((r) => obs.elements.find((e) => e.ref === r))
        .filter((e) => !!e)
        .map((e) => fingerprint(e, obs));
    // Small models fill this field with filler or their own plan. Only text that
    // really is on the page counts as the page trying to instruct the agent.
    const quoted = decision.pageInstructions?.trim() ?? '';
    if (quoted && isQuotedFromPage(quoted, obs)) run.injectionFlags.push(quoted);

    // A stop pressed while the model was thinking wins over its answer.
    const after = await getControl();
    if (after.status === 'stopping' || after.status === 'idle') {
      current.status = 'blocked';
      current.message = 'Not executed: run stopped.';
      current.endedAt = Date.now();
      return finish(run, 'stopped', 'Stopped by you.');
    }

    // ACT
    // Weak models can loop instead of finishing. The same step on the same,
    // unchanged page is no progress: settle the run instead of burning steps.
    const sig = JSON.stringify([action, obs.url, run.lastPageText]);
    const repeats = recentSigs.filter((x) => x === sig).length;
    recentSigs = [...recentSigs.slice(-3), sig];
    if (action.type === 'assert') {
      const checked = assertionStatus(run);
      const allChecked = checked.length > 0 && checked.every((c) => c.status !== 'pending');
      if (repeats >= 1 && allChecked) {
        // It is re-stating a check that is already recorded: the test is over.
        current.label = 'Done';
        current.status = 'ok';
        current.message = 'Every check is recorded, so Proofrun finished the run.';
        current.endedAt = Date.now();
        run.summary ??= 'All planned checks were recorded.';
        return finishWithVerdict(run);
      }
      recordAssertion(run, action, obs, current);
    } else if (repeats >= 2 && action.type !== 'done' && action.type !== 'fail') {
      current.status = 'failed';
      current.message = 'The model chose this same step three times and the page did not change.';
      current.endedAt = Date.now();
      return finish(run, 'failed', 'The model kept repeating the same step without progress.');
    } else if (action.type === 'done') {
      current.status = 'ok';
      current.message = action.summary;
      current.endedAt = Date.now();
      run.summary = action.summary;
      return finishWithVerdict(run);
    } else if (action.type === 'fail') {
      current.status = 'failed';
      current.message = action.reason;
      current.endedAt = Date.now();
      return finish(run, 'failed', action.reason);
    } else if (isBrowserAction(action)) {
      const newSite = action.type === 'navigate' ? await siteToAllow(action.url, obs.url) : null;
      if (newSite) {
        const approved = await askConfirmation(run, current, newSite);
        run = (await getActiveRun()) ?? run;
        if (run.status !== 'running') return;
        if (approved) await allowSite(newSite);
        else {
          const s = run.steps.at(-1)!;
          s.status = 'blocked';
          s.message = `You did not allow ${newSite}.`;
          s.endedAt = Date.now();
          run.deniedHosts = [...(run.deniedHosts ?? []), newSite];
          await persist(run);
          continue;
        }
      } else if (needsConfirmation(action, target, obs.url)) {
        const approved = await askConfirmation(run, current);
        run = (await getActiveRun()) ?? run;
        if (run.status !== 'running') return;
        if (!approved) {
          const s = run.steps.at(-1)!;
          s.status = 'blocked';
          s.message = 'You declined this action.';
          s.endedAt = Date.now();
          await persist(run);
          continue;
        }
      }
      current.status = 'running';
      await persist(run);
      await setControl({ ...(await getControl()), label: current.label, step: current.index });
      let result;
      let used: string[] = [];
      try {
        const prepared = withSecrets(action, secrets);
        used = prepared.used;
        result = await runAction(run.tabId, prepared.action, current.label);
      } catch (err) {
        result = { ok: false, message: (err as Error).message };
      }
      run = (await getActiveRun()) ?? run;
      if (used.length) run.secretsUsed = [...new Set([...(run.secretsUsed ?? []), ...used])];
      const s = run.steps.at(-1)!;
      s.status = result.blocked ? 'blocked' : result.ok ? 'ok' : 'failed';
      s.message = mask(result.message);
      s.endedAt = Date.now();
      if (s.source === 'replay' && !result.ok && run.replay?.active) {
        run.replay.active = false;
        run.replay.healed = {
          step: s.index,
          reason: `The replayed action did not work (${s.message}); the AI continues from here.`,
        };
      }
    }
    await persist(run);
  }
}

function historyOf(run: RunRecord): HistoryEntry[] {
  return run.steps
    .filter((s) => s.action && s.status !== 'thinking')
    .map((s) => ({
      step: s.index,
      label: s.label,
      action: s.action as Action,
      ok: s.status === 'ok' || s.status === 'pass',
      outcome: s.message ?? s.status,
    }));
}

function assertionStatus(run: RunRecord): DecisionContext['assertionStatus'] {
  return run.plan.assertions.map((text, i) => {
    const last = [...run.assertions].reverse().find((a) => a.planIndex === i);
    return { text, status: last ? (last.pass ? 'pass' : 'fail') : 'pending' };
  });
}

function recordAssertion(
  run: RunRecord,
  action: Extract<Action, { type: 'assert' }>,
  obs: Observation,
  step: RunStep,
) {
  const verdict = verifyEvidence(action, obs);
  // "No errors" cannot pass while errors were captured, whatever the screen shows.
  if (verdict.pass) {
    const t = telemetrySnapshot();
    const issues = t
      ? [
          ...t.console.filter((c) => c.level === 'error').map(formatConsole),
          ...t.network.filter(isSeriousNetwork).map(formatNetwork),
        ]
      : [];
    const why = checkNoErrors(action.description, action.expected, issues);
    if (why) {
      verdict.pass = false;
      verdict.downgraded = why;
    }
  }
  const result: AssertionResult = {
    planIndex: matchAssertion(run.plan.assertions, action.description),
    description: action.description,
    expected: action.expected,
    actual: action.actual,
    pass: verdict.pass,
    evidenceRefs: action.evidenceRefs,
    evidence: verdict.evidence,
    downgraded: verdict.downgraded,
    step: step.index,
    screenshotId: step.screenshotId,
  };
  run.assertions.push(result);
  step.status = verdict.pass ? 'pass' : 'fail';
  step.message = verdict.downgraded
    ? `Marked FAIL: ${verdict.downgraded}`
    : `Expected ${action.expected} · saw ${action.actual}`;
  step.endedAt = Date.now();
}

async function askConfirmation(run: RunRecord, step: RunStep, site?: string): Promise<boolean> {
  run.pendingConfirm = { step: step.index, label: step.label, site };
  step.status = 'blocked';
  step.message = site ? `Waiting for you to allow ${site}…` : 'Waiting for your confirmation…';
  await persist(run);
  await setControl({
    ...(await getControl()),
    status: 'paused',
    label: 'Confirm in the Proofrun panel',
  });
  for (;;) {
    await sleep(300);
    const r = await getActiveRun();
    const c = await getControl();
    if (!r || r.status !== 'running') return false;
    if (c.status === 'stopping' || c.status === 'idle') {
      await finish(r, 'stopped', 'Stopped by you.');
      return false;
    }
    const answer = r.pendingConfirm?.answer;
    if (answer !== undefined) {
      delete r.pendingConfirm;
      await persist(r);
      await setControl({ ...c, status: 'running' });
      return answer;
    }
  }
}

/** done: PASS only if every planned assertion was recorded and passed. */
async function finishWithVerdict(run: RunRecord) {
  run.plan.assertions.forEach((text, i) => {
    if (!run.assertions.some((a) => a.planIndex === i))
      run.assertions.push({
        planIndex: i,
        description: text,
        expected: text,
        actual: '(never checked)',
        pass: false,
        evidenceRefs: [],
        evidence: [],
        downgraded: 'The agent finished without checking this assertion.',
        step: run.steps.length,
      });
  });
  // The latest result per assertion counts (the agent may re-check after waiting).
  const latest = new Map<number | string, AssertionResult>();
  for (const a of run.assertions) latest.set(a.planIndex >= 0 ? a.planIndex : a.description, a);
  const failed = [...latest.values()].filter((a) => !a.pass);
  return finish(
    run,
    failed.length ? 'failed' : 'passed',
    failed.length ? `${failed.length} assertion(s) failed.` : undefined,
  );
}

/** Saves the run, folding in the console/network captured so far. */
async function persist(run: RunRecord) {
  const t = telemetrySnapshot();
  if (t && run.telemetry !== 'off' && run.telemetry !== 'failed') {
    run.console = t.console;
    run.network = t.network;
    if (t.lost) run.telemetry = 'lost';
  }
  // Nothing stored (session state, IndexedDB, exports) ever holds a secret value.
  Object.assign(run, maskDeep(run, mask));
  await setActiveRun(run);
}

/** Fills {{NAME}} placeholders in the action that is about to run (never stored). */
function withSecrets<A extends Parameters<typeof runAction>[1]>(
  action: A,
  secrets: Record<string, string>,
): { action: A; used: string[] } {
  const field = action.type === 'type' ? 'text' : action.type === 'navigate' ? 'url' : null;
  if (!field) return { action, used: [] };
  const r = substitute((action as Record<string, string>)[field]!, secrets);
  if (r.missing.length)
    throw new Error(
      `No value for ${r.missing.map((n) => `{{${n}}}`).join(', ')}. Add it under Settings → Test secrets.`,
    );
  return { action: { ...action, [field]: r.text }, used: r.used };
}

async function finish(run: RunRecord, status: RunStatus, reason?: string) {
  if (run.recording) {
    try {
      const v = await stopRecording();
      if (v)
        run.video = { ...v, startedAt: run.recording.startedAt, mimeType: run.recording.mimeType };
    } catch (err) {
      run.videoError = `Video could not be saved: ${(err as Error).message}`;
    }
    delete run.recording;
  }
  run.status = status;
  run.endedAt = Date.now();
  if (reason && status !== 'passed') run.error = reason;
  delete run.pendingConfirm;
  for (const s of run.steps)
    if (s.status === 'thinking' || s.status === 'running') s.status = 'failed';
  await persist(run);
  stopTelemetry();
  await saveRun(run).catch(() => {});
  // A passing run of a saved test becomes (or refreshes) its replay cache.
  if (status === 'passed' && run.testId) await updateReplayCache(run).catch(() => {});
  await setControl(IDLE);
  // Suites speak once, at the end; a single run speaks its own result.
  if (!run.suiteRunId) void announce(runSentence(run));
  try {
    await onRunFinished?.(run);
  } catch (err) {
    console.warn('[proofrun] run-finished hook failed', err);
  }
}

/** Speaks a result when the user turned that on. Never throws. */
export async function announce(text: string): Promise<void> {
  try {
    if ((await loadSettings()).speakResults) await say(text);
  } catch (err) {
    console.warn('[proofrun] could not speak the result', err);
  }
}

/** A page the model may not read: only its address (or nothing) is shown. */
export function blankObservation(url: string, note: string): Observation {
  return {
    url,
    title: note,
    viewport: { w: 0, h: 0 },
    scroll: { y: 0, maxY: 0 },
    elements: [],
    truncated: false,
    tookMs: 0,
  };
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

/** The host the user must allow before the agent opens this URL, or null. */
async function siteToAllow(url: string, from: string): Promise<string | null> {
  let href: string;
  try {
    href = new URL(url, /^https?:/.test(from) ? from : undefined).href;
  } catch {
    return null; // the executor reports the invalid URL
  }
  if (!/^https?:/.test(href)) return null;
  const { allowedDomains } = await loadSettings();
  return isUrlAllowed(href, allowedDomains) ? null : hostOf(href);
}

/** Adds a site to the allowed list (the user said yes in the panel). */
async function allowSite(host: string) {
  const settings = await loadSettings();
  if (!settings.allowedDomains.includes(host))
    await saveSettings({ ...settings, allowedDomains: [...settings.allowedDomains, host] });
}

/**
 * Whether the agent may read the tab's page. A web page on a site that is not
 * allowed yet makes Proofrun ask once; if the user says no, the page stays blank.
 */
async function pageAccess(
  run: RunRecord,
): Promise<{ readable: true } | { readable: false; url: string; note: string } | 'stopped'> {
  const tab = await chrome.tabs.get(run.tabId);
  const url = tab.url ?? '';
  if (!/^https?:/.test(url))
    return { readable: false, url: 'about:blank', note: 'Empty tab: use navigate to open a site.' };
  const { allowedDomains } = await loadSettings();
  if (isUrlAllowed(url, allowedDomains)) return { readable: true };
  const host = hostOf(url);
  const hidden = {
    readable: false as const,
    url: `https://${host}/`,
    note: `Page hidden: the user has not allowed ${host}. Use navigate to open another site.`,
  };
  if (run.deniedHosts?.includes(host)) return hidden;
  const step: RunStep = {
    index: run.steps.length + 1,
    label: `Use ${host}`,
    status: 'thinking',
    startedAt: Date.now(),
    url,
    source: 'ai',
  };
  run.steps.push(step);
  const approved = await askConfirmation(run, step, host);
  const r = (await getActiveRun()) ?? run;
  if (r.status !== 'running') return 'stopped';
  const s = r.steps.at(-1)!;
  s.endedAt = Date.now();
  if (approved) {
    await allowSite(host);
    s.status = 'ok';
    s.message = `You allowed ${host}.`;
    await persist(r);
    return { readable: true };
  }
  s.status = 'blocked';
  s.message = `You did not allow ${host}, so its page stays hidden.`;
  r.deniedHosts = [...(r.deniedHosts ?? []), host];
  await persist(r);
  return hidden;
}

/** "Explain failure": the model summarizes the likely cause from the evidence. */
export async function explainFailure(): Promise<string> {
  const run = await getActiveRun();
  if (!run) throw new Error('No run to explain.');
  const settings = await loadSettings();
  const failedStep = [...run.steps]
    .reverse()
    .find((s) => s.status === 'failed' || s.status === 'fail' || s.status === 'blocked');
  const failedAsserts = run.assertions.filter((a) => !a.pass);
  const failure = [
    run.error,
    failedStep ? `Step ${failedStep.index}: ${failedStep.label} — ${failedStep.message ?? ''}` : '',
    ...failedAsserts.map(
      (a) =>
        `Assertion "${a.description}": expected ${a.expected}, saw ${a.actual}${a.downgraded ? ` (${a.downgraded})` : ''}`,
    ),
  ]
    .filter(Boolean)
    .join('\n');
  const shotId = failedStep?.screenshotId ?? run.steps.at(-1)?.screenshotId;
  const media = shotId && run.vision ? await getMedia(shotId) : undefined;
  const res = await providers[run.provider].explainFailure(providerConfig(settings, run), {
    test: run.test,
    plan: run.plan,
    history: historyOf(run),
    failure: failure || 'The run did not pass.',
    pageText: run.lastPageText,
    issues: issuesForModel(run.console, run.network, 12),
    screenshot: media ? await blobToBase64(media.full) : undefined,
  });
  const latest = (await getActiveRun()) ?? run;
  latest.explanation = res.text;
  latest.usage.input += res.usage.input;
  latest.usage.output += res.usage.output;
  latest.llmCalls += 1;
  await persist(latest);
  await saveRun(latest).catch(() => {});
  return res.text;
}
