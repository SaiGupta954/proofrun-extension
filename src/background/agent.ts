import { matchAssertion, verifyEvidence } from '@/agent/assertions';
import { needsConfirmation } from '@/agent/safety';
import type { DecisionContext, HistoryEntry, Plan } from '@/agent/schemas';
import { providers } from '@/llm/providers';
import type { Usage } from '@/llm/types';
import { supportsVision } from '@/llm/vision';
import { isBrowserAction, type Action } from '@/shared/actions';
import { getControl, IDLE, setControl } from '@/shared/control';
import { getMedia, putScreenshot, saveRun } from '@/shared/db';
import { describeAction } from '@/shared/describe';
import { formatObservation, type Observation } from '@/shared/dom';
import { sendToTab } from '@/shared/messages';
import {
  getActiveRun,
  setActiveRun,
  type AssertionResult,
  type RunRecord,
  type RunStatus,
  type RunStep,
} from '@/shared/run';
import { loadSettings, type Settings } from '@/shared/settings';
import { runAction } from './executor';
import { blobToBase64, captureShot } from './screenshot';
import { ensureAllowed, ensureInjected } from './tabs';

/**
 * The agent orchestrator: observe → decide → act, until done / fail / the
 * step limit / a user stop. Every state change is persisted, so if Chrome
 * restarts the service worker mid-run, resumeRunIfNeeded() picks it up.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let loopActive = false;

function providerConfig(settings: Settings, run: Pick<RunRecord, 'provider' | 'model'>) {
  return { ...settings.providers[run.provider], model: run.model };
}

export async function planTest(tabId: number, test: string) {
  const settings = await loadSettings();
  const tab = await ensureAllowed(tabId);
  const id = settings.activeProvider;
  const cfg = settings.providers[id];
  return providers[id].extractPlan(cfg, test, { url: tab.url ?? '', title: tab.title ?? '' });
}

export async function startRun(
  tabId: number,
  test: string,
  plan: Plan,
  planUsage?: Usage,
): Promise<RunRecord> {
  const existing = await getActiveRun();
  if (existing?.status === 'running') throw new Error('A test is already running. Stop it first.');
  const settings = await loadSettings();
  const tab = await ensureAllowed(tabId);
  const provider = settings.activeProvider;
  const model = settings.providers[provider].model;
  if (!model) throw new Error('Choose a model in Settings first.');

  const run: RunRecord = {
    id: crypto.randomUUID(),
    test,
    plan,
    tabId,
    startUrl: tab.url ?? '',
    status: 'running',
    startedAt: Date.now(),
    provider,
    model,
    vision: supportsVision(provider, model),
    maxSteps: settings.maxSteps,
    steps: [],
    assertions: [],
    usage: { input: planUsage?.input ?? 0, output: planUsage?.output ?? 0 },
    llmCalls: planUsage ? 1 : 0,
    injectionFlags: [],
  };
  await setActiveRun(run);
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
    await setActiveRun(run);
  }
  void loop();
}

export async function answerConfirm(approve: boolean): Promise<void> {
  const run = await getActiveRun();
  if (!run?.pendingConfirm) return;
  run.pendingConfirm.answer = approve;
  await setActiveRun(run);
}

export async function dismissRun(): Promise<void> {
  const run = await getActiveRun();
  if (run?.status === 'running') throw new Error('Stop the run first.');
  await setActiveRun(null);
}

async function loop(): Promise<void> {
  if (loopActive) return;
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
  }
}

async function runLoop(): Promise<void> {
  const settings = await loadSettings();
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

    // OBSERVE
    try {
      await ensureAllowed(run.tabId);
    } catch (err) {
      return finish(run, 'failed', (err as Error).message);
    }
    await ensureInjected(run.tabId);
    const obs = await sendToTab(run.tabId, 'dom:observe', {});
    let shot: Awaited<ReturnType<typeof captureShot>> | undefined;
    try {
      shot = await captureShot(run.tabId);
    } catch {
      /* tab not visible: continue without a screenshot */
    }
    const screenshotId = shot ? await putScreenshot(run.id, shot.full, shot.thumb) : undefined;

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
    run.lastPageText = formatObservation(obs);
    await setActiveRun(run);
    await setControl({ ...(await getControl()), label: 'Thinking…', step: step.index });

    // DECIDE
    const ctx: DecisionContext = {
      test: run.test,
      plan: run.plan,
      history: historyOf(run),
      observation: obs,
      screenshot: run.vision ? shot?.base64 : undefined,
      step: step.index,
      maxSteps: run.maxSteps,
      assertionStatus: assertionStatus(run),
    };
    let decision;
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

    const current = run.steps.at(-1)!;
    const action = decision.action;
    const target =
      'ref' in action && action.ref ? obs.elements.find((e) => e.ref === action.ref) : undefined;
    current.action = action;
    current.thought = decision.thought;
    current.label = describeAction(action, target?.name);
    if (decision.pageInstructions?.trim())
      run.injectionFlags.push(decision.pageInstructions.trim());

    // A stop pressed while the model was thinking wins over its answer.
    const after = await getControl();
    if (after.status === 'stopping' || after.status === 'idle') {
      current.status = 'blocked';
      current.message = 'Not executed: run stopped.';
      current.endedAt = Date.now();
      return finish(run, 'stopped', 'Stopped by you.');
    }

    // ACT
    if (action.type === 'assert') {
      recordAssertion(run, action, obs, current);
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
      if (needsConfirmation(action, target, obs.url)) {
        const approved = await askConfirmation(run, current);
        run = (await getActiveRun()) ?? run;
        if (run.status !== 'running') return;
        if (!approved) {
          const s = run.steps.at(-1)!;
          s.status = 'blocked';
          s.message = 'You declined this action.';
          s.endedAt = Date.now();
          await setActiveRun(run);
          continue;
        }
      }
      current.status = 'running';
      await setActiveRun(run);
      await setControl({ ...(await getControl()), label: current.label, step: current.index });
      let result;
      try {
        result = await runAction(run.tabId, action);
      } catch (err) {
        result = { ok: false, message: (err as Error).message };
      }
      run = (await getActiveRun()) ?? run;
      const s = run.steps.at(-1)!;
      s.status = result.blocked ? 'blocked' : result.ok ? 'ok' : 'failed';
      s.message = result.message;
      s.endedAt = Date.now();
    }
    await setActiveRun(run);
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

async function askConfirmation(run: RunRecord, step: RunStep): Promise<boolean> {
  run.pendingConfirm = { step: step.index, label: step.label };
  step.status = 'blocked';
  step.message = 'Waiting for your confirmation…';
  await setActiveRun(run);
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
      await setActiveRun(r);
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

async function finish(run: RunRecord, status: RunStatus, reason?: string) {
  run.status = status;
  run.endedAt = Date.now();
  if (reason && status !== 'passed') run.error = reason;
  delete run.pendingConfirm;
  for (const s of run.steps)
    if (s.status === 'thinking' || s.status === 'running') s.status = 'failed';
  await setActiveRun(run);
  await saveRun(run).catch(() => {});
  await setControl(IDLE);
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
    screenshot: media ? await blobToBase64(media.full) : undefined,
  });
  const latest = (await getActiveRun()) ?? run;
  latest.explanation = res.text;
  latest.usage.input += res.usage.input;
  latest.usage.output += res.usage.output;
  latest.llmCalls += 1;
  await setActiveRun(latest);
  await saveRun(latest).catch(() => {});
  return res.text;
}
