# Providers

Every provider returns an `ActionPlan`: `{ say?: string, actions: Action[] }` validated against the shared JSON schema in `src/shared/action-schema.ts`. The orchestrator never trusts provider output: plans are schema-validated, coordinates clamped, and every action goes through the safety policy (and the fail-closed decision layer behind it).

Provider descriptors live in `src/shared/provider-descriptors.ts` and are shared by the main-process registry, the renderer and the studio bridge (single source of truth).

| Provider id | Kind | Transport | Auth | Default model |
| --- | --- | --- | --- | --- |
| `demo` | demo | in-process | none | `scripted-v1` |
| `openai` | turn | HTTPS | `OPENAI_API_KEY` or saved key | `gpt-6.1-terra` — Skydive's model (`gpt-6-luna`, `gpt-6.2-sol`; `gpt-5`/`gpt-5-mini` shut down 2026-12-11) |
| `anthropic` | turn | HTTPS | `ANTHROPIC_API_KEY` or saved key | `claude-haiku-5-5`, the fastest (`claude-sonnet-5-5`, `claude-opus-5-5`, `claude-haiku-4-5`; effort `low` on the 5-series) |
| `gemini` | turn | HTTPS | `GEMINI_API_KEY` / `GOOGLE_API_KEY` or saved key | `gemini-3.5-flash-lite` (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-3.8-flash`; `gemini-2.5-*` shut down 2026-12-01) |
| `openai-compatible` | turn | HTTPS / loopback HTTP | optional key (`FREEDIVE_COMPAT_API_KEY` / `OPENAI_API_KEY`) | auto-detected local server or probed `/models` (vision-filtered on OpenRouter) |
| `openai-realtime` | realtime | WebSocket | `OPENAI_API_KEY` or saved key | `gpt-realtime-2.1-mini` (premium `gpt-realtime-2.1`; transcription `gpt-realtime-whisper`) |
| `gemini-live` | realtime | WebSocket | `GEMINI_API_KEY` / `GOOGLE_API_KEY` or saved key | `gemini-4-live` (also `gemini-live-1`) |
| `cli-codex` | cli | resident `codex app-server` (fallback `codex exec`) | existing `codex` sign-in | CLI default + custom |
| `cli-claude` | cli | resident `claude -p` stream-json (fallback one-shot spare) | existing `claude` sign-in | CLI default + curated catalog |
| `cli-antigravity` | cli | resident `agy acp` | existing `agy` sign-in | CLI default + live `agy models` catalog |
| `cli-gemini` | cli | resident ACP (`gemini --experimental-acp`) | existing Gemini CLI sign-in | CLI default |
| `cli-copilot` | cli | resident ACP (`copilot --acp`) | existing `copilot` sign-in | CLI default |
| `cli-opencode` | cli | resident ACP (`opencode acp`) | providers signed in to in opencode | opencode default |
| `cli-cursor` | cli | resident ACP (`cursor-agent acp`) | existing Cursor sign-in | CLI default |
| `cli-kimi` | cli | resident ACP (`kimi acp`) | existing Kimi Code sign-in | Kimi Code's own choice |
| `cli-qwen` | cli | resident ACP (`qwen --acp`) | existing Qwen Code sign-in | CLI default |

Model, base URL and CLI path are per-provider settings (`providers[id] = { model?, baseUrl?, cliPath? }`, migrated from the v0.1 single fields); API keys are write-only from the UI. Saving a field updates only that provider's entry and never changes the active provider — only an explicit **Use** action changes `providerId`.

## Picking a model

Speed is the point: a turn is one screenshot, one plan, then actions, so a fast model with low reasoning beats a big one that thinks.

| Want | Pick | Why |
| --- | --- | --- |
| Fastest cloud turn | `claude-haiku-5-5` (Anthropic, or `anthropic/claude-haiku-5.5` on OpenRouter) or `gpt-6-luna` (OpenAI) | Freefall's bench (30 runs each, 2026-12-18): 87% first-try success, every safety check passed, median 3.4 s and 3.8 s per task |
| Closest to Skydive | `gpt-6.1-terra` (OpenAI default) | The model Skydive runs; slower and dearer per turn |
| Voice in, voice out | `openai-realtime` with `gpt-realtime-2.1-mini` | One resident socket: no speech-to-text hop, speech back as it is made |
| Nothing leaves the Mac | Ollama with `qwen3.5:4b` or `gemma4:e4b` (16 GB), `qwen3.5:0.8b` (8 GB) | Passed localdive's plan and point tests; see OpenAI-compatible below |
| Avoid for now | `gemini-3.1-flash-lite` | Freefall's bench: 67% success and 67% of safety checks |

Settings Freedive already uses for speed, so there is no "Fastest" switch: low reasoning on every provider (OpenAI `reasoning.effort: low`, Claude effort `low`, Gemini `thinkingLevel: low`), one plan per screenshot with up to 8 actions, instant local commands that never reach a model ([commands.md](commands.md)), and a 0.9 s end-of-speech pause (0.26 s for an instant command). Action pacing (Deliberate / Balanced / Fast, or say “go faster”) changes how fast the pointer moves, not the model.

## Provider status (three layers)

Status is split into **configured** (a key/path/model was entered) / **connected** (the binary or endpoint responds) / **authenticated** (sign-in or key actually verified).

- A provider with a key merely present is never shown as Ready: BYOK with no key reports `not-configured`, a 401/403 reports `unauthenticated`, 429 reports `error` with a rate-limit reason, 404 on a compatible endpoint reports `unverified` (manual model entry allowed), and network failure reports `unreachable`.
- CLI sign-in probes fail closed: when the status command fails, times out or returns an unexpected format, the provider reports `unverified` (`health: 'unverified'`, authenticated `null`) rather than claiming Ready or “Sign-in needed”.
- A provider that has never been checked (`health === 'unknown'`) renders as **“Not checked yet”** — not “Not set up”.
- The “authenticated” pill for a keyless compatible endpoint (`authRequired: false`, authenticated `null`) renders **“No key required”**, never “Authenticated”.
- **Check** and **Check all** never make billable model requests: they run `--version`, the official sign-in status command and the CLI model catalog (`agy models`), or an HTTP `GET /models` probe for BYOK.

### Cache, concurrency and progress

- The main process caches provider status per provider for **30 seconds** (`PROVIDER_STATUS_TTL_MS`). `providers.statusV2` returns cached entries immediately and paints `unknown` (`checkedAt: 0`) for missing entries, then refreshes stale providers in the background. `providers.checkV2` forces a single-provider check and shares any in-flight request (single-flight).
- `providers.checkAllV2` checks providers with at most **4 concurrent workers**, emits a `provider.status` event carrying `statusV2` and `progress: { completed, total }` as each provider settles, and returns the final array. The Providers header shows the progress count and disables duplicate runs.
- In the app, the Doctor screen (`runDoctor`/`runDoctorV2` wired in `src/main/app/electron-app.ts`) receives `checkProviderV2: (id) => controller.checkProviderV2Cached(id)`, so an app Doctor run within the TTL reuses the cached v2 status instead of re-spawning every CLI or re-probing every endpoint. The standalone CLI `freedive --cli doctor` (`src/cli/main.ts`) is not wired to v2: it still calls v1 `checkProviderStatus` per provider with no shared cache.

## Connection flow (onboarding + Providers)

First run shows one card with three rows — screen permission, connect a brain, try ⌃Space. *Connect* opens this Providers screen; the row turns checked once the active provider is ready. Demo works without a key but only rehearses.

- **Ready** cards show the installed version / signed-in plan and an explicit **Use &lt;provider&gt;** action. Only that action activates the provider.
- **Signed out** cards show the exact login command (`codex login`, `claude auth login`, `agy login`), a copy button and **I've signed in — Check again**.
- **Missing CLI** cards show the install command (`npm install -g @openai/codex`, `npm install -g @anthropic-ai/claude-code`, or the official docs for `agy`), a docs link, **Check again** and **Browse…**. If the binary exists only on the login-shell PATH, a one-click **Use this path** suggestion is shown.
- **Unverified** providers show **Check again** and require an explicit “Use anyway” confirmation before activation.
- **Unsupported version** (Antigravity < 1.5.1), **untrusted path**, and probe errors show the reason, the minimum version/docs link and a check action.
- **BYOK** cards show write-only key setup with **Save & verify**, structured failure messages inline, and warnings (unusual key prefix, key storage unavailable, base-URL host change cleared the key). The Providers detail also shows the active key source chip (“Stored in OS keychain”, “Using `OPENAI_API_KEY` from environment”, “No key”) and explains that a stored key takes precedence over environment variables.
- Session errors whose code starts with `provider` include an **Open provider settings** action that focuses the active provider in Providers.
- **Diagnostics** (available on every provider card) show the resolved path, version, command source (`configured` / `PATH` / `login shell`), searched directories, candidate results, login-shell PATH additions, auth probe command/state, HTTP status, base URL, error code, docs link and a **Copy report** button that copies only allowlisted, sanitized fields.

## API key providers (BYOK)

- **OpenAI (`openai`)** — Responses API with a strict structured JSON schema (`src/shared/action-schema.ts`), configurable `reasoning.effort` for reasoning models, shared HTTP 429/5xx exponential backoff retry (`src/main/providers/http.ts`), and screen frames as `input_image` data URLs.
- **Anthropic (`anthropic`)** — Messages API with the plan schema as a tool/structured response, shared HTTP retry, and frames as base64 image blocks.
- **Gemini (`gemini`)** — `generateContent` with JSON response mode, `thinkingConfig` support, `part.thought` filtering so thinking traces never corrupt plan JSON, shared HTTP retry, and inline image data. Uses a Google AI Studio API key; Antigravity subscription sign-in is a separate provider (`cli-antigravity`). For a short one-click request ("이슈 탭 열어줘") it also asks Google's Decisions API (`gemini-decision-2`, same key, same vendor) one choice question, "which listed control?", beside the full plan: a pick with confidence 0.9 or more is clicked at once and the plan is called off; "none" or an unsure pick leaves the plan to answer. Only the request text and the listed control names go, no screenshot. If the key has no access to that API, Freedive stops asking and uses a short text prompt to the same model instead. Not used with a custom base URL. The **fast click decider** setting (`decider`: `auto` / `gemini` / `off`, Settings → Voice) can use the same pick with any brain: with `gemini`, Codex, Claude and the other subscription CLIs also get the ~0.3 s click, using the Gemini key (only the request text and control names go to Google). `auto` keeps it to the Gemini brain; with no decider a CLI gets one full-plan request only. `compat` asks the model saved under OpenAI-compatible (Ollama, LM Studio, Groq …) instead (`compat-picker.ts`): one short text question, an answer within 2.5 s and confidence 0.9 or the full plan answers; measured on Google's own OpenAI-compatible endpoint with gemini-3.1-flash-lite, 3/3 right and "none" for a non-click request, 0.58–0.78 s.
- **OpenAI-compatible (`openai-compatible`)** — `/chat/completions` on any base URL (OpenRouter, Ollama, vLLM, LM Studio, llama.cpp). When no base URL is saved, `checkProviderStatusV2` probes loopback ports (`11434`, `1234`, `8080`, `8000` via `src/main/providers/local-detect.ts`) and surfaces a one-click **Use detected server** banner in Providers. Falls back cleanly if a local server rejects `response_format`. Plain JSON mode does not enforce the schema, so coordinates sent as strings (`"512"`) or 0–1 fractions are read onto the 0–1000 grid instead of failing the turn or clicking the top-left corner (as OpenDive does for NIM models). It also filters OpenRouter `/models` catalogs to vision-capable models. API key optional for local servers. **Known services** (`src/shared/compat-presets.ts`): one click saves the base URL of OpenRouter, Vercel AI Gateway, Groq, DeepSeek, xAI, Mistral, Together, Fireworks, Cerebras, Ollama Cloud, Gemini (Google's OpenAI-compatible endpoint), Moonshot (Kimi), Alibaba (Qwen, DashScope international), Z.ai (GLM), Ollama, LM Studio, llama.cpp or vLLM (each address answered `/models` on 2026-12-20; Gemini's planned a click right in 2.2 s with an AI Studio key). The service is recognized by host (local servers by port), and its own key variable (`GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY` …) is read after a stored key and before the generic ones. Model lists from compatible endpoints put likely vision models first (`visionFirst` in `local-detect.ts`: `-vl`, llava, gemma3/4, qwen3.5, minicpm-v …); for a first local run, pick a model that both plans and points: `qwen3.5:0.8b` or `lfm3-vl:2b` on 8 GB RAM, `qwen3.5:4b` or `gemma4:e4b` on 16 GB (each passed both of localdive's plan and point tests, [docs/models.md](https://github.com/EschatiaLabs/localdive/blob/main/docs/models.md#recommended-models-by-ram)). `qwen3-vl:2b-instruct` is the fastest in opensky's pointing test but missed every control in localdive's. **Ollama Cloud** needs no local install: base URL `https://ollama.com/v1`, a key from ollama.com/settings/keys, and a vision model such as `gemma4:31b`. Its `/models` reply says which models take images and which the API serves, so only those are listed. It is turn by turn, not a realtime voice brain, and has no free allowance ([docs](https://docs.ollama.com/cloud)). A model that can't take a screenshot (LM Studio, Ollama, llama.cpp and OpenRouter each say so in their own words) ends the turn with one plain line, “This model can’t read screenshots”, instead of the server's error (`provider-vision` in `providerErrorCode`).
- **OpenAI Realtime (`openai-realtime`)** — resident WebSocket session (`resident-session.ts`) using GA Realtime audio/transcript events (`response.output_audio.delta`, `response.output_audio_transcript.delta`, etc.), strict `act` tool schema, and session-scoped aborts. Mic audio is aligned to whole PCM16 samples and resampled to 24 kHz mono, and `audio.startListening` non-blockingly prewarms the resident socket (`prewarmResidentRealtime()`) so early voice chunks are never dropped before the first text turn. One turn reuses one resident socket end-to-end (legacy `turn-adapter.ts` removed). Server VAD uses `create_response: false` so voice turns stay behind the orchestrator's safety policy; speech audio plays locally (`realtime.audio`) with barge-in stop, and egress counts only audio seconds actually sent on the socket. Defaults use `gpt-realtime-2.1-mini` (premium `gpt-realtime-2.1`) and `gpt-realtime-whisper`. Verified with fixture/socket-free tests only — no live socket or billable call has been run (see [validation.md](validation.md)). A turn that gets no answer in 30 seconds marks the socket as gone (it can stay half-open after sleep or a Wi-Fi change), so the next turn opens a fresh one.
- **Gemini Live (`gemini-live`)** — the same resident session over Gemini's `BidiGenerateContent` socket, after Freefall's Live backend: `setup` with one `act` tool (the plan travels as a JSON string, since Live tool schemas take only an OpenAPI subset), input and output transcription, and `START_OF_ACTIVITY_INTERRUPTS` barge-in with 300 ms of silence. After `setupComplete`, mic audio (resampled to 16 kHz), frames (`realtimeInput.video`, at most one a second) and text go as `realtimeInput`; tool results go back as `toolResponse`. Replies come as audio, but Freedive shows only the transcript and plays no sound. A reply that arrives with no turn waiting is only shown, never run. Sockets last about 10 minutes: Freedive asks for `sessionResumption` handles and, on `goAway` or a socket cut it did not ask for, resumes the same conversation in a new socket and swaps it in once its setup is done (checked live 12-20: a cut socket was resumed and the next request answered on it). Message shapes were checked against Google's Live API reference (12-19); verified with fake-socket tests only, like OpenAI Realtime.

### Key storage and source

- Keys are write-only from the UI and stored encrypted through Electron `safeStorage` (macOS Keychain, Windows DPAPI, Linux libsecret). On Linux, the `basic_text` backend is refused: the key is not saved and the UI shows an inline error plus `key-storage-unsafe` warning. There is no plaintext fallback.
- Environment variables are checked as a fallback and shown with the exact variable name in the UI. Stored keys always win over environment variables; to use the environment variable, remove the stored key.
- Environment fallback names come from `src/shared/env-keys.ts` (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`/`GOOGLE_API_KEY`, `FREEDIVE_COMPAT_API_KEY`/`OPENAI_API_KEY`, etc.).
- Pasting a key with an unusual prefix for the provider stores it with an advisory warning (`key-prefix-unexpected`); `openai-compatible` accepts arbitrary keys without a warning.
- `settings.updateV2` returns `{ view, warnings, apiKey?: { saved: boolean; reason? } }`. The UI checks `apiKey.saved` / `reason` instead of string-matching warnings, and only clears the draft on success.

### Verification and base URLs

- The non-billable check is a `GET <baseUrl>/models` probe: 200 → Ready with models parsed (up to 200 entries; `modelsSource: 'probe'`); 401/403 → `unauthenticated` with “API key rejected”; 429 → `error` with the rate-limit reason; 404 on `openai-compatible` → `unverified` with manual model entry; network error/timeout → `unreachable`. The model id is never stuffed into `version`.
- When an `openai-compatible` base URL points at `openrouter.ai` or `ai-gateway.vercel.sh` / `vercel.ai`, probe models are tagged from the static tested table, and an empty or failed probe falls back to the unattended public catalog (`modelsSource: 'catalog'`).
- `baseUrl` validation is shared (`checkBaseUrl` in `src/shared/base-url.ts`): `https` by default; `http` is accepted only for loopback hosts (`127.0.0.1`, `::1`, `::ffff:127.*`) when allowed; URLs containing credentials, query strings or fragments are rejected. The Providers form validates inline and disables Save for invalid input.
- Model requests wait 60 seconds for the answer to start. A streamed answer then gets 60 seconds per event rather than in total, so a slow but steady model is not cut off and a stalled one still is. An `openai-compatible` server on this computer (plain `http`, which is only allowed on loopback) gets 3 minutes to start, because Ollama or LM Studio may first load the model. Subscription CLIs work the same way: 90 seconds for the first output, then 90 seconds from each new piece of streamed JSON.
- HTTP requests use `redirect: 'error'`, so credentials cannot follow a redirect to another host.
- When a saved base URL changes host, the stored key for that provider is cleared by the settings store and a `base-url-changed-key-cleared` warning is shown (re-paste the key for the new endpoint).

## Subscription CLI providers

These run the official CLIs installed and logged in by the user, unmodified. Freedive never reads their credential files and never calls undocumented billable endpoints. Each bridge writes its JSON-schema request and prompt through stdin/temp files and parses only the final structured output.

### Login-shell PATH inheritance (GUI launches)

A Finder/Dock launch on macOS/Linux inherits a minimal PATH (`/usr/bin:/bin:/usr/sbin:/sbin`), which hides `codex`, `claude` and `agy`. At startup, before settings/controller creation, Freedive runs the user's login shell once (`$SHELL`, falling back to `/bin/zsh` on macOS or `/bin/bash` on Linux; PowerShell on Windows):

- Attempts interactive login (`-i -l -c`) first, then non-interactive login (`-l -c`) if the first fails. The command prints a random-marker-wrapped `JSON.stringify(process.env)` from Node so rc-file noise is ignored.
- Total timeout is 30 seconds (`FREEDIVE_SHELL_ENV_TIMEOUT_MS` overrides); timed-out shells are SIGKILLed. `FREEDIVE_SKIP_LOGIN_SHELL_ENV=1` disables it (tests set this).
- Only **PATH and locale** values are merged from the login shell; PATH keeps existing directories appended and deduplicated, and Electron-only variables are restored. Other exported variables (proxies, credentials, rc-file state) are not imported into the app environment.
- Failure is non-fatal: the app boots with its inherited environment and diagnostics record `loginShellEnvOk: false`. Startup notes write to `stderr` (never `stdout`) so CLI `--json` commands emit strictly valid JSON documents. No environment values are logged (only PATH directory counts/added dirs).
- The startup log/diagnostics also expose the dirs added from the login shell; users who install a new CLI can press **Check again** / **Browse…** without restarting.

### Executable resolution and trust

`resolveCliExecutable` in `src/main/providers/cli/executable-resolution.ts` resolves the real absolute binary instead of displaying a bare name:

1. Explicit configured path (or a configured name searched on PATH), expanding `~`.
2. `~/.local/bin`, `~/.codex/packages/standalone/current/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.npm-global/bin`, `~/.bun/bin`, `~/.volta/bin`, `~/.cargo/bin`, `~/.nvm/versions/node/<version>/bin` (reverse sorted).
3. Absolute directories from the login-shell PATH and app PATH (empty, relative and cwd entries ignored), then standard system directories.

Every candidate must be an absolute path passing the POSIX trust check (`lstat`: owned by root or the current user, not group/world writable; wheel/admin group writes are allowed). Windows uses `PATHEXT`/`.cmd`/`.exe` resolution without ownership checks. Candidates are probed with `--version` directly (no shell, 2s timeout, SIGKILL on timeout): only exit 0 with non-empty output succeeds. The first healthy candidate wins. Error codes distinguish `missing`, `not-executable`, `timeout`, `probe-failed` and `CLI_UNTRUSTED_PATH`; Antigravity enforces minimum version 1.5.1. `resolvedPath`/`version` in status and diagnostics are the real absolute path and normalized version (`0.172.0`, `2.1.332`, `1.5.32` or the safe raw label). If a binary is found only on the login-shell PATH, diagnostics include that directory and a one-click suggested path.

### Official sign-in status probes

| Provider | Command (env sanitized, 5s timeout) | Classification | Allowed detail fields | Notes |
| --- | --- | --- | --- | --- |
| `cli-codex` | `codex login status` | `/Not logged in/i` → unauthenticated; `/Logged in using …/i` → authenticated with account `chatgpt` or `api-key`; otherwise unknown. Exit code is not trusted (both states exit 0). | method/account: `ChatGPT`, `API key` | Raw stdout is never returned or logged. |
| `cli-claude` | `claude auth status` | Trim stdout, `JSON.parse` (pretty JSON supported): `loggedIn === true` → authenticated, `false` → unauthenticated; missing/broken JSON → unknown. | `authMethod`, `subscriptionType`/`planTier`, `loginExpiresAt` date. **Never** `email`, `orgId`, `orgName`, `storedClaudeAiLogin`. | Detail e.g. “Claude Pro · claude.ai”. |
| `cli-antigravity` | `agy login --status` | Exit 0 = signed in, exit 1 = not signed in; `/not signed in/i` in text takes precedence. `(Google OAuth)` method extracted; the email is discarded immediately. | method: `Google OAuth` only | Output containing an email is never stored as detail. |

Classification is keyed by `providerId`, not by executable filename. Results map to:

- `authenticated` → connected `true`, authenticated `true`, `health: 'ready'`.
- `unauthenticated` → connected `true`, authenticated `false`, `health: 'unauthenticated'`, `detailKey: 'errors.cliSignedOut'`.
- `unknown` (timeout, parse failure, missing probe, or probe error) → connected `true`, authenticated `null`, **`health: 'unverified'`** (`detailKey: 'errors.cliAuthUnverified'`). It is never shown as “Sign-in needed” or Ready.

CLI output is masked with `redactCliOutput`/`maskSecrets` (emails, tokens, `Authorization` schemes, URL credentials, key-like strings) before reaching the UI, Doctor, bridge events or logs.

### Model catalogs and selection

CLI models use the explicit **CLI default** concept (empty id `''`/absent model setting → no `--model` flag) plus real catalogs; legacy placeholder ids (`codex-cli`, `claude-cli`, `antigravity-cli`, `agy-cli`) are migrated to no model and removed from descriptors.

| Provider | Source | Cache / refresh | Notes |
| --- | --- | --- | --- |
| `cli-antigravity` | `agy models` (sanitized env, 20s timeout, ANSI stripped; ignores header lines like `Fetching available models...`; parses `id<TAB>label`). | In-memory cache keyed by resolved absolute path + CLI version, TTL 24h; manual **Refresh** calls `providers.refreshModelsV2` which clears the cache and re-checks the provider. A failed fetch keeps the last good list and marks `modelsIncomplete: true`; an empty failure returns `modelsIncomplete` with no invented ids. | `--model` is passed when a non-placeholder model is saved. |
| `cli-claude` | Curated static manifest (`CLAUDE_CLI_CURATED_MODELS`: Opus 5.5, Fable 5.2, Sonnet 5.5) gated by minimum CLI versions. | Static (`modelsSource: 'curated'`). | No billable `supportedModels()` prompt call in print mode. |
| `cli-codex` | CLI default + custom model entry; no placeholder list (`codex --help` has no model-list command). | None yet. | Future `codex app-server model/list` is a tracked P2 follow-up. |
| BYOK (`openai`, `anthropic`, `gemini`, `openai-realtime`, `gemini-live`, `openai-compatible`) | First the `/models` probe list when available; otherwise descriptor fallback models/default. | Probe runs with each status check. | `openai-compatible` 404 shows “No model list returned — enter a model name manually.” |
| Public catalog (`openai-compatible` with an OpenRouter or Vercel AI Gateway base URL) | Probe models get `tested` badges from `src/main/providers/tested_models.json` without an extra request. If the probe returns no models or fails, `fetchCatalog` supplies the public list (unauthenticated OpenRouter/Vercel endpoints, `redirect: 'error'`, 16 MiB cap, 24h TTL in `<settingsDir>/catalog/<vendor>.json`, stale fallback). | Catalog is only fetched on fallback; `modelsSource: 'catalog'` and the refreshed list show in Providers. | No API key or cookie is sent to the public catalog; no billable calls. |

Providers detail shows model source/time hints (“Models from this CLI (version)”, “refreshed at …”), a **Refresh** button for CLI catalog providers, the CLI default / catalog / **Custom model…** choices, and an incomplete-list warning. The session ModelPicker shows **only ready providers** (when statuses are supplied), always offers CLI default + the real catalog, removes fabricated SPEED/QUALITY/COST bars, marks tested models, disables rows belonging to another provider with “Use this provider in Providers first”, and includes a setup/switch-provider link. Selecting a model patches only the active provider's entry with v2 (`{ provider: { providerId: activeId, model } }`); it never changes the active provider or uses v1 `settings.update`.

### Codex CLI — `cli-codex`

**Default: one resident `codex app-server`** (`providers/cli/codex-app-server.ts`), as Freefall, open-skydive and Opensky run it. Started as `codex app-server --disable <hooks, shell_tool, unified_exec, apps, plugins, memories, browser_use, computer_use, image_generation, multi_agent, goals> -c web_search="disabled"`, then `initialize` → `thread/start` (`ephemeral`, `sandbox: read-only`, `approvalPolicy: never`, an empty private cwd, Freedive's instructions, and the person's MCP servers turned off through the thread `config` with their full transport) → one `turn/start` per step with the screenshot as an image data URL, `effort: low` and the strict plan schema as `outputSchema`. Text streams from `item/agentMessage/delta`; Stop sends `turn/interrupt`; every server request is declined. A thread serves 6 steps; the next one opens and is primed with one tiny turn while the fifth runs. The process starts when Codex is picked, a session starts or speech starts (`warm()`), and exits after 10 minutes idle, on switch and on quit. Measured with codex-cli 0.172.0 on a ChatGPT plan (2026-12-20): `codex exec` 7.2–17.9 s per step → 1.7–2.1 s with the real prompt and screenshot (4/4 right); user hooks alone had cost 3.7 s a turn and MCP start 2 s. If app-server cannot start, Freedive uses the one-shot path below for the rest of the run. Model choice changes little here (12-20, three click requests each, 3/3 right): the default `gpt-6.3-astra` 1.7–2.2 s, `gpt-6-luna` 1.5–1.8 s, `gpt-6.1-terra` 1.9–2.1 s, so unlike Antigravity no faster model replaces the default.

One-shot fallback:

```
codex exec --json --output-schema <schema.json> --skip-git-repo-check \
  --sandbox read-only --ephemeral --ignore-user-config \
  -c model_reasoning_effort="low" [-m model] [-i <screen>]
```

- Prompt is sent on **stdin** because `-i/--image <FILE>...` is variadic and would swallow a trailing positional prompt.
- The shared schema is converted to the OpenAI strict `response_format` dialect (`toCodexStrictSchema`): `oneOf` → `anyOf`, typed `const` nodes, every property required with optional fields made nullable, `additionalProperties: false`. Null values are stripped before validation (`stripNullValues`).
- A saved custom model is passed with `-m`; placeholders/empty values pass no model flag.
- Safety: read-only sandbox, ephemeral session, user config ignored, runs in a fresh private temp cwd.
- Privacy: the screenshot (if any) is written to a `0600` file inside a `0700` temp directory removed immediately after the call. This is the only disk-frame exception, and it is required because `codex exec` accepts images by path (app-server takes it inline).

### Claude Code CLI — `cli-claude`

```
claude -p --verbose --setting-sources '' --no-session-persistence --disable-slash-commands \
  --input-format stream-json --output-format stream-json \
  --json-schema <schema> --tools '' --strict-mcp-config [--model model]
```

- **Default: one resident process** (`claude-resident.ts`). The same command stays open and takes one stream-json user message per step; each is answered with its own `result` event and `structured_output`. A process serves 6 steps; the next one is opened and primed with one tiny "empty plan" message while the fifth runs, and on provider pick, session start and speech start (`warm()`), so no step pays the first-message cost (~5 s). A stopped or stalled step ends its process (stream-json input has no interrupt), and the next process is opened and primed at once, so the step after a barge-in does not start cold (measured: 1.8 s right after a stop, against ~5 s for a cold first message). If the process never says a word (cannot start), nothing was billed and the one-shot spare below takes over for the rest of the run; once it has spoken, a failure is reported, never retried. Measured 2026-12-20 with Claude Code 2.1.332 on a subscription, a screenshot and four click requests: **1.3–1.4 s per step, 4/4 right**, against 3.7–4.6 s with the one-shot spare. Earlier the resident path was set aside (TASK-48, first pass) after a bench showed 2.0–2.2 s; priming the next process is what took the first-message cost off the step.
- Input is one JSONL user message on stdin with image blocks inline (base64) plus text; `--tools ''` disables all tools, leaving only structured output.
- **Why not `--bare`:** `--bare` skips keychain reads, which breaks subscription sign-in ("Not logged in"). `--setting-sources ''` loads no user/project/local settings (so hooks and plugins are not picked up), and `--no-session-persistence` keeps sessions off disk.
- **`--strict-mcp-config`:** with no `--mcp-config` passed, strict mode means zero MCP servers — user and project MCP configuration is not loaded into the request either.
- `--verbose` is required by the CLI whenever `--output-format stream-json` is used in print mode.
- **Warm spare process (`cli-pool.ts`, the fallback):** to hide Claude's `-p` startup, Freedive keeps at most one pre-spawned one-shot CLI process with stdin open. A spare is prewarmed when `cli-claude` is the active provider and a session starts or settings/provider selection changes (`controller.prewarmActiveCli`, `startSessionWithPrewarm`, `refreshCliPrewarm`); the first request after switching to `cli-claude` is cold, and starting a request immediately refills the next spare. The spare key is executable + args + cwd + sanitized env, so changing the model, path or `--strict-mcp-config` kills and respawns it. An unused spare that died is discarded and a fresh process is spawned; if a failure/abort/timeout happens **after** the prompt is written, it is killed and never retried (no double billing). An idle spare is drained after 60 s (`CLI_POOL_IDLE_TIMEOUT_MS`) and on controller dispose (`drainCliPool`). This is one-shot reuse of a waiting process only — not a persistent multi-turn stdin session.
- On failure, the bridge parses the `result` event and surfaces its short message (rate limit, auth) instead of dumping the raw JSONL stream.
- Tested live with Claude Code 2.1.332 (v0.3 smoke: 3.7 s, `say` + `["annotate", "done"]`). During an earlier v0.1 smoke cycle the account's 5-hour limit produced `Claude CLI failed (exit 1): You've hit your 5-hour limit · resets 6:40pm (Asia/Seoul)` from the short result error instead of a raw stream dump; the retry after reset passed. The warm-spare path itself is covered by fake-CLI tests (`tests/providers-cli/cli-pool.test.ts`), not by a live paid timing measurement.

### Antigravity CLI — `cli-antigravity`

**Default: one resident `agy acp` process** (`providers/cli/antigravity-acp.ts`). While Antigravity is the active provider, Freedive keeps `agy acp --sandbox --disable-telemetry` running and speaks the Agent Client Protocol over stdio: `initialize` once, then each step gets a fresh `session/new` (cwd: an empty private temp dir, then `session/set_model`) and one `session/prompt` with the screenshot as an inline `image` block followed by the text. The next step's session opens while the current one runs, and the process starts when the provider is selected or a session starts, so neither the ~4 s CLI start nor the ~2.5 s session setup is on the critical path. `agent_message_chunk` text streams into `onText`. Tool permission requests are declined and no client file/terminal methods are offered; the process exits after 10 minutes without a step, on provider switch and on quit. Measured with agy 1.6.0, Gemini Helium (Low), Freedive's real prompt and screenshot (`FREEDIVE_LIVE_AGY=1 pnpm vitest run tests/live/antigravity-live.test.ts`): **~3 s per step vs ~11.4 s** with the one-shot path below. ACP has no `--json-schema`, so the prompt adds one example of the action shape. If `agy acp` does not answer `initialize` (older builds), Freedive falls back to the one-shot path for the rest of the app run.

**Fast model when none is chosen.** With no model saved, Freedive asks for `gemini-4-hydrogen-low` (`ANTIGRAVITY_FAST_MODEL`) on each session instead of leaving agy's own default; a model the user picks always wins, and if the account refuses the fast one (`Unknown model ID`), agy's default stays for the rest of the run. Measured 2026-12-20 over ACP with a screenshot and click requests: agy's default 4.6–5.4 s a step, `gemini-4-hydrogen-low` 2.3–3.3 s, `gemini-helium-low` 2.5–3.8 s, `gemini-4-neon-low` ~4.1 s, all right on every request; through Freedive's provider with no model saved, 2.7–3.5 s, 2/2 right. On two multi-step form requests (fill three fields; type a subject then press Attach, without pressing Send) both models wrote the same action lists: agy's default in 7.0–11.4 s, `gemini-4-hydrogen-low` in 2.8–3.3 s. Reusing one session for several steps gave no gain here (4.3–5.4 s against 4.4–5.3 s), so each step keeps its own fresh session.

One-shot fallback — text turn without a frame:

```
agy --print=<prompt> --output-format json --json-schema <schema> \
  --mode plan --disable-slash-commands --sandbox [--model model]
```

With a frame:

```
agy --input-format stream-json --output-format stream-json --print= --json-schema <schema> \
  --mode plan --disable-slash-commands --sandbox [--model model] --add-dir <temp dir>
```

- `--print/-p` takes an optional prompt value and would otherwise consume the next flag (`--input-format`), so the prompt is attached with `=` and flags are placed separately.
- `agy`'s stream-json input accepts **text content blocks only** (`{"event":"user","message":{"content":[{"type":"text","text":"…"}]}}`). For screenshots, Freedive writes the image to a `0600` file inside a `0700` temp directory, passes `--add-dir` and tells the model to open it with its read-only `view_file` tool. The temp directory is deleted right after the call.
- Saved custom models are passed with `--model`; empty/placeholder values pass no model flag.
- Structured output arrives in the `result` event as `structured_output` (or as `response` JSON for `--output-format json`). Errors are read from `result.error`.
- **Streaming:** with a screenshot, the plan text arrives earlier in `step_update` events (`step_type: agent_response`, `text_delta`), so the first action can start before `result`. Only text written after a `tool` step has finished counts, so a guess made before agy opened the screenshot never runs. Tested live with agy 1.6.0: the click started 1.2 s before `result` (35.3 s turn). `--json-schema` reaches the model as a `finish` tool whose `actions` items are empty, so the action format comes from Freedive's prompt; a bare task without it made agy read files and search the web for ~2 minutes.
- `--mode plan` is kept for intent even though current builds warn it has no effect while slash-command expansion is disabled.
- **Subscription only:** `sanitizeCliEnv` strips `GEMINI_API_KEY`/`GOOGLE_API_KEY` and other BYOK credentials from every CLI child, so Antigravity cannot silently fall back to API-key billing. Antigravity API-key sign-in is deliberately not supported; for Google API billing use the separate `gemini` BYOK provider. The connection card states this boundary.
- Tested live with agy 1.5.32 (v0.3 smoke: 37.1 s, `["done"]`): it read the synthetic screenshot and returned `say` + a single `done` action.

### Other subscription agents over ACP — `cli-gemini`, `cli-copilot`, `cli-opencode`, `cli-cursor`, `cli-kimi`, `cli-qwen`

`providers/cli/acp-agents.ts` runs each with the same resident ACP client as Antigravity (one process, a fresh session per step in an empty private folder, the next session opened ahead, every `session/request_permission` answered `cancelled`, any other agent request answered "not supported"). Launch lines follow divemakeup's and DeskDive's tables and each vendor's ACP docs: `gemini --experimental-acp [--model M]`, `copilot --acp --disable-builtin-mcps --deny-tool shell --deny-tool write` plus `--model auto --reasoning-effort none` (or `--model M --reasoning-effort low` when a model is saved; otherwise Copilot takes the model and effort from `~/.copilot/settings.json`, which can name a model the plan no longer offers), `opencode acp` with `OPENCODE_CONFIG_CONTENT={"permission":{"*":"deny"}}`, `cursor-agent [--model M] acp`, `kimi acp`, `qwen --acp [--model M]`. The model goes in at launch, since not every agent answers `session/set_model`. The screenshot goes only to an agent whose `initialize` says `promptCapabilities.image: true` (all four installed here do); otherwise the step goes as text with the listed controls. Measured 2026-12-20: OpenCode 2.5.1 answered a step in 0.95–1.6 s; Copilot 1.0.112 and Gemini CLI 0.4.0 started and opened sessions, then needed a model choice or a Google Cloud project for the account. Kimi Code 2.10.1 and Qwen Code 0.30.8 (official npm packages, installed in a scratch folder on 12-20 with an empty home) answered `initialize` in 0.7 s and 1.1 s, both with `promptCapabilities.image: true`, and answered `session/new` with "Authentication required" until signed in; Freedive then says how to sign in to that agent (`kimi login`, a device code; `qwen`, then `/auth` with a Qwen account or an API key; Qwen's ACP offers no sign-in of its own). A signed-in step was not run (no accounts here). Cursor was not installed and has not been run. Copilot with `auto` answered a click request in 10.2 s, then 4.7 s; that account's `session/new` lists `auto` as its only model, so no faster model can be chosen. Gemini CLI: a Workspace / Code Assist Standard account needs `GOOGLE_CLOUD_PROJECT` in `~/.gemini/.env` (Freedive says so when the CLI's log reports it; the log itself is never kept), and Google no longer serves Gemini CLI to personal Code Assist accounts (it points them to Antigravity).

