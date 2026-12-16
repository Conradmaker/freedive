# Validation

The Windows contributor run is separate from the original macOS release results below. The project's workstream space holds the v0.2 archive under `promises/freedive/evidence/v02-validation.md`.

## Windows 11 x64

A contributor tested `30d55e11db8f` on Windows 11 build 26300 with a single 1920 × 1080 display at 100% scaling, Node.js 24.15.0, pnpm 8.15.9 and Electron 45.7.0. The app retains version 0.2.0. This local x64 build is unsigned. Windows remains **alpha**.

| Check | Observed result |
| --- | --- |
| Build | Both TypeScript projects passed. Oxlint reported zero warnings and errors. `pnpm package:win` produced an x64 NSIS installer with publishing disabled. |
| Vitest | 769 passed across 62 files with two thread workers and the repository's 30 s timeout. Two settings tests expected missing provider keys. The passing run omitted those environment variables in the test process. |
| Playwright | 14 Studio and 5 Electron cases passed. The unpacked and installed apps each passed the same 5 Electron cases. These tests used simulated input with zero retries. The error-card contrast test also passed five consecutive runs in both themes after disabling the entry fade for alerts. |
| Installation | Per-user installation exited with code 0. All 243 installed payload files matched the unpacked build by SHA-256, including LICENSE and THIRD_PARTY_NOTICES.md. |
| `pnpm smoke:win` | Both copies reported the Windows driver, forced Dry run and 17 passing offline scenarios. The MCP server exited at EOF, accepted a fresh connection, offered four tools and rejected invalid input. |
| `--cli doctor --json` | Eight checks passed, including `windows-sendinput`. The settings-directory check compared mode 666 with POSIX 700. It does not evaluate Windows ACLs. |
| Live self-test | On each copy, all five checks passed with no skips. A test window received a click and exact Latin, Chinese and Korean text. Both runs logged a DXGI timeout on the first frame, then returned a 1280 × 720 JPEG. The app identified its test window as an excluded source. |
| [Codex MCP](codex-mcp.md) | A new Codex app-server thread used the registered server to find all four tools, preview single and multi-step commands and pass the offline self-test. Isolated clients verified preservation of drafts, one-time typing approval and simulated completion. The typed sample was absent from the event file and settings. |

### Windows controls

A separate local harness reviewed proposals in the app, synthesized the user's confirmations and observed a disposable target window in a second test process. The production driver sent real system input only to test windows.

- After F8 selected the target, the test window received two wheel events in opposite directions. The final click required another F8 over the visible marker. It reached the intended point once.
- Esc, the stop control and a click after leaving the pointer stationary over Stop each cancelled a separate three-step sequence during its initial wait. Hovering preserved focus. No later step reached the target.
- Moving the pointer during a long typing action stopped input after a matching prefix. Other tests changed focus, moved the pointer before a repeated scroll, occupied Esc or F8, cancelled at the F8 prompt and switched to Dry run. The app released its shortcuts afterward.
- Pressing Esc during a separate long typing test stopped delivery after four of 959 characters. The text stayed unchanged for the next 450 ms. An unanswered F8 prompt expired after 30 seconds and skipped all three steps. Hovering over the approval countdown did not extend it. The log recorded one expiration.
- In the Traditional Chinese UI, Ctrl+Shift+Enter left the request pending. Pressing Tab to focus Deny, then Enter, recorded one denial. The running, scroll confirmation and click confirmation states all measured 380 × 52 CSS pixels and kept the stop button in the same horizontal position.
- A renderer test supplied simulated progress events across six language settings, three viewport widths and six states. All 108 layouts showed the cancel control without clipping.

### Limits

The live checks do not establish pixel-by-pixel exclusion of a window from full-display capture. A foreground window check cannot identify the intended text field or browser tab. Speech tests used synthetic audio and simulated recognition. This run used no paid model calls, live microphone or third-party input targets.

Physical takeover, the listening shortcut, additional displays, mixed scaling and other Windows versions still need the [manual checklist](manual-test-windows-linux.md).

## v0.2 verification (2026-12-16, macOS arm64, offline — no billable calls)

