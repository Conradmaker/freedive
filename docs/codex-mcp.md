# Connect Codex to Freedive on Windows

Codex can check the local driver, run offline tests, preview a command, and suggest a draft in Freedive. The connection uses standard input and output (stdio). It needs no network listener or model account. The MCP server does not capture or return screen images. Opening the desktop app starts its ordinary local screen capture, even in Dry run.

## Register the installed app

Build an unsigned x64 installer on Windows with Node 24 and pnpm 8. Run these commands in the checkout.

```powershell
pnpm install --frozen-lockfile
pnpm package:win
pnpm smoke:win
```

The smoke test launches the unpacked executable with temporary settings. It checks the Windows driver, forced dry run, offline scenarios, and the MCP connection without sending live input. To check an installed copy, pass its executable path to `pnpm smoke:win`.

Run the installer in `dist`. In PowerShell, adjust `$dir` if you installed Freedive elsewhere.

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'Programs\Freedive'
$exe = Join-Path $dir 'Freedive.exe'
$entry = Join-Path $dir 'resources\app.asar\out\main\mcp.js'
codex mcp add freedive --env ELECTRON_RUN_AS_NODE=1 -- "$exe" "$entry"
codex mcp get freedive
```

Use the app's bundled Node runtime. Keep `ELECTRON_RUN_AS_NODE` scoped to this MCP server. The ordinary Windows GUI process can close stdin before the first request arrives. The entry file lives inside the app archive, so PowerShell cannot list it as a separate file.

## Check the connection

1. Start a new Codex session and ask it to call `freedive_status`. On Windows, look for `platform: windows`, `driver: windows-sendinput`, and `inputAvailable: true`. These values describe the local driver. They do not confirm delivery to a window.
2. Ask Codex to call `freedive_self_test`. Check that the passed count equals the total. These scenarios simulate input.
3. Ask Codex to preview `scroll down 2` with `freedive_preview`. The result includes the action type, risk, and `executed: false`.
4. Open Freedive, finish onboarding, and select **Session**. For this test, keep **Demo** and **Dry run** selected. Leave local fast commands on.
5. Ask Codex to call `freedive_propose` with the command `wait 100 ms`. Check the suggestion in the composer. `requested` means the server requested a handoff. It cannot confirm that the window displayed or accepted it.
6. Select **Dismiss** to discard the suggestion. To try it, select **Use as draft**, check the text, and select **Send**.

Freedive keeps one suggestion at a time. An existing draft, voice input, an active turn, or a pending approval blocks insertion. The suggestion never sends itself. Once inserted, the draft stays local to Freedive even if you edit it. Freedive checks the command, session, mode, and approval setting again on Send. A rejected draft stays in the composer. Clear it before writing an ordinary chat message.

If the mode, approval setting or local command setting no longer matches after approval, Freedive skips the action. A proposed `type` command always requires one-time approval, even in Full access. It cannot use or save a remembered approval. Freedive omits its text from the event log and the model's conversation history. This does not control Codex's own history. Avoid secrets and password fields. In Drive mode commands can send real input to the focused window. Start in Dry run.

Use one command per request. Examples include `click 500 500` (coordinates from 0 to 1000), `scroll down 2`, `wait 100 ms`, and `type hello`. The scroll amount must be between 1 and 50. Waits are limited to 60 seconds. A click uses the primary display with the origin at the top left. Do not include secrets. The MCP server rejects app launches, control characters, and extra arguments. It exposes no tools for reading screens, changing modes, or approving actions.

## If a suggestion does not appear

- Wait until the session screen has loaded, then check that local commands are enabled. A window that is starting or reloading can miss a request. Check for an existing suggestion before retrying.
- Make sure Codex and the open desktop app use the same installation and user profile. If you move the app, remove the entry and register the new paths.
- The `cli-codex` provider lets Freedive call Codex for planning. This MCP connection lets Codex call Freedive. You can use the MCP tools with the Demo provider.

## Remove the connection

Run `codex mcp remove freedive` before uninstalling the app. See [Codex MCP configuration](https://developers.openai.com/codex/mcp) for client options.
