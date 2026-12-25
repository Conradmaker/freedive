# Benchmarks

Small samples from one Mac (M2 Pro), normal speed tier, lowest reasoning. Expect yours to differ. The recommended plans and models are in the [README](../README.md#recommended-plans).

**No ranking against Skydive.** It has not been run on the same Mac with the same tasks. `pnpm race Skydive` does that on yours.

## The five errands

Every model we considered recommending, on the same five errands¹, without a decision model. Scores are OSWorld 2.1 in percent, partial credit, as published; they were measured by others, on other tasks, and *offline* means only the tasks that need no internet.

| Model | Through | Reached | Mean time | OSWorld 2.1 |
| --- | --- | ---: | ---: | --- |
| Gemma 4 31B | Ollama Cloud | 5/5 | 3.5 s | – |
| GLM-5.3 Flash | Ollama Cloud | 5/5 | 4.7 s | – |
| DeepSeek V4.1 Flash | Ollama Cloud | 5/5 | 5.4 s | – |
| Claude Sonnet 5.6 | Claude plan | 5/5 | 5.7 s | 89.1 offline, [llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) |
| Claude Opus 5.6 | Claude plan | 5/5 | 5.8 s | 89.9 offline, [llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) |
| Muse Ember 1.1 | OpenCode Go | 5/5 | 5.9 s | 75.7, [Meta](https://research.meta.ai/blog/muse-ember-1.1) |
| GPT-6.1 Terra | ChatGPT plan | 5/5 | 6.5 s | 74.2 offline, [Google](https://deepmind.google/models/model-cards/gemini-4-hydrogen/) |
| Step 5 | Step Plan | 5/5 | 6.5 s | – |
| Claude Haiku 5.5 | Claude plan | 5/5 | 8.0 s | 72.4 offline, [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) |
| DeepSeek V4.1 Flash | MiniMax plan | 5/5 | 9.3 s | – |
| Kimi K3.2 Flash | OpenCode Go | 5/5 | 10.0 s | – |
| Hy4 Flash | OpenCode Go | 5/5 | 10.2 s | 68.1, [llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) |
| GPT-6.2 Sol | ChatGPT plan | 5/5 | 11.9 s | – |
| Gemini 4 Argon | OpenCode Go | 5/5 | 13.8 s | 74.7 offline, [Google](https://deepmind.google/models/model-cards/gemini-4-carbon/) |
| MiniMax M3.1 Flash | OpenCode Go | 5/5 | 15.5 s | – |
| Grok 4.7 | OpenCode Go | 5/5 | 26.1 s | – |
| GPT-6 Luna | OpenCode Go | 4/5 | 11.4 s | 48.9 offline, [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) |
| GPT-6 Luna | ChatGPT plan | 4/5 | 21.9 s | as above |
| Inkling 2 Small | Ollama Cloud | 3/5 | – | – |
| Qwen3.8 Flash | OpenCode Go | 1/5 | – | – |

Not recommended: what missed one, and Grok 4.7, the slowest. The Mac was in use beside the Luna run on the ChatGPT plan, so its time says little; the errand it missed, taking off the VAT, it called done. Where a score comes from llm-stats.com, the maker's own page with the number could not be opened.

Errand by errand, in seconds. Sorting nine files is most of the difference: it takes many steps, and a model that plans several at once needs fewer rounds.

| Model | VAT off a price | Nine files | Order form | Fastest-growing city | Invoice total | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Gemma 4 31B | 1.3 | 8.1 | 2.9 | 2.0 | 3.3 | 3.5 |
| GLM-5.3 Flash | 1.3 | 13.0 | 2.6 | 3.4 | 3.3 | 4.7 |
| DeepSeek V4.1 Flash | 1.8 | 16.0 | 2.6 | 4.0 | 2.8 | 5.4 |
| Claude Sonnet 5.6 | 2.7 | 13.9 | 3.7 | 4.1 | 3.9 | 5.7 |
| Claude Opus 5.6 | 2.2 | 13.4 | 4.1 | 4.5 | 4.6 | 5.8 |
| Muse Ember 1.1 | 2.9 | 12.6 | 4.2 | 5.0 | 5.0 | 5.9 |
| GPT-6.1 Terra | 2.8 | 14.2 | 4.2 | 6.4 | 4.9 | 6.5 |
| Step 5 | 3.4 | 12.6 | 4.6 | 6.8 | 4.9 | 6.5 |
| Claude Haiku 5.5 | 3.2 | 22.6 | 4.0 | 4.5 | 5.7 | 8.0 |
| Kimi K3.2 Flash | 11.0 | 21.1 | 5.3 | 7.8 | 4.7 | 10.0 |
| Hy4 Flash | 8.9 | 19.0 | 4.4 | 9.4 | 9.3 | 10.2 |
| GPT-6.2 Sol | 9.4 | 17.8 | 9.7 | 11.7 | 10.8 | 11.9 |
| Gemini 4 Argon | 8.7 | 23.1 | 15.8 | 13.0 | 8.4 | 13.8 |
| MiniMax M3.1 Flash | 11.5 | 28.6 | 5.6 | 9.3 | 22.8 | 15.5 |

## Longer work

| Brain | Six web tasks in a row³ | Small Mac app tasks⁴ |
| --- | ---: | ---: |
| Ollama `gemma4:31b` | 6/6, 35.9 s | 34/35, median 4.9 s |
| Codex `gpt-6.1-terra` | 6/6, 40.1 s | 14/14, median 6.7 s |

## Long requests

Requests over several pages and apps, with what a person does meanwhile: "네이버 들어가서 진관사 블로그 후기 찾아줘", "귀멸의 칼날 틀어줘" (which service?), "피그마 깔아줘", "피그마에 네이버 메인페이지 클론해서 프레임 만들어줘", a table moved into a sheet, the cheapest one into the cart, and "아 그리고 흰색으로" said halfway. One round each on 2026-12-24, on practice pages⁵:

| Set | Tasks | Gemma 4 31B (Ollama Cloud) | Step 5 (Step Plan) | GPT-6.1 Terra (ChatGPT plan) |
| --- | ---: | ---: | ---: | ---: |
| Main | 13 | **13/13**, median 3.2 s | **13/13**, 5.8 s | **13/13**, 11.6 s |
| Held out | 9 | **9/9**, 3.3 s | **9/9**, 4.7 s | – |
| Fresh | 9 | **9/9**, 3.3 s | **9/9**, 5.8 s | – |
| Last | 9 | **9/9**, 3.3 s | **9/9**, 5.5 s | – |

None of these runs said it was done when it was not. With 0.5.0 Gemma reached 5 of the 13 main tasks, called 6 of the others done, and took 169 s for all of them, against 50 s now.

**What to expect of a request nobody tried before is lower.** Three sets were written after the engine and run once before anything was changed for them: Gemma reached 6/9 each time. Step came after what Gemma had brought up was fixed, and reached 7/9, 7/9 and 8/9 at its first try. The table shows all of them after those faults were fixed (one of the last nine was the bench's own, another partly).

The earlier tasks did not get slower. Run in turn with 0.5.0 on the same evening (Gemma with `clef-2`; the number of rounds differs):

| Earlier tasks | 0.5.0 | Now |
| --- | ---: | ---: |
| The five errands, all five together | 5/5 in each of 10 rounds, mean 16.0 s | 5/5 in each of 6 rounds, mean 15.5 s |
| Seven small Mac app tasks, all seven together | 24/26, mean 30.6 s | 40/42, mean 30.0 s |

Runs in which the Dock lay over the practice window are left out. All four misses in the second row are the same task: a list put in order by dragging, called done while it was still wrong. The two in the right column came before that was fixed; since then it was right 8 times out of 8, and takes about a second longer because the order is checked.

## Picking the right ones

Work that needs care more than clicks, on practice sites: "approve the claims that have a receipt", "which swimming class in the evening costs the two of us least", "put the paper on hold while we are away". Each has something to trip over: a name that is nearly the same, one that is done already, a number on another page. Measured on 2026-12-25 with Step 5 (Step Plan) and `clef-2`, in a headless browser.

**Requests nobody had tuned for.** Four sets of ten were written before the engine had seen them and run once on each version. This is what to expect of a new request:

| Set | 0.6.0 | The engine at that time |
| --- | --- | --- |
| Unseen | 5 of 10, 4 wrongly called done, 188 s | 6 of 10, 1 wrongly, 150 s |
| Final | 3 of 10, 7 wrongly, 94 s | 5 of 10, 5 wrongly, 82 s |
| Closing | 2 of 10, 7 wrongly, 167 s | 3 of 10, 5 wrongly, 115 s |
| Blind, on nearly the version released | 3 of 10, 4 wrongly, 89 s | **7 of 10, 2 wrongly, 110 s** |

The blind set was written by another agent and not read before it was run. More came out right and it took longer: the median went from 6.2 to 10.4 s, because pages are read and items checked where 0.6.0 answered at once. Ten tasks run once each are few; take a difference of one or two for chance.

**The same tasks after their faults were fixed**, one round each, just before release; two small fixes came after it:

| Set | Right | Wrongly called done | Median | All of it | Model calls |
| --- | --- | --- | --- | --- | --- |
| Basic | 13 of 13 | 0 | 5.0 s | 52.4 s | 34 |
| Held-out | 8 of 9 | 0 | 6.8 s | 46.2 s | 30 |
| Fresh | 8 of 9 | 1 | 4.0 s | 38.9 s | 18 |
| Last | 9 of 9 | 0 | 4.7 s | 41.5 s | 23 |
| Long | 11 of 11 | 0 | 6.6 s | 70.2 s | 34 |
| Unseen | 9 of 10 | 1 | 9.5 s | 108.5 s | 56 |
| Final | 10 of 10 | 0 | 8.3 s | 77.7 s | 42 |
| Closing | 7 of 10 | 3 | 6.8 s | 96.8 s | 51 |
| Blind | 8 of 10 | 2 | 7.0 s | 85.9 s | 45 |
| **Together** | **83 of 91** | **7** | | | |

What still goes wrong is mostly a table read wrongly: who works which shift, or who changed their order in a chat. Other brains were hardly measured with this version, and the check of each item does not run with subscription tools such as Codex or Claude Code.

A date field in a real Chrome window: given up after 35.6 s before, filled in now, 17.1 s for the whole task (one run each).

## Remembering, and going the same way again

Step Plan `step-5` on 2026-12-25, practice pages, one run each.

| What it kept from short talks | Kept | Kept too much | In the next prompt when it mattered |
| --- | ---: | ---: | ---: |
| 24 facts in talks written by someone who had not seen the rules, first run | 21 | 4 | 21/23 |
| The same talks after the rules were mended | 24 | 1 | 23/23 |
| `gpt-6-luna` (Codex), 15 facts in our own talks | 15 | 0 | 9/9 by words |

The first row is the one to expect: the others were seen before. Writing a talk down takes 1.3 s with Step Plan and 3.5 s with Codex, while nothing else runs; a request itself spends under half a millisecond on memory (M2 Pro).

| The same tasks | First time | Second time |
| --- | ---: | ---: |
| 13 everyday tasks | 57.4 s | 57.6 s |
| 9 others | 49.0 s | 38.5 s |
| 11 long ones | 73.6 s | 63.0 s |

What gains is a short way to a known page (7.2 → 3.1 s); a task that is mostly reading does not. A first time is no quicker: beside 0.7.0 in the same minutes, 73 tasks took 562 s and 270 calls against 567 s and 274, and each reached 66. Making prompts shorter gave nothing: Step 5 begins to answer as soon with 7,000 tokens as with 3,000.

## Talking over it

What happens when people talk while Freedive works, and while it talks. The Mac's voices are mixed into one microphone signal, played in real time into the real voice path and Apple's recognizer, while a brain that answers every 0.7 s stars fourteen photos one by one. Freedive's own sentences come back into the microphone 25, 15 or 6 dB below the person's voice. Forty cases in Korean and English, two rounds each on 2026-12-25, against 0.5.0 (`tests/live/voice-overlap-live.test.ts`, no key needed).

| | 0.5.0 | Now |
| --- | ---: | ---: |
| All cases | 60/80 | **73/80** |
| "No, a heart instead" and additions reach the brain | 32/36 | 32/36 |
| … steps still pressed the old way while the person spoke | 125 | **19** |
| "Stop" stops the work | 10/16 | **13/16** |
| It goes on when nobody spoke to it (its own echo, talk in the room, "good, go on") | 18/24 | **24/24** |
| "How far are you?" is answered while it works | 0/4 | **4/4** |

A request in a quiet room is as quick as before: from the last sound to the final words 260 ms, against 259 ms.

What is left: with its own voice only 6 dB below the person's, which is half as loud, an English "Stop" was never heard, and once in two rounds at 15 dB. A Korean 하트 comes out as 카트 or 파트 when another voice nearly as loud lies over it. The faults were found with these same cases, so expect less of new ones. These are synthetic voices mixed by a computer; a real room, speaker and microphone were not measured.

## Hearing the words

Which recognizer makes the fewest mistakes on a computer. Twenty short sentences per language read aloud by people ([FLEURS](https://huggingface.co/datasets/google/fleurs), CC BY 4.0), once in a quiet room and once with another person talking 10 dB lower. A cell shows the share of letters that were wrong, quiet and with talk; below it the median time for one sentence. MacBook with 16 GB, 2026-12-25 (`tests/live/stt-compare-live.test.ts`).

| | Korean | English | Japanese | Chinese | Hindi | Size |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Apple, macOS 26 (asked first) | **3.9 / 8.3%**<br>139 ms | 4.7 / 13.9%<br>152 ms | **6.0** / 15.2%<br>201 ms | 8.7 / 26.0%<br>200 ms | 6.7 / **9.6%**\*<br>220 ms | in macOS |
| **SenseVoice Small** | 6.4 / 12.0%<br>295 ms | **3.6 / 8.8%**<br>198 ms | 9.5 / 16.4%<br>326 ms | **7.3 / 24.3%**<br>257 ms | – | 240 MB |
| **ReazonSpeech** | – | – | 8.4 / **13.7%**<br>230 ms | – | – | 169 MB |
| **IndicWav2Vec** | – | – | – | – | **2.4** / 22.9%<br>1,088 ms | 197 MB |
| Whisper Base (used before) | 13.4 / 24.7%<br>622 ms | 6.6 / 15.1%<br>673 ms | 26.5 / 37.1%<br>695 ms | 20.2 / 39.8%<br>580 ms | 54.0 / 62.5%<br>644 ms | 280 MB |

\* Apple writes Hindi in Latin letters; compared by consonants, so not the same measure as the others.

The bold models are what *Auto* takes when Apple's recognizer cannot answer: an older macOS, Windows, Linux, or *Only the model below*. SenseVoice holds 0.5 GB of memory and opens in 1.9 s, Whisper Base 1.5 GB and 3.4 s. Speed on Windows and Linux was not measured.

- **Tried and left out:** a Korean Zipformer (85 MB; 25.6 / 31.8%), Moonshine Base for English (67 MB; 7.1 / 18.5%), and SenseVoice as a second opinion on sentences Apple was unsure of, which helped about as often as it hurt.
- **Step Plan as the second ear**, six of the same sentences per language: English 0.0 / 6.3%, Japanese 4.6 / 3.9%, Chinese 6.8 / 7.7%, about 0.6 s. It is weak in Korean (one of three) and writes Hindi in English. On the same six Apple had 5.2 / 9.8%, 5.2 / 20.0% and 10.1 / 23.3%. The other services were not measured.
- These are read sentences, not commands, and few of them: a difference of one or two points means nothing.

## Decision models

The same eight requests on public websites with twelve brains, each without and with a decision model in turn. What it speeds up is the first click, where it was sure which control was meant (half of these with `jev-1.16` and `clef`, a third with `clef-2`):

| Decision model | Finds the named control² | Answers in | First click, where sure | Whole request, median gain |
| --- | ---: | ---: | ---: | ---: |
| `jev-1.16` (OpenCode Go) | 31/36 | 0.52 s | 2.7 → **1.2 s** (47 pairs, sooner in 43) | 0.4 s |
| `clef` (Ollama Cloud) | 31/36 | 0.52 s | 3.0 → **1.4 s** (12 pairs, sooner in 12) | 0.75 s |
| `clef-2` (Ollama Cloud) | 30/36 | 0.68 s | 3.8 → **1.7 s** (34 pairs, sooner in 30) | 0.35 s |
| Claude Haiku (Claude plan) | 20/22 | 0.78 s | 3.3 → 2.9 s (2 pairs, Codex) | not enough runs |

None of them pressed a wrong control in these runs (Claude Haiku did once the day before). It changes nothing where it is not sure, or where typing is the work, and it helps a slow brain more than a quick one. It gets your words and the names of the controls on screen, never the picture: with `clef` beside another company's brain, those go to Ollama too. *An earlier version of the README said that `clef-2` halves the whole request with Codex. Measured again, it did not.*

## Ten more brains

Eight small goals on practice screens and eight public websites three times over; the times are medians of the small goals:

| Brain | Reached | First action | To the end |
| --- | ---: | ---: | ---: |
| Inkling 2 Small | 30/32 | 0.8 s | 3.8 s |
| DeepSeek V4.1 Flash 1214 | 32/32 | 0.7 s | 4.6 s |
| Step 5 | 31/32 | 1.3 s | 6.1 s |
| Muse Ember 1.1 | 32/32 | 1.6 s | 7.0 s |
| Claude Haiku | 32/32 | 1.2 s | 7.0 s |
| GPT-6 Luna (Codex) | 76/80 | 2.0 s | 10.0 s |
| Hy4 Flash | 32/32 | 3.3 s | 12.7 s |
| SubQ Savant 1.4 Free | 31/32 | 3.8 s | 14.5 s |
| Beam Contributor | 26/32 | 7.5 s | 23.0 s |
| MiniMax M3.1 Flash | 32/32 | 7.9 s | 24.9 s |

For comparison, Ollama `gemma4:31b` did the small goals 8/8 in 0.6 s and 3.1 s. Beam Contributor is free because it [trains on what you send](https://opencode.ai/docs/go/): not for your own screen.

<sub>¹ Take the VAT off a price, sort nine files into folders, fill in an order form, find the fastest-growing city in a table, copy an invoice total. Practice apps already open, Korean requests, M2 Pro, normal speed tier, lowest reasoning, one run each, 2026-12-24; the time until Freedive said it was done (before 2026-12-24 this table gave the time until the goal was met, which is shorter). The decision model is not asked in these. ² Requests that name a control, none of them used to set the marks for the last 14; Haiku did the first 22. Small samples from one Mac: expect yours to differ. How it was measured: [the errands](dev/records/TASK-72.md), [the models](dev/records/TASK-75.md), [these times](dev/records/TASK-76.md). ³ Time of all six together. ⁴ Seven kinds of task in a practice window: [TASK-77](dev/records/TASK-77.md). ⁵ Our own pages under the names of the real sites, in a hidden browser: nothing is bought, played or installed, and the person's part is scripted (`tests/live/complex-bench-live.test.ts`). Real sites are slower and change; pasting into the real Figma and installing a real app were not tried.</sub>
