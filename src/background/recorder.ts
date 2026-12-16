import { sendToOffscreen } from '@/shared/messages';

const OFFSCREEN_URL = '/offscreen.html';

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: 'Record a video of the tab while a Proofrun test runs.',
  });
}

/** streamId comes from chrome.tabCapture.getMediaStreamId, called in the side panel on the Run click. */
export async function startRecording(runId: string, streamId: string) {
  await ensureOffscreen();
  return sendToOffscreen('rec:start', { streamId, runId });
}

export async function stopRecording() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (!contexts.length) return null;
  try {
    return await sendToOffscreen('rec:stop', undefined);
  } finally {
    await chrome.offscreen.closeDocument().catch(() => {});
  }
}
