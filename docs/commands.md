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
| `left arrow` · `press enter` · `press 7` · `press cmd+shift+4` | Press a key or a shortcut. `press 7` clicks number 7 while numbers are shown. |
| `switch apps` | ⌘Tab on Mac, Alt+Tab elsewhere. |
| `click 500,300` · `double click 40 80` | Click a point on the screen. |
| `wait 2s` | Pause. |

## Point by number

| Say or type | What happens |
| --- | --- |
| `point to the Save button` · `where is Save?` · `Save 버튼 어디 있어?` | Marks the one control with that name, at once. With none or several, the model looks. |
| `click Save` · `Save 버튼 눌러줘` | Clicks the one control with that name, after you confirm. |
| `type cats in Search` · `Search에 cats 입력해줘` | Clicks the one field with that name and types, after you confirm once. |
| `show numbers` | Numbers the buttons in the window in front. |
| `hide numbers` · `隐藏编号` | Removes them; `click 3` then goes to the AI. |
| `click 3` · `3` · `click number three` · `세 번째 눌러줘` · `三番をクリック` | Clicks number 3, after you confirm. Numbers said as words count too. Numbers last a short while and work once. |

## Open things

| Say or type | What happens |
| --- | --- |
| `open Calculator` · `open the Notes app` | Opens an installed app. A name that is no app (`open the report`) goes to the model. |
| `switch to Safari` · `open Safari and Mail` | Brings an app to the front, or opens up to three at once. |
| `open downloads` · `open my pictures folder` | Opens Downloads, Desktop, Documents, Pictures or Videos. |
| `open the browser` · `브라우저 열어줘` · `ブラウザ開いて` · `打开浏览器` | Opens the browser you use: the default one, or, when that only passes links on (Velja, Choosy), the one in front or an installed one. `another browser` (`다른 브라우저`) opens a different one, `a new browser window` a new window. |
| `open YouTube` · `크롬에서 유튜브 열어줘` · `브라우저 열고 네이버 들어가줘` | Opens the page itself, in the browser you named. |
| `search YouTube for lofi` · `네이버에서 날씨 검색해줘` · `네이버 지도에서 강남역 찾아줘` | Opens the results of that site. |

A longer request may begin with one of these: "유튜브에서 아이유 검색해서 첫 번째 영상 틀어줘", "go to GitHub and open my issues". The page opens at once, by voice while you are still speaking, and the model takes over on it.

## In a browser

On a Mac, `reload`, `new tab`, `reopen closed tab`, `address bar` and `tab 3` work instantly only while a browser is in front. In other apps the same keys do something else (⌘R aligns right in Word), so the model looks first.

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
| `start dictation` · `받아쓰기 시작` | Types every sentence you say, exactly, until `stop dictation` (`받아쓰기 끝`). `new line` presses Return; `comma`, `period`, `question mark`, `colon` (`쉼표`, `마침표`, `물음표`, `콜론`; `句点`, `読点`, `疑問符`; `逗号`, `句号`, `问号`) type the mark; `scratch that` (`방금 문장 지워줘`) takes the last sentence back. |
| `select all` · `copy` · `cut` · `paste` · `undo` · `redo` · `save` | Editing. |
| `탭 눌러` · `엔터 쳐줘` · `Tabキーを押して` · `按回车` | Presses Tab, Enter, Space, Esc, Backspace or an arrow (`아래 화살표 눌러`), named in Korean, Japanese or Chinese. |
| `press tab twice` · `undo 3 times` · `뒤로 두 번 가줘` | Says a key or scroll command with a count (up to 10): it repeats. |
| `start of line` · `end of line` | Move the cursor. |
| `select previous word` · `select to the end of the line` | Extend the selection. |
| `bold the selection` · `make it italic` · `underline that` | Format, in editors that support it. |

## Talk to Freedive

| Say or type | What happens |
| --- | --- |
| `what did you say?` | Says the last reply again. |
| `clear that` · `지워줘` | Within a minute of Freedive drawing on screen, removes the drawings. Otherwise it is a normal request. |
| `make it red` · `빨간색으로` · `赤にして` · `改成红色` | Within a minute of Freedive drawing on screen, draws the same marks again in that color (red, blue, green, yellow, orange, purple, white, black). Otherwise it is a normal request. |
| `go faster` · `slow down` · `천천히 해` · `もっと速くして` · `慢点` | Changes Action pacing one step (Deliberate, Balanced, Fast), even mid-task. |
| `keep going` · `계속해` | After you took over the mouse, hands control back and carries on, like **Hand back**. |
| `remember that I sign as Sam` | Keeps a note for every task. Forget it in Settings, or say `forget that I sign as Sam`. |
| `when I say morning, open Mail and Calendar` | Saves a routine. Saying `morning` alone then does it, instantly when it is an instant command. It is kept with your notes in Settings › Memory. |
| `save that as a routine called morning` | Saves the request you just made as a routine. |

When Freedive asks back with a list of answers, say which: *the second one*, *두 번째*, *2번* or the words of the answer. A click on it and its number key work too, and anything else you say is taken as your own answer.

What you say about yourself is kept too: *I subscribe to Netflix*, *나 넷플릭스 구독하고 있어*, *나 서른두 살이야*. Later requests go by it. What you mention on the way to something else is looked at once nothing is running. Ask *what do you remember?* or *기억 목록 보여줘* for the list.

## Other languages

The common ones also work in Korean, Japanese, Chinese and Hindi: `아래로 스크롤해 줘`, `새로고침`, `Safari 열어줘`, `닫은 탭 다시 열어줘`, `저장해 줘`, `下にスクロールして`, `刷新`, `नीचे स्क्रॉल करो`. The full list is in [local-commands.ts](../src/main/core/local-commands.ts).
