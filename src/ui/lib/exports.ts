import { blobToDataUrl } from './blob';
import { getMedia, getVideo } from '@/shared/db';
import { slug } from '@/shared/library';
import { toGitHubIssue, toHTML, toJSON, toMarkdown } from '@/shared/report';
import type { RunRecord } from '@/shared/run';
import { loadSecretStore, makeMasker, maskDeep } from '@/shared/secrets';

/**
 * Export helpers for extension pages. Runs are stored masked already; this
 * masks again with every secret currently defined, in case one was added
 * after the run.
 */
async function safe(run: RunRecord): Promise<RunRecord> {
  const store = await loadSecretStore();
  const all = { ...Object.assign({}, ...Object.values(store.projects)), ...store.global } as Record<
    string,
    string
  >;
  return maskDeep(run, makeMasker(all));
}

const baseName = (run: RunRecord) =>
  `proofrun-${slug(run.plan.title)}-${new Date(run.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, '')}`;

export function download(filename: string, data: Blob | string, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Screenshots referenced by the run, as data URLs. */
export async function loadImages(run: RunRecord): Promise<Record<string, string>> {
  const ids = new Set(
    [...run.steps.map((s) => s.screenshotId), ...run.assertions.map((a) => a.screenshotId)].filter(
      Boolean,
    ) as string[],
  );
  const out: Record<string, string> = {};
  await Promise.all(
    [...ids].map(async (id) => {
      const m = await getMedia(id);
      if (m) out[id] = await blobToDataUrl(m.full);
    }),
  );
  return out;
}

export async function buildHtml(run: RunRecord): Promise<string> {
  return toHTML(await safe(run), await loadImages(run));
}

export async function exportRun(run: RunRecord, format: 'html' | 'md' | 'json') {
  const r = await safe(run);
  if (format === 'html')
    download(`${baseName(run)}.html`, toHTML(r, await loadImages(run)), 'text/html');
  else if (format === 'md') download(`${baseName(run)}.md`, toMarkdown(r), 'text/markdown');
  else download(`${baseName(run)}.json`, toJSON(r), 'application/json');
}

export async function downloadVideo(run: RunRecord) {
  if (!run.video) throw new Error('This run has no video.');
  const v = await getVideo(run.video.id);
  if (!v) throw new Error('The video was deleted.');
  download(`${baseName(run)}.webm`, v.blob);
}

export async function copyIssue(run: RunRecord): Promise<{ title: string }> {
  const issue = toGitHubIssue(await safe(run), { userAgent: navigator.userAgent });
  await navigator.clipboard.writeText(`# ${issue.title}\n\n${issue.body}`);
  return issue;
}

export async function copyMarkdown(run: RunRecord) {
  await navigator.clipboard.writeText(toMarkdown(await safe(run)));
}
