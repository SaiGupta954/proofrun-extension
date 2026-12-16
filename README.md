# Proofrun

**An AI QA tester that lives in your browser.** Describe a test in plain English, review the plan, and watch an AI agent run it in your current tab: clicking, typing, navigating and checking results. You get a PASS/FAIL report with screenshots, an optional video, console errors and failed network requests.

```
Log in as {{TEST_EMAIL}} with password {{TEST_PASSWORD}}, add "Blue T-shirt" to the cart,
go to the cart, and check that the total is $25.00 and no errors appear.
```

Proofrun is a Chrome extension (Manifest V3). There is no backend: your tests, runs and keys stay on your machine, and the only network calls go to the model provider you choose.

## Features

- **Plain-English tests → editable plans.** Proofrun turns your description into steps and checks you can edit before anything runs.
- **A watchable agent.** Each step highlights the element it is acting on and appears in a live timeline. Pause, Stop, or press Esc at any time.
- **Evidence-backed verdicts.** Every assertion must cite elements on the page. A claim the page doesn't support is downgraded to a failure, and a "no errors" check fails if console errors or failed requests were captured.
- **Evidence.** Screenshots for each step, an optional tab video, console output and failed network requests (through the Chrome debugger), and token and cost estimates.
- **Library.** Save tests into projects, group them into suites, and re-run either with one click. Each test keeps its run history.
- **Replay and self-healing.** A saved test that passes is cached. Later runs replay its steps without calling the model, finding elements again by role, name and position. If the page has changed, the AI takes over from that step and refreshes the cache. Checks are always re-verified against the live page, and a failing run never replaces a good cache.
- **Voice commands.** Press 🎤 in the side panel and say a test or a task ("Open YouTube and search for lo-fi music"). Proofrun plans it and starts by itself. Speech is turned into text on your computer when Chrome supports it; otherwise Proofrun asks once before using Chrome's online speech service.
- **Tasks on any site, with your say-so.** The agent can start from an empty tab and open the sites a task names. Started from a page on a site you have not allowed (your inbox, say), it works in a new tab and never reads that page. Before it reads or opens a site that is not on your allowed list, it asks you in the panel; a page you decline stays hidden from the model.
- **Spoken results.** When a test or suite finishes, Proofrun says the verdict out loud with a voice on your computer. Secrets are never read out.
- **Reports.** Export HTML, Markdown or JSON, or copy a ready-made GitHub issue.
- **Any model.** Anthropic, OpenAI, Gemini or a local Ollama model, behind one interface, each with a "Test connection" button.

## Install from a release (no build needed)

