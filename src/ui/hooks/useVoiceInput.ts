import { useEffect, useRef, useState } from 'react';
import { useSettings } from './useSettings';
import { toast } from './useToast';

/* Minimal Web Speech API types (not in every TypeScript DOM lib). */
interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  processLocally?: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionCtor {
  new (): Recognition;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
}

export type VoiceState = 'idle' | 'preparing' | 'listening';

const ctor = (): RecognitionCtor | undefined => {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const openMicPermission = () =>
  chrome.tabs.create({ url: chrome.runtime.getURL('/mic.html'), active: true });

/** Can this Chrome turn speech into text on the computer itself? Downloads the language pack if offered. */
async function onDevice(SR: RecognitionCtor, lang: string): Promise<boolean> {
  if (!SR.available) return false;
  try {
    const status = await SR.available({ langs: [lang], processLocally: true });
    if (status === 'available') return true;
    if ((status === 'downloadable' || status === 'downloading') && SR.install)
      return await SR.install({ langs: [lang], processLocally: true });
  } catch {
    /* older Chrome: fall through */
  }
  return false;
}

/**
 * Speech to text for the side panel. Uses Chrome's on-device recognition when
 * it can; otherwise, only after the user agrees once, Chrome's online service.
 */
export function useVoiceInput(opts: {
  onText: (text: string) => void;
  onFinal: (text: string) => void;
}) {
  const { settings, update } = useSettings();
  const [state, setState] = useState<VoiceState>('idle');
  const rec = useRef<Recognition | null>(null);
  const cbs = useRef(opts);
  useEffect(() => {
    cbs.current = opts;
  });
  useEffect(() => () => rec.current?.abort(), []);

  const stop = () => rec.current?.stop();

  const start = async () => {
    if (state !== 'idle') return stop();
    const SR = ctor();
    if (!SR) {
      toast({ tone: 'warn', title: 'Voice is not supported in this browser' });
      return;
    }
    setState('preparing');
    try {
      const perm = await navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .catch(() => null);
      if (perm && perm.state !== 'granted') {
        await openMicPermission();
        toast({
          tone: 'info',
          title: 'Allow the microphone',
          body: 'A tab opened: click Allow there, then press 🎤 again.',
        });
        setState('idle');
        return;
      }
      const lang = navigator.language || 'en-US';
      const local = await onDevice(SR, lang);
      if (!local && !settings.voiceCloudOk) {
        const ok = confirm(
          'This Chrome cannot turn speech into text on your computer yet.\n\n' +
            'Use Google’s free speech service instead? Your voice is sent to Google only while 🎤 is on, to turn it into text.\n\n' +
            'You can turn this off later in Settings → Runs.',
        );
        if (!ok) {
          setState('idle');
          return;
        }
        await update({ voiceCloudOk: true });
      }
      const r = new SR();
      r.lang = lang;
      r.interimResults = true;
      r.continuous = false;
      if (local) r.processLocally = true;
      let finalText = '';
      r.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]!;
          if (res.isFinal) finalText += res[0].transcript;
          else interim += res[0].transcript;
        }
        cbs.current.onText((finalText + interim).trim());
      };
      r.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          void openMicPermission();
          toast({
            tone: 'warn',
            title: 'Microphone not allowed',
            body: 'Allow it in the tab that opened, then try again.',
          });
        } else if (e.error === 'no-speech')
          toast({
            tone: 'info',
            title: 'I didn’t hear anything',
            body: 'Press 🎤 and speak again.',
          });
        else if (e.error === 'network')
          toast({
            tone: 'fail',
            title: 'Speech service unreachable',
            body: 'Check your internet connection.',
          });
        else if (e.error !== 'aborted')
          toast({ tone: 'fail', title: 'Voice stopped', body: e.error });
      };
      r.onend = () => {
        rec.current = null;
        setState('idle');
        const text = finalText.trim();
        if (text) cbs.current.onFinal(text);
      };
      rec.current = r;
      r.start();
      setState('listening');
    } catch (err) {
      setState('idle');
      toast({ tone: 'fail', title: 'Could not start listening', body: (err as Error).message });
    }
  };

  return { state, start, stop, onDeviceOnly: !settings.voiceCloudOk };
}
