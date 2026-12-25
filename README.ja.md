<div align="center">

<a href="README.md">English</a> · <a href="README.ko.md">한국어</a> · <b>日本語</b> · <a href="README.zh.md">中文</a> · <a href="README.hi.md">हिन्दी</a>

<p><img src="resources/icon.png" width="88" alt="" /></p>

# Freedive

### 話すだけ。あとは見ているだけ。

いつものアプリで、Freedive が代わりにクリックし、入力し、スクロールします。<br />リスクのある操作は先に確認。すでに契約している AI プランで動きます。

[![Release](https://img.shields.io/github/v/release/Conradmaker/freedive?label=release&color=0a84ff)](https://github.com/Conradmaker/freedive/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Conradmaker/freedive/ci.yml?branch=main&label=CI)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**[ダウンロード](https://github.com/Conradmaker/freedive/releases/latest)** macOS · Windows · Linux

<p><img src="docs/readme/ja.webp" width="860" alt="Freedive がメールを読んで打ち合わせをカレンダーに入れ、返信を書いて送信前に確認する様子" /></p>

</div>

OpenAI Skydive に代わるオープンソースのアシスタントです。どのモデルでも、どのデスクトップでも使えます。どこからでも <kbd>⌃</kbd> <kbd>Space</kbd> を押して、話すか入力してください。画面の上にある小さなパネル、それだけです。

## こんなふうに話しかけます

| こう言うと | こう動きます |
| --- | --- |
| 「佐藤さんの打ち合わせをカレンダーに入れて」 | メールを読み、カレンダーを開いて予定を追加します。 |
| 「行けますって返信して」 | 返信を書き、送る前に確認します。 |
| 「別のアカウントで」 | 作業の途中でも、そこから切り替えて続けます。 |
| 「保存ボタンはどこ？」 | 丸で囲むだけ。クリックはお任せします。 |
| 「閉じたタブを開いて」 | モデルを使わず、すぐに実行します。[即時コマンドの一覧](docs/commands.md) |
| 「音声入力開始」 | その先は、話したとおりに入力します。 |

## できること

- **先に確認します。** 文字の編集やアプリの起動はそのまま行います。送信、削除、支払いは許可をもらってから。はい・いいえのほか、別のやり方を伝えることもできます。
- **いつでも、あなたの手が優先。** マウスを動かすかキーを打てば、すぐに手を離します。`Esc` を2回押せば、すべて止まります。
- **モデルは、いつものもので。** ChatGPT・Claude・Google のプラン、API キー、ローカルモデルをつなげます。
- **画面も音声も保存しません。**ローカルモデルなら、何もパソコンの外に出ません。
- **したことを見せます。** *履歴*には、依頼ごとの手順、かかった時間、誰が許可したかが残ります。
- **話したことを覚えます。** Netflix で見ている、エビが食べられない、と一度言えば、次の依頼から反映します。内容はこのパソコンに保存され、*設定 › 一般 › メモリ*で確認や削除ができます。依頼のときはモデルも一緒に読みます。
- **直すのは一度だけ。** 直した内容はワンクリックで次回も使えます。「メールの署名は山田」のようなルールを自分で書くこともできます。
- **ほかのエージェントからも頼めます。** Claude Code や Codex などの MCP クライアントが画面操作を依頼できます。確認のルールは同じです。ソースから `electron . --cli mcp` で起動します。

<table>
<tr>
<td width="50%"><a href="site/public/app/ja/activity-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/ja/activity-dark.webp" /><img src="site/public/app/ja/activity-light.webp" alt="履歴：手順、時間、誰が許可したか" /></picture></a></td>
<td width="50%"><a href="site/public/app/ja/models-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/ja/models-dark.webp" /><img src="site/public/app/ja/models-light.webp" alt="モデル：プラン、API キー、ローカルサーバーを一覧で" /></picture></a></td>
</tr>
<tr>
<td align="center"><sub>履歴：手順、時間、誰が許可したか</sub></td>
<td align="center"><sub>モデル：プラン、API キー、ローカルサーバーを一覧で</sub></td>
</tr>
</table>

## インストール

[**最新リリース**](https://github.com/Conradmaker/freedive/releases/latest)から、お使いのシステム用のファイルをダウンロードしてください。

| システム | ファイル | 初めて開くとき |
| --- | --- | --- |
| **macOS 13 以降**、Apple シリコン | `.dmg` | Apple の署名はまだありません。一度開いてから、*システム設定 › プライバシーとセキュリティ › このまま開く* を選びます。 |
| **Windows 10 / 11**、アルファ | `.exe` | SmartScreen の画面で *詳細情報 › 実行* を選びます。 |
| **Linux**（X11、64ビット）、ベータ | `.AppImage` | ファイルに実行権限を付けます。Wayland ではリハーサルのみです。 |

初回に聞かれるのは、画面へのアクセス、モデル、ショートカットの3つだけです。**試す**を押すと、内蔵のデモがすぐにスクロールをリハーサルします。キーは不要で、何も送らず、何も触りません。うまく動かないときは、**診断**で足りないものを確認できます。

新しいバージョンは *設定 › 詳細設定 › アップデートを確認* で探せます。変更点は[変更履歴](CHANGELOG.md)にあります。

<sub>グローバルショートカットが使えないデスクトップ（Wayland の GNOME や一部のタイル型環境）では、自分で割り当ててください。`freedive --listen` がショートカットの代わりになり、`freedive --stop` でセッションを終えます。</sub>

<details>
<summary><b>ソースから動かす</b></summary>

Node.js 24 以降と pnpm が必要です。

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

</details>

## 仕組み

1. **見る。** 今使っている画面のスクリーンショット1枚と、そこにあるボタンの名前を読み取ります。Webページについて聞かれたときは、その文章も読みます。
2. **決める。** モデルが次の手順を書き出すそばから受け取り、計画が終わる前に最初のクリックを始めます。
3. **動く。** 1手ごとに画面が思いどおり変わったかを確かめ、続けるかやり直すかを決めます。

終わるまで、または止めてと言われるまで繰り返します。詳しくは[設計](docs/architecture.md)をご覧ください。

## モデルを選ぶ

ChatGPT、Claude、Google の公式ツールをそのまま動かし、ログイン情報はコピーしません。大きなモデルが作業し、隣の小さな*判断モデル*が指定のボタンを探すので、計画が終わる前に最初のクリックができます。

<a href="site/public/app/ja/recommended-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/ja/recommended-dark.webp" /><img src="site/public/app/ja/recommended-light.webp" width="100%" alt="おすすめ：相性のよいプランと、モデルごとの時間" /></picture></a>

### すぐ選ぶなら

| やりたいこと | 選ぶもの | つなぐもの | 時間¹・点数² |
| --- | --- | --- | ---: |
| Claude のプランを使いたい | **Claude Sonnet 5.6** + `clef` | Claude、Ollama Cloud | 5.7&#8288;秒 · 89.1 |
| ChatGPT のプランを使いたい | **GPT-6.1 Terra** + `clef` | ChatGPT、Ollama Cloud | 6.5&#8288;秒 · 74.2 |
| プラン一つで最も速く | **Gemma 4 31B** + `clef` | Ollama Cloud | 3.5&#8288;秒 |
| 点数が最も高いもの | **Claude Opus 5.6** + `jev-1.16` | Claude、OpenCode Go | 5.8&#8288;秒 · 89.9 |
| このコンピュータの中だけで | **Qwen 3.5 4B** | Ollama または LM Studio | 未測定 |

### おすすめのプラン

プランは一つで十分、多くても二つです。アプリの**おすすめ**画面とモデルのボタンに、お持ちのプランに合うものから並びます。ワンクリックでメインのモデルとクイッククリックが一緒に変わります。

**判断モデルと一緒に**

| プラン | メインのモデル | 判&#8288;断&#8288;モ&#8288;デ&#8288;ル | こんなときに |
| --- | --- | --- | --- |
| **Claude** + **Ollama Cloud** | Claude Sonnet 5.6、Gemma 4 31B、Claude Opus 5.6 | `clef` | まずはこれ、確実で動き出しも速い |
| **ChatGPT** + **Ollama Cloud** | GPT-6.1 Terra、Gemma 4 31B、GPT-6.2 Sol | `clef` | ChatGPT をすでに使っているなら |
| **OpenCode Go** | Muse Ember 1.1、Kimi K3.2 Flash、Hy4 Flash | `jev-1.16` | 一つのプランに両方のモデル |
| **Ollama Cloud** | Gemma 4 31B、GLM-5.3 Flash、DeepSeek V4.1 Flash | `clef` | キー一つで両方、実測で最速 |
| **Claude** + **OpenCode Go** | Claude Sonnet 5.6、Muse Ember 1.1、Claude Opus 5.6 | `jev-1.16` | 一番よく当てた判断モデルを Claude と一緒に |
| **Step Plan** + **Ollama Cloud** | Step 5、Gemma 4 31B | `clef` | お使いの Step Plan に判断モデルを追加 |

**LLM だけ**、次の候補：プランに判断モデルがないとき

| プラン | メインのモデル | こんなときに |
| --- | --- | --- |
| **Claude** | Claude Sonnet 5.6、Claude Opus 5.6 | 判断モデルの代わりに Claude Haiku がボタンを探す |
| **ChatGPT** | GPT-6.1 Terra、GPT-6.2 Sol | メインのモデルがボタンも探す |
| **Claude** + **ChatGPT** | Claude Sonnet 5.6、GPT-6.1 Terra | 片方の上限に達したら、もう片方へ |
| **MiniMax** | DeepSeek V4.1 Flash、MiniMax M3.1 Flash | キー一つでモデル二つ、ゆっくりでも最後まで |

### おすすめのモデル

プランやキーを問わず、よく使われていて手に入れやすいモデルです。測定したモデルは、どれも練習用の課題5つ¹をすべてやり遂げました。OSWorld&nbsp;2.1² は発表された点数で、こちらで測ったものではありません。

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/models-ja-dark.svg" /><img src="docs/readme/models-ja-light.svg" width="100%" alt="14 モデルの課題ごとの平均時間と OSWorld 2.1 の点数。最も速いのは Gemma 4 31B で 3.5 秒、点数が最も高いのは Claude Opus 5.6 で 89.9。" /></picture>

<details>
<summary><b>各モデルを使える場所と、組み合わせる判断モデル</b></summary>

| モデル | 判&#8288;断&#8288;モ&#8288;デ&#8288;ル | 時間¹ | OSWorld&nbsp;2.1² | 使える場所 |
| --- | --- | ---: | ---: | --- |
| **Gemma 4 31B** | `clef` | 3.5&#8288;秒 | – | Ollama Cloud、OpenRouter |
| **GLM-5.3 Flash** | `clef` | 4.7&#8288;秒 | – | Ollama Cloud、Z.ai、OpenCode Go、OpenRouter |
| **DeepSeek V4.1 Flash** | `clef` | 5.4&#8288;秒 | – | Ollama Cloud、MiniMax、DeepSeek、OpenCode Go |
| **Claude Sonnet 5.6** | `jev-1.16` | 5.7&#8288;秒 | 89.1 | Claude、Anthropic API、OpenRouter |
| **Claude Opus 5.6** | `jev-1.16` | 5.8&#8288;秒 | 89.9 | Claude、Anthropic API、OpenRouter |
| **Muse Ember 1.1** | `jev-1.16` | 5.9&#8288;秒 | 75.7 | OpenCode Go、Meta API、Muse Code、OpenRouter |
| **GPT-6.1 Terra** | `jev-1.16` | 6.5&#8288;秒 | 74.2 | ChatGPT、OpenAI API、OpenRouter |
| **Step 5** | `jev-1.16` | 6.5&#8288;秒 | – | Step Plan、OpenCode Go、OpenRouter |
| **Claude Haiku 5.5** | `jev-1.16` | 8.0&#8288;秒 | 72.4 | Claude、Anthropic API、OpenCode Go、OpenRouter |
| **Kimi K3.2 Flash** | `jev-1.16` | 10.0&#8288;秒 | – | OpenCode Go、Kimi Code |
| **Hy4 Flash** | `jev-1.16` | 10.2&#8288;秒 | 68.1 | OpenCode Go、OpenRouter |
| **GPT-6.2 Sol** | `jev-1.16` | 11.9&#8288;秒 | – | ChatGPT、OpenAI API、OpenRouter |
| **Gemini 4 Argon** | `gemini-decision-2` | 13.8&#8288;秒 | 74.7 | OpenCode Go、Gemini API、OpenRouter |
| **MiniMax M3.1 Flash** | `jev-1.16` | 15.5&#8288;秒 | – | OpenCode Go、MiniMax、Ollama Cloud、OpenRouter |
| **Qwen 3.5 4B** | – | – | – | このパソコン：Ollama、LM Studio |

</details>

- **判断モデルなしでも使えます**：**LLM だけ**を選ぶと、メインのモデルがボタンも探します。
- **上限に達しても続ける**：モデルを2つつないでおくと、別のモデルが引き継ぎます。画面もその会社に送られます。
- **このコンピュータの中だけ**：`qwen3.5:4b` などのローカルモデルには 16 GB のメモリが必要です。この課題ではまだ測定していません。
- **最初のクリックが速くなります**：判断モデルに確信があるとき、最初のクリックまでの時間は `jev-1.16` で 2.7 秒から 1.2 秒に、`clef` で 3.0 秒から 1.4 秒に縮まりました。依頼全体では 0.4–0.75 秒短くなります。
- **判断モデルは画面を見ません**：届くのは言葉と画面のボタンの名前だけで、画面そのものは送られません。作業するモデルと別の会社のものなら、その会社にもこの内容が届きます。

詳しくは[ベンチマーク](docs/benchmarks.md)をご覧ください。

<sub>¹ 価格から消費税を引く、ファイル9個を整理する、注文フォームに入力する、表から最も伸びた都市を探す、請求書の合計を書き写す。練習用アプリに韓国語で依頼し、M2 Pro、通常の速度、最も低い推論レベル、判断モデルなしで1回ずつ測定（2026-12-24）。Mac 1台での小さなサンプルなので、環境によって変わります。<br>² 発表された点数（%、部分点）で、テストの範囲は少しずつ違います。出典：[Google](https://deepmind.google/models/model-cards/gemini-4-hydrogen/) (Terra), [Google](https://deepmind.google/models/model-cards/gemini-4-carbon/) (Argon), [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) (Haiku), [Meta](https://research.meta.ai/blog/muse-ember-1.1) (Muse Ember)、[llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) (Sonnet, Opus, Hy4)。</sub>

<details>
<summary><b>モデルをつなぐ方法のすべて</b></summary>

| モデル | つなぎ方 | 必要なもの |
| --- | --- | --- |
| **Codex CLI** | 公式 `codex` CLI | サインイン済みの ChatGPT プラン |
| **Claude Code CLI** | 公式 `claude` CLI | サインイン済みの Claude プラン |
| **Antigravity CLI** | 公式 `agy` CLI | サインイン済みの Google アカウント |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | 公式 CLI（ACP） | 各ツールのサインイン（Google、GitHub Copilot、opencode のプロバイダー） |
| **Cursor** · **Kimi Code** · **Qwen Code** | 公式 CLI（ACP） | Cursor、Kimi、Qwen のサインイン |
| **Grok Build** · **Kiro** · **Devin** · **Muse Code** | 公式 CLI（ACP） | SuperGrok、Kiro、Devin、Meta のサインイン |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | プラン専用の API | プラン専用のキー |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **OpenRouter** · **DeepSeek** · **xAI** · **Meta** · **Z.ai** · **Mistral** · **Groq** · **Cerebras** · **NVIDIA** | API | 各サービスのキー |
| **ローカル・互換サーバー** | Ollama, LM Studio, llama.cpp, vLLM, Vercel AI Gateway, Together, Fireworks, Hugging Face, DeepInfra, SiliconFlow, Novita, SambaNova, StepFun, Xiaomi MiMo, Gemini, Moonshot (Kimi), Alibaba (Qwen) | ローカルサーバーは自動で見つかるので不要。それ以外はサービスのキー |

詳しくは[モデルとプラン](docs/providers.md)へ。

</details>

## 安全性

- リスクのある操作は確認を待ちます。削除、終了、ウインドウやタブを閉じる操作は毎回確認します。
- パスワード欄は決して操作しません。1Password や銀行など、除外したアプリの前では止まります。
- 画面の文字はデータとして読むだけです。ウェブページが指示を出すことはできません。
- まず様子を見たいときは *設定 › 安全性 › リハーサルのみ* をオンに。クリックする場所をポインターで見せるだけで、何も押しません。
- macOS では、*バックグラウンドで作業*（実験的）をオンにすると、ほかのアプリを使っている間も頼んだウインドウで作業を続けます。このときはマウスを動かしても止まりませんが、`Esc` 2回での停止は変わりません。

安全性の設計と問題の報告方法は[セキュリティ](SECURITY.md)にあります。

## Skydive ではだめなの？

先に登場したのは OpenAI の Skydive です。Freedive は、どのモデルでも、どのデスクトップでも使えるオープンソース版です。

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Skydive | Freedive |
| --- | --- | --- |
| ソース | 非公開 | 公開、MIT ライセンス |
| 対応 OS | macOS（Windows は予定） | macOS、Linux、Windows |
| モデル | OpenAI のみ | ChatGPT・Claude・Google のプラン、各種 API、ローカル |
| オフライン | 不可 | ローカルモデルで可能 |
| 音声認識 | プランの利用量を消費 | 無料、手元のパソコンで認識 |
| 利用量 | プランの中に隠れている | 時間、送った画面、トークンをセッションごとに表示 |
| 手動操作 | マウスで一時停止。一部の操作は続くことがある | マウスでもキーでも、入力の途中でもすぐ停止 |

## 開発

```bash
pnpm verify        # 型チェック、リント、単体テスト、ビルド
pnpm e2e           # Playwright：UI と実際の Electron ウインドウ
pnpm dev:studio    # 模擬エンジンでブラウザに UI を表示
pnpm dev:site      # ランディングページ（初回のみ: pnpm -C site install --ignore-workspace）
pnpm cli -- doctor # このパソコンに足りないものを確認
pnpm race Skydive  # 同じ課題でほかのアプリと時間を比べる（macOS）
```

[開発に参加](CONTRIBUTING.md) · [設計](docs/architecture.md) · [デザインシステム](docs/design-system.md) · [ベンチマーク](docs/benchmarks.md) · [検証](docs/validation.md) · [リリース](docs/releasing.md) · [セキュリティ](SECURITY.md)

<sub>ドキュメントの多くは英語です。</sub>

## ライセンス

[MIT](LICENSE). アイデアとコードの元： [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky), [Freefall](https://github.com/walidboulanouar/freefall); アイデアの元： [Localdive](https://github.com/EschatiaLabs/localdive), [Opendive](https://github.com/BOT-HARI-01/opendive), [NOCA](https://github.com/NVIDIA/NOCA); UI コンポーネント： [affectUI](https://www.affectui.com). 出典一覧: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>Freedive は独立したプロジェクトで、OpenAI とは関係ありません。</sub>