1. Download the `proofrun-…-chrome.zip` file from the [latest release](https://github.com/SaiGupta954/proofrun-extension/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the unzipped folder.
3. For a free local model, install [Ollama](https://ollama.com), run `ollama pull qwen2.5vl:7b`, and start it with `OLLAMA_ORIGINS="chrome-extension://*"`.

## Build from source

Requirements: Node 20+, pnpm (`corepack enable`), and Chrome 116+.

```bash
pnpm install
pnpm build          # outputs .output/chrome-mv3
```

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose `.output/chrome-mv3`.
2. Click the Proofrun icon, or press ⌘⇧Y / Ctrl+Shift+Y, to open the side panel. Onboarding walks you through choosing a model and adding a key.
3. Open your app in a tab, write a test, and press ⌘↵ / Ctrl+Enter.

For development, `pnpm dev` starts WXT with hot reload in a separate Chrome profile.

## Try it on the demo shop

The repo includes a small demo store with switchable bugs, so you can watch tests pass and then fail for real reasons.

```bash
pnpm demo           # http://localhost:4173, login demo@proofrun.test / proofrun-demo
```

In the side panel, open **Library → Add demo tests**. This adds a "Demo shop" project with five tests, a "Demo smoke" suite, and the demo login as project secrets. Then visit **http://localhost:4173/bugs** and turn on a bug:

| Test        | Breaks with                                                                      |
| ----------- | -------------------------------------------------------------------------------- |
| Login works | `login-rejects`                                                                  |
| Cart total  | `wrong-total`, `add-wrong-item`, `console-error`                                 |
| Search      | `slow-products` (passes if the agent waits)                                      |
| Promo code  | `promo-ignored`                                                                  |
| Checkout    | `checkout-500`; `renamed-checkout` is a harmless UI change that should self-heal |

You can also start with bugs already on: `BUGS=wrong-total,checkout-500 pnpm demo`.

## Models

| Provider  | Default model       | Notes                                                                                    |
| --------- | ------------------- | ---------------------------------------------------------------------------------------- |
| Anthropic | `claude-sonnet-5-5` | Called directly from the browser with `anthropic-dangerous-direct-browser-access: true`. |
| OpenAI    | `gpt-5-mini`        |                                                                                          |
| Gemini    | `gemini-2.5-flash`  |                                                                                          |
| Ollama    | `qwen2.5vl:7b`      | Local. Start it with `OLLAMA_ORIGINS=chrome-extension://*` so the extension may call it. |

You can change models in Settings. A cloud vision model also receives a screenshot each step. Local Ollama models get the element list alone by default, because reading a screenshot can add 30 seconds or more per step on a laptop; turn on **Send screenshots to local models** in Settings to change that. Big pages are trimmed to fit the local model's context (Proofrun asks Ollama for 8k tokens).

On an M3 MacBook with 16 GB, `qwen2.5vl:7b` runs the demo Login test in about 100 seconds (roughly 10–30 seconds per step). Smaller models such as `llama3.2` answer faster but did not complete it in our testing.

## Security and privacy

- **Keys** are stored only in `chrome.storage.local`. They are never logged, never exported, and never included in reports.
- **Test secrets** such as `{{TEST_PASSWORD}}` are substituted locally at the moment of typing. The model never sees their values, and they are masked in screenshots, the timeline, history and exports. You can set values globally or per project in Settings → Test secrets.
- **Payment and identity fields** (card number, CVV, SSN) are blocked, except on localhost with a known test card number such as 4242 4242 4242 4242.
- **Destructive clicks** such as Delete, Pay or Unsubscribe on non-localhost sites need your confirmation.
- **Page text is treated as data.** Instructions embedded in a page are ignored and flagged in the run.
- **Allowed domains** default to `localhost`, `127.0.0.1`, `*.test` and `*.local`. For any other site, Proofrun pauses and asks before the agent reads or opens it; saying yes adds the site to your list, and saying no keeps its pages hidden from the model. Proofrun also warns you about anything that looks like production.
- **No analytics, no backend.** Runs, screenshots and videos live in IndexedDB on your machine.

Proofrun drives a real browser with your sessions, so point it at test environments and test accounts.

## How it works

```
 side panel ──run:start──▶ background service worker (agent loop)
                              │  observe: content script lists elements with refs (+ screenshot, URL, issues)
                              │  decide:  model → strict JSON action (Zod-validated, one retry) or replay cache
                              │  act:     content script + CDP trusted input, highlight ring
                              │  record:  chrome.debugger console/network, offscreen MediaRecorder video
                              ▼
                         run record → IndexedDB → timeline, reports, library
```

The action set is small and explicit: `click`, `type`, `select`, `press`, `scroll`, `navigate`, `wait`, `assert`, `done` and `fail`.

## Development

```bash
pnpm dev            # WXT dev mode with hot reload
pnpm test           # unit tests (Vitest)
pnpm test:e2e       # builds, then runs Playwright against the real extension
pnpm lint && pnpm typecheck
pnpm zip            # a store-ready zip
```

The end-to-end tests load the built extension into Chromium. They start their own demo shop on port 4174 and a scripted stand-in for the Ollama API, which reads each page and reports what it actually sees. They cover a passing run, a replay with zero model calls, a switched-on bug failing with the real value, a JavaScript error failing the "no errors" check, and a login secret that never reaches the model. Run `pnpm exec playwright install chromium` once, or set `PROOFRUN_CHROMIUM` to an existing Chromium binary.

Project layout:

```
src/
  agent/          prompts, schemas, safety and assertion checks
  llm/            providers (Anthropic, OpenAI, Gemini, Ollama)
  background/     agent loop, executor, telemetry, recorder, replay, suites
  content/        page observation, actions, overlay, masking
  entrypoints/    side panel, options, report page, offscreen recorder
  shared/         storage, library, reports, secrets, fingerprints
  ui/             components, hooks, onboarding, 3D hero
demo-shop/        the demo store (pnpm demo)
e2e/              Playwright tests and the scripted model
```

## License

MIT © Ramakrishna Gampa
