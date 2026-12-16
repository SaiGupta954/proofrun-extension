import { sendToTab } from '@/shared/messages';

/**
 * Captures the visible area of a tab. The overlay is hidden during capture so
 * screenshots show the page itself. captureVisibleTab is rate limited (~2/s).
 */
async function captureRaw(tabId: number, secretValues: string[] = []): Promise<string> {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active) throw new Error('The tab must be visible to take a screenshot.');
  if (secretValues.length)
    await sendToTab(tabId, 'dom:mask', { values: secretValues }).catch(() => {});
  await sendToTab(tabId, 'overlay:visibility', { hidden: true }).catch(() => {});
  try {
    return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 });
  } finally {
    await sendToTab(tabId, 'overlay:visibility', { hidden: false }).catch(() => {});
    if (secretValues.length) await sendToTab(tabId, 'dom:mask', { values: [] }).catch(() => {});
  }
}

async function resize(bmp: ImageBitmap, maxWidth: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxWidth / bmp.width);
  const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/jpeg', quality });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Downscaled data URL, for the debug panel. */
export async function captureTab(tabId: number, maxWidth = 1024): Promise<string> {
  const shot = await captureShot(tabId, maxWidth);
  return `data:image/jpeg;base64,${shot.base64}`;
}

/** Full (for the model and evidence) + thumbnail (for the timeline). */
export async function captureShot(tabId: number, maxWidth = 1024, secretValues: string[] = []) {
  const raw = await captureRaw(tabId, secretValues);
  const bmp = await createImageBitmap(await (await fetch(raw)).blob());
  try {
    const full = await resize(bmp, maxWidth, 0.72);
    const thumb = await resize(bmp, 360, 0.7);
    return { full, thumb, base64: await blobToBase64(full) };
  } finally {
    bmp.close();
  }
}
