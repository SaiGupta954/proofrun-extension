import { sendToTab } from '@/shared/messages';

/**
 * Captures the visible area of a tab as a downscaled JPEG data URL. The
 * overlay is hidden during capture so screenshots show the page itself.
 * captureVisibleTab is rate limited (~2/s), so callers should not loop on it.
 */
export async function captureTab(tabId: number, maxWidth = 1024, quality = 0.72): Promise<string> {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active) throw new Error('The tab must be visible to take a screenshot.');
  await sendToTab(tabId, 'overlay:visibility', { hidden: true }).catch(() => {});
  let raw: string;
  try {
    raw = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 });
  } finally {
    await sendToTab(tabId, 'overlay:visibility', { hidden: false }).catch(() => {});
  }
  return downscale(raw, maxWidth, quality);
}

async function downscale(dataUrl: string, maxWidth: number, quality: number): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxWidth / bmp.width);
  if (scale === 1) return dataUrl;
  const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const out = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return blobToDataUrl(out);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(bin)}`;
}
