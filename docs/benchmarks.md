# Benchmarks

Small samples from one Mac (M2 Pro), normal speed tier, lowest reasoning. Expect yours to differ. The recommended pairs are in the [README](../README.md#combinations-that-work-well).

**No ranking against Skydive.** It has not been run on the same Mac with the same tasks. `pnpm race Skydive` does that on yours.

## Longer work

| Brain | Six web tasks in a row³ | Small Mac app tasks⁴ |
| --- | ---: | ---: |
| Ollama `gemma4:31b` | 6/6, 35.9 s | 34/35, median 4.9 s |
| Codex `gpt-6.1-terra` | 6/6, 40.1 s | 14/14, median 6.7 s |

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

<sub>¹ Take the VAT off a price, sort nine files into folders, fill in an order form, find the fastest-growing city in a table, copy an invoice total. Practice apps already open, Korean requests, M2 Pro, normal speed tier, lowest reasoning, one run each, 2026-12-24; the time until Freedive said it was done (before 2026-12-24 this table gave the time until the goal was met, which is shorter). The decision model is not asked in these. ² Requests that name a control, none of them used to set the marks for the last 14; Haiku did the first 22. Small samples from one Mac: expect yours to differ. How it was measured: [the errands](dev/records/TASK-72.md), [the models](dev/records/TASK-75.md), [these times](dev/records/TASK-76.md). ³ Time of all six together. ⁴ Seven kinds of task in a practice window: [TASK-77](dev/records/TASK-77.md).</sub>
