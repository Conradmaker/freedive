# Providers

Every provider returns an `ActionPlan`: `{ say?: string, actions: Action[] }` validated against the shared JSON schema in `src/shared/action-schema.ts`. The orchestrator never trusts provider output: plans are schema-validated, coordinates clamped, and every action goes through the safety policy (and, in v0.2, the decision layer behind it).

| Provider id | Kind | Transport | Auth | Default model |
| --- | --- | --- | --- | --- |
| `demo` | turn | in-process | none | — |
| `openai` | turn | HTTPS | `OPENAI_API_KEY` or saved key | `gpt-5-mini` |
| `anthropic` | turn | HTTPS | `ANTHROPIC_API_KEY` or saved key | `claude-sonnet-4-5` |
| `gemini` | turn | HTTPS | `GEMINI_API_KEY` / `GOOGLE_API_KEY` or saved key | `gemini-2.5-flash` |
| `openai-compatible` | turn | HTTPS | optional key (`FREEDIVE_COMPAT_API_KEY`) | `local-model` |
| `openai-realtime` | realtime | WebSocket | `OPENAI_API_KEY` or saved key | `gpt-realtime-2.1-mini` (premium `gpt-realtime-2.1`; transcription `gpt-realtime-whisper`) |
| `cli-codex` | cli | subprocess | existing `codex` sign-in | `codex-cli` |
| `cli-claude` | cli | subprocess | existing `claude` sign-in | `claude-cli` |
| `cli-antigravity` | cli | subprocess | existing `agy` sign-in | `antigravity-cli` |

Model, base URL and CLI path are per-provider settings (v0.2: `providers[id] = { model?, baseUrl?, cliPath? }`, migrated from the v0.1 single fields); API keys are write-only from the UI.

## Provider status (three layers, v0.2)

Status is split into **configured** (a key/path/model was entered) / **connected** (the binary or endpoint responds) / **authenticated** (sign-in or key actually verified). A provider with a key merely present is never shown as “Ready”: BYOK with no key reports `not-configured`, a 401 reports `unauthenticated`, and network failure reports `unreachable`; CLI sign-in probes fail closed. A provider that has simply never been checked (`health === 'unknown'`) renders as **“Not checked yet”** in the detail panel and readiness bar — not as “Not set up”. **Check** and **Check all** (parallel, timestamped) never make billable model requests. The Providers screen groups cards (Demo / API keys / Realtime / Subscription CLIs) with a detail panel: write-only key save result, env-fallback indicator, CLI path browse with resolved path/version/sign-in state, and custom model entry (the v0.1 hardcoded CLI model lists are gone).

## API key providers (BYOK)

- **OpenAI (`openai`)** — Responses API with a strict structured JSON schema; screen frames are sent as `input_image` data URLs.
- **Anthropic (`anthropic`)** — Messages API with the plan schema as a tool/structured response; frames as base64 image blocks.
- **Gemini (`gemini`)** — `generateContent` with JSON response mode and inline image data.
- **OpenAI-compatible (`openai-compatible`)** — `/chat/completions` on any base URL (OpenRouter, Ollama, vLLM, LM Studio). Requires a base URL (setting or `FREEDIVE_COMPAT_BASE_URL`). API key optional for local servers.
- **OpenAI Realtime (`openai-realtime`)** — v0.2 resident WebSocket session (`resident-session.ts`) that streams microphone PCM16 audio and screen frames continuously: server VAD, barge-in, frame sending, and tool calls routed through the same plan validation → SafetyPolicy → approval pipeline, with epoch discard on stop/supersede and full egress accounting. Speech audio maps back to the renderer (`realtime.audio` bridge event) for local PCM playback; transcripts are forwarded. Defaults moved off the end-of-life `gpt-realtime`/`whisper-1` to `gpt-realtime-2.1-mini` (premium `gpt-realtime-2.1`) and `gpt-realtime-whisper`. Verified with fixture/socket-free tests only — no live socket or billable call has been run (see [validation.md](validation.md)).

Keys are stored encrypted through Electron `safeStorage` (macOS Keychain, Windows DPAPI, Linux libsecret). If safeStorage is unavailable, the key is not saved and a warning is returned (the UI shows the actual save result instead of pretending success). Environment variables are checked as a fallback and shown as such in the detail panel. Provider status checks never make billable model requests and use the three layers above — a present key alone does not authenticate.

## Subscription CLI providers

These run the official CLIs installed and logged in by the user, unmodified. Freedive never reads their credential files and never calls undocumented endpoints. Each bridge writes its JSON-schema request and prompt through stdin/temp files and parses only the final structured output.

### Codex CLI — `cli-codex`

```
codex exec --json --output-schema <schema.json> --skip-git-repo-check \
  --sandbox read-only --ephemeral --ignore-user-config [-m model] [-i <screen>]
```

- Prompt is sent on **stdin** because `-i/--image <FILE>...` is variadic and would swallow a trailing positional prompt.
- The shared schema is converted to the OpenAI strict `response_format` dialect (`toCodexStrictSchema`): `oneOf` → `anyOf`, typed `const` nodes, every property required with optional fields made nullable, `additionalProperties: false`. Null values are stripped before validation (`stripNullValues`).
- Safety: read-only sandbox, ephemeral session, user config ignored, runs in a fresh private temp cwd.
- Privacy: the screenshot (if any) is written to a `0600` file inside a `0700` temp directory removed immediately after the call. This is the only disk-frame exception, and it is required because Codex accepts images by path.
- Tested live with codex-cli 0.172.0.

