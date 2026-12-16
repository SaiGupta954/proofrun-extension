import type { AssertionResult, RunRecord, RunStep } from './run';
import { formatConsole, formatNetwork, isSeriousNetwork } from './telemetry';

/**
 * Report builders shared by the side panel, the report page and exports.
 * Input runs are already secret-masked (the orchestrator never stores a
 * value); exports mask once more with the current secrets as a backstop.
 */
export const fmtDuration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};
export const fmtTokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export type Verdict = 'PASS' | 'FAIL' | 'STOPPED' | 'ERROR' | 'RUNNING';
export function verdictOf(run: RunRecord): Verdict {
  return run.status === 'passed'
    ? 'PASS'
    : run.status === 'failed'
      ? 'FAIL'
      : run.status === 'stopped'
        ? 'STOPPED'
        : run.status === 'error'
          ? 'ERROR'
          : 'RUNNING';
}

/** Latest result per plan assertion (plus any extra checks), in plan order. */
export function assertionRows(run: RunRecord): { text: string; result?: AssertionResult }[] {
  const rows = run.plan.assertions.map((text, i) => ({
    text,
    result: [...run.assertions].reverse().find((a) => a.planIndex === i),
  }));
  const extras = run.assertions
    .filter((a) => a.planIndex < 0)
    .map((a) => ({ text: a.description, result: a }));
  return [...rows, ...extras];
}

export function summaryParts(run: RunRecord): string[] {
  const rows = assertionRows(run);
  const passed = rows.filter((r) => r.result?.pass).length;
  const consoleErrors = run.console.filter((c) => c.level === 'error').length;
  const serious = run.network.filter(isSeriousNetwork).length;
  const n = run.network.length;
  return [
    rows.length ? `${passed}/${rows.length} assertions passed` : 'no assertions',
    consoleErrors ? `${consoleErrors} console error${consoleErrors > 1 ? 's' : ''}` : '',
    n ? `${n} failed request${n > 1 ? 's' : ''}${serious ? ` (${serious} serious)` : ''}` : '',
  ].filter(Boolean);
}

const isBad = (s: RunStep) =>
  s.status === 'failed' || s.status === 'fail' || s.status === 'blocked';
export const firstFailingStep = (run: RunRecord) => run.steps.find(isBad);
const stepMark = (s: RunStep) =>
  s.status === 'pass' || s.status === 'ok' ? '✓' : isBad(s) ? '✗' : '·';
const dur = (run: RunRecord) => fmtDuration((run.endedAt ?? Date.now()) - run.startedAt);
const when = (ts: number) => new Date(ts).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

/** Markdown-safe inline text (tables and single lines). */
const md = (s: string) =>
  s
    .replace(/\r?\n+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
const fence = (lines: string[]) => {
  const body = lines.join('\n');
  const ticks = body.includes('```') ? '~~~' : '```';
  return `${ticks}\n${body}\n${ticks}`;
};

function assertionTable(run: RunRecord): string {
  const rows = assertionRows(run);
  if (!rows.length) return '_No assertions._';
  return [
    '| | Assertion | Expected | Actual |',
    '|---|---|---|---|',
    ...rows.map(({ text, result: r }) =>
      r
        ? `| ${r.pass ? '✅' : '❌'} | ${md(text)} | ${md(r.expected)} | ${md(r.actual)}${r.downgraded ? ` _(marked FAIL: ${md(r.downgraded)})_` : ''} |`
        : `| ⚪ | ${md(text)} | — | _never checked_ |`,
    ),
  ].join('\n');
}

export function toMarkdown(run: RunRecord): string {
  const v = verdictOf(run);
  const out = [
    `# ${v === 'PASS' ? '✅' : v === 'FAIL' || v === 'ERROR' ? '❌' : '⏹'} ${v}: ${md(run.plan.title)}`,
    '',
    `> ${summaryParts(run).join(' · ')}`,
    '',
    `- **Test:** ${md(run.test)}`,
    `- **Start URL:** ${run.startUrl}`,
    `- **Started:** ${when(run.startedAt)} · **Duration:** ${dur(run)} · **Steps:** ${run.steps.length}/${run.maxSteps}`,
    `- **Model:** ${run.provider} · ${run.model}${run.vision ? '' : ' (text only)'} · ${run.usage.input + run.usage.output} tokens in ${run.llmCalls} calls`,
    run.secretsUsed?.length
      ? `- **Secrets used:** ${run.secretsUsed.map((n) => `\`{{${n}}}\``).join(', ')} (values never stored)`
      : '',
    '',
    run.error && !/^\d+ assertion\(s\) failed\.$/.test(run.error)
      ? `**Reason:** ${md(run.error)}\n`
      : '',
    run.summary ? `**Agent summary:** ${md(run.summary)}\n` : '',
    run.explanation ? `## Likely cause\n\n${run.explanation.trim()}\n` : '',
    '## Assertions',
    '',
    assertionTable(run),
    '',
    '## Steps',
    '',
    ...run.steps.map(
      (s) =>
        `${s.index}. ${stepMark(s)} **${md(s.label)}**${s.message ? ` — ${md(s.message)}` : ''}${s.thought ? `  \n   _${md(s.thought)}_` : ''}`,
    ),
    '',
  ];
  if (run.console.length)
    out.push('## Console', '', fence(run.console.map((c) => `#${c.step} ${formatConsole(c)}`)), '');
  if (run.network.length)
    out.push(
      '## Failed requests',
      '',
      fence(run.network.map((n) => `#${n.step} ${formatNetwork(n)}`)),
      '',
    );
  if (run.injectionFlags.length)
    out.push(
      '## Page text that tried to instruct the agent',
      '',
      ...run.injectionFlags.map((f) => `- ${md(f)}`),
      '',
    );
  out.push('---', '_Generated by Proofrun_');
  return out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/** A bug report: reproduction steps from the run, expected vs. actual, and evidence. */
