# Changelog

What changed for people who use Freedive, newest first. The text of a version here is also the *What's new* of its
[GitHub release](https://github.com/Conradmaker/freedive/releases). Write new lines under *Unreleased*, in the change that brings them.

## Unreleased

## 0.10.0 - 2026-12-27

### Added

- **Everyday commands without the wait.** "Pause", "a bit quieter", "back ten seconds", "next one", "full screen", "copy the link", "new note", "archive this": some seventy things people say all day are now done at once in five languages, without asking the model. Over a real YouTube video the first key was pressed 0.03 to 0.13 s after the words were clear, where a model needs 1.3 s and more. Of a hundred such commands it had never seen, it did 44 right by itself instead of 15, and 60 on a Mac with Apple Intelligence.
- On a Mac with Apple Intelligence, the model on the Mac itself helps with wordings no rule knows ("knock it down a notch"). It is used only when your own words name the same thing, so talk in the room is left alone. Nothing leaves the Mac for it.
- **Requests of several parts run on by themselves.** "Search for lofi hip hop and play the first one", "bookmark this and close the tab", "turn off the captions and go full screen": each part is done on the screen the one before it left, without asking the model in between. On real YouTube the video started 1.5 to 3 s after the words, most of it YouTube's own loading.
- **"The first one", "the third result"** on shops, papers, boards, wikis and code sites as well as YouTube. Advertisements, menus and pinned notices are not counted, and where it is not clear which list you mean the model looks at the screen as before.
- **Put it right as you go.** "No, the third one", "not that, bossa nova", "volume up, no, down", "a bit more", "back to how it was", "cancel": what was done last is changed or taken back at once, in 0.2 to 2 s. Cancelling undoes the thing itself: the volume, the speed or the page is as it was.
- **What went well once goes by itself the next time.** Ask for the same thing again, or for the same with another name ("open the issues of vue" after "open the issues of react"), and Freedive takes the steps that worked before without asking the model: 0.5 to 2 s where it took 5 to 8. The first time again the model looks at the end; after that nobody is asked. Before anything that sends, pays, deletes or asks, it stops for the model and for you, and after "no, not that" it forgets that way.
- **"The fifth one"** when only two fit in the window: Freedive goes straight to it.
- **It starts while you are still talking.** "Open YouTube and search for jazz piano": YouTube is open before the sentence is over, and the search goes in right behind it. In eight of nine requests spoken over real pages the first step came 0.25 to 2 s before the last word. Only what can be taken back and makes no sound is begun early, never sending, saving or deleting, and if the sentence ends another way it is undone. Switch it off under *Start while you talk*.
- **Say one thing after another.** "Play the first one", "full screen", "a bit quieter", said without waiting: each is done when the one before it is, and none is lost. "No, the third one" and "never mind" still change the one before. The volume and the brightness are changed at once, even while the model works on something longer. What waits is shown in both windows.
- **Call things by a part of their name.** "Play the fried rice one", "고양이 영상 눌러 줘": the one on the page that is called so is opened at once. With YouTube in front, "play some jazz" looks for it there and plays the first one; "no, the cat one" goes back and takes that.
- **Short commands that were misheard still work.** "창타다" is taken for "창 닫아", "sword by newest" for "sort by newest": Freedive goes through the other ways the recognizer could have read you, then what sounds nearly the same. In our tests with synthetic voices it understood 258 of 287 short commands instead of 206, and Hindi, which Apple writes in Latin letters, works at once now. Talk that is not for it stays talk, and nothing is ever deleted on a guess.
- **About a hundred more sites open by name**, from Velog and 29CM to Etsy, Mercari and Taobao, and many can be searched by name too.
- Sorting works in English in any words ("cheapest first", "sort by most reviews"), as do "the 3rd tab" and "유튜브 켜 봐라".
- **Talk the way you talk.** "Uh, okay so, turn it down a bit, it's way too loud", "아 맞다 10초만 앞으로 가 줘, 이거 너무 느리다": small words, thanks and reasons beside a request do not send it to the model. Of 14,000 ways we tried to put such a word beside an everyday request fewer than one in fifty still goes there. What does change the request ("in ten minutes", "just a little", "no, the other one") is heard as that.
- "Okay stop", "alright, just stop", "아 됐어 그만": a stop with a word beside it stops as well. More than half of the ways we tried did not.
- "Thanks" and "좋아" after something was done no longer cost a call to the model.
- **Apps by the name they have on your Mac.** "연락처 열어 줘" opens Contacts at once, and so for every installed app in your language.
- "Play Coldplay on YouTube" said in Korean finds it under its own name, and passes over the advertisement above it. Playing by name works in Chinese and Hindi too.
- "Write down: see you at seven" is typed as you said it, without the model. Anything to be worded, translated or tidied still goes to it.
- "Search for a wireless mouse" on a page that has a search box of its own uses that box instead of Google.
- "Stop" with nothing of Freedive's going on pauses the music or the video that is playing.

### Changed

- **Half the idle time between two steps.** On a Mac, Freedive now follows the screen while it works instead of taking a picture every so often, and asks the model as soon as the page stands there: 0.44 s after it came instead of 1 s. Ten real sites clicked through took 93 s instead of 125, most of what is left being the model. If more of the page comes while the model thinks, it is asked again with the whole of it. The screen is followed only while Freedive listens or works.
- When you say one of these, Freedive no longer waits out the pause at the end of a sentence: 0.26 s instead of 0.9 s. What could still go on ("search for cat … videos") is begun at the pause and put right if more comes.
- In *Ask if risky*, clicking a control you call by its exact name no longer asks first. Names that delete, send or pay still do.
- A key pressed many times for one command shows as one step, with the number beside it.

### Fixed

- On a Mac in another language than English an app you had excluded by its English name ("Notes") was not kept out while it is called "메모" there. Both names count now, and a click never lands on an excluded app's window that stands beside the one in front.
- There too, Freedive waited 2 s for an app that was in front already, and could take it for not having opened.
- A sentence in Korean ending in "어" was waited on for 2 s, as if it were going on.
- "Open Notes and make a new note" pressed the key in the app before when Notes did not come up.
- "엄마한테 문자 보내고 제주도 여행 블로그 찾아 줘" searched the blogs for all of these words. What you ask before the search is done first now.
- Pages with a link called "Fetching Data" or the like were taken to be loading, and waited for.
- Shortcuts with a sign in them did nothing on Windows (`Ctrl+/`, `Ctrl+,`), nor on Linux those with a bracket or a backtick.

## 0.9.1 - 2026-12-26

### Changed

- **Next to nothing while it waits.** With its windows closed, Freedive went on drawing the little cloud nobody saw, at 41% of a processor core on our Mac. Now it is 0.1%, with 80 MB less memory. While the panel is open the cloud takes about a third of what it did.
- **It opens sooner.** The window no longer waits for your shell profile: 0.73 → 0.61 s on our Mac, and 2.4 → 0.6 s with a slow profile. The first start after this update still waits once.
- **Less waiting between steps.** The time to look at what a click did now counts as part of the pause before the next one. Requests of many steps took up to 9% less time in replayed runs, with the same results.

### Fixed

- Asked which ones are on a list, it no longer goes over the list again when it has just told you.
- When a check of its picks turns out to be mistaken, it is brought up once, not twice.

## 0.9.0 - 2026-12-26

### Added

- **A model for the small jobs.** *Models* › *Background* chooses who notes what to remember between tasks: a low-cost model on the account you already use (the default), the main model, or any model you have connected. What you say goes to that service, screenshots do not. How the models did in our tests is shown beside them.
- With Antigravity, OpenCode or a live voice model as the main one, Freedive can now learn from the whole conversation too, not only from plain statements. Antigravity and OpenCode Go do it by themselves; for live voice, choose a model.

### Changed

- With Step Plan, noting what to remember now takes about a sixth of the cost it did, by the price list, with nothing missed in our tests.

## 0.8.1 - 2026-12-25

### Added

- **It remembers what you say about yourself.** "I'm on Netflix", "I can't eat shrimp", "I always use Naver Map": said once, on the way to something else or on its own, and later requests go by it. It is looked at only while nothing is running, so no request waits for it. See, change or delete it in *Settings › General › Memory*, say "forget that I use Netflix", or switch it off there. Passwords, card numbers, health, religion and politics are left out.
- **The way that worked last time.** When a request is like one that went well before, the model is told those steps and writes the whole way in one reply. The page it begins on opens while the model is still being asked.
- Live voice models know what is remembered too.

### Changed

- Doing the same thing a second time took about a tenth less time in our tests, and up to half where the way is short. A first time is about as quick as before.
- With a local server, Antigravity or a live voice model, only plain statements ("I subscribe to Netflix", your age) and habits are remembered: a question on the side would hold up your requests there.

### Fixed

- A web address with a space or with Korean letters in it was taken for the name of an app, which cost up to a minute.
- Long web addresses were cut off after 120 characters.
- "The cheapest one" could offer something you had said you cannot eat.
- Comparing several shops, the model could write down the right totals and still order from a dearer one. The cheapest by its own numbers is opened now.
- Something that was held back could be reported as done.

## 0.7.0 - 2026-12-25

### Added

- **Lists are checked item by item.** "Approve every claim that has a receipt": while the model plans, the same model judges each item of the list by itself. A press that does not agree is held and looked at again, and it is not called done while an item is missing.
- **Several pages read at once.** To compare or to look something up, Freedive reads up to ten pages behind the links in front of it side by side, without opening them one after the other. In a list that shows its details beside it, it goes through the items by itself.
- **Date and time fields in browsers.** The day, month and year of a date field are filled in; before, Freedive gave up on them.

### Changed

- **Step Plan answers sooner.** The first words come after about half a second, because they arrive while they are written. A reply that is no plan is noticed at once and asked for again.
- **What can be worked out is not left to the model:** which values are out of their range, what the numbers under a menu mean, which days overlap, which seats are side by side, and prices or dates that are struck out.
- An answer taken from several pages is worked out a second time before you get it. This costs one to two seconds.

### Fixed

- "Install Figma" did not notice that Figma was already there.
- A price or star limit you had asked for was held back once before it was set.
- A right "done" was sometimes refused because the model wrote it in another form.
- "Sort by rating and take the first one" could take the one that was first before sorting.
- Settings could be lost when the save was held back and the next page was opened.

## 0.6.0 - 2026-12-25

### Added

- **Longer requests, carried through.** Reading a page and answering, moving a table into a sheet, finding the cheapest one and putting it in the cart: Freedive now reads the page's text, does the sums itself and checks prices before it clicks.
- **"Play Demon Slayer."** Freedive asks once which service you watch on, remembers it, and goes straight there next time.
- **"Install Figma."** Apps in Homebrew's list are downloaded from their maker, checked and put in Applications, after one card (macOS).
- **A web page as a design (new, little tested in the real Figma).** "Clone the Naver front page in Figma" pastes the page as layers you can edit; "design a login screen" draws one.
- **Speech models that fit the language.** Where Apple's recognizer is missing, SenseVoice hears Korean, English and Chinese, ReazonSpeech Japanese and IndicWav2Vec Hindi. Each is smaller than the Whisper used before and makes fewer mistakes; all but the Hindi one are also two to five times as quick.
- **A second ear you already pay for.** OpenAI, Groq, OpenRouter, Mistral, xAI, Z.ai or Step Plan can write down only the sentences your Mac was unsure of. Off until you pick one in Settings › Voice.
- **Shortcuts to the right page:** blog reviews on Naver, your YouTube subscriptions, and searches on streaming services.

### Changed

- **Talk while it works.** Add something, change your mind or ask how far it is: the work goes on with it. "Okay, good" no longer interrupts anything.
- If you had the first Whisper model, it stays in use until the better one is downloaded.
- **Talk over it.** It no longer stops at its own voice from the speakers, hears "stop" through it more often, holds the next step while you change your mind, and works on when people in the room talk to each other.

### Fixed

- A saved Groq key was never used for speech, and choosing a cloud service sent every word and turned off the live preview.
- In Hindi, "stop", "yes" and "no" also work when Apple's recognizer writes them in Latin letters.
- After two slow answers, speech recognition could stay silent until Freedive was restarted.
- A search was taken for empty when its results came a moment later.
- An address meant for the browser's address bar was typed into the page's search box.
- Work was sometimes called done although the last click had been held back, or a list was still in the wrong order.

## 0.5.0 - 2026-12-24

### Added

- **A *Recommended* screen.** It shows which one or two subscriptions are enough and what each of them gives, and compares 15 popular models by our own times, task by task, and published scores. Both come with a decision model or without one, and one click sets them up. Models shows the pair that fits what you have and leads there.
- **Nine services with a row of their own:** OpenRouter, DeepSeek, xAI, Meta, Z.ai, Mistral, Groq, Cerebras and NVIDIA. More ready-made settings, too: Hugging Face, DeepInfra, SiliconFlow, Novita, SambaNova, StepFun and Xiaomi MiMo.
- **Four more plans through their own tools (new, little tested):** Grok Build, Kiro, Devin and Muse Code.

### Changed

- Every model and service has its own mark, in one color.

## 0.4.0 - 2026-12-24

### Added

- **Installers.** Every release now comes with a disk image for macOS, a setup for Windows (alpha) and an AppImage for Linux (beta).
- **Updates inside the app.** Settings › Advanced finds a new version and, where the copy can replace itself, downloads it and installs it when you quit. *Check daily* and *Install new versions by itself* are off until you turn them on.
- **One panel for everything.** `⌃Space` opens a small panel at the top of the screen that listens, shows each step and asks before what can't be undone.
- **Many more brains.** Gemini CLI, Copilot CLI, OpenCode, Cursor, Kimi Code and Qwen Code with their own sign-in; Step Plan, Alibaba, MiniMax and Ollama Cloud with a subscription key; Gemini Live; and ready-made settings for compatible services.
- **Quick clicks.** A small decision model finds a button you named while the brain is still planning. *Combos* recommends the pair that fits the plans you have.
- **Commands without a model.** Opening apps, scrolling, tabs, copy and paste, web searches and naming a button run at once, in five languages.
- **Speech recognized on your Mac** with Apple's own recognizer on macOS 26, and with local Whisper elsewhere. Music that is playing no longer drowns you out.
- **Workflows.** Say "save what you just did as a workflow" and replay it later, step by step.
- **Its own browser window** for web tasks, driven by voice or text.
- **Activity.** What Freedive did, how long it took and what it cost, with one click to clear it.
- **Work in the background (experimental, macOS)** and starting tasks from other AI tools over MCP.

### Changed

- Everyday steps you can undo no longer ask. Sending, deleting, paying and granting access still do.
- Subscription brains stay connected between steps, which takes seconds off each one.
- Every screen is redrawn, with shorter wording in all five languages.
- The app takes about half the space it did (334 MB on macOS).
- macOS 13 or later is needed, as Electron asks for.

### Fixed

- Clicks in Chrome and Safari no longer get lost, and menus and dragging work there.
- On Windows a leftover temporary folder no longer empties the model list.

## 0.3.0 - 2026-12-16

Source only.

- Every screen follows one design, and native dialogs speak all five languages.
- Setup takes two screens, and one Providers screen connects them all.
- You can change direction while it works, and moving the mouse hands control back.
- Freedive no longer hears its own voice, and never clicks its own windows.
- The first download of the speech model asks you first.

## 0.2.0 - 2026-12-15

Source only.

- The interface in English, Korean, Japanese, Chinese and Hindi.
- Guided setup for permissions, and provider status that says "Not checked yet" until it has checked.
- A floating panel on `⌃Space` with live transcripts.

## 0.1.0 - 2026-12-15

First public version, source only: your own API keys or the subscriptions you already pay for, a Stop that stops at once, approval before risky steps, push-to-talk, and nothing stored of your screen or voice.