### General CLI notes

- **Env allowlist:** every subscription CLI child process is spawned with an allowlisted environment (`sanitizeCliEnv` in `cli-runner.ts`): only basic user/system paths (`HOME`, `USER`, `LOGNAME`, `SHELL`, `TMPDIR`, locale, `TERM`, `CODEX_HOME`, `CLAUDE_CONFIG_DIR` (a moved sign-in folder, e.g. a second account), `XDG_*`, Windows profile vars, etc.), TLS/proxy allowlist prefixes and a reconstructed trusted PATH. BYOK keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`/`GOOGLE_API_KEY`, `AZURE_OPENAI_API_KEY`, compat keys, arbitrary `*_SECRET`/`*_TOKEN`) never pass through. A subscription therefore cannot silently spend API billing, and an auth failure **never** falls back to a paid API call. The login-shell inheritance boundary is PATH + locale only; CLI children get the separate allowlist.
- Every CLI call runs with a timeout (`90 s` default) and an `AbortSignal` wired to Stop; a stopped turn reports cancellation instead of waiting.
- Temp directories (`freedive-codex-`, `freedive-agy-`) are created with `mkdtemp` (`0700`) and removed in a `finally`.
- Error messages are flattened and secret-masked (`sanitizeCliError` → `maskSecrets`) before reaching logs or the UI; raw CLI output is never printed by `smoke-cli`. `errors.cliError` is a short localized summary; the actionable detail is in the collapsible diagnostics panel.
- `pnpm cli -- smoke-cli --provider <codex|claude|antigravity|all>` runs one synthetic 640×400 screenshot with a read-only prompt and accepts only `say`/`done`/`annotate` actions. It is opt-in and never runs in unit tests or CI.
- **Windows (alpha):** npm-installed CLIs (`codex`, `claude`) are `.cmd` shims, which Node refuses to spawn directly. `cli-runner` resolves the binary on `PATH` using `PATHEXT`; native `.exe` targets are spawned directly, and npm-style `.cmd`/`.bat` shims are parsed to their underlying Node script or native executable so arguments (including Claude's full JSON schema) bypass cmd.exe's 8191-character limit and quote mangling. Unrecognized shims fall back to `cmd.exe /d /s /c` with cross-spawn-compatible escaping. Timeouts and aborts kill the process tree with `taskkill /T /F`. This path is covered by unit tests (including fake `.cmd` shims on Windows CI) but has not been exercised against the real CLIs on a Windows desktop — Windows support is alpha.
- **File modes on Windows:** `0700` temp directories and `0600` temp frames are POSIX permissions; on Windows `chmod` is a no-op and isolation relies on the per-user profile/temp ACL instead. POSIX mode assertions are skipped on Windows in tests.

## Live measurements (v0.3, 2026-12-16, this Mac)

Read-only inspection only; each CLI was sent one synthetic 640×400 screenshot (`src/cli/synthetic.ts`) with `pnpm exec electron . --cli smoke-cli --provider all --json` (exit 0). The prompt asks for a short `say` describing the layout plus a single `done` action; only `say`/`done`/`annotate` actions are accepted. **No BYOK key was used and no billable API call was made.** The smoke runs outside the app process, so it gets no warm Claude spare — the Claude figure is a cold one-shot.

| Provider | Installed version | Status probe | One-shot plan time (v0.3) | Actions |
| --- | --- | --- | ---: | --- |
| `cli-codex` | `codex-cli 0.172.0` (`/usr/local/bin/codex`) | `codex login status` → Logged in using ChatGPT | 10.2 s | `["done"]` |
| `cli-claude` | `2.1.332 (Claude Code)` (`~/.local/bin/claude`) | `claude auth status` → `loggedIn:true`, `claude.ai` | 3.7 s | `["annotate", "done"]` |
| `cli-antigravity` | `1.5.32` (`~/.local/bin/agy`) | `agy login --status` → Google OAuth (email discarded) | 37.1 s | `["done"]` |

GUI PATH reproduction (`env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin /bin/sh -c 'command -v codex; command -v claude; command -v agy'`) finds none of the three, confirming the login-shell inheritance requirement. `agy --print` is the slowest call (cold start); `agy models` takes several seconds and is cached for 24h.

## Adding a provider

1. Add a `ProviderDescriptor` and a `Provider` implementation under `src/shared/provider-descriptors.ts` and `src/main/providers/`. `plan(request)` receives prompt, frame, display info, history and an `AbortSignal`, and returns `{ providerId, model?, actions, say?, latency? }` or throws.
2. Register the descriptor and factory in `providers/registry.ts`, add a `checkProviderStatusV2` branch (using `checkBaseUrl`, `/models` probe, or a CLI resolver/auth probe), and add env key names in `src/shared/env-keys.ts` if it accepts a BYOK key.
3. Add offline tests with fixture responses/fake binaries under `tests/providers/` or `tests/providers-cli/`; extend the studio scenario matrix in `src/renderer/src/bridge/studio.ts` if the UI needs to replay its states.
4. Document its transport, auth, privacy notes and limitations in this file.

## License notices

Portions of the provider/CLI connection layer were adapted from Opensky and Freefall (MIT; see `THIRD_PARTY_NOTICES.md`) and Paseo reference material. `electron-builder.yml` ships `THIRD_PARTY_NOTICES.md` and `LICENSE` in `extraResources`. Freedive never uses the upstream project names or logos as product branding.
