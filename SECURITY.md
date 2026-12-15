# Security

Freedive controls your mouse and keyboard and can observe your screen. We take that seriously.

## Reporting a vulnerability

Please open a private security advisory on GitHub (`Conradmaker/freedive`) or email the maintainer instead of filing a public issue. We aim to respond within a few days.

## Design commitments

- **Local first**: no telemetry, no cloud relay. Screen frames and microphone audio are processed in memory and never logged or persisted. The only exception is the Codex CLI provider, which requires an image file path: Freedive writes one frame to a private `0600` temporary file and deletes it immediately after the CLI call returns.
- **API keys** are stored with the operating system's secret store through Electron `safeStorage` (macOS Keychain, Windows DPAPI, Linux libsecret) or supplied through environment variables. Keys never appear in logs, exports, or the repository.
- **Subscription CLIs** are executed unmodified as subprocesses with the user's existing sign-in. Freedive never reads their credential files and never calls undocumented vendor endpoints.
- **Untrusted model output**: every action from a model or CLI is schema-validated, coordinate-checked, and passed through the safety policy before execution. The renderer runs with `contextIsolation`, `sandbox`, and without Node integration; only a narrow typed IPC bridge is exposed.
- **Kill switch**: press `Esc` twice within one second, click Stop, or press the global hotkey to cancel a turn and release held keys/buttons.
