# Connect Codex to Freedive on Windows

Use Codex to preview a command or send a suggestion to an open Freedive window. You decide what runs in **Session**. Check the outcome there and in the target app. Codex receives no completion report.

## Register the installed app

Use the Windows x64 installer. To build it from a checkout with Node.js 24 and pnpm 8, run these commands in PowerShell.

```powershell
pnpm install --frozen-lockfile
pnpm package:win
pnpm smoke:win
```

The smoke test checks the unpacked app with temporary settings and simulated input. Run the unsigned NSIS installer in `dist/`. Adjust the installation directory below if needed.

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'Programs\Freedive'
$exe = Join-Path $dir 'Freedive.exe'
$entry = Join-Path $dir 'resources\app.asar\out\main\mcp.js'
codex mcp add freedive --env ELECTRON_RUN_AS_NODE=1 -- "$exe" "$entry"
codex mcp get freedive
```

Keep `ELECTRON_RUN_AS_NODE` scoped to this server. It runs the bundled entry point inside the app archive over standard input and output. The server opens no network port and needs no Freedive model account.

## Check the four tools

Start a new Codex session and ask it to call the tools by name. Only `freedive_propose` needs the desktop app open.

| Tool | Arguments | What to check |
| --- | --- | --- |
| `freedive_status` | `{}` | `version`, `platform: windows`, `driver: windows-sendinput` and `inputAvailable: true` indicate driver availability. They cannot confirm delivery to an app. |
| `freedive_self_test` | `{}` | Offline scenarios simulate input. Look for `ok: true` and equal `passed` and `total` counts. |
| `freedive_preview` | `{"command":"scroll down 2"}` | Returns `action` and `risk` for a single command or an ordered `steps` list, plus `executed: false`. No suggestion is sent. |
| `freedive_propose` | `{"command":["wait 100 ms","scroll down 2"]}` | `status: requested` and `executed: false` mean the server requested a handoff. Lists also return `count`. The window may ignore it. |

## Choose a command

Preview and propose take exactly one field, `command`. Use a single string for one step.

- `scroll down 2` scrolls at the pointer. Use `up`, `down`, `left` or `right` and an integer from 1 to 50. The default is 3.
- `wait 100 ms` waits up to 60 seconds per single command. Use `ms` or `s`. A bare number means milliseconds.
- `click 500 500` targets the center of the primary display. Both coordinates run from 0 to 1000, starting at the top left.
- `type hello` accepts one line of up to 4,000 UTF-16 code units after `type `. Leading and trailing whitespace is trimmed.

For navigation, pass an array of **2–8 strings**. Each step can contain up to 64 UTF-16 code units. Use scrolls and waits in any order, with at most one click as the final step. Total wait time cannot exceed 15 seconds.

```json
{"command":["scroll down 2","wait 500 ms","scroll up 1"]}
```

Typing in a list, a click before the last step, app launches, control characters or extra fields cause the whole request to fail. A valid sequence runs in order without checking what changed on screen. A wait only delays the next step.

## Review in Freedive

1. Finish onboarding. Open **Session**, enable **Local fast commands** and start with **Demo** and **Dry run**. Stop listening and wait for any current task or approval to finish.
2. Ask Codex to propose `wait 100 ms`. For a single command, choose **Use as draft**, review or edit the command, then select **Send**. An existing draft blocks insertion. Edits stay local. Clear the draft to return to ordinary chat.
3. Propose the example list above. Check every line and select **Simulate 3 steps**. In **Drive**, the Windows button reads **Run 3 steps once** and can send real input. Lists run directly from this button. Use **Dismiss** to discard either kind of suggestion.
4. For `type`, read the entire draft before you select **Send**. The approval card shortens long text. Check the destination and select **Allow once** for this request only. Even **Full access** requires this choice for each typing suggestion. To decline with the keyboard, press Tab to focus **Deny**, then press Enter. The countdown continues while you review. A timeout declines the request.

If a request is missing, check that Codex and Freedive use the same installation and profile. The window holds one suggestion at a time and can miss requests during startup. Check for an existing suggestion before retrying. A change to the session, mode or approval settings can invalidate a draft.

## Confirm the target in Drive

When **Select a window and press F8** appears, focus the intended application outside Freedive. Release mouse buttons and modifier keys. Confirm with **F8** within 30 seconds. A wait alone needs no F8. Keep the same window in front throughout the sequence.

- For scrolling, place the pointer over the intended pane before confirming. Leave it there for subsequent scrolls.
- For a click, check the marker on the primary display. A final click prompts for F8 again if you already confirmed a scroll. The marker must fall inside the selected window and outside the taskbar. A preview can classify a click as `safe` without knowing what is under the pointer. Verify the effect yourself before pressing F8.
- For typing, place the caret in the intended field before F8. Freedive checks the foreground window and process. Moving the pointer more than three physical pixels during typing can stop the remaining input. The driver cannot verify which field or browser tab you meant.

During live steps, look for **Freedive is using your computer**, the step details and **Esc to cancel**. Press **Esc once** or click the round stop control to cancel the remaining work. Completed input stays in the app. If focus changes, a display changes, a required shortcut is unavailable or a step fails, check what happened before starting again.

## Privacy and limits

The four tools cannot read the screen, listen, change modes or approve input. Freedive handles accepted suggestions locally and leaves them out of later model conversation history. Its event log replaces the MCP command with `[local command]` and records the length of typed input. Ordinary final transcripts can appear in that log after secret masking. The desktop interface can display a suggestion in full and Codex has its own history. Keep secrets out of suggestions and avoid password fields.

Other desktop features can capture frames or send data to a configured provider, even in Dry run. Voice is separate from MCP. Windows can show partial transcripts while you speak and waits for the final transcript before acting on that text.

## Disconnect

Run `codex mcp remove freedive` before moving or uninstalling the app. Check `codex mcp get freedive` to confirm the entry is gone. See [Codex MCP configuration](https://developers.openai.com/codex/mcp) for client options.
