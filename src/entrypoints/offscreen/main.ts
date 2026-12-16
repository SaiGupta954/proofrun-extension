import { putVideo } from '@/shared/db';
import { registerHandlers, type OffscreenMessageMap } from '@/shared/messages';

/**
 * Offscreen document: MV3 service workers cannot use MediaRecorder, so the
 * tab video is recorded here and written straight to IndexedDB.
 */
let recorder: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: Blob[] = [];
let startedAt = 0;
let runId = '';

const MIME = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

registerHandlers<OffscreenMessageMap>({
  'rec:start': async ({ streamId, runId: id }) => {
    if (recorder) throw new Error('Already recording');
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        // Chrome-specific constraints for tab capture streams.
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId,
          maxWidth: 1920,
          maxHeight: 1080,
          maxFrameRate: 30,
        },
      } as MediaTrackConstraints,
    });
    const mimeType = MIME.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
    chunks = [];
    runId = id;
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.start(1000);
    startedAt = Date.now();
    return { startedAt, mimeType };
  },
  'rec:stop': async () => {
    const r = recorder;
    if (!r) return null;
    await new Promise<void>((resolve) => {
      r.onstop = () => resolve();
      r.stop();
    });
    stream?.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: r.mimeType });
    const durationMs = Date.now() - startedAt;
    const id = await putVideo(runId, blob, r.mimeType, durationMs);
    recorder = null;
    stream = null;
    chunks = [];
    return { id, bytes: blob.size, durationMs };
  },
});
