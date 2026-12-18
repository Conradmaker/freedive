[← Freedive](../README.md)

# Instant commands

These run the moment you say or type them: no screenshot, no model call. Anything else goes to the brain you chose. Turn them off in **Settings › Safety › Instant commands**.

"Please", "can you" and "Hey Freedive" are fine at the start. Each line is a whole request; "scroll down and click Save" is a task and goes to the model.

## Move around

| Say or type | What happens |
| --- | --- |
| `scroll down` · `scroll up 5` · `scroll down a bit` | Scroll where the pointer is. |
| `page down` · `scroll down two pages` · `another page` | Scroll by a screen. |
| `more` · `again` · `a little more` | Scroll again, within 15 seconds of the last scroll. |
| `scroll to the top` · `scroll to the bottom` | Jump to the start or end. |
| `left arrow` · `press enter` · `press cmd+shift+4` | Press a key or a shortcut. |
| `switch apps` | ⌘Tab on Mac, Alt+Tab elsewhere. |
| `click 500,300` · `double click 40 80` | Click a point on the screen. |
| `wait 2s` | Pause. |

## Point by number

| Say or type | What happens |
| --- | --- |
| `show numbers` | Numbers the buttons in the window in front. |
| `click 3` · `3` | Clicks number 3, after you confirm. Numbers last a short while and work once. |

## Open things

| Say or type | What happens |
| --- | --- |
| `open Calculator` · `open the Notes app` | Opens an installed app. |
| `open downloads` · `open my pictures folder` | Opens Downloads, Desktop, Documents, Pictures or Videos. |

## In a browser

| Say or type | What happens |
| --- | --- |
| `new tab` · `reopen closed tab` | Open a tab, or bring back the one you closed. |
| `next tab` · `previous tab` · `tab 3` · `last tab` | Change tabs. |
| `go back` · `go forward` · `reload` | Browser history. |
| `address bar` · `find on page` | Focus the address or search the page. |
| `zoom in` · `zoom out` · `reset zoom` | Page size. |
| `full screen` | Fill the screen, or leave full screen. |

Closing a tab is not instant: it can lose work, so it goes to the model and asks first.

## With text

| Say or type | What happens |
| --- | --- |
| `type hello` · `type "Hi, Anna"` · `dictate: …` | Types the text exactly. Quote it if it has punctuation, or say "dictate:" first. |
| `select all` · `copy` · `cut` · `paste` · `undo` · `redo` · `save` | Editing. |
| `start of line` · `end of line` | Move the cursor. |
| `select previous word` · `select to the end of the line` | Extend the selection. |
| `bold the selection` · `make it italic` · `underline that` | Format, in editors that support it. |

## Talk to Freedive

| Say or type | What happens |
| --- | --- |
| `what did you say?` | Says the last reply again. |
| `remember that I sign as Sam` | Keeps a note for every task. Forget it in Settings. |

## Other languages

The common ones also work in Korean, Japanese, Chinese and Hindi: `아래로 스크롤해 줘`, `새로고침`, `Safari 열어줘`, `닫은 탭 다시 열어줘`, `저장해 줘`, `下にスクロールして`, `刷新`, `नीचे स्क्रॉल करो`. The full list is in [local-commands.ts](../src/main/core/local-commands.ts).