export function toGitHubIssue(
  run: RunRecord,
  env: { userAgent?: string } = {},
): { title: string; body: string } {
  const failed = assertionRows(run).filter((r) => r.result && !r.result.pass);
  const bad = firstFailingStep(run);
  const headline = failed[0]?.text ?? bad?.label ?? run.error ?? run.plan.title;
  const repro = run.steps.filter(
    (s) =>
      s.action &&
      s.action.type !== 'assert' &&
      s.action.type !== 'done' &&
      (s.status === 'ok' || s === bad),
  );
  const body = [
    '## What happened',
    '',
    run.explanation?.trim() ||
      run.error ||
      `The test "${run.plan.title}" ended with ${verdictOf(run)}.`,
    '',
    '## Steps to reproduce',
    '',
    `1. Open ${run.startUrl}`,
    ...repro.map((s, i) => `${i + 2}. ${md(s.label)}`),
    '',
    '## Expected vs. actual',
    '',
    failed.length
      ? failed
          .map(
            ({ text, result: r }) =>
              `- **${md(text)}**\n  - Expected: ${md(r!.expected)}\n  - Actual: ${md(r!.actual)}${r!.downgraded ? `\n  - Note: ${md(r!.downgraded)}` : ''}`,
          )
          .join('\n')
      : `- ${md(bad?.message ?? run.error ?? '—')}`,
    '',
  ];
  if (run.console.some((c) => c.level === 'error'))
    body.push(
      '## Console errors',
      '',
      fence(run.console.filter((c) => c.level === 'error').map(formatConsole)),
      '',
    );
  if (run.network.length)
    body.push('## Failed requests', '', fence(run.network.map(formatNetwork)), '');
  body.push(
    '## Environment',
    '',
    `- URL: ${run.startUrl}`,
    env.userAgent ? `- Browser: ${env.userAgent}` : '',
    `- Run: ${when(run.startedAt)}, ${run.steps.length} steps, ${dur(run)}`,
    '',
    '<sub>Found by an automated Proofrun test. Screenshots and video are in the attached HTML report.</sub>',
  );
  return {
    title: `${md(headline).slice(0, 120)}`,
    body: body.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n'),
  };
}

