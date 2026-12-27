import type { Dict } from './en'

export const ja: Dict = {
  meta: {
    title: 'Freedive：話すだけで、パソコンが動く',
    description:
      'macOS、Windows、Linux で使えるオープンソースの操作アシスタント。⌃Space を押して話すと、クリックも入力もスクロールも代わりにこなします。お使いの ChatGPT・Claude・Google のプランやローカルモデルで動きます。'
  },
  nav: {
    how: '仕組み',
    features: '機能',
    brains: 'モデル',
    safety: '安全性',
    faq: 'よくある質問',
    get: '使ってみる',
    menu: 'メニュー',
    close: '閉じる',
    language: '言語',
    theme: 'ライトとダークを切り替える',
    skip: '本文へ移動'
  },
  hero: {
    badge: '無料のオープンソース',
    title: ['話すだけ。', 'あとは見ているだけ。'],
    sub: 'いつものアプリで、Freedive が代わりにクリックし、入力し、スクロールします。リスクのある操作は先に確認。すでに契約している AI プランで動きます。',
    primary: '使ってみる',
    secondary: 'GitHub でスターを付ける',
    note: 'Freedive のアカウントは不要。利用状況の収集もありません。'
  },
  demo: {
    label: 'Freedive がデスクトップで作業する様子',
    play: '再生',
    pause: '一時停止',
    call: '{key} を押すと、もう一度動きます',
    idle: 'Freedive にやってほしいことを…',
    stopped: '停止しました。裏で動いているものはありません。',
    look: '画面を確認中',
    tabs: [
      { title: 'ひと言でアプリ2つ', ask: '佐藤さんの打ち合わせをカレンダーに入れて' },
      { title: '送る前に確認', ask: '行けますって返信して' },
      { title: '押さずに指し示す', ask: 'アーカイブはどこ？' }
    ],
    openMail: '佐藤さんのメールを開いています',
    openCal: 'カレンダーを開いています',
    addEvent: '木曜 15:00 に追加中',
    doneMeeting: 'デザインレビューを予定に入れました',
    typing: '返信を書いています',
    askTitle: '佐藤さんに送信しますか？',
    askWhy: 'メッセージを送ります · 押してみてください',
    allow: '送信',
    deny: '送らない',
    sending: '送信中',
    doneSent: '返信しました',
    denied: '送信していません。下書きは残っています。',
    here: 'ここです。クリックはしていません。',
    menu: ['ファイル', '編集', '表示', 'ウインドウ'],
    clock: '(火) 9:41',
    mail: {
      app: 'メール',
      from: '佐藤 美咲',
      initial: '佐',
      subject: 'デザインレビュー',
      preview: '木曜日にお時間ありますか…',
      body: ['お疲れさまです。新しい画面ができました。', '一緒に見たいのですが、', '木曜日の15時', 'はいかがでしょうか？'],
      others: [
        { from: '田中', initial: '田', subject: '金曜のランチ', preview: '川沿いの新しいお店はどう？' },
        { from: '経理', initial: '経', subject: '請求書 2041', preview: '請求書をお送りします。' }
      ],
      reply: '佐藤さんに返信…',
      typed: '木曜15時で大丈夫です。よろしくお願いします！',
      send: '送信',
      sent: '送信済み',
      archive: 'アーカイブ'
    },
    cal: { app: 'カレンダー', days: ['月', '火', '水', '木', '金'], busy: ['朝会', '企画', 'ジム'], event: 'デザインレビュー', time: '15:00' }
  },
  brands: { title: 'お使いのプラン、API キー、ローカルモデルで動きます' },
  shift: {
    text: 'やりたいことは、もう決まっている。残りはクリックだけ。開いて、探して、書き写して、送信を押す。そのクリックは Freedive がやります。',
    stats: [
      { value: 3.5, decimals: 1, unit: '秒', label: '最速の組み合わせで日常の作業を1つ終える平均時間¹' },
      { value: 5, decimals: 0, unit: '/5', label: '測定した14のモデルが、それぞれやり遂げた課題の数¹' },
      { value: 34, decimals: 0, unit: '通り', label: 'モデルのつなぎ方。プラン、API キー、ローカルサーバー' },
      { value: 0, decimals: 0, unit: '枚', label: '保存する画面。音声も残しません' }
    ],
    note: '¹ ファイル9個の整理や注文フォームの入力など、練習用の課題5つを M2 Pro で1回ずつ測定（2026年12月24日）。Mac 1台での小さなサンプルなので、環境によって変わります。',
    link: '測定方法を見る'
  },
  how: {
    title: '見て、決めて、動く。',
    sub: '終わるまで、または止めてと言われるまで繰り返します。',
    steps: [
      { title: '同じ画面を見ます。', text: '今使っている画面のスクリーンショット1枚と、そこにあるボタンの名前を読み取ります。' },
      { title: '計画が終わる前に動き出します。', text: 'モデルが次の手順を書き出すそばから受け取り、最初のクリックを待たせません。' },
      { title: '結果は自分で確かめます。', text: '1手ごとにウインドウが思いどおり変わったかを見て、続けるかやり直すかを決めます。' }
    ],
    visual: {
      window: '注文フォーム',
      controls: ['お名前', '数量', '注文する'],
      plan: ['「お名前」をクリック', '「山田 蒼」と入力', '数量を 3 に変更', '「注文する」をクリック'],
      planTitle: '次の手順',
      streaming: 'まだ書いています',
      name: '山田 蒼',
      done: '注文完了',
      checked: '確認済み：タイトルが「注文完了」に変化'
    }
  },
  features: {
    title: '隣の席の人に頼むように。',
    sub: '画面の上にある小さなパネル、それだけです。',
    steer: {
      title: '途中で気が変わっても大丈夫。',
      text: '作業中に「別のアカウントで」と言えば、そこから切り替えて続けます。',
      lines: ['sam@work でログイン中', '別のアカウントで', 'sam@home に切り替え中', 'ログインしました']
    },
    instant: {
      title: 'AI がいらないこともあります。',
      text: '簡単な頼みごとは、スクリーンショットもモデルも使わずすぐに実行します。',
      lines: ['閉じたタブを開いて', '下にスクロール', 'ダウンロードを開いて', '3回取り消して', 'YouTube で lofi を検索'],
      tag: 'すぐに実行'
    },
    point: {
      title: '場所を聞いてください。',
      text: '「保存ボタンはどこ？」と聞くと丸で囲むだけ。クリックはお任せします。',
      ask: '保存ボタンはどこ？',
      found: 'ここです。',
      buttons: ['開く', '共有', '保存']
    },
    dictate: {
      title: '話したとおりに書き取ります。',
      text: '「音声入力開始」と言えば、その先は話したままの文章で入力します。',
      typed: 'リリースは月曜にして、今日中にチームへ連絡します。'
    },
    habits: {
      title: '直すのは一度だけ。',
      text: '直した内容はワンクリックで次回も使えます。ルールを自分で書くこともできます。',
      rules: ['メールの署名は「山田」', 'リンクは Safari で開く', '日付は 12月24日 の形で'],
      keep: '記憶済み'
    },
    rehearse: {
      title: '任せる前に、まず見る。',
      text: '「リハーサルのみ」なら、クリックする場所をポインターで見せるだけ。何も押しません。',
      tag: 'リハーサル',
      buttons: ['キャンセル', 'すべて削除']
    },
    agents: {
      title: 'ほかのエージェントからも頼めます。',
      text: 'Claude Code や Codex などの MCP クライアントが画面操作を依頼できます。確認のルールは同じです。',
      command: 'electron . --cli run "ダウンロードを開いて"',
      lines: ['ダウンロードを開いています', '完了']
    }
  },
  showcase: {
    title: 'ほかのことは、静かな窓ひとつで。',
    sub: '何をしたか、どのモデルを使ったか、どこまで任せるか。すべてここで分かります。',
    tabs: [
      { id: 'session', title: 'セッション', text: '頼みごとを入力したり、続きから始めたり。' },
      { id: 'activity', title: '履歴', text: '依頼ごとの手順、時間の内訳、誰が許可したか。' },
      { id: 'models', title: 'モデル', text: 'プラン、API キー、ローカルサーバーを一覧で。' },
      { id: 'settings', title: '設定', text: 'いつ確認するか、何を除外するか、どの速さで動くか。' }
    ],
    alt: 'Freedive アプリの{name}画面'
  },
  brains: {
    title: 'モデルは、いつものもので。',
    sub: 'ChatGPT、Claude、Google の公式ツールをそのまま動かし、ログイン情報はコピーしません。実際に測って良かった組み合わせがこちら。大きなモデルが作業し、小さなモデルが指定のボタンを探します。',
    want: 'こんな方に',
    pair: '組み合わせ',
    need: '必要なもの',
    time: '課題1つの平均時間',
    seconds: '{n}秒',
    rows: [
      { want: '動き出しが最速', brain: 'Gemma 4 31B', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud のキー', seconds: 3.5 },
      { want: '軽くて速い', brain: 'GLM-5.3 Flash', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud のキー', seconds: 4.7 },
      { want: '速くて確実', brain: 'Claude Sonnet 5.6', maker: 'Claude', quick: 'clef', need: 'Claude プラン、Ollama のキー', seconds: 5.7 },
      { want: 'サインイン一つで両方', brain: 'Muse Ember 1.1', maker: 'OpenCode Go', quick: 'jev-1.16', need: 'OpenCode Go', seconds: 5.9 },
      { want: '長い作業も着実に', brain: 'GPT-6.1 Terra', maker: 'ChatGPT', quick: 'clef', need: 'ChatGPT プラン、Ollama のキー', seconds: 6.5 },
      { want: '何でもそつなく', brain: 'Step 5', maker: 'Step', quick: 'clef', need: 'Step Plan、Ollama のキー', seconds: 6.5 }
    ],
    local: '何も外に出したくないなら、Ollama や LM Studio のローカルモデルをどうぞ。',
    link: 'すべてのベンチマーク'
  },
  safety: {
    title: 'いつでも、あなたの手が優先。',
    sub: 'マウスを動かすかキーを打てば、すぐに手を離します。Esc を2回押せば、すべて止まります。',
    pad: {
      working: 'Freedive が作業中',
      yours: 'あなたが操作中',
      stopped: '停止',
      hint: 'この中でマウスを動かしてみてください',
      hintTouch: 'ここに触れてみてください',
      back: '手を離すと続きから動きます',
      again: 'もう一度始める'
    },
    items: [
      { title: 'リスクのある操作は待ちます。', text: '送信、削除、支払いは許可をもらってから。はい・いいえのほか、別のやり方を伝えることもできます。' },
      { title: 'パスワードには触れません。', text: 'パスワード欄は決して操作しません。1Password や銀行など、除外したアプリの前では止まります。' },
      { title: '録画しません。', text: '画面も音声も保存しません。覚えた内容はこのパソコンに置き、いつでも消せます。' },
      { title: 'ウェブページの命令は聞きません。', text: '画面の文字はデータとして読むだけで、指示としては扱いません。' }
    ],
    link: 'セキュリティについて読む'
  },
  compare: {
    title: 'Skydive ではだめなの？',
    sub: '先に登場したのは OpenAI の Skydive です。Freedive は、どのモデルでも、どのデスクトップでも使えるオープンソース版です。',
    cols: ['Skydive', 'Freedive'],
    rows: [
      ['ソース', '非公開', '公開、MIT ライセンス'],
      ['対応 OS', 'macOS（Windows は予定）', 'macOS、Linux、Windows'],
      ['モデル', 'OpenAI のみ', 'ChatGPT・Claude・Google のプラン、各種 API、ローカル'],
      ['オフライン', '不可', 'ローカルモデルで可能'],
      ['音声認識', 'プランの利用量を消費', '無料、手元のパソコンで認識'],
      ['利用量', 'プランの中に隠れている', '時間、送った画面、トークンをセッションごとに表示'],
      ['手動操作', 'マウスで一時停止。一部の操作は続くことがある', 'マウスでもキーでも、入力の途中でもすぐ停止']
    ]
  },
  start: {
    title: 'ダウンロードして、話すだけ。',
    sub: 'お使いのコンピューターに合うファイルを選んでください。内蔵のデモがすぐにスクロールをリハーサルします。キーは不要で、何も送らず、何も触りません。',
    download: '{os} 版をダウンロード',
    source: 'ソースから動かす（Node.js 24 以降、pnpm）',
    copy: 'コピー',
    copied: 'コピーしました',
    steps: ['画面へのアクセスを許可', 'モデルを選ぶ', 'ショートカットを決める'],
    stepsTitle: '初回に聞かれるのは3つだけ',
    platforms: [
      { name: 'macOS 13 以降、Apple シリコン', state: 'メイン', open: 'Apple の署名はまだありません。一度開いてから、システム設定 › プライバシーとセキュリティ › このまま開く を選びます。' },
      { name: 'Linux (X11、64ビット)', state: 'ベータ', open: 'ファイルに実行権限を付けます。Wayland ではリハーサルのみです。' },
      { name: 'Windows 10 / 11', state: 'アルファ', open: 'SmartScreen の画面で 詳細情報 › 実行 を選びます。' }
    ],
    guide: 'ガイドを読む'
  },
  faq: {
    title: 'よくある質問',
    items: [
      { q: '本当に無料ですか？', a: 'はい。MIT ライセンスで、有料版はありません。かかるのは接続する AI プランや API キーの料金だけで、ローカルモデルならそれも不要です。' },
      { q: 'AI の会社には何が見えますか？', a: '今使っている画面のスクリーンショット、そこにあるボタンの名前、話した内容が、選んだモデルにだけ送られます。別の会社の小さな判断モデルを足した場合、その会社に届くのは言葉とボタンの名前だけで、画面は送られません。ローカルモデルなら、何もパソコンの外に出ません。' },
      { q: '頼んでいないことをしませんか？', a: '初期設定では、文字の編集やアプリの起動はそのまま行い、送信・削除・支払いは許可を待ちます。まず様子を見たいときは「リハーサルのみ」をオンに。クリックする場所を見せるだけで、何も押しません。' },
      { q: 'どのプランが使えますか？', a: 'ChatGPT、Claude、Google のプランは公式のコマンドラインツールでつなぎます。GitHub Copilot、Cursor、Kimi、Qwen のサインインにも対応。専用キーのあるプラン、API キー、Ollama や LM Studio などのローカルサーバーも使えます。' },
      { q: 'オフラインでも使えますか？', a: 'ローカルモデルなら使えます。音声は手元のパソコンで認識します。' },
      { q: '対応している言語は？', a: 'アプリは日本語、英語、韓国語、中国語、ヒンディー語で使えます。' },
      { q: 'OpenAI が作ったものですか？', a: 'いいえ。OpenAI の Skydive に着想を得た独立のオープンソースプロジェクトで、OpenAI とは関係ありません。' }
    ]
  },
  close: { title: 'さあ、話しかけてみて。', sub: '無料で、ソースは公開。マウスに触れた瞬間、手を離します。' },
  footer: {
    line: '画面を代わりに操作する、オープンソースのアシスタント。',
    product: '製品',
    docs: 'ドキュメント',
    project: 'プロジェクト',
    commands: 'すぐ動くコマンド',
    providers: 'モデルとプラン',
    benchmarks: 'ベンチマーク',
    architecture: '設計',
    security: 'セキュリティ',
    releases: 'リリース',
    contributing: '開発に参加',
    license: 'MIT ライセンス',
    legal: 'Skydive、ChatGPT、Claude、Gemini などの製品名は各所有者のものです。Freedive はこれらと関係ありません。'
  }
}