### Claude Code CLI — `cli-claude`

```
claude -p --verbose --setting-sources '' --no-session-persistence --disable-slash-commands \
  --input-format stream-json --output-format stream-json \
  --json-schema <schema> --tools '' [--model model]
```

- Input is one JSONL user message on stdin with image blocks inline (base64) plus text; `--tools ''` disables all tools, leaving only structured output.
- **Why not `--bare`:** `--bare` skips keychain reads, which breaks subscription sign-in ("Not logged in"). `--setting-sources ''` loads no user/project/local settings (so hooks and plugins are not picked up), and `--no-session-persistence` keeps sessions off disk.
- `--verbose` is required by the CLI whenever `--output-format stream-json` is used in print mode.
- On failure, the bridge parses the `result` event and surfaces its short message (rate limit, auth) instead of dumping the raw JSONL stream.
- Tested live with Claude Code 2.1.332 (9.2 s, `say` + one `done` action). During an earlier attempt the account's 5-hour limit produced `Claude CLI failed (exit 1): You've hit your 5-hour limit · resets 6:40pm (Asia/Seoul)` from the short result error instead of a raw stream dump; the retry after reset passed.

### Antigravity CLI — `cli-antigravity`

Text turn without a frame:

```
agy --print=<prompt> --output-format json --json-schema <schema> \
  --mode plan --disable-slash-commands --sandbox
```

With a frame:

```
agy --input-format stream-json --output-format stream-json --print= --json-schema <schema> \
  --mode plan --disable-slash-commands --sandbox --add-dir <temp dir>
```

- `--print/-p` takes an optional prompt value and would otherwise consume the next flag (`--input-format`), so the prompt is attached with `=` and flags are placed separately.
- `agy`'s stream-json input accepts **text content blocks only** (`{"event":"user","message":{"content":[{"type":"text","text":"…"}]}}`). For screenshots, Freedive writes the image to a `0600` file inside a `0700` temp directory, passes `--add-dir` and tells the model to open it with its read-only `view_file` tool. The temp directory is deleted right after the call.
- Structured output arrives in the `result` event as `structured_output` (or as `response` JSON for `--output-format json`). Errors are read from `result.error`.
- `--mode plan` is kept for intent even though current builds warn it has no effect while slash-command expansion is disabled.
- Tested live with agy 1.5.31: it read the synthetic screenshot and returned `say` + a single `done` action.

### General CLI notes

- **Env sanitization (v0.2):** every subscription CLI child process is spawned with BYOK keys stripped from its environment (`sanitizeCliEnv` in `cli-runner.ts` removes `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`/`GOOGLE_API_KEY`, `AZURE_OPENAI_API_KEY`, compat keys, etc.). A subscription therefore can never silently spend API billing, and an auth failure **never** falls back to a paid API call.
- Every CLI call runs with a timeout (`90 s` default) and an `AbortSignal` wired to Stop; a stopped turn reports cancellation instead of waiting.
- Temp directories (`freedive-codex-`, `freedive-agy-`) are created with `mkdtemp` (`0700`) and removed in a `finally`.
- Error messages are flattened and secret-masked (`sanitizeCliError`) before reaching logs or the UI; raw CLI output is never printed by `smoke-cli`.
- `pnpm cli -- smoke-cli --provider <codex|claude|antigravity|all>` runs one synthetic 640×400 screenshot with a read-only prompt and accepts only `say`/`done`/`annotate` actions. It is opt-in and never runs in unit tests or CI.
- **Windows (alpha):** npm-installed CLIs (`codex`, `claude`) are `.cmd` shims, which Node refuses to spawn directly. `cli-runner` resolves the binary on `PATH` using `PATHEXT`; native `.exe` targets are spawned directly, and npm-style `.cmd`/`.bat` shims are parsed to their underlying Node script or native executable so arguments (including Claude's full JSON schema) bypass cmd.exe's 8191-character limit and quote mangling. Unrecognized shims fall back to `cmd.exe /d /s /c` with cross-spawn-compatible escaping. Timeouts and aborts kill the process tree with `taskkill /T /F`. This path is covered by unit tests (including fake `.cmd` shims on Windows CI) but has not been exercised against the real CLIs on a Windows desktop — Windows support is alpha.
- **File modes on Windows:** `0700` temp directories and `0600` temp frames are POSIX permissions; on Windows `chmod` is a no-op and isolation relies on the per-user profile/temp ACL instead. POSIX mode assertions are skipped on Windows in tests.

## Adding a provider

1. Add a `ProviderDescriptor` and a `Provider` implementation under `src/main/providers/`. `plan(request)` receives prompt, frame, display info, history and an `AbortSignal`, and returns `{ providerId, model?, actions, say?, latency? }` or throws.
2. Register the descriptor and factory in `providers/registry.ts`, and add a `checkProviderStatus` branch if the provider needs a non-standard check.
3. Add offline tests with fixture responses/fake binaries under `tests/providers/`.
4. Document its transport, auth, privacy notes and limitations in this file.
