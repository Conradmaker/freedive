# Freedive

Open-source, cross-platform computer-use copilot inspired by OpenAI Skydive. Freedive watches your screen, listens to your voice or text requests, and drives your desktop with you in control: Dry-run by default, explicit approval for risky actions, and a one-keystroke stop.

> **Status:** v0.1.0 is under active development. This README will be completed with screenshots, measured benchmarks, install instructions, and honest verification scope before release.

## Why Freedive

- **Cross-platform by design**: one Electron + TypeScript codebase for macOS, Windows, and Linux.
- **Bring your own key or your own subscription**: use API keys for turn-based or realtime models, or run the official `codex`, `claude`, and `agy` CLIs unmodified with your existing subscription sign-in (the same ToS-safe pattern as Paseo).
- **Built for trust**: Dry-run first, approval gates with countdown, user-input takeover, `Esc` twice to stop, late-response discard, and local-only session logs with no frames, audio, or keys.
- **Designed to feel calm**: an affectUI-derived interface with a Voice Orb, focused composer, tool-call timeline, latency panel, and transparent overlay HUD in light and dark themes.

## Research

- [Skydive teardown](docs/research/skydive.md)
- [Competitors: Opensky and Freefall](docs/research/competitors.md)
- [Community feedback and improvement research](docs/research/community-feedback.md)
- [Design system: affectUI](docs/research/design-system.md)
- [Stack decision](docs/research/stack-decision.md)

## Development

```bash
pnpm install
pnpm dev          # Electron app in development
pnpm test         # Vitest
pnpm typecheck
pnpm build
pnpm cli -- doctor
```

## License

MIT