| Gate | Result |
| --- | --- |
| `pnpm verify` (typecheck + lint + vitest + build) | **43 files / 386 passed + 1 skipped (387)** (1 Windows-only test skipped on macOS), re-run locally for the v0.2.0 release commit. |
| `pnpm cli -- self-test` | **17/17** (v0.1's 14 + decision fail-closed, early-start discard, TTS barge-in) |
| `pnpm e2e` | **11/11** (studio 8 + Electron 3), including an axe-core accessibility smoke over 12 primary screens with a serious/critical = 0 gate (see below) |
| i18n parity | **617 keys × 5 locales**, 0 missing, 0 placeholder mismatches (`tests/i18n/validation-parity.test.tsx` + independent script) |
| Benchmarks (`pnpm cli -- bench`, 2026-12-16) | No core regression vs v0.1.0 (see §5v2). Synthetic in-process only. |

Test-count lineage (reconciled for release): the TASK-9 validation baseline was **376 passed** (327 carried over + 49 new at that point, whose named groups — decision fail-closed 7, cloud-TTS gating 3, playback stop 4, approval keyboard a11y 5, reduced motion 7, i18n parity/Intl 17 — sum to 43, with the remaining 6 in extensions to existing files). TASK-17/18 regression and overlay tests then brought the total to the current **386 passed + 1 skipped (43 files)**, re-confirmed by the local `pnpm verify` re-run for this release. E2E specs were updated to the v0.2 UI (selector/flow refresh) in `79726b6`, and the Electron suite now also covers the TASK-18 overlay behavior (idle-hidden/click-through/work-area positioning) plus TASK-19's narrow-window header regression.

**Accessibility (axe):** serious/critical = **0** across the 12 probed screens (session light/dark, approval, done, providers list/detail, settings general/voice, doctor, onboarding step 1, error card, HUD, quick panel) — the gate passes with no rule waivers. All serious findings were fixed for real (light muted `.45`→`.60`; status text `#1e8a4f/#b25e00/#0070d6`→`#146b3a/#8f4a00/#005bb0`; HUD/quick-panel contrast; azure allow button on white `#0190fe`→`#0068bd`; accessible-name fixes on ApprovalCard/Stepper). Residual **moderate** findings remain recorded here rather than hidden: heading-order (1 each on settings-general, settings-voice, doctor, done, error), and landmark/heading-one/region on the standalone quick-panel and HUD windows plus onboarding (window-region artifacts) — outside the serious/critical gate; TASK-19 did not change heading structure, so these are unchanged from the pre-refinement baseline.

**v0.2 fixes reflected above:** (1) narrow-window header — at ≤1120px (the 981–1100px band where the main column is ~500px) the session header now wraps inside the main column instead of covering the Inspector tab; at ≤980px run-meta hides (verified at 960/1000/1120px in studio; the tab is hit-testable again). (2) Provider health `unknown` now renders as **“Not checked yet”** (`layerUnknown`) in both the Providers detail panel and the readiness bar — never as “Not set up”.

**CI:** all 5 jobs (macOS, Ubuntu, Windows alpha, Studio E2E, Electron E2E) passed on the v0.2.0 release commit `97ac823` ([run 49621626984](https://github.com/Conradmaker/freedive/actions/runs/49621626984)); the final docs commit is re-verified before tagging (§9).

**Not exercised in v0.2** (stated plainly): real Whisper model download, live microphone transcription, real TTS audio playback, a live OpenAI Realtime socket, any billable API/CLI call, macOS TCC permission prompts and real desktop injection in CI, Windows/Linux on real hardware, live affectUI.com capture (blocked in this environment; earlier public previews used as references), and pressing the `⌃Space` global hotkey end-to-end in E2E (the quick panel itself is covered by studio captures/E2E). See §10 (<a href="#10v2">v0.2 unverified</a>).

### 5v2. v0.2 benchmarks (2026-12-16)

`pnpm cli -- bench` (darwin/arm64, synthetic, no network), p50:

| Metric | v0.2 p50 | v0.1.0 p50 (historical) |
| --- | ---: | ---: |
| `frame.resize-1440p-to-1280-jpeg72` | 6.080 ms | 6.703 ms |
| `frame.hash-1280x800-rgba` | 1.639 ms | 1.692 ms |
| `frame.gate-consider` | < 0.01 ms | < 0.01 ms |
| `plan.validate-6-actions` | 0.002 ms | 0.003 ms |
| `policy.evaluate-risky-type` | 0.001 ms | 0.001 ms |
| `local-command.parse` | < 0.01 ms | < 0.01 ms |
| `settings.normalize` | 0.005 ms | 0.003 ms |
| `budget.evaluate` | < 0.01 ms | < 0.01 ms |
| `egress.record-and-summary` | 0.001 ms | 0.001 ms |
| `vad.1s-audio-16k` | 0.128 ms | 0.133 ms |
| `eventlog.append-and-read` | 0.064 ms | 0.065 ms |
| `orchestrator.local-scroll-dispatch` | 0.014 ms | 0.009 ms |
| `orchestrator.demo-turn-dry-run` | 0.028 ms | 0.021 ms |

The added decision/three-layer/migration layers introduce no core regression. There is no dedicated harness metric for thumbnail byte size or renderer frame time (structural/test coverage substitutes).

<a id="10v2"></a>
### 10v2. v0.2: what remains unverified

This list describes the original release, before the [Windows contributor run](#windows-11-x64).

- Real Whisper download/live mic, real platform TTS pronunciation, cloud TTS live billing, OpenAI Realtime live socket — mock/fake/fixtures only.
- `⌃Space` global hotkey press, permission dialogs, “open system settings” — not drivable in Electron E2E under TCC; unit/studio coverage substitutes.
- axe smoke: serious/critical gate passes (0); residual moderate heading-order/region findings are recorded above and remain a tracked follow-up, not waived silently.
- Windows (alpha) / Linux (beta) real hardware; CI 5-job green is a release gate (see TASK-14), not claimed here.
- Translation quality (nuance/naturalness) — only keys/placeholders/rendering are machine-verified.
- Live affectUI.com comparison capture (environment-blocked; archived public previews used).

---

## 1. Static checks (historical — v0.1.0)

| Check | Command | Result (2026-12-15, macOS 26.3.1 arm64, Node 24.14.0) |
| --- | --- | --- |
| TypeScript, main + preload + shared + CLI + tests + e2e | `pnpm typecheck` | Pass, 0 errors |
| TypeScript, renderer + UI tests | `pnpm typecheck` | Pass, 0 errors |
| Lint | `pnpm lint` | Pass, 0 warnings, 0 errors (106 files) |
| Production build | `pnpm build` | Pass (main, preload, renderer bundles) |

## 2. Unit and integration tests (`pnpm test`) — historical v0.1.0 (201 tests; current v0.2 total is 386 passed + 1 skipped, see top)

**201 tests in 21 files, all passing** (Vitest; node environment plus jsdom for the two UI files).

| File | Focus |
| --- | --- |
| `tests/core/orchestrator.test.ts` (17) | Full turns, approvals and scopes, destructive pinning, countdown expiry, secure field blocking, app/domain scope changes, stop cancelling in-flight actions and releasing keys, speech aborted immediately on stop (barge-in), late responses, takeover pausing, local commands, budgets, latency clocks (feedback clock excludes approval wait), egress, demo and recovery paths. |
| `tests/core/policy.test.ts` (12), `risk` coverage | Risk classification, approval modes, always-ask signatures, provenance rules, prompt-injection guard. |
| `tests/core/action-validation.test.ts` (12) | Schema validation of provider plans, coordinate bounds, unknown keys, action limits, `say` extraction. |
| `tests/core/coordinates.test.ts` (6) | `[0,1000]` ↔ display pixels with 1×/2× scale factors, clamping, negative-origin multi-display layouts. |
| `tests/core/settings.test.ts` (16) | Schema defaults, per-field fallback warnings, contradictory listen settings, update application. |
| `tests/contracts.test.ts` (3) | Shared schema/contracts consistency. |
| `tests/providers/turn.test.ts` (17) | OpenAI/Anthropic/Gemini/compatible request building and response mapping with fixtures (no network). |
| `tests/providers/realtime.test.ts` (7) | Realtime event mapping, audio/transcript forwarding, turn adapter. |
| `tests/providers/cli.test.ts` (26) | Codex/Claude/Antigravity argv construction, stdin payloads, JSONL parsing, 0600 temp files and cleanup, strict-schema transform and null stripping, clean error surfacing, timeout/abort/missing-binary behavior, Windows `.cmd` shim parsing to Node script/native target and cmd.exe fallback escaping — all with fake CLI scripts (`.cmd` shims on Windows), no real CLIs. |
| `tests/platform/vad.test.ts` (8) | Sample-count VAD, hangover, 22.05 kHz handling, no drift, finished utterance kept for `takeUtterance` after speech-end. |
| `tests/platform/audio-controller.test.ts` (5) | Push-to-talk gating (audio dropped before VAD/STT when not held), VAD speech-end → local STT transcript delivery, utterance flush on hold release, opt-in auto-listen, malformed chunk rejection. |
| `tests/platform/unicode-typing.test.ts` (5) | Layout-independent Unicode typing chunking: bounded chunks, ISO/Option punctuation and Korean intact, surrogate pairs never split, newlines/CRLF become Return chunks. |
| `tests/platform/frames-store.test.ts` (12) | Frame hashing/gating/target sizing and frame store behavior. |
| `tests/platform/monitor.test.ts` (5) | Pointer/key polling, dedupe, reset on stop, driver failure tolerance. |
| `tests/app/controller.test.ts` (7) | Headless `AppController`: state, bridge commands, settings persistence (0600/0700), demo session, approval routing to overlay, stop, audio listening toggles. |
| `tests/cli/args.test.ts` (9), `bench.test.ts` (6), `synthetic.test.ts` (4), `smoke-cli.test.ts` (4) | CLI argument parsing, benchmark math/reporting, synthetic PNG validity, smoke target resolution without launching CLIs. |
| `tests/ui/reducer.test.ts` (11), `components.test.tsx` (9) | Pure event reducer (phases, transcripts, action upsert, annotations, approvals, latency history cap, budgets, egress, summaries, provenance) and React components (`ApprovalCard` decisions/scopes/destructive pinning/compact variant, `Timeline`, `Segmented`, `Switch`, `Badge`, `Kbd`). |

## 3. Offline end-to-end self-test (`pnpm cli -- self-test`) — historical v0.1.0 (14/14; v0.2 is 17/17, see top)

**14/14 scenarios passed** against the real `Orchestrator` with fake drivers/providers:

`demo-turn-dry-run`, `approval-session-scope`, `destructive-pinned-once`, `secure-field-block`, `scope-change-provenance`, `new-domain-typing-asks`, `stop-cancels-inflight-and-epoch`, `late-response-discarded`, `user-takeover-pauses`, `local-command-fast-path`, `budget-warn-and-exceeded`, `egress-ledger-content-free`, `event-log-redaction-and-recovery`, `vad-sample-count-hangover`.

## 4. Browser and Electron E2E (`pnpm e2e`) — historical v0.1.0 (7/7; v0.2 is 11/11 — studio 8 + Electron 3 — with the axe serious/critical gate, see top)

**7/7 Playwright tests passed** (Chromium 1259, 1 worker, 23–43 s across local runs):

- `studio` project (6 tests, `http://127.0.0.1:4173/studio.html` via the studio bridge):
  1. Hero → approval → done flow in light theme 1440×900 with zero console or page errors.
  2. Dark theme at 1120×760, deny flow.
  3. Providers screen: 9 cards, Claude selection + Check, write-only API key save/remove.
  4. Settings toggles and theme; doctor check list.
  5. Onboarding checklist → completes into session.
  6. Overlay HUD: annotations and approval card Allow once.
- `electron` project (1 test, real Electron build with `FREEDIVE_E2E=1` and a temp `FREEDIVE_HOME`):
  onboarding → "Send the email" demo turn with two approvals → 3 done action cards + summary → destructive "Delete the selected text" with no session/always buttons → `#overlay` HUD approval screenshot → composer "Send the email" then Stop → summary `Stopped (user)`. Zero page errors. Screenshots in `docs/screenshots/electron/`.

Screenshots generated by the studio suite live in `docs/screenshots/`.

## 5. Benchmarks (`pnpm cli -- bench`) — historical v0.1.0 (see §5v2 for v0.2)

Measured on 2026-12-15, macOS 26.3.1 arm64, Node 24.14, 30 iterations (20 for frame encode, 10 for orchestrator demo turn), synthetic in-process data, no network:

| Metric | p50 | p95 | Max |
| --- | ---: | ---: | ---: |
| `frame.resize-1440p-to-1280-jpeg72` | 6.703 ms | 9.075 ms | 9.349 ms |
| `frame.hash-1280x800-rgba` | 1.692 ms | 1.865 ms | 2.178 ms |
| `frame.gate-consider` | < 0.01 ms | 0.001 ms | 0.004 ms |
| `plan.validate-6-actions` | 0.003 ms | 0.009 ms | 0.013 ms |
| `policy.evaluate-risky-type` | 0.001 ms | 0.005 ms | 0.016 ms |
| `local-command.parse` | < 0.01 ms | 0.002 ms | 0.005 ms |
| `settings.normalize` | 0.003 ms | 0.012 ms | 0.031 ms |
| `budget.evaluate` | < 0.01 ms | 0.004 ms | 0.006 ms |
| `egress.record-and-summary` | 0.001 ms | 0.005 ms | 0.015 ms |
| `vad.1s-audio-16k` | 0.133 ms | 0.164 ms | 0.167 ms |
| `eventlog.append-and-read` | 0.065 ms | 0.13 ms | 0.17 ms |
| `orchestrator.local-scroll-dispatch` | 0.009 ms | 0.045 ms | 0.299 ms |
| `orchestrator.demo-turn-dry-run` | 0.021 ms | 0.032 ms | 0.034 ms |

**Scope of these numbers:** they cover local engine overhead only (frame encode/hash, validation, policy, pacing, VAD, logging). They exclude provider inference, network transport, OS screen capture and real input injection, which vary by model, network and machine. Results are from a single Apple Silicon machine; Windows and Linux are not benchmarked here.

## 6. Live CLI smoke (`pnpm cli -- smoke-cli`) — historical v0.1.0 (still the latest live CLI evidence; no billable calls in v0.2)

One synthetic 640×400 UI screenshot (generated in-process by `src/cli/synthetic.ts`, no user data) with a read-only prompt asking for `say` + a single `done` action. Only `say`/`done`/`annotate` actions are accepted; raw CLI output is not printed.

| CLI | Version | Result | Duration | Observed |
| --- | --- | --- | ---: | --- |
| Codex | 0.172.0 | **Pass** | 9.0 s | `say` described the synthetic layout (dark header, left sidebar, content panel, buttons); actions `["done"]`. |
| Claude Code | 2.1.332 | **Pass** (after quota reset) | 9.2 s | `say` described the synthetic layout (dark title bar, sidebar of six items with the second highlighted, main area); actions `["done"]`. An earlier attempt during the account's 5-hour limit failed cleanly with `Claude CLI failed (exit 1): You've hit your 5-hour limit · resets 6:40pm (Asia/Seoul)`; the retry after reset passed. |
| Antigravity | 1.5.31 | **Pass** | 54.8 s | Read the temp screenshot via `view_file`; `say` described top bar with traffic-light dots and two-column panel; actions `["done"]`. |

The live runs surfaced and fixed real CLI incompatibilities that fake-binary unit tests could not: Codex's variadic `-i/--image` swallowing the positional prompt and its strict JSON-schema dialect; Claude's `--verbose` requirement for stream-json output and `--bare` breaking keychain sign-in; Antigravity's `-p` prompt-attachment rule and stream-json input format (text-only blocks, `event: "user"`, `--add-dir` + `view_file` for screenshots). Each fix has an offline regression test.

## 7. macOS runtime — historical v0.1.0 observations (v0.2 statements are at the top and §10v2)

- **`pnpm dev` / built Electron app**: launches, loads the renderer, registers IPC, exposes `window.freedive` (verified by the Electron E2E and screenshots).
- **`pnpm cli -- doctor`** on this machine: input driver OK (`macos-cgevent`, Koffi loaded), settings dir `0700` OK, safeStorage OK, TTS (`/usr/bin/say`) OK, STT info OK, demo/CLI providers ready, API providers not configured; **screen capture error "Failed to get sources"** and permissions `screen: denied`, `accessibility: denied`, `microphone: not-determined` because TCC permissions were not granted to the development Electron binary.
- **`pnpm cli -- self-test --live`**: `input-driver-available` executed and passed; `screen-capture-live`, `real-click-into-owned-window`, `real-unicode-type-into-owned-window` were **skipped** with explicit System Settings hints. No TCC permissions were modified by the test run or by Freedive.
- Therefore real click and real Unicode typing into a Freedive-owned window, real screen capture frames, and real native input injection were **not executed** in this environment. The engine paths were exercised with the dry-run driver, the fake drivers in unit/offline tests, and the CLI providers' real model calls; the native macOS CGEvent code loaded but its click/type calls were not exercised live.

**To complete live verification on macOS:** grant Screen Recording and Accessibility to the Electron binary (or packaged Freedive.app) in System Settings → Privacy & Security, then run `pnpm cli -- self-test --live` (or `Freedive --cli self-test --live`). The app remains in dry-run until you switch the header toggle to Drive.

## 8. Packaging (v0.2.0, 2026-12-16; v0.1.0 packaging was 611 MB / `freedive 0.1.0` / 14-14 — historical)

`pnpm package:mac` (electron-builder 26.18, `mac.target: dir`, arm64, unsigned, `identity: null`) rebuilt with the v0.2 code: `dist/mac-arm64/Freedive.app` (633 MB, mostly Electron/transformers/onnxruntime). Verified:

- Packaged CLI: `Freedive.app/Contents/MacOS/Freedive --cli version` → `freedive 0.2.0`; `--cli self-test --json` → `ok: true`, 17/17 scenarios.
- Resources present (`app.asar`, `app.asar.unpacked`, icons/tray assets) in `Contents/Resources/`.
- GUI launch of the packaged app was not separately Playwright-verified for v0.2.0 (the v0.1.0 packaged-launch check is historical); the packaged CLI path above exercises the same `app.asar` bundle. State this honestly rather than claiming a launch check that was not run.

Code signing and notarization are skipped (`identity: null`); builds remain ad-hoc unsigned, not a signed DMG.

## 9. CI matrix (v0.2.0 release gate; v0.1.0 final run kept below as historical)

`.github/workflows/ci.yml` runs on `macos-latest`, `windows-latest` (alpha) and `ubuntu-latest` with Node 24: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. Two extra jobs run E2E suites: Studio E2E in headless Chromium on Ubuntu (`pnpm e2e:studio`) and Electron E2E on macOS (`pnpm e2e:electron`).

**Windows support is alpha.** The Windows CI job runs the build, static checks and unit and integration tests. The original v0.2.0 release did not include a live Windows desktop run. See the later [Windows 11 x64 contributor run](#windows-11-x64) for separate coverage of input, capture and the overlay.

**v0.2.0 release CI:** all 5 jobs green on the release commit `97ac823` ([run 49621626984](https://github.com/Conradmaker/freedive/actions/runs/49621626984)); if a follow-up docs commit lands, it is re-verified 5/5 before tagging. **Final v0.1.0 CI run (historical): all 5 jobs passed** on commit `36eb52b` ([run 49521951862](https://github.com/Conradmaker/freedive/actions/runs/49521951862)).

Getting there exposed four real cross-platform issues, all fixed in the repository:

1. The `macos-14` runner label was rejected by GitHub Actions for this repository ("configuration 'macos-14-arm64-us-default' is not supported"), cancelling both macOS jobs; they now use `macos-latest`.
2. On Windows, npm-installed CLIs are `.cmd` shims. The first implementation ran them through `cmd.exe`, which broke on quoting and on Claude's ~5.3 KB JSON schema (`The command line is too long`). `cli-runner` now parses npm-style shims to their underlying Node script or native executable and spawns that directly, keeping `cmd.exe` only as an escaped fallback; tests run with fake `.cmd` shims on Windows.
3. POSIX mode-bit assertions (`0700`/`0600`) are skipped on Windows, where `chmod` is a no-op, and the studio E2E now accepts the platform-specific approval shortcut label (`⌘↵` or `Ctrl+Enter`).
4. On the slower Windows runner, one controller test raced its default 1 s `vi.waitFor` timeout against the demo turn's pacing; the waits now allow 5 s with no change to behavior.

CI proves compilation and unit/integration test coverage on all three OSes, **not** live desktop input or capture on Windows/Linux. Per-OS job links, timings and the earlier failed runs are recorded in the delivery evidence (`promises/freedive/evidence/ci-matrix.md`).

## 10. What remains unverified — historical v0.1.0 (see §10v2 for v0.2)

- Real Windows (**alpha**) and Linux (beta) desktop runs (input drivers, capture, permissions) — implementation and unit tests only; see [manual-test-windows-linux.md](manual-test-windows-linux.md).
- Real macOS Accessibility-gated input injection and screen capture through TCC (skipped above).
- Real API-key provider calls (OpenAI, Anthropic, Gemini, Realtime, OpenAI-compatible): request/response mapping is covered by offline fixture tests; no billable API calls were made.
- Real microphone capture, local Whisper transcription, and text-to-speech playback: covered by unit tests and code paths, not by a live audio session.
- Performance on Windows/Linux and real capture/model latencies.
