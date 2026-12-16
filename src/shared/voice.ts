import type { SuiteRun } from './library';
import type { RunRecord } from './run';

/**
 * Spoken results. Sentences are built from the stored (already masked) run, so
 * a secret can never be read aloud, and only voices on this computer are used:
 * Chrome's "remote" voices would send the text to a server.
 */

const MAX_LEN = 220;

/** Makes text pleasant to hear: placeholders become words, symbols and long values are trimmed. */
export function speakable(text: string): string {
  const s = text
    .replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, n: string) => n.toLowerCase().replace(/_/g, ' '))
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/[`*_#>[\]{}|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > MAX_LEN ? `${s.slice(0, MAX_LEN).replace(/\s+\S*$/, '')}…` : s;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One or two sentences: the verdict first, then what went wrong. */
export function runSentence(run: RunRecord): string {
  const name = run.plan.title || 'The test';
  const latest = new Map<number | string, RunRecord['assertions'][number]>();
  for (const a of run.assertions) latest.set(a.planIndex >= 0 ? a.planIndex : a.description, a);
  const checks = [...latest.values()];
  const failed = checks.filter((a) => !a.pass);
  switch (run.status) {
    case 'passed': {
      const replayed =
        run.replay && !run.replay.healed && run.llmCalls === 0 ? ' Replayed from cache.' : '';
      const healed = run.replay?.healed ? ` Self-healed at step ${run.replay.healed.step}.` : '';
      return speakable(
        `${name}: passed. ${checks.length ? `${plural(checks.length, 'check')} passed.` : ''}${replayed}${healed}`,
      );
    }
    case 'failed': {
      const a = failed[0];
      if (!a) return speakable(`${name}: failed. ${run.error ?? ''}`);
      const more =
        failed.length > 1 ? ` ${plural(failed.length - 1, 'more check')} also failed.` : '';
      const seen =
        a.actual && a.actual !== '(never checked)'
          ? ` Saw: ${a.actual}.`
          : ' It was never checked.';
      return speakable(`${name}: failed. ${a.description}.${seen}${more}`);
    }
    case 'stopped':
      return speakable(`${name}: stopped.`);
    case 'error':
      return speakable(`${name} could not finish. ${run.error ?? ''}`);
    default:
      return '';
  }
}

export function suiteSentence(suite: SuiteRun): string {
  const count = (s: string) => suite.items.filter((i) => i.status === s).length;
  const passed = count('passed');
  const bad = suite.items.length - passed - count('skipped');
  const firstBad = suite.items.find((i) => i.status === 'failed' || i.status === 'error');
  if (suite.status === 'stopped')
    return speakable(`Suite ${suite.name}: stopped. ${passed} passed.`);
  if (suite.status === 'passed')
    return speakable(`Suite ${suite.name}: all ${plural(passed, 'test')} passed.`);
  return speakable(
    `Suite ${suite.name}: ${plural(bad, 'test')} failed, ${passed} passed.${firstBad ? ` First failure: ${firstBad.name}.` : ''}`,
  );
}

/** A voice that runs on this computer, preferring English. */
async function localVoice(): Promise<string | undefined | null> {
  const voices = await chrome.tts.getVoices();
  const local = voices.filter((v) => !v.remote && v.voiceName);
  if (!local.length) return null;
  const lang = (navigator.language || 'en-US').toLowerCase();
  const pick =
    local.find((v) => v.lang?.toLowerCase() === lang) ??
    local.find((v) => v.lang?.toLowerCase().startsWith('en')) ??
    local[0];
  return pick?.voiceName;
}

/** Says the text with a local voice. Resolves false when no local voice exists. */
export async function say(text: string): Promise<boolean> {
  if (!text || !chrome.tts) return false;
  const voiceName = await localVoice();
  if (voiceName === null) return false;
  chrome.tts.stop();
  chrome.tts.speak(text, { voiceName, rate: 1.05, enqueue: false });
  return true;
}
