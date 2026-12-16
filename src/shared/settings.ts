import { z } from 'zod';

/** Ollama first: it runs locally and costs nothing. The cloud providers bill per use. */
export const PROVIDER_IDS = ['ollama', 'anthropic', 'openai', 'gemini'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

const providerConfig = z.object({
  apiKey: z.string().default(''),
  model: z.string().default(''),
  baseUrl: z.string().optional(),
});
export type ProviderConfig = z.infer<typeof providerConfig>;

export const DEFAULT_ALLOWED_DOMAINS = [
  'localhost',
  '127.0.0.1',
  '*.test',
  '*.local',
  '*.localhost',
];

export const settingsSchema = z.object({
  version: z.literal(1).default(1),
  activeProvider: z.enum(PROVIDER_IDS).default('ollama'),
  providers: z
    .object({
      anthropic: providerConfig.default({ apiKey: '', model: 'claude-sonnet-5-5' }),
      openai: providerConfig.default({ apiKey: '', model: 'gpt-5-mini' }),
      gemini: providerConfig.default({ apiKey: '', model: 'gemini-2.5-flash' }),
      ollama: providerConfig.default({
        apiKey: '',
        model: 'qwen2.5vl:7b',
        baseUrl: 'http://localhost:11434',
      }),
    })
    .prefault({}), // prefault: the {} is parsed, so each provider gets its defaults
  theme: z.enum(['dark', 'light', 'system']).default('dark'),
  allowedDomains: z.array(z.string()).default(DEFAULT_ALLOWED_DOMAINS),
  maxSteps: z.number().int().min(5).max(200).default(40),
  recordVideo: z.boolean().default(false),
  /** Replay a saved test's last passing steps without the model; the AI takes over on any mismatch. */
  replayCache: z.boolean().default(true),
  /** Say each result aloud when a test or suite finishes, with a voice on this computer. */
  /** Send screenshots to local (Ollama) vision models too. Off: much faster, element list only. */
  localScreenshots: z.boolean().default(false),
  speakResults: z.boolean().default(true),
  /** Voice commands: plan and run as soon as the user stops speaking (no plan review). */
  voiceAutoRun: z.boolean().default(true),
  /** The user agreed to Google's speech service when Chrome cannot transcribe on the computer. */
  voiceCloudOk: z.boolean().default(false),
  /** Console + network capture through chrome.debugger during runs. */
  captureTelemetry: z.boolean().default(true),
  /** USD per 1M tokens, keyed "provider:model". Empty means "show tokens only". */
  pricing: z
    .record(z.string(), z.object({ input: z.number().min(0), output: z.number().min(0) }))
    .default({}),
  /** 'debugger' sends trusted input through chrome.debugger (shows Chrome's debugging banner). */
  inputMode: z.enum(['dom', 'debugger']).default('dom'),
  onboarded: z.boolean().default(false),
});
export type Settings = z.infer<typeof settingsSchema>;

export const STORAGE_KEY = 'proofrun:settings';

/** Parse anything (including undefined / older shapes) into valid settings. */
export function parseSettings(raw: unknown): Settings {
  const input = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {};
  const result = settingsSchema.safeParse(input);
  if (result.success) return result.data;
  // Drop only the top-level fields that failed, so one bad value never wipes saved keys.
  for (const issue of result.error.issues) delete input[String(issue.path[0])];
  return settingsSchema.safeParse(input).data ?? settingsSchema.parse({});
}

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return parseSettings(stored[STORAGE_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: settingsSchema.parse(settings) });
}

export function watchSettings(cb: (s: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && STORAGE_KEY in changes)
      cb(parseSettings(changes[STORAGE_KEY]?.newValue));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/** Redacts API keys so settings can be shown in logs or exports. */
export function redactSettings(s: Settings): Settings {
  const providers = Object.fromEntries(
    Object.entries(s.providers).map(([id, cfg]) => [
      id,
      { ...cfg, apiKey: cfg.apiKey ? '••••' : '' },
    ]),
  ) as Settings['providers'];
  return { ...s, providers };
}
