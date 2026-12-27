/** The English page. Every number here is in the repository's README or docs/benchmarks.md; keep it that way. */
export const en = {
  meta: {
    title: 'Freedive: say it, and your computer does it',
    description:
      'Open-source computer-use copilot for macOS, Windows and Linux. Press ⌃Space, say what you want, and watch it click, type and scroll. Runs on the ChatGPT, Claude or Google plan you have, or on a local model.'
  },
  nav: {
    how: 'How it works',
    features: 'Features',
    brains: 'Models',
    safety: 'Safety',
    faq: 'FAQ',
    get: 'Get Freedive',
    menu: 'Menu',
    close: 'Close',
    language: 'Language',
    theme: 'Switch between light and dark',
    skip: 'Skip to content'
  },
  hero: {
    badge: 'Free and open source',
    title: ['Say it.', 'Watch it happen.'],
    sub: 'Freedive clicks, types and scrolls in the apps you already use. It asks before anything risky, and runs on the AI plan you already pay for.',
    primary: 'Get Freedive',
    secondary: 'Star on GitHub',
    note: 'No Freedive account. No telemetry.'
  },
  demo: {
    label: 'Demonstration of Freedive working on a desktop',
    play: 'Play',
    pause: 'Pause',
    call: 'Press {key} to run it again',
    idle: 'Ask Freedive to do something…',
    stopped: 'Stopped. Nothing keeps running.',
    look: 'Looking at the screen',
    tabs: [
      { title: 'Two apps, one sentence', ask: 'Add Anna’s meeting to my calendar' },
      { title: 'Asks before it sends', ask: 'Tell her I’ll be there' },
      { title: 'Points instead of clicking', ask: 'Where is Archive?' }
    ],
    openMail: 'Opening Anna’s mail',
    openCal: 'Opening Calendar',
    addEvent: 'Adding Thursday, 3 PM',
    doneMeeting: 'Design review is on your calendar',
    typing: 'Writing the reply',
    askTitle: 'Send to Anna Lee?',
    askWhy: 'Sends a message · Your turn',
    allow: 'Send',
    deny: 'Don’t send',
    sending: 'Sending',
    doneSent: 'Reply sent',
    denied: 'Not sent. The draft is still there.',
    here: 'Here it is. I left the click to you.',
    menu: ['File', 'Edit', 'View', 'Window'],
    clock: 'Tue 9:41',
    mail: {
      app: 'Mail',
      from: 'Anna Lee',
      initial: 'A',
      subject: 'Design review',
      preview: 'Can we meet on Thursday…',
      body: ['Hi! The new screens are ready.', 'Can we meet on', 'Thursday at 3 PM', 'to go through them together?'],
      others: [
        { from: 'Marco', initial: 'M', subject: 'Lunch on Friday', preview: 'The new place by the river?' },
        { from: 'Billing', initial: 'B', subject: 'Invoice 2041', preview: 'Your invoice is attached.' }
      ],
      reply: 'Reply to Anna…',
      typed: 'Thursday at 3 works for me. See you then!',
      send: 'Send',
      sent: 'Sent',
      archive: 'Archive'
    },
    cal: { app: 'Calendar', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], busy: ['Standup', 'Planning', 'Gym'], event: 'Design review', time: '3 PM' }
  },
  brands: { title: 'Runs on the plan, key or local model you already have' },
  shift: {
    text: 'You already know what you want done. The rest is clicking: open this, find that, copy it over, press send. Freedive does the clicking.',
    stats: [
      { value: 3.5, decimals: 1, unit: ' s', label: 'average for an everyday errand, with the quickest pair¹' },
      { value: 5, decimals: 0, unit: '/5', label: 'errands finished by each of the 14 models we timed¹' },
      { value: 34, decimals: 0, unit: '', label: 'ways to connect a model: plans, keys and local servers' },
      { value: 0, decimals: 0, unit: '', label: 'screenshots or recordings kept' }
    ],
    note: '¹ Five practice errands, such as sorting nine files or filling in an order form. One run each on an M2 Pro, 24 December 2026. A small sample from one Mac: expect yours to differ.',
    link: 'How it was measured'
  },
  how: {
    title: 'See. Plan. Act. Repeat.',
    sub: 'The loop runs until the job is done or you say stop.',
    steps: [
      { title: 'It sees what you see.', text: 'One screenshot of the display you’re on, and the names of the controls in it.' },
      { title: 'It starts before the plan is done.', text: 'The model streams its next steps, so the first click doesn’t wait for the last one.' },
      { title: 'It checks its own work.', text: 'After each step Freedive compares the window with what should have changed, and carries on or tries again.' }
    ],
    visual: {
      window: 'Order form',
      controls: ['Name', 'Quantity', 'Place order'],
      plan: ['Click Name', 'Type “Sam Park”', 'Set Quantity to 3', 'Click Place order'],
      planTitle: 'Next steps',
      streaming: 'still writing',
      name: 'Sam Park',
      done: 'Order placed',
      checked: 'Checked: now “Order placed”'
    }
  },
  features: {
    title: 'Talk to it like someone at the next desk.',
    sub: 'One small panel at the top of the screen is the whole interface.',
    steer: {
      title: 'Change your mind midway.',
      text: 'Say “use the other account” while it works. It adjusts and carries on.',
      lines: ['Signing in with sam@work', 'Use the other account', 'Switching to sam@home', 'Signed in']
    },
    instant: {
      title: 'Some things need no AI.',
      text: 'Simple requests run at once: no screenshot, no model, no waiting.',
      lines: ['Reopen closed tab', 'Scroll down', 'Open Downloads', 'Undo 3 times', 'Search YouTube for lofi'],
      tag: 'Runs instantly'
    },
    point: {
      title: 'Ask where things are.',
      text: '“Where is Save?” circles the button and leaves the click to you.',
      ask: 'Where is Save?',
      found: 'Here it is.',
      buttons: ['Open', 'Share', 'Save']
    },
    dictate: {
      title: 'Dictate, word for word.',
      text: 'Start with “dictate:” and the rest is typed exactly as you said it.',
      typed: 'Let’s move the launch to Monday and tell the team today.'
    },
    habits: {
      title: 'Correct it once.',
      text: 'Keep a correction for next time with one click, or write the rule yourself.',
      rules: ['In Mail: sign as Sam', 'Open links in Safari', 'Dates as 24 Dec'],
      keep: 'Kept'
    },
    rehearse: {
      title: 'Watch before you trust it.',
      text: 'In “Rehearse only”, a pointer shows where it would click. Nothing gets pressed.',
      tag: 'Rehearsal',
      buttons: ['Cancel', 'Delete all']
    },
    agents: {
      title: 'Other agents can hand it work.',
      text: 'Claude Code, Codex or any MCP client can ask Freedive to do something on screen, with the same approvals.',
      command: 'electron . --cli run "open the downloads folder"',
      lines: ['Opening Downloads', 'Done']
    }
  },
  showcase: {
    title: 'A calm window for everything else.',
    sub: 'What it did, which model it used, and what it may do on its own.',
    tabs: [
      { id: 'session', title: 'Session', text: 'Type a request, or pick up where you left off.' },
      { id: 'activity', title: 'Activity', text: 'Every request with its steps, where the time went and who allowed it.' },
      { id: 'models', title: 'Models', text: 'Plans, keys and local servers in one list.' },
      { id: 'settings', title: 'Settings', text: 'When to ask, what to exclude, how fast to move.' }
    ],
    alt: 'The Freedive app: {name}'
  },
  brains: {
    title: 'Bring your own model.',
    sub: 'Freedive runs the official ChatGPT, Claude and Google tools as they are, and never copies their sign-in. These pairs worked best for us: a model that does the work, and a small one that finds the button you named.',
    want: 'You want',
    pair: 'Pair',
    need: 'You need',
    time: 'Average time per errand',
    seconds: '{n} s',
    rows: [
      { want: 'Quickest to move', brain: 'Gemma 4 31B', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud key', seconds: 3.5 },
      { want: 'Light and quick', brain: 'GLM-5.3 Flash', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud key', seconds: 4.7 },
      { want: 'Fast and sure', brain: 'Claude Sonnet 5.6', maker: 'Claude', quick: 'clef', need: 'Claude plan, Ollama key', seconds: 5.7 },
      { want: 'One sign-in for both', brain: 'Muse Ember 1.1', maker: 'OpenCode Go', quick: 'jev-1.16', need: 'OpenCode Go', seconds: 5.9 },
      { want: 'Steady on long jobs', brain: 'GPT-6.1 Terra', maker: 'ChatGPT', quick: 'clef', need: 'ChatGPT plan, Ollama key', seconds: 6.5 },
      { want: 'Good all-round', brain: 'Step 5', maker: 'Step', quick: 'clef', need: 'Step Plan, Ollama key', seconds: 6.5 }
    ],
    local: 'Want nothing to leave your computer? Use a local model with Ollama or LM Studio.',
    link: 'All benchmarks'
  },
  safety: {
    title: 'Your hands always win.',
    sub: 'Move the mouse or type, and Freedive lets go at once. Press Esc twice and everything stops.',
    pad: {
      working: 'Freedive is working',
      yours: 'You have control',
      stopped: 'Stopped',
      hint: 'Move your pointer in here',
      hintTouch: 'Touch here',
      back: 'Let go and it carries on',
      again: 'Start again'
    },
    items: [
      { title: 'Risky steps wait for you.', text: 'Sending, deleting and paying need your OK. Answer yes, no, or what to do instead.' },
      { title: 'Passwords stay out of reach.', text: 'Password fields are never touched, and it pauses in front of 1Password, your bank or any app you exclude.' },
      { title: 'No recordings.', text: 'Screens and audio are never stored. What it remembers about you is on this computer, and yours to delete.' },
      { title: 'Web pages can’t give it orders.', text: 'Text on the screen is treated as data, never as instructions.' }
    ],
    link: 'Read the security notes'
  },
  compare: {
    title: 'Why not just Skydive?',
    sub: 'OpenAI’s Skydive had the idea first. Freedive is the open version, for any model and any desktop.',
    cols: ['Skydive', 'Freedive'],
    rows: [
      ['Source', 'Closed', 'Open, MIT license'],
      ['Platforms', 'macOS, Windows planned', 'macOS, Linux and Windows'],
      ['Models', 'OpenAI only', 'Your ChatGPT, Claude or Google plan, any API, or local'],
      ['Offline', 'No', 'Yes, with a local model'],
      ['Listening', 'Counts against your plan', 'Free, recognized on your computer'],
      ['Usage', 'Hidden in your plan', 'Time, screens and tokens for every session'],
      ['Taking over', 'Moving the mouse pauses it; some actions may continue', 'Mouse or keyboard pauses it at once, even mid-word']
    ]
  },
  start: {
    title: 'Download it and start talking.',
    sub: 'Pick the file for your computer. The built-in demo rehearses a scroll right away: no keys, nothing sent, nothing touched.',
    download: 'Download for {os}',
    source: 'Or run it from source, with Node.js 24 or later and pnpm',
    copy: 'Copy',
    copied: 'Copied',
    steps: ['Allow screen access', 'Pick a model', 'Choose your shortcut'],
    stepsTitle: 'The first run asks for three things',
    platforms: [
      { name: 'macOS 13+, Apple silicon', state: 'Primary', open: 'Not signed by Apple yet. Open it once, then choose System Settings › Privacy & Security › Open Anyway.' },
      { name: 'Linux (X11, 64-bit)', state: 'Beta', open: 'Make the file executable. On Wayland it only rehearses.' },
      { name: 'Windows 10 / 11', state: 'Alpha', open: 'In SmartScreen, choose More info › Run anyway.' }
    ],
    guide: 'Read the guide'
  },
  faq: {
    title: 'Fair questions.',
    items: [
      { q: 'Is it really free?', a: 'Yes. Freedive is MIT-licensed and has no paid version. You pay only for the AI plan or key you connect, and nothing at all with a local model.' },
      { q: 'What does the AI company get to see?', a: 'A screenshot of the display you’re on, the names of its controls, and your words. They go to the model you chose and nowhere else. If you add a small decision model from another company, it gets your words and the control names, never the picture. With a local model, nothing leaves your computer.' },
      { q: 'Could it do something I didn’t ask for?', a: 'By default, everyday steps such as editing text or opening an app just happen, and sending, deleting and paying wait for your OK. To see how it behaves first, turn on “Rehearse only”: it shows where it would click and presses nothing.' },
      { q: 'Which plans can I use?', a: 'ChatGPT, Claude and Google plans through their official command-line tools, as well as GitHub Copilot, Cursor, Kimi and Qwen sign-ins. Plans with their own key, API keys, and local servers such as Ollama and LM Studio work too.' },
      { q: 'Does it work offline?', a: 'Yes, with a local model. Speech is recognized on your computer.' },
      { q: 'Which languages does it speak?', a: 'The app comes in English, Korean, Japanese, Chinese and Hindi.' },
      { q: 'Is this made by OpenAI?', a: 'No. Freedive is an independent open-source project, inspired by OpenAI’s Skydive and not affiliated with OpenAI.' }
    ]
  },
  close: { title: 'Go on, say something.', sub: 'It’s free, it’s open, and it lets go the moment you touch the mouse.' },
  footer: {
    line: 'The open-source copilot that works your screen.',
    product: 'Product',
    docs: 'Docs',
    project: 'Project',
    commands: 'Instant commands',
    providers: 'Models and plans',
    benchmarks: 'Benchmarks',
    architecture: 'Architecture',
    security: 'Security',
    releases: 'Releases',
    contributing: 'Contributing',
    license: 'MIT license',
    legal: 'Skydive, ChatGPT, Claude, Gemini and other product names belong to their owners. Freedive is not affiliated with them.'
  }
}

export type Dict = typeof en
