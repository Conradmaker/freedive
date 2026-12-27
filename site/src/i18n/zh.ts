import type { Dict } from './en'

export const zh: Dict = {
  meta: {
    title: 'Freedive：说一声，电脑就去做',
    description:
      '适用于 macOS、Windows 和 Linux 的开源电脑操作助手。按下 ⌃Space，说出你想做的事，看它替你点击、输入和滚动。可以用你现有的 ChatGPT、Claude 或 Google 订阅，也可以用本地模型。'
  },
  nav: {
    how: '工作方式',
    features: '功能',
    brains: '模型',
    safety: '安全',
    faq: '常见问题',
    get: '开始使用',
    menu: '菜单',
    close: '关闭',
    language: '语言',
    theme: '切换浅色和深色',
    skip: '跳到正文'
  },
  hero: {
    badge: '免费开源',
    title: ['说一声，', '电脑就去做。'],
    sub: '在你常用的应用里，Freedive 替你点击、输入和滚动。有风险的操作先问你，用的就是你已经在付费的 AI 订阅。',
    primary: '开始使用',
    secondary: '在 GitHub 加星',
    note: '无需注册 Freedive 账号，不收集使用数据。'
  },
  demo: {
    label: 'Freedive 在桌面上工作的演示',
    play: '播放',
    pause: '暂停',
    call: '按 {key} 再来一次',
    idle: '让 Freedive 做点什么…',
    stopped: '已停止，没有任何操作在继续。',
    look: '正在看屏幕',
    tabs: [
      { title: '一句话，两个应用', ask: '把李娜邮件里的会议加到日历' },
      { title: '发送前先问你', ask: '回复她我会到' },
      { title: '只指出来，不点击', ask: '归档按钮在哪里？' }
    ],
    openMail: '正在打开李娜的邮件',
    openCal: '正在打开日历',
    addEvent: '正在添加到周四 15:00',
    doneMeeting: '设计评审已加入日历',
    typing: '正在写回复',
    askTitle: '要发送给李娜吗？',
    askWhy: '会发出一条消息 · 你来点',
    allow: '发送',
    deny: '不发送',
    sending: '正在发送',
    doneSent: '回复已发送',
    denied: '没有发送，草稿还在。',
    here: '在这里。我没有点它。',
    menu: ['文件', '编辑', '显示', '窗口'],
    clock: '周二 9:41',
    mail: {
      app: '邮件',
      from: '李娜',
      initial: '李',
      subject: '设计评审',
      preview: '周四能碰个头吗…',
      body: ['你好！新的界面做好了。', '想和你一起过一遍，', '周四下午 3 点', '方便吗？'],
      others: [
        { from: '王磊', initial: '王', subject: '周五午饭', preview: '河边新开的那家怎么样？' },
        { from: '财务', initial: '财', subject: '账单 2041', preview: '账单见附件。' }
      ],
      reply: '回复李娜…',
      typed: '周四下午 3 点可以，到时见！',
      send: '发送',
      sent: '已发送',
      archive: '归档'
    },
    cal: { app: '日历', days: ['周一', '周二', '周三', '周四', '周五'], busy: ['晨会', '规划', '健身'], event: '设计评审', time: '15:00' }
  },
  brands: { title: '用你现有的订阅、API 密钥或本地模型就能运行' },
  shift: {
    text: '想做什么，你心里早就清楚。剩下的只是点来点去：打开、查找、抄过去、按下发送。这些点击，交给 Freedive。',
    stats: [
      { value: 3.5, decimals: 1, unit: ' 秒', label: '最快的组合完成一件日常小事的平均用时¹' },
      { value: 5, decimals: 0, unit: '/5', label: '我们测过的 14 个模型，各自完成的任务数¹' },
      { value: 34, decimals: 0, unit: ' 种', label: '接入模型的方式：订阅、API 密钥和本地服务' },
      { value: 0, decimals: 0, unit: ' 张', label: '保存的屏幕截图，录音也不留' }
    ],
    note: '¹ 五个练习任务，例如整理九个文件、填写订单，在 M2 Pro 上各运行一次（2026 年 12 月 24 日）。只是一台 Mac 上的小样本，你的结果会有所不同。',
    link: '了解测量方法'
  },
  how: {
    title: '先看，再定，然后动手。',
    sub: '一直循环，直到事情做完，或者你喊停。',
    steps: [
      { title: '你看到什么，它就看到什么。', text: '只取你当前屏幕的一张截图，以及上面各个按钮的名称。' },
      { title: '计划没写完，它已经动手。', text: '模型一边写出后续步骤，Freedive 一边执行，第一次点击不用等到最后。' },
      { title: '做得对不对，它自己核对。', text: '每走一步都会看窗口是否按预期变化，再决定继续还是重试。' }
    ],
    visual: {
      window: '订单',
      controls: ['姓名', '数量', '提交订单'],
      plan: ['点击“姓名”', '输入“陈晨”', '把数量改为 3', '点击“提交订单”'],
      planTitle: '接下来',
      streaming: '还在写',
      name: '陈晨',
      done: '下单成功',
      checked: '已核对：标题变成了“下单成功”'
    }
  },
  features: {
    title: '像跟邻座同事说话一样。',
    sub: '屏幕顶部的一个小面板，就是全部界面。',
    steer: {
      title: '中途改主意也没关系。',
      text: '它工作时说一句“换另一个账号”，它就调整方向，接着做。',
      lines: ['正在用 sam@work 登录', '换另一个账号', '正在切换到 sam@home', '已登录']
    },
    instant: {
      title: '有些事用不着 AI。',
      text: '简单的请求立刻执行：不截图，不调用模型，不用等。',
      lines: ['重新打开关闭的标签页', '向下滚动', '打开下载文件夹', '撤销三次', '在 YouTube 搜索 lofi'],
      tag: '立即执行'
    },
    point: {
      title: '找不到就问它。',
      text: '问一句“保存按钮在哪里？”，它会圈出来，点不点由你。',
      ask: '保存按钮在哪里？',
      found: '在这里。',
      buttons: ['打开', '共享', '保存']
    },
    dictate: {
      title: '一字不差地听写。',
      text: '说一声“开始听写”，之后的话会原样输入。',
      typed: '发布改到周一，今天就通知团队。'
    },
    habits: {
      title: '纠正一次就够了。',
      text: '点一下就能把这次的纠正留到下次用，也可以自己写规则。',
      rules: ['邮件里署名“陈晨”', '链接用 Safari 打开', '日期写成 12 月 24 日'],
      keep: '已记住'
    },
    rehearse: {
      title: '先看它演练，再放手。',
      text: '开启“仅演练”后，指针只标出它会点哪里，什么都不会真的按下。',
      tag: '演练',
      buttons: ['取消', '全部删除']
    },
    agents: {
      title: '别的智能体也能派活给它。',
      text: 'Claude Code、Codex 或任何 MCP 客户端都能请 Freedive 操作屏幕，确认规则完全一样。',
      command: 'electron . --cli run "打开下载文件夹"',
      lines: ['正在打开下载文件夹', '完成']
    }
  },
  showcase: {
    title: '其余的，一扇安静的窗口就够。',
    sub: '做了什么、用了哪个模型、哪些事可以自己做主，都在这里。',
    tabs: [
      { id: 'session', title: '会话', text: '输入请求，或者接着上次继续。' },
      { id: 'activity', title: '记录', text: '每个请求的步骤、时间花在哪里、是谁允许的。' },
      { id: 'models', title: '模型', text: '订阅、API 密钥和本地服务都在一张列表里。' },
      { id: 'settings', title: '设置', text: '何时询问、排除哪些应用、动作多快。' }
    ],
    alt: 'Freedive 应用的{name}界面'
  },
  brains: {
    title: '模型用你自己的。',
    sub: 'Freedive 原样运行 ChatGPT、Claude 和 Google 的官方工具，从不复制登录信息。下面是我们实测后推荐的组合：大模型负责干活，小模型负责找到你说的那个按钮。',
    want: '你想要',
    pair: '组合',
    need: '你需要',
    time: '每个任务的平均用时',
    seconds: '{n} 秒',
    rows: [
      { want: '动作最快', brain: 'Gemma 4 31B', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud 密钥', seconds: 3.5 },
      { want: '轻快省事', brain: 'GLM-5.3 Flash', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud 密钥', seconds: 4.7 },
      { want: '又快又准', brain: 'Claude Sonnet 5.6', maker: 'Claude', quick: 'clef', need: 'Claude 订阅、Ollama 密钥', seconds: 5.7 },
      { want: '一次登录，两个都有', brain: 'Muse Ember 1.1', maker: 'OpenCode Go', quick: 'jev-1.16', need: 'OpenCode Go', seconds: 5.9 },
      { want: '长任务也稳', brain: 'GPT-6.1 Terra', maker: 'ChatGPT', quick: 'clef', need: 'ChatGPT 订阅、Ollama 密钥', seconds: 6.5 },
      { want: '各方面均衡', brain: 'Step 5', maker: 'Step', quick: 'clef', need: 'Step Plan、Ollama 密钥', seconds: 6.5 }
    ],
    local: '不想让任何内容离开电脑？用 Ollama 或 LM Studio 的本地模型。',
    link: '查看全部测试'
  },
  safety: {
    title: '你的手永远优先。',
    sub: '动一下鼠标或敲一下键盘，Freedive 立刻松手。连按两次 Esc，一切停止。',
    pad: {
      working: 'Freedive 正在工作',
      yours: '现在由你操作',
      stopped: '已停止',
      hint: '把鼠标移到这里试试',
      hintTouch: '点这里试试',
      back: '松手后它会继续',
      again: '重新开始'
    },
    items: [
      { title: '有风险的步骤会等你。', text: '发送、删除和付款都要你同意。可以答应、拒绝，也可以让它换个做法。' },
      { title: '密码碰都不碰。', text: '从不操作密码框。1Password、银行或你排除的应用在最前面时，它会暂停。' },
      { title: '不录屏，不录音。', text: '屏幕和录音从不保存。它记住的内容放在这台电脑上，随时可以删除。' },
      { title: '网页指挥不了它。', text: '屏幕上的文字只当作数据，绝不当作指令。' }
    ],
    link: '阅读安全说明'
  },
  compare: {
    title: '为什么不直接用 Skydive？',
    sub: '先有这个想法的是 OpenAI 的 Skydive。Freedive 是它的开源替代，任何模型、任何桌面都能用。',
    cols: ['Skydive', 'Freedive'],
    rows: [
      ['源代码', '不公开', '公开，MIT 许可证'],
      ['平台', 'macOS，Windows 计划中', 'macOS、Linux 和 Windows'],
      ['模型', '仅 OpenAI', 'ChatGPT、Claude 或 Google 订阅，任意 API，或本地模型'],
      ['离线使用', '不支持', '支持，使用本地模型'],
      ['语音识别', '计入订阅用量', '免费，在你的电脑上识别'],
      ['用量', '藏在订阅里', '每次会话的时间、屏幕数和 token 数'],
      ['手动接管', '移动鼠标会暂停，部分操作可能继续', '动鼠标或键盘立即暂停，输入到一半也停']
    ]
  },
  start: {
    title: '下载，然后开口说。',
    sub: '选择适合你电脑的文件。内置演示会立刻演练一次滚动：不需要密钥，不发送任何内容，也不碰任何东西。',
    download: '下载 {os} 版',
    source: '从源码运行（Node.js 24 或更高版本，以及 pnpm）',
    copy: '复制',
    copied: '已复制',
    steps: ['允许访问屏幕', '选择模型', '设定快捷键'],
    stepsTitle: '首次运行只问三件事',
    platforms: [
      { name: 'macOS 13+，Apple 芯片', state: '主要平台', open: '目前还没有 Apple 签名。先打开一次，再到系统设置 › 隐私与安全性，点击“仍要打开”。' },
      { name: 'Linux（X11，64 位）', state: 'Beta', open: '给文件加上可执行权限。在 Wayland 上只能演练。' },
      { name: 'Windows 10 / 11', state: 'Alpha', open: '在 SmartScreen 窗口中选择“更多信息 › 仍要运行”。' }
    ],
    guide: '阅读指南'
  },
  faq: {
    title: '常见问题',
    items: [
      { q: '真的免费吗？', a: '是的。Freedive 采用 MIT 许可证，没有付费版。你只需承担所连接的 AI 订阅或密钥的费用；用本地模型则完全不花钱。' },
      { q: 'AI 公司能看到什么？', a: '你当前屏幕的截图、屏幕上控件的名称，以及你说的话，只发给你选择的模型。如果另外加上别家的小型决策模型，那家公司只会收到你的话和控件名称，收不到画面。用本地模型时，任何内容都不会离开你的电脑。' },
      { q: '它会做我没让它做的事吗？', a: '默认情况下，编辑文字、打开应用这类日常步骤会直接执行，发送、删除和付款则等你同意。想先观察一下，可以开启“仅演练”：它只标出会点哪里，不会真的按下。' },
      { q: '能用哪些订阅？', a: 'ChatGPT、Claude 和 Google 订阅通过官方命令行工具接入，也支持 GitHub Copilot、Cursor、Kimi 和 Qwen 登录。自带密钥的订阅、API 密钥，以及 Ollama、LM Studio 等本地服务同样可用。' },
      { q: '离线能用吗？', a: '用本地模型就可以。语音在你的电脑上识别。' },
      { q: '支持哪些语言？', a: '应用提供中文、英语、韩语、日语和印地语。' },
      { q: '这是 OpenAI 做的吗？', a: '不是。Freedive 是独立的开源项目，灵感来自 OpenAI 的 Skydive，与 OpenAI 没有关联。' }
    ]
  },
  close: { title: '来，说句话试试。', sub: '免费、开源，你一碰鼠标它就松手。' },
  footer: {
    line: '替你操作屏幕的开源助手。',
    product: '产品',
    docs: '文档',
    project: '项目',
    commands: '即时命令',
    providers: '模型与订阅',
    benchmarks: '性能测试',
    architecture: '架构',
    security: '安全',
    releases: '版本发布',
    contributing: '参与贡献',
    license: 'MIT 许可证',
    legal: 'Skydive、ChatGPT、Claude、Gemini 等产品名称归各自所有者所有，Freedive 与其没有关联。'
  }
}
