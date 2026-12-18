# Validation

This document states what was verified, how, and what was not. **v0.3.0 results are current; v0.2.0 and v0.1.0 results are kept below and marked historical.** Evidence is archived in the project's workstream space under `promises/freedive/evidence/` (v0.3: `v03-validation.md`); the summary below is self-contained.

## v0.3.0 verification (2026-12-16, macOS arm64, offline except one read-only CLI smoke)

| Gate | Result |
| --- | --- |
| `pnpm verify` (typecheck + lint + vitest + build) | **72 files / 681 passed + 2 skipped (683)** (typecheck pass, oxlint 0 warnings / 0 errors across 246 files, production build 623 modules in ~219 ms). The 2 skips are platform-specific (1 Windows-only env case, 1 non-Windows POSIX mode-bit case). |
| `pnpm exec electron . --cli self-test --json` | **17/17**, `ok: true`, pure single JSON document on `stdout` (`login-shell-env` logs to `stderr`) |
| `pnpm exec electron . --cli mcp` | JSON-RPC 2.0 MCP `stdio` server (`initialize`, `tools/list`, `tools/call`) live-verified with 4 safe/policy-audit tools. |
| `pnpm e2e` (Playwright, 1 worker) | **18/18** = studio **14** + Electron **4**, zero console/page errors, axe serious/critical = **0** across all screens. |
| Desktop responsive QA sweep | **7 viewports** (`960`, `1024`, `1120`, `1240`, `1440`, `1680`, `1920` px) × Light/Dark × EN/KO: 0 console errors, 0 horizontal overflow, 0 clipped controls. |
| axe accessibility smoke | serious/critical = **0** across the 12 primary screens (`expectNoSeriousAxesViolations`, no rule waivers). |
| A1–A12 + FirstSuccess-231 | all pass in studio and real Electron; see the tables below. |
| Live CLI smoke (read-only) | Codex, Claude and Antigravity all OK; no BYOK key, no billable API call. |
| `pnpm package:mac` | `dist/mac-arm64/Freedive.app` **637 MB**, unsigned (`identity: null`); packaged CLI `freedive 0.3.0`, self-test **17/17**; packaged GUI launch verified. |
| CI (5 jobs: macOS, Ubuntu, Windows alpha, Studio E2E, Electron E2E) | all 5 jobs green on release commit `33faa11` ([run 49766871371](https://github.com/Conradmaker/freedive/actions/runs/49766871371)); the docs commit is re-verified before tagging and recorded in shared evidence. |

### A1–A12 acceptance checks (v0.3)

Defined in the TASK-22 audit `tasks/TASK-22/session-first-run-audit.md` §6.7. Studio checks ran against a temporary Vite studio server (`pnpm exec vite --config vite.studio.config.ts --port 4192`) in Chromium at 1440×900 Korean unless a case states otherwise; Electron checks ran the built app with `FREEDIVE_E2E=1`, `FREEDIVE_E2E_OVERLAY=1`, a temporary `FREEDIVE_HOME` and `LANG=LC_ALL=ko_KR.UTF-8` at 1240×820. A9's original four-step wording maps onto the rebuilt two-step flow (Mode → Review); the intent (Drive selection, blocked warning, preflight, Esc back to Dry run) was verified on the new steps.

| # | Result | Measured evidence (final run) |
| --- | --- | --- |
| A1 | Pass | Studio fresh load: onboarding step 1 visible in **403 ms** — "2단계 중 1단계 · 모드", title "실제로 감사할 수 있는 컴퓨터 사용 코파일럿." Electron with a fresh home: onboarding visible **2109 ms** after launch. |
| A2 | Pass | Studio: Skip → Start in Dry run = **2 clicks**; Step 2 label "드라이런으로 시작", Dry run radio checked; onboarding → hero **944 ms** (hero 1347 ms from load). Electron: onboarding → hero **462 ms**, 2 clicks, composer focused on hero, Dry run radio checked. |
| A3 | Pass | Studio: first suggestion "아래로 스크롤 \| 안전한 데모 · 승인 없음" → Done in **837 ms**, 0 approvals, badge "완료", DoneCard "완료 — 검증됨 … 화면 변화 확인됨", 0 Stop buttons, composer visible and focused; second turn ("아래로 스크롤") added a second summary and user turn. Electron: suggestion → Done **343 ms**, 0 approvals, badge "완료", DoneCard includes "프레임 1개 캡처됨", composer focused, second turn OK, New session composer focused. |
| A4 | Pass | Studio 1440×900 ko, "이메일 보내기": 2 Korean approval cards — "입력하면 포커스된 필드의 내용이 바뀝니다" (preview "33자 입력: …") and "메시지 전송은 위험한 작업입니다" (preview "키 조합 cmd+enter (↵) \| 작성한 답장을 전송합니다"); composer bottom **821 ≤ 900**, `elementFromPoint` resolves to `composer-input`; a second task completes. |
| A5 | Pass | Electron 1240×820 ko, "이메일 보내기": approval reasons Korean — "입력하면 내용이 전송·저장·제출될 수 있습니다" (preview "33자 입력: “Thanks, I will take a look today.”") and "Enter를 누르면 전송하거나 대화상자를 확인할 수 있습니다" (preview "키 조합 cmd+enter (cmd enter)"); after two more scroll turns and opening the Activity tab, composer input bottom **741 ≤ 820**, hit test returns `TEXTAREA#composer-input`, header title "세션" fully visible (25/25 px), 0 Stop buttons, Inspector docked at x 924–1240 (316 px) with `.inspector-body` scrolling internally (722/677), document scrollHeight 820, zero page errors. |
| A6 | Pass | Electron HUD against the real display: display bounds {0,0,1800,1169}, workArea {0,39,1800,1130}, overlay window bounds {0,39,1800,1169}; bounds inset 39 px and CSS vars `--hud-workarea-bottom` / `--hud-bottom-overflow` both 39 px. Capsule, orb, approval slot, card and all 4 buttons are inside display bounds; capsule overflow 0 px; slot inside workArea; capsule bottom 22 px above the work-area bottom; slot scroll 270/270 after settle. |
| A7 | Pass | Studio HUD 640×400: capsule 322–378, card top 102 / bottom 320, slot 66–306 with max-height 240 px and overflow-y auto; slot scrollHeight 254 > clientHeight 240 scrolls internally; card does not overlap the capsule (2 px gap). |
| A8 | Pass | Studio `?permissions=needed`: the permission summary "권한 1개 확인 필요 · 아직 요청하지 않은 권한 1개" matches across onboarding, readiness bar and session preflight. Session preflight takes focus, Tab ×5 stays within dialog buttons, Esc returns to Dry run checked and focus returns to the Drive radio. |
| A9 | Pass | Studio onboarding step 1 Drive: checked immediately with the blocked note visible ("화면 녹화가 허용되지 않았습니다…", "손쉬운 사용 권한을 아직 요청하지 않았습니다…"); step 2 button reads "드라이브로 시작"; Start opens the preflight with focus trapped; Esc shows mode summary "드라이런", returns to step 1 with Dry run checked and the button back to "드라이런으로 시작"; Drive cannot be started with needed permissions. |
| A10 | Pass | Studio onboarding step 2 → Providers → save a fake OpenAI key: step 2 preserved on return; toast "API 키가 암호화 저장소에 저장됨"; key field cleared; card shows "저장된 제공자 \| OpenAI (API 키)" while Demo stays active; readiness "모든 권한이 허용됨 \| 데모 (오프라인) \| 준비됨 \| 드라이런 \| ⌃ Space". |
| A11 | Pass | Studio ko + dark + Drive + reload: language ko, theme dark, onboarding gone, mode persisted, hero Korean, Doctor Korean with 18 checks (summary "차단 오류 없음 · 검사 10개 통과"), zero page errors. |
| A12 | Pass | Studio `?scenario=error`: error card ("제공자 응답 시간이 초과되었습니다", `provider-timeout`) → Retry → card marked "해결됨"; user turn "다시 시도해 주세요" runs and finishes with badge "완료". |

**FirstSuccess-231** (2 screens, ≤3 pointer actions, ≤1 approval, ≤5 s to first Done, composer focused after Done):

| Surface | Screens | Pointer actions | Approvals | Time to first Done | Composer focused |
| --- | ---: | ---: | ---: | ---: | --- |
| Studio 1440×900 ko (fresh load → onboarding 403 ms → hero 944 ms → Done 837 ms) | 2 | 3 | 0 | **2206 ms** from load | yes |
| Electron 1240×820 ko (onboarding → hero 462 ms → Done 343 ms; plus 2109 ms launch on fresh home) | 2 | 3 | 0 | **889 ms** from hero (2960 ms incl. launch) | yes |

**Responsive and typography spot checks (studio):** EN and KO documents are 1440×900; KO step 1/2 scrollHeight 900/900, EN step 1 900 and EN step 2 904 (4 px over the 900 px viewport, with the CTA at 884.5 px and the action bar at 900 px still fully visible); no horizontal overflow; Inter Variable loaded; visible controls sampled at 22–36 px heights with one 59 px session-hero control (matching the design-system ladder).

### Live CLI smoke (v0.3, 2026-12-16)

`pnpm exec electron . --cli smoke-cli --provider all --json` (exit 0): one synthetic 640×400 screenshot (`src/cli/synthetic.ts`) and a read-only prompt per CLI asking for a short `say` plus a single `done`; only `say`/`done`/`annotate` actions are accepted. **No BYOK key and no billable API call were used.** The smoke runs outside the app process, so Claude is a cold one-shot with no warm spare.

| CLI | Installed version | Probe | Plan time | Actions | Result |
| --- | --- | --- | ---: | --- | --- |
| Codex | `codex-cli 0.172.0` (`/usr/local/bin/codex`) | `codex login status` → "Logged in using ChatGPT" | 10189 ms | `["done"]` | ok |
| Claude Code | `2.1.332 (Claude Code)` (`~/.local/bin/claude`) | `claude auth status` → loggedIn true, `claude.ai` | 3666 ms | `["annotate", "done"]` | ok |
| Antigravity | `agy 1.5.32` (`~/.local/bin/agy`) | `agy login --status` → signed in Google OAuth | 37086 ms | `["done"]` | ok |

Note: in earlier v0.3.0 runs `login-shell-env` wrote `[login-shell-env]` to `stdout`; that was subsequently moved to `stderr` so `--json` CLI commands now output strictly valid JSON on `stdout`. The live smoke exercised the real CLI invocations; it did not exercise the warm Claude spare, which is covered by fake-CLI tests only.

### Packaging (v0.3.0, 2026-12-16)

`pnpm package:mac` (electron-builder, arm64, unsigned `identity: null`, `mac.target: dir`, exit 0) produced `dist/mac-arm64/Freedive.app`, **637 MB** (mostly Electron and ML runtime), `Info.plist` `CFBundleShortVersionString 0.3.0`, `icon.icns` present. Verified:

- Packaged CLI: `Freedive.app/Contents/MacOS/Freedive --cli version` → `freedive 0.3.0`; `--cli self-test --json` → `ok: true`, **17/17** (after skipping the `[login-shell-env]` log prefix).
- Packaged GUI: launching the packaged binary with Playwright's Electron driver reported `app.isPackaged: true`, `version: 0.3.0`, the Korean onboarding screen visible at 1240×820 with the `v0.3.0` sidebar badge and zero page errors. Capture: `docs/screenshots/electron/packaged-onboarding.png`.
- Code signing and notarization are skipped; this is an ad-hoc unsigned build, not a distributable signed DMG.

### Reference screenshots (v0.3.0)

`docs/screenshots/` holds **26** PNGs, all refreshed from the v0.3.0 build on 2026-12-16. On 2026-12-18 the 15 E2E-generated ones (the 11 studio shots, `quickpanel-light` and the 3 Electron shots) were retaken after the affectUI redesign; the other 11 are manual captures that still show the earlier UI:

- **11 studio E2E shots** (Playwright 2×): 8 at 1440×900 → 2880×1800 (`doctor-light-1440`, `onboarding-light-1440`, `providers-light-1440`, `session-approval-light-1440`, `session-done-light-1440`, `session-error-light-1440`, `session-hero-light-1440`, `settings-dark-1440`), 2 at 1120×760 → 2240×1520 (`session-approval-dark-1120`, `session-hero-dark-1120`) and `hud-approval-studio` at 1280×800 → 2560×1600.
- **3 Electron E2E shots** (`scale: 'css'`, 1240×820 at 1×): `electron/approval`, `electron/done`, `electron/settings-ko`.
- **1 Electron HUD check capture**: `electron/hud-approval.png` (3600×2338, 2× overlay capture from the physical-display HUD check).
- **1 packaged GUI capture**: `electron/packaged-onboarding.png` (1240×820, 1×).
- **10 static studio-bridge shots** (1×): 7 at 1440×900 (`providers-detail-dark-1440`, `providers-ko-light`, `session-complete-light-1440`, `session-hero-dark-1440`, `session-partial-light-1440`, `settings-language-hi-light`, `settings-language-ko-light`), plus `hud-approval-light` (1280×800), `quickpanel-light` (520×360) and `session-hero-light-960` (960×760).

### 5v3. v0.3 benchmarks (2026-12-16)

`pnpm exec electron . --cli bench --json --no-write` (darwin/arm64, synthetic, no network), p50:

| Metric | v0.3 p50 | v0.2 p50 | v0.1.0 p50 |
| --- | ---: | ---: | ---: |
| `frame.resize-1440p-to-1280-jpeg72` | 6.05 ms | 6.080 ms | 6.703 ms |
| `frame.hash-1280x800-rgba` | 1.687 ms | 1.639 ms | 1.692 ms |
| `frame.gate-consider` | < 0.01 ms | < 0.01 ms | < 0.01 ms |
| `plan.validate-6-actions` | 0.002 ms | 0.002 ms | 0.003 ms |
| `policy.evaluate-risky-type` | 0.002 ms | 0.001 ms | 0.001 ms |
| `local-command.parse` | 0.001 ms | < 0.01 ms | < 0.01 ms |
| `settings.normalize` | 0.006 ms | 0.005 ms | 0.003 ms |
| `budget.evaluate` | < 0.01 ms | < 0.01 ms | < 0.01 ms |
| `egress.record-and-summary` | 0.001 ms | 0.001 ms | 0.001 ms |
| `vad.1s-audio-16k` | 0.127 ms | 0.128 ms | 0.133 ms |
| `eventlog.append-and-read` | 0.216 ms | 0.064 ms | 0.065 ms |
| `orchestrator.local-scroll-dispatch` | 0.019 ms | 0.014 ms | 0.009 ms |
| `orchestrator.demo-turn-dry-run` | 0.046 ms | 0.028 ms | 0.021 ms |

These are single-run medians on a shared machine, not a controlled comparison. `eventlog.append-and-read` and the dry-run orchestrator paths measured higher than in v0.2 (0.216 vs 0.064 ms; 0.019/0.046 vs 0.014/0.028 ms); all local paths remain well under 1 ms. They measure local engine overhead only, not inference, network, capture or injection.

<a id="10v3"></a>
### 10v3. v0.3: what remains unverified

- Real Whisper model download and live microphone transcription; real TTS audio playback; cloud TTS billing; a live OpenAI Realtime socket (mic resampling, a resident single-socket roundtrip and the one-shot fallback are fixture-tested); any billable provider call.
- macOS TCC permission prompts and real desktop input injection; the live Electron checks used the dry-run driver. `⌃Space` panel hotkey press, the `⌘⇧↵` OS-global approval shortcut while unfocused, and the native STT consent dialog flow were not driven end-to-end (window-level shortcut, panel UI and consent settings are covered).
- Real multi-monitor capture and overlay movement: display matching, target-display selection and negative-origin coordinates are unit-tested, while the Electron HUD geometry check ran on the development machine's single physical display layout. The Electron E2E assumes the primary display when the cursor is on it.
- Claude warm-spare path with a live paid call (fake-CLI tests only); live CLI smoke is a cold one-shot.
- Windows (alpha) and Linux (beta) real hardware; CI green proves compilation and unit/integration tests, not live desktop input, capture, tray, overlay or TTS behavior.
- Translation quality beyond key parity, placeholders, rendered copy and Korean leak audits; studio mock action content and annotation labels stay English in the KO studio screens.
- Accessibility beyond the serious/critical axe gate: moderate heading-order and standalone-window region/landmark findings from v0.2 remain recorded, and v0.3 added no rule waivers.
- Functional limits acknowledged in README: only the session time budget is configured and enforced (optional `maxFrames`/`maxRequests` exist on `SessionBudget` but no setting exposes or passes them; frames and requests are counted only); no STT checksum pinning (functional cache integrity only); sensitive window-title and Accessibility `visibleElements` grounding are macOS-only; `excludedApps` actively blocks frontmost screen capture/provider calls locally (`code: 'excluded-app'`, 0 bytes transmitted), while background windows visible beside a non-excluded foreground app are still governed at prompt level; `StructuredDecider` is not wired into the controller; there is no separate approval window, no `verifiedAt` field, and no `path`/`hold`/`open-url` action primitives (HTTP/HTTPS URLs are supported through `open-app` across macOS, Linux, and Windows). Multi-step observe→act→verify loops (`maxStepsPerTurn` 1–25) with trajectory compaction (`compactStepLedger`), the 3-consecutive-no-change circuit breaker (`code: 'stuck'`), custom instructions, the Overlay HUD gliding agent cursor + hover-`×` annotations + draggable capsule, the zero-dependency `--cli mcp` server, and strict pure-JSON CLI `stdout` are now implemented and covered by automated tests.

## Historical — v0.2.0 verification (2026-12-16, macOS arm64, offline — no billable calls)

| Gate | Result |
| --- | --- |
| `pnpm verify` (typecheck + lint + vitest + build) | **43 files / 386 passed + 1 skipped (387)** (1 Windows-only test skipped on macOS), re-run locally for the v0.2.0 release commit. |
| `pnpm cli -- self-test` | **17/17** (v0.1's 14 + decision fail-closed, early-start discard, TTS barge-in) |
| `pnpm e2e` | **11/11** (studio 8 + Electron 3), including an axe-core accessibility smoke over 12 primary screens with a serious/critical = 0 gate (see below) |
| i18n parity | **617 keys × 5 locales**, 0 missing, 0 placeholder mismatches (`tests/i18n/validation-parity.test.tsx` + independent script) |
| Benchmarks (`pnpm cli -- bench`, 2026-12-16) | No core regression vs v0.1.0 (see §5v2). Synthetic in-process only. |

Test-count lineage (reconciled for release): the TASK-9 validation baseline was **376 passed** (327 carried over + 49 new at that point, whose named groups — decision fail-closed 7, cloud-TTS gating 3, playback stop 4, approval keyboard a11y 5, reduced motion 7, i18n parity/Intl 17 — sum to 43, with the remaining 6 in extensions to existing files). TASK-17/18 regression and overlay tests then brought the total to the v0.2 total of **386 passed + 1 skipped (43 files)**, re-confirmed by the local `pnpm verify` re-run for the v0.2.0 release. E2E specs were updated to the v0.2 UI (selector/flow refresh) in `79726b6`, and the Electron suite now also covers the TASK-18 overlay behavior (idle-hidden/click-through/work-area positioning) plus TASK-19's narrow-window header regression.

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

## 2. Unit and integration tests (`pnpm test`) — historical v0.1.0 (201 tests; v0.2 had 386 passed + 1 skipped and v0.3 final has 656 passed + 2 skipped, 649 before `5f753b4`, see top)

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

## 3. Offline end-to-end self-test (`pnpm cli -- self-test`) — historical v0.1.0 (14/14; v0.2 and v0.3 are 17/17, see top)

**14/14 scenarios passed** against the real `Orchestrator` with fake drivers/providers:

`demo-turn-dry-run`, `approval-session-scope`, `destructive-pinned-once`, `secure-field-block`, `scope-change-provenance`, `new-domain-typing-asks`, `stop-cancels-inflight-and-epoch`, `late-response-discarded`, `user-takeover-pauses`, `local-command-fast-path`, `budget-warn-and-exceeded`, `egress-ledger-content-free`, `event-log-redaction-and-recovery`, `vad-sample-count-hangover`.

## 4. Browser and Electron E2E (`pnpm e2e`) — historical v0.1.0 (7/7; v0.2 had 11/11 and v0.3 has 18/18 — studio 14 + Electron 4 — with the axe serious/critical gate, see top)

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

## 5. Benchmarks (`pnpm cli -- bench`) — historical v0.1.0 (see §5v3 for v0.3 and §5v2 for v0.2)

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

## 6. Live CLI smoke (`pnpm cli -- smoke-cli`) — historical v0.1.0 (v0.3 live smoke is at the top; v0.2 made no live CLI calls)

One synthetic 640×400 UI screenshot (generated in-process by `src/cli/synthetic.ts`, no user data) with a read-only prompt asking for `say` + a single `done` action. Only `say`/`done`/`annotate` actions are accepted; raw CLI output is not printed.

| CLI | Version | Result | Duration | Observed |
| --- | --- | --- | ---: | --- |
| Codex | 0.172.0 | **Pass** | 9.0 s | `say` described the synthetic layout (dark header, left sidebar, content panel, buttons); actions `["done"]`. |
| Claude Code | 2.1.332 | **Pass** (after quota reset) | 9.2 s | `say` described the synthetic layout (dark title bar, sidebar of six items with the second highlighted, main area); actions `["done"]`. An earlier attempt during the account's 5-hour limit failed cleanly with `Claude CLI failed (exit 1): You've hit your 5-hour limit · resets 6:40pm (Asia/Seoul)`; the retry after reset passed. |
| Antigravity | 1.5.31 | **Pass** | 54.8 s | Read the temp screenshot via `view_file`; `say` described top bar with traffic-light dots and two-column panel; actions `["done"]`. |

The live runs surfaced and fixed real CLI incompatibilities that fake-binary unit tests could not: Codex's variadic `-i/--image` swallowing the positional prompt and its strict JSON-schema dialect; Claude's `--verbose` requirement for stream-json output and `--bare` breaking keychain sign-in; Antigravity's `-p` prompt-attachment rule and stream-json input format (text-only blocks, `event: "user"`, `--add-dir` + `view_file` for screenshots). Each fix has an offline regression test.

## 7. macOS runtime — historical v0.1.0 observations (current results are at the top; v0.2 is in the historical section and §10v2)

- **`pnpm dev` / built Electron app**: launches, loads the renderer, registers IPC, exposes `window.freedive` (verified by the Electron E2E and screenshots).
- **`pnpm cli -- doctor`** on this machine: input driver OK (`macos-cgevent`, Koffi loaded), settings dir `0700` OK, safeStorage OK, TTS (`/usr/bin/say`) OK, STT info OK, demo/CLI providers ready, API providers not configured; **screen capture error "Failed to get sources"** and permissions `screen: denied`, `accessibility: denied`, `microphone: not-determined` because TCC permissions were not granted to the development Electron binary.
- **`pnpm cli -- self-test --live`**: `input-driver-available` executed and passed; `screen-capture-live`, `real-click-into-owned-window`, `real-unicode-type-into-owned-window` were **skipped** with explicit System Settings hints. No TCC permissions were modified by the test run or by Freedive.
- Therefore real click and real Unicode typing into a Freedive-owned window, real screen capture frames, and real native input injection were **not executed** in this environment. The engine paths were exercised with the dry-run driver, the fake drivers in unit/offline tests, and the CLI providers' real model calls; the native macOS CGEvent code loaded but its click/type calls were not exercised live.

**To complete live verification on macOS:** grant Screen Recording and Accessibility to the Electron binary (or packaged Freedive.app) in System Settings → Privacy & Security, then run `pnpm cli -- self-test --live` (or `Freedive --cli self-test --live`). The app remains in dry-run until you switch the header toggle to Drive.

## 8. Packaging — historical (v0.2.0, 2026-12-16; v0.1.0 packaging was 611 MB / `freedive 0.1.0` / 14-14; v0.3.0 packaging is at the top)

`pnpm package:mac` (electron-builder 26.18, `mac.target: dir`, arm64, unsigned, `identity: null`) rebuilt with the v0.2 code: `dist/mac-arm64/Freedive.app` (633 MB, mostly Electron/transformers/onnxruntime). Verified:

- Packaged CLI: `Freedive.app/Contents/MacOS/Freedive --cli version` → `freedive 0.2.0`; `--cli self-test --json` → `ok: true`, 17/17 scenarios.
- Resources present (`app.asar`, `app.asar.unpacked`, icons/tray assets) in `Contents/Resources/`.
- GUI launch of the packaged app was not separately Playwright-verified for v0.2.0 (the v0.1.0 packaged-launch check is historical); the packaged CLI path above exercises the same `app.asar` bundle. State this honestly rather than claiming a launch check that was not run.

Code signing and notarization are skipped (`identity: null`); builds remain ad-hoc unsigned, not a signed DMG.

## 9. CI matrix (v0.3.0 release gate; v0.2.0 and v0.1.0 runs kept below as historical)

`.github/workflows/ci.yml` runs on `macos-latest`, `windows-latest` (alpha) and `ubuntu-latest` with Node 24: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. Two extra jobs run E2E suites: Studio E2E in headless Chromium on Ubuntu (`pnpm e2e:studio`) and Electron E2E on macOS (`pnpm e2e:electron`).

**Windows support is alpha.** The Windows job proves compilation and unit/integration tests only; no live Windows desktop session has been run, and the input driver, CLI `.cmd` shim path, overlay, tray/hotkey and TTS behavior remain unverified on real Windows hardware.

**v0.3.0 release CI:** all 5 jobs green on the release commit `33faa11` ([run 49766871371](https://github.com/Conradmaker/freedive/actions/runs/49766871371)); the docs commit is re-verified and recorded in shared evidence. TASK-31 fixed the Linux and Windows unit-test failures exposed during the v0.3 cycle: absolute-path node shebangs in test fixtures, platform-deterministic PATH separators, and the win32 test contract.

**v0.2.0 release CI (historical):** all 5 jobs green on the release commit `97ac823` ([run 49621626984](https://github.com/Conradmaker/freedive/actions/runs/49621626984)); if a follow-up docs commit lands, it is re-verified 5/5 before tagging. **Final v0.1.0 CI run (historical): all 5 jobs passed** on commit `36eb52b` ([run 49521951862](https://github.com/Conradmaker/freedive/actions/runs/49521951862)).

Getting there exposed four real cross-platform issues, all fixed in the repository:

1. The `macos-14` runner label was rejected by GitHub Actions for this repository ("configuration 'macos-14-arm64-us-default' is not supported"), cancelling both macOS jobs; they now use `macos-latest`.
2. On Windows, npm-installed CLIs are `.cmd` shims. The first implementation ran them through `cmd.exe`, which broke on quoting and on Claude's ~5.3 KB JSON schema (`The command line is too long`). `cli-runner` now parses npm-style shims to their underlying Node script or native executable and spawns that directly, keeping `cmd.exe` only as an escaped fallback; tests run with fake `.cmd` shims on Windows.
3. POSIX mode-bit assertions (`0700`/`0600`) are skipped on Windows, where `chmod` is a no-op, and the studio E2E now accepts the platform-specific approval shortcut label (`⌘↵` or `Ctrl+Enter`).
4. On the slower Windows runner, one controller test raced its default 1 s `vi.waitFor` timeout against the demo turn's pacing; the waits now allow 5 s with no change to behavior.

CI proves compilation and unit/integration test coverage on all three OSes, **not** live desktop input or capture on Windows/Linux. Per-OS job links, timings and the earlier failed runs are recorded in the delivery evidence (`promises/freedive/evidence/ci-matrix.md`).

## 10. What remains unverified — historical v0.1.0 (see §10v3 for v0.3 and §10v2 for v0.2)

- Real Windows (**alpha**) and Linux (beta) desktop runs (input drivers, capture, permissions) — implementation and unit tests only; see [manual-test-windows-linux.md](manual-test-windows-linux.md).
- Real macOS Accessibility-gated input injection and screen capture through TCC (skipped above).
- Real API-key provider calls (OpenAI, Anthropic, Gemini, Realtime, OpenAI-compatible): request/response mapping is covered by offline fixture tests; no billable API calls were made.
- Real microphone capture, local Whisper transcription, and text-to-speech playback: covered by unit tests and code paths, not by a live audio session.
- Performance on Windows/Linux and real capture/model latencies.
