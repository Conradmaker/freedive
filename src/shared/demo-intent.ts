/**
 * Localized intent matching for the offline demo engine and the studio mock.
 * The demo plans are scripted, but suggestion buttons are localized, so the
 * same intent must be recognized in every supported UI language (TASK-27).
 */
export type DemoIntent =
  | 'failure'
  | 'delete'
  | 'send'
  | 'annotate'
  | 'open'
  | 'ask'
  | 'scroll'
  | 'generic'

const KEYWORDS: Record<Exclude<DemoIntent, 'generic'>, string[]> = {
  failure: ['fail', 'error', '실패', '오류', '에러', '失败', '错误', '失敗', 'エラー', 'विफल', 'त्रुटि'],
  delete: [
    'delete',
    'remove',
    '삭제',
    '지우',
    '제거',
    '删除',
    '移除',
    '削除',
    '消去',
    '取り除',
    'हटाएँ',
    'मिटाएँ',
    'हटा'
  ],
  send: [
    'send',
    'email',
    'submit',
    '이메일',
    '메일',
    '보내',
    '发送',
    '邮件',
    '提交',
    'メール',
    '送信',
    '送る',
    'ईमेल',
    'भेजें',
    'सबमिट'
  ],
  annotate: [
    'annotate',
    'circle',
    'point',
    'show me',
    'where is',
    'how do i',
    '어디',
    '보여줘',
    '哪里',
    'どこ',
    'कहाँ',
    '동그라미',
    '주석',
    '표시',
    '圈',
    '标注',
    '注释',
    '丸',
    '注釈',
    'アノテーション',
    'घेरें',
    'एनोटेशन',
    'चिह्न'
  ],
  open: ['open', 'launch', '열기', '열어', '실행', '打开', '启动', '開く', '起動', 'खोलें', 'लॉन्च'],
  ask: ['ask', 'which', '물어', '어느', '알려', '询问', '哪个', '尋ね', 'どれ', '聞いて', 'पूछें', 'कौन'],
  scroll: ['scroll', '스크롤', '滚动', 'スクロール', 'स्क्रॉल']
}

export function classifyDemoIntent(text: string): DemoIntent {
  const lower = text.toLowerCase()
  for (const intent of ['failure', 'delete', 'send', 'annotate', 'open', 'ask', 'scroll'] as const) {
    if (KEYWORDS[intent].some((keyword) => lower.includes(keyword))) return intent
  }
  return 'generic'
}
