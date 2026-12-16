# WINDOWS-CODEX · Reviewed local operations on Windows

**Status** · 완료 · 2026-12-16
**Code** · `184c5e65cad6` on `6847b877947e`
**Summary** · A Codex client can suggest short actions. The person at the desktop keeps control of the target and can stop remaining work.

## Request

- Make the Windows x64 build installable and test it with system input.
- Reduce repeated handoffs for small navigation tasks.
- Keep the operation title, current step and cancellation control visible.
- Keep the integration optional and separate from the Codex model provider.

## Decisions

- Use a stdio server packaged in the app. It does not need a listening port.
- Keep the handoff one-way. The client cannot claim that the app accepted or completed a request.
- Accept one local command or a bounded list of waits and scrolls with an optional final click.
- Reject arbitrary chat, typing in a list and launches through this interface.
- Preserve unsent drafts and require explicit insertion of single commands.
- Keep proposed typing out of later model context, persistent approvals and text previews in the event file.
- Keep the real approval deadline visible. An expired request cannot authorize input, even if its timer runs late.
- Let Enter activate the focused button, including Deny. Ignore repeated responses.
- Ask for F8 when a step needs a target. Confirm another time at the marker for a final click after scrolling.
- Check target ownership, foreground window, display and pointer again before input.
- Cancel remaining work on a stop or target change. Completed input stays in the target app.
- Sample selected held keys and pointer position during typing. These checks cannot detect every manual action.
- Keep the stop target in a fixed horizontal position as the operation changes.
- Label simulation separately. Never display typing contents in the operation title.
- Wait for the final Windows voice transcript. Discard obsolete work after a stop.
- Match the primary display by source ID and drop stale capture data on failure.
- Preserve the two-step onboarding flow, readiness checks and upstream icon system.
- Show errors at full opacity from the first frame so the contrast holds during entry.

## Verification

- Typecheck, lint and production build passed on Windows 11 x64.
- Vitest passed 711 tests in 58 files. Playwright passed 19 Studio and Electron cases without retries.
- The installed app also passed five Electron cases with simulated input. No Playwright case retried.
- The renderer check exercised 108 layouts with simulated states.
- Across both themes, all 240 sampled frames showed the alert at full opacity.
- The unsigned installer updated the current user’s app. All 243 payload files matched the unpacked build.
- Both copies passed the driver smoke test, 17 simulated scenarios and 5 live checks without skips.
- A separate process received two scrolls, a confirmed click and multilingual text.
- Esc and the stop button both cancelled pending steps. Both pointer movement and Esc interrupted ongoing typing in separate runs.
- The F8 and approval timeouts ended without input, even with the pointer on the approval timer.
- Confirmed the four stdio tools with a local Codex app-server using synthetic commands.
- The [Windows validation record](../../validation.md#windows-11-x64) describes live checks and the test environment.

## Follow-up

- Check physical multi-display, mixed scaling, manual takeover and live speech on more systems.
- Verify target fields manually. Window identity cannot identify a tab or a password field.
- The settings directory diagnostic compares Unix mode bits and does not assess Windows ACLs.
- Windows remains alpha. No installer or screenshots are included in the contribution.

## Related

- [Codex setup and examples](../../codex-mcp.md)
- [Manual checks](../../manual-test-windows-linux.md)
