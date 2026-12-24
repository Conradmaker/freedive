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
- **何も残しません。** 画面も音声も保存しません。ローカルモデルなら、何もパソコンの外に出ません。
- **したことを見せます。** *履歴*には、依頼ごとの手順、かかった時間、誰が許可したかが残ります。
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

1. **見る。** 今使っている画面のスクリーンショット1枚と、そこにあるボタンの名前を読み取ります。
2. **決める。** モデルが次の手順を書き出すそばから受け取り、計画が終わる前に最初のクリックを始めます。
3. **動く。** 1手ごとに画面が思いどおり変わったかを確かめ、続けるかやり直すかを決めます。

終わるまで、または止めてと言われるまで繰り返します。詳しくは[設計](docs/architecture.md)をご覧ください。

## モデルを選ぶ

ChatGPT、Claude、Google の公式ツールをそのまま動かし、ログイン情報はコピーしません。大きなモデルが作業し、隣の小さな*判断モデル*が指定のボタンを探すので、計画が終わる前に最初のクリックができます。

### おすすめの組み合わせ

つないだプランに合う組み合わせをアプリが提案します（モデルのボタン › **おすすめ**）。ワンクリックで両方が設定されます。以下の組み合わせは、どれも練習用の課題5つをすべてやり遂げました。

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;こ&#8288;ん&#8288;な&#8288;方&#8288;に&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | モデル | 判断モデル | 必要なもの | 平均時間¹ |
| --- | --- | --- | --- | ---: |
| 動き出しが最速 | **Ollama** `gemma4:31b` | – | Ollama Cloud のキー | 3.5秒 |
| 速くて確実 | **Claude Sonnet** | `clef` | Claude プラン、Ollama のキー | 5.7秒 |
| サインイン一つで両方 | **OpenCode Go** `muse-ember-1.1` | `jev-1.16` | OpenCode Go | 5.9秒 |
| 長い作業も着実に | **Codex** `gpt-6.1-terra` | `clef` | ChatGPT プラン、Ollama のキー | 6.5秒 |
| 何でもそつなく | **Step** `step-5` | `clef` | Step Plan、Ollama のキー | 6.5秒 |
| ゆっくりでも最後まで | **MiniMax** `DeepSeek-Flash` | `clef` | MiniMax プラン、Ollama のキー | 9.3秒 |

- **上限に達しても続ける**：モデルを2つつないでおくと、別のモデルが引き継ぎます。画面もその会社に送られます。
- **このコンピュータの中だけ**：`qwen3.5:4b` などのローカルモデルには 16 GB のメモリが必要です。この課題ではまだ測定していません。

判断モデルに確信があるとき、最初のクリックまでの時間は `jev-1.16` で 2.7 秒から 1.2 秒に、`clef` で 3.0 秒から 1.4 秒に縮まりました。依頼全体では 0.4–0.75 秒短くなります。判断モデルに届くのは言葉と画面のボタンの名前だけで、画面そのものは送られません。作業するモデルと別の会社のものなら、その会社にもこの内容が届きます。詳しくは[ベンチマーク](docs/benchmarks.md)をご覧ください。

<sub>¹ 価格から消費税を引く、ファイル9個を整理する、注文フォームに入力する、表から最も伸びた都市を探す、請求書の合計を書き写す。練習用アプリに韓国語で依頼し、M2 Pro、通常の速度、最も低い推論レベルで1回ずつ測定（2026-12-24）。Mac 1台での小さなサンプルなので、環境によって変わります。</sub>

<details>
<summary><b>モデルをつなぐ方法のすべて</b></summary>

| モデル | つなぎ方 | 必要なもの |
| --- | --- | --- |
| **Codex CLI** | 公式 `codex` CLI | サインイン済みの ChatGPT プラン |
| **Claude Code CLI** | 公式 `claude` CLI | サインイン済みの Claude プラン |
| **Antigravity CLI** | 公式 `agy` CLI | サインイン済みの Google アカウント |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | 公式 CLI（ACP） | 各ツールのサインイン（Google、GitHub Copilot、opencode のプロバイダー） |
| **Cursor** · **Kimi Code** · **Qwen Code** | 公式 CLI（ACP） | Cursor、Kimi、Qwen のサインイン |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | プラン専用の API | プラン専用のキー |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **ローカル・互換サーバー** | Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Vercel AI Gateway, Groq, DeepSeek, xAI, Mistral, Together, Fireworks, Cerebras, Ollama Cloud, Gemini, Moonshot (Kimi), Alibaba (Qwen), Z.ai (GLM) | ローカルサーバーは自動で見つかるので不要。それ以外はサービスのキー |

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
