# Contributing

Thanks for helping make Freedive a trustworthy computer-use copilot.

## Setup

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

Node.js 24+ and pnpm 8+ are expected. Playwright E2E needs Chromium once: `pnpm exec playwright install chromium`.

## Checks before opening a pull request

```bash
pnpm typecheck     # main/preload/shared/CLI/tests + renderer/UI tests
pnpm lint          # oxlint, must stay at 0 warnings
pnpm test          # Vitest unit + integration tests
pnpm build         # electron-vite production build
pnpm e2e           # Playwright studio + Electron suites (builds first)
```

Offline diagnostics that need no model account:

```bash
pnpm cli -- doctor
pnpm cli -- self-test
pnpm cli -- bench --no-write
pnpm cli -- smoke-cli --provider codex   # opt-in; spends one real CLI request
```

## Conventions

- **TypeScript strict** everywhere (`strict`, `noUncheckedIndexedAccess`). Shared contracts live in `src/shared/`; the renderer imports them through the `@shared` alias, renderer-local code through `@`.
- **No `any`** in renderer code or tests; native driver code that must pass through Koffi may use narrow casts with an explanatory comment.
- **Lint** is oxlint with `no-unused-vars`, no useless spreads/fallbacks and the React hooks rules. Keep it at zero warnings.
- **Security boundaries:** never log frames, audio, key contents or secrets; mask anything that could contain a token; every new action or approval path needs policy and orchestrator tests.
- **CSS/UI:** compose on the `--aui-*` / `--fd-*` tokens in `src/renderer/src/styles/tokens.css`; put component styles in `app.css`; support light and dark themes, the 1120 px breakpoint and `prefers-reduced-motion`.
- **Tests:** Vitest (`tests/**/*.test.ts`, `tests/ui/**/*.test.tsx`). UI tests start with `// @vitest-environment jsdom`. Never call real network APIs or real subscription CLIs from tests; use scripted providers and fake CLI scripts.
- **Commits:** Follow the [Commit convention](#commit-convention) below.

## Commit convention

Freedive uses Conventional Commits with concise, scannable history (Korean or English):

```text
<type>(<scope>): <concise imperative summary>

- What changed (1–3 crisp bullets focused on user-visible behavior or root cause)
- Verification summary (commands and pass counts, e.g. pnpm verify, pnpm e2e:studio)
```

- **Types:** `feat`, `fix`, `refactor`, `polish`, `perf`, `docs`, `test`, `chore`
- **Scopes:** `core`, `providers`, `ui`, `i18n`, `platform`, `audio`, `cli`, `docs`, `ci` (comma-separated when tightly coupled, e.g. `fix(i18n,ui): ...`)
- **Subject rules:** Keep under ~65 characters, imperative/summary style, and **omit internal task IDs** (e.g. write `feat(ui): 인셋 쉘 개편`, not `feat(ui): (TASK-40) ...`). Put task links in `docs/dev/records/`.
- **Atomic staging:** Never use `git add -A`. Stage only the files belonging to the commit and never commit local scratch/tooling files (`.agents/`, `skills-lock.json`, `tasks/`) or secrets/frames/audio.

## Changing platform drivers

- **macOS** (`platform/macos.ts`) uses CGEvent via Koffi plus Accessibility queries. Keep permission failures graceful: report unavailable and stay in dry-run instead of crashing.
- **Windows (alpha)** (`platform/windows.ts`) uses `SendInput` via Koffi. Windows support is alpha and has not been live-verified on real hardware, so please run the manual checklist and report what you observed along with the unit tests.
- **Linux** (`platform/linux.ts`) prefers `xdotool` / `ydotool`; on Wayland report unavailable so the app stays in dry-run.

Because the maintainer cannot live-test every OS on every change, please mention in your PR what was run on real hardware and paste the relevant `doctor` / `self-test` output.

## Adding a provider or a CLI bridge

See [docs/providers.md](docs/providers.md#adding-a-provider). CLI bridges must:

1. run the official CLI unmodified with the user's existing sign-in;
2. pass only read-only/sandboxed flags and disable tools where the CLI supports it;
3. write temp files only with mode `0600` inside a `0700` directory that is always removed;
4. sanitize errors and never print raw CLI output;
5. include offline tests with a fake CLI script.

## Documentation

Keep [README.md](README.md) and [docs/validation.md](docs/validation.md) honest: state what was verified, on which platform, and what was not. Screenshots for docs are produced by the studio E2E suite into `docs/screenshots/`.

Task intent, decisions and verification history live in [docs/dev/README.md](docs/dev/README.md): agents and contributors read the index first, then only the relevant record under `docs/dev/records/`.

## Reporting security issues

Do not open a public issue. Follow [SECURITY.md](SECURITY.md).
