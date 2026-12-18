# Security

Freedive controls your mouse and keyboard and can observe your screen. We take that seriously.

## Reporting a vulnerability

Please open a private security advisory on GitHub (`Conradmaker/freedive`) or email the maintainer instead of filing a public issue. We aim to respond within a few days.

## Supported versions

Security fixes are applied to the latest released version (currently `0.3.x`).

## Design commitments

- **Local first**: no telemetry, no cloud relay. Screen frames and microphone audio are processed in memory and never logged or persisted. Two subscription CLI providers need an image path and are the only disk-frame exception: Freedive writes one frame to a `0600` temporary file inside a `0700` temporary directory and deletes the directory immediately after the CLI call returns (Codex via `-i`, Antigravity via its read-only `view_file` tool). Claude receives the image inline over stdin.
- **Update check**: Freedive asks `api.github.com` for the latest release only when you press *Check for updates*, or once a day if you turn on *Check daily* (both in Settings › Advanced; off by default). A failed daily check stays quiet and tries again later. The request carries no settings or identifiers; GitHub sees your IP address, as any website does. Nothing downloads, installs or restarts: a newer version is a link to its GitHub release page.
- **Other apps starting tasks**: off by default. Turning on *Let other apps start tasks* (Settings › Advanced) opens a port on `127.0.0.1` only, guarded by a random 256-bit token in `control.json` (`0600`) in Freedive's data folder; the file is removed when you turn it off or quit. `freedive mcp` reads that token to call `freedive_run`, `freedive_task_status` and `freedive_stop`. A run is handled exactly like text you typed — approvals, takeover, Esc and limits all apply — and the MCP process never sends input itself. Any program running as you can read the token while the setting is on, as it could already send keystrokes itself.
- **API keys** are stored with the operating system's secret store through Electron `safeStorage` (macOS Keychain, Windows DPAPI, Linux libsecret) or supplied through environment variables. Keys are write-only from the renderer: they never appear in settings views, logs, exports, or the repository. If `safeStorage` is unavailable the key is not saved. Saved keys are decrypted once at startup and held only in the main process.
- **Subscription CLIs** are executed unmodified as subprocesses with the user's existing sign-in. Freedive never reads their credential files and never calls undocumented vendor endpoints. Tools are disabled where the CLI supports it (Claude `--tools ''`; Codex read-only sandbox, ephemeral session, ignored user config; Antigravity plan mode, sandbox, slash commands disabled). On Windows (alpha), `.cmd`/`.bat` shims are resolved on `PATH` and parsed to their underlying Node script or executable when possible (unrecognized shims fall back to `cmd.exe /d /s /c` with escaped arguments); this is covered by unit tests and CI, not live-verified on a Windows desktop. POSIX mode bits (`0700`/`0600`) do not apply on Windows; isolation there relies on the per-user profile and temp directory ACLs.
- **Untrusted model output**: every action from a model or CLI is schema-validated, coordinate-checked, and passed through the safety policy before execution. Unknown fields, out-of-range coordinates, oversized text and unsupported action types are rejected with a recoverable error.
- **Instruction provenance**: screen text and page content are treated as data. Opening a new app, typing a new domain, typing into a URL bar (`cmd+L`/`ctrl+L`) and any instruction-guard hit require explicit approval. Destructive actions are pinned to "Allow once" and can never be remembered; so is a plain Delete or Backspace right after Select All, which removes everything selected (in Mail, every message), even with full access.
- **Typed shell commands**: text that would run a destructive command (`rm -rf`, `sudo`, `del /s`, `rd /s`, `Remove-Item`, encoded PowerShell and the like) is asked every time. The check first undoes common hiding: quotes and escapes (`r""m`, `d^el`, ``Re`move-Item``), `%COMSPEC%`, joined strings (`"re"+"move-item"`), and a cmd variable run as the command (`%x%`, `!x!`).
- **Secret fields**: on macOS, typing into a focused secure password field is blocked without asking (Accessibility secure-field detection).
- **Renderer isolation**: the renderer runs with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and a Content-Security-Policy; only a narrow typed IPC bridge (`window.freedive`) is exposed, and every command validates its arguments in the main process.
- **Secrets in logs**: `events.jsonl` masks secret-like patterns, redacts typed text in logged actions, and is written `0600` in a `0700` directory. Corrupt or partial JSONL lines are skipped and counted, never executed.
- **Kill switch**: press `Esc` twice within 0.9 s, click Stop, or use the tray menu to cancel a turn. Stop aborts in-flight actions, releases held keys and buttons, increments the session epoch so late model responses are discarded, and never re-acquires the pointer.
- **User takeover and budgets**: real user input pauses the agent; session time/frame/request budgets warn at 80 % and stop the session at 100 %.