/** Machine-readable export. Keys and settings are never part of a run. */
export function toJSON(run: RunRecord): string {
  const rest: Partial<RunRecord> = { ...run };
  const lastPageText = run.lastPageText;
  delete rest.lastPageText;
  delete rest.pendingConfirm;
  delete rest.recording;
  // The cached script is bulky and recoverable from the saved test; keep the outcome.
  if (run.replay) {
    const { steps: _steps, ...outcome } = run.replay;
    void _steps;
    (rest as Record<string, unknown>).replay = outcome;
  }
  return JSON.stringify(
    {
      format: 'proofrun.run',
      version: 1,
      verdict: verdictOf(run),
      ...rest,
      finalPage: lastPageText,
    },
    null,
    2,
  );
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * Self-contained HTML report (inline CSS, screenshots as data URLs), suitable
 * for attaching to a bug or opening offline.
 */
export function toHTML(
  run: RunRecord,
  images: Record<string, string> = {},
  opts: { video?: string } = {},
): string {
  const v = verdictOf(run);
  const tone = v === 'PASS' ? 'pass' : v === 'STOPPED' || v === 'RUNNING' ? 'neutral' : 'fail';
  const img = (id?: string, cls = 'shot') =>
    id && images[id]
      ? `<a href="${images[id]}" target="_blank"><img class="${cls}" src="${images[id]}" alt="screenshot"></a>`
      : '';
  const assertions = assertionRows(run)
    .map(({ text, result: r }) => {
      const st = r ? (r.pass ? 'pass' : 'fail') : 'pending';
      return `<div class="row ${st}"><div class="dot"></div><div class="grow"><div class="t">${esc(text)}</div>${
        r
          ? `<div class="kv"><span>Expected</span>${esc(r.expected)}</div><div class="kv"><span>Actual</span>${esc(r.actual)}</div>${
              r.downgraded ? `<div class="note">Marked FAIL: ${esc(r.downgraded)}</div>` : ''
            }${r.evidence.length ? `<div class="ev">${r.evidence.map((e) => `<code>${esc(e)}</code>`).join('')}</div>` : ''}`
          : '<div class="muted">Never checked</div>'
      }</div>${img(r?.screenshotId, 'mini')}</div>`;
    })
    .join('');
  const steps = run.steps
    .map((s) => {
      const st =
        s.status === 'ok' || s.status === 'pass'
          ? 'pass'
          : s.status === 'failed' || s.status === 'fail' || s.status === 'blocked'
            ? 'fail'
            : 'neutral';
      const t = s.endedAt ? `${((s.endedAt - s.startedAt) / 1000).toFixed(1)}s` : '';
      return `<li class="step ${st}">${img(s.screenshotId)}<div class="grow"><div class="t"><b>#${s.index}</b> ${esc(s.label)} <span class="badge ${st}">${esc(s.status)}</span>${s.source === 'replay' ? '<span class="badge">replayed</span>' : ''}</div>${
        s.healed ? `<div class="heal">Handed to AI: ${esc(s.healed)}</div>` : ''
      }${
        s.thought ? `<div class="muted">${esc(s.thought)}</div>` : ''
      }${s.message ? `<div class="${st === 'fail' ? 'failmsg' : 'msg'}">${esc(s.message)}</div>` : ''}<div class="tiny">${esc(s.url)} · ${t}</div></div></li>`;
    })
    .join('');
  const consoleRows = run.console
    .map(
      (c) =>
        `<tr class="${c.level}"><td>#${c.step}</td><td>${c.level}</td><td><code>${esc(c.text)}</code></td><td class="muted">${esc(c.url ? `${c.url.split('/').pop()}${c.line ? `:${c.line}` : ''}` : '')}</td></tr>`,
    )
    .join('');
  const netRows = run.network
    .map(
      (n) =>
        `<tr class="${isSeriousNetwork(n) ? 'error' : 'warning'}"><td>#${n.step}</td><td>${esc(n.method)}</td><td><code>${esc(n.url)}</code></td><td>${esc(n.error ?? `${n.status} ${n.statusText ?? ''}`)}</td></tr>`,
    )
    .join('');
  const reason = run.error && !/^\d+ assertion\(s\) failed\.$/.test(run.error) ? run.error : '';

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(`${v}: ${run.plan.title}`)} — Proofrun</title>
<style>
:root{--bg:#0b0c10;--s:#14161c;--s2:#1c1f27;--line:#2a2e38;--fg:#e8eaf0;--muted:#9aa1b2;--faint:#6b7282;--pass:#3ecf8e;--fail:#ff5d6c;--warn:#f5b54a;--accent:#8b7cff;color-scheme:dark}
@media (prefers-color-scheme:light){:root{--bg:#f7f8fa;--s:#fff;--s2:#f1f2f5;--line:#e3e5ea;--fg:#14161c;--muted:#5b6170;--faint:#8a90a0;color-scheme:light}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 20px 60px}h1{font-size:22px;margin:0 0 4px;letter-spacing:-.01em}h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--faint);margin:28px 0 10px}
.card{background:var(--s);border:1px solid var(--line);border-radius:14px;padding:16px}.verdict{display:flex;gap:16px;align-items:center;margin:18px 0}
.big{font-size:28px;font-weight:700;letter-spacing:-.02em}.pass .big,.badge.pass{color:var(--pass)}.fail .big,.badge.fail{color:var(--fail)}.neutral .big{color:var(--muted)}
.verdict.pass{border-color:color-mix(in srgb,var(--pass) 45%,transparent);box-shadow:0 10px 30px -14px var(--pass)}.verdict.fail{border-color:color-mix(in srgb,var(--fail) 45%,transparent);box-shadow:0 10px 30px -14px var(--fail)}
.meta{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;color:var(--muted);font-size:12.5px}.meta b{display:block;color:var(--fg);font-size:14px;font-weight:600}
.muted{color:var(--muted)}.tiny{color:var(--faint);font-size:11.5px;margin-top:4px;word-break:break-all}.grow{flex:1;min-width:0}
.row{display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--line)}.row:first-child{border-top:0}.dot{width:10px;height:10px;border-radius:50%;margin-top:6px;flex:none;background:var(--faint)}
.row.pass .dot{background:var(--pass)}.row.fail .dot{background:var(--fail)}.t{font-weight:600}.kv{font-size:13px;color:var(--muted)}.kv span{display:inline-block;width:70px;color:var(--faint)}
.note,.failmsg{color:var(--fail);font-size:13px}.msg{font-size:13px;color:var(--muted)}.ev{margin-top:6px;display:flex;flex-direction:column;gap:3px}
code{font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--s2);border:1px solid var(--line);border-radius:6px;padding:1px 6px;word-break:break-word}
ol{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:10px}.step{display:flex;gap:14px;background:var(--s);border:1px solid var(--line);border-radius:12px;padding:12px}
.step.fail{border-color:color-mix(in srgb,var(--fail) 55%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--fail) 25%,transparent)}
.shot{width:220px;border-radius:8px;border:1px solid var(--line);display:block}.mini{width:120px;border-radius:6px;border:1px solid var(--line)}
.badge{font-size:11px;font-weight:600;border:1px solid var(--line);border-radius:99px;padding:0 7px;margin-left:6px;color:var(--muted)}
table{width:100%;border-collapse:collapse;font-size:12.5px}td{padding:7px 8px;border-top:1px solid var(--line);vertical-align:top}tr.error td:nth-child(2),tr.error td:nth-child(4){color:var(--fail)}tr.warning td:nth-child(2){color:var(--warn)}
video{width:100%;border-radius:12px;border:1px solid var(--line);background:#000}.flag,.heal{color:var(--warn)}.heal{font-size:13px}footer{margin-top:40px;color:var(--faint);font-size:12px;text-align:center}
@media (max-width:640px){.step{flex-direction:column}.shot{width:100%}}
</style></head><body><main>
<div class="muted" style="font-size:12px">Proofrun test report</div>
<h1>${esc(run.plan.title)}</h1><div class="muted">${esc(run.test)}</div>
<div class="card verdict ${tone}"><div class="big">${v}</div><div><div>${esc(summaryParts(run).join(' · '))}</div>${reason ? `<div class="failmsg">${esc(reason)}</div>` : ''}${run.summary ? `<div class="muted">Agent: ${esc(run.summary)}</div>` : ''}</div></div>
<div class="card meta">
<div>Start URL<b style="word-break:break-all">${esc(run.startUrl)}</b></div><div>Started<b>${esc(when(run.startedAt))}</b></div>
<div>Duration<b>${dur(run)}</b></div><div>Steps<b>${run.steps.length} / ${run.maxSteps}</b></div>
<div>Model<b>${esc(`${run.provider} · ${run.model}`)}</b>${run.vision ? '' : 'text only'}</div><div>Tokens<b>${run.usage.input + run.usage.output}</b>${run.llmCalls} calls</div>
${run.replay ? `<div>Replay<b>${run.replay.replayed} steps from cache</b>${run.replay.healed ? `self-healed at step ${run.replay.healed.step}` : 'no healing needed'}</div>` : ''}
${run.secretsUsed?.length ? `<div>Secrets used<b>${esc(run.secretsUsed.map((n) => `{{${n}}}`).join(', '))}</b>values never stored</div>` : ''}
</div>
${run.explanation ? `<h2>Likely cause</h2><div class="card" style="white-space:pre-wrap">${esc(run.explanation.trim())}</div>` : ''}
<h2>Assertions</h2><div class="card">${assertions || '<span class="muted">No assertions.</span>'}</div>
${opts.video ? `<h2>Video</h2><video controls muted src="${opts.video}"></video>` : ''}
<h2>Timeline</h2><ol>${steps}</ol>
<h2>Console</h2><div class="card">${consoleRows ? `<table>${consoleRows}</table>` : `<span class="muted">${run.telemetry === 'on' || run.telemetry === 'lost' ? 'No console errors or warnings.' : 'Console capture was off.'}</span>`}</div>
<h2>Failed requests</h2><div class="card">${netRows ? `<table>${netRows}</table>` : `<span class="muted">${run.telemetry === 'on' || run.telemetry === 'lost' ? 'No failed requests.' : 'Network capture was off.'}</span>`}</div>
${run.injectionFlags.length ? `<h2>Page text that tried to instruct the agent</h2><div class="card flag">${run.injectionFlags.map((f) => `<div>${esc(f)}</div>`).join('')}</div>` : ''}
<footer>Generated by Proofrun · ${esc(when(run.endedAt ?? run.startedAt))}</footer>
</main></body></html>`;
}
