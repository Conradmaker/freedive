import { asksToBeShown } from './local-commands'

/**
 * "소리 설정 열고 음소거 켜줘", "open the sound settings and turn on mute": a request said in parts. The word pick takes
 * only a request that is one click, so the first click of these waited for the brain (1.6-2.8 s). Each part is
 * looked up on the screen as it is at that moment; the first one that is not one listed control goes to the brain,
 * with what was done so far.
 */
const MAX_PARTS = 4
const MAX_TEXT = 160

// "열고", "열어서", "연 다음에": the part before it, as a request of its own.
const KOREAN_JOINTS: ReadonlyArray<[string, string]> = [
  ['열고|열어서|연 다음에?|연 뒤에?', '열어줘'],
  ['들어가고|들어가서|들어간 다음에?|들어간 뒤에?', '들어가줘'],
  ['켜고|켜서|켠 다음에?|켠 뒤에?', '켜줘'],
  ['끄고|꺼서|끈 다음에?|끈 뒤에?', '꺼줘'],
  ['누르고|눌러서|누른 다음에?|누른 뒤에?', '눌러줘'],
  ['클릭하고|클릭해서|클릭한 다음에?|클릭한 뒤에?', '클릭해줘'],
  ['선택하고|선택해서|선택한 다음에?|고르고|골라서|고른 다음에?', '선택해줘'],
  ['바꾸고|바꿔서|바꾼 다음에?|바꾼 뒤에?', '바꿔줘'],
  ['줄이고|줄인 다음에?', '줄여줘'],
  ['가서|간 다음에?', '가줘']
]
const KOREAN_JOINT = new RegExp(
  `^(.{1,40}?)\\s*(?:${KOREAN_JOINTS.map(([ending]) => `(${ending})`).join('|')})(?:\\s*(?:나서|그리고|그다음에?|그 다음에?))?[,\\s]\\s*(.{2,})$`,
  'u'
)
// "누르고 있어" holds a button, "켜고 싶어" is a wish: one thing, not two.
const KOREAN_ONE_THING = /^(?:있[어을는던고지다]|싶|나면|나니|보니|봐|줘|주(?:세요|실|시|면|고|겠)|줄\s?(?:래|수))/

const ENGLISH_VERBS =
  'open|go|click|tap|press|select|choose|pick|switch|turn|set|enable|disable|change|make|add|type|write|send|search|find|delete|remove|play|pause|mute|unmute|sort|scroll|start|save|check|uncheck|use|hide|reduce|increase|close|tell|show|read'
const ENGLISH_JOINT = new RegExp(
  `^(?:please\\s+)?((?:open|go\\s+to|click|tap|press|select|choose|pick|switch|turn|set|enable|disable)\\s.{1,60}?)(?:\\s*,\\s*(?:and\\s+)?(?:then\\s+)?|\\s+and\\s+(?:then\\s+)?|\\s+then\\s+)((?:${ENGLISH_VERBS})\\b.{2,})$`,
  'i'
)
const JAPANESE_JOINT =
  /^(.{1,30}?(?:開いて|押して|クリックして|選択して|選んで|オンにして|オフにして|切り替えて))(?:から)?[、,\s]*(?!ください|下さい|くれ|ほしい|欲しい|もら|いただ|ね|よ|みて)(.{3,})$/u
const CHINESE_JOINT = /^((?:请|請)?(?:打开|打開|点击|點擊|选择|選擇|切换到|切換到|开启|開啟|关闭|關閉).{1,20}?)(?:[，,、]\s*(?:然后|然後|接着|再)?|然后|然後|接着)\s*(.{2,})$/u

function splitOnce(text: string): [string, string] | undefined {
  const korean = KOREAN_JOINT.exec(text)
  if (korean) {
    const joint = korean.slice(2, 2 + KOREAN_JOINTS.length).findIndex(Boolean)
    const rest = korean.at(-1)!.trim()
    return KOREAN_ONE_THING.test(rest) ? undefined : [`${korean[1]!.trim()} ${KOREAN_JOINTS[joint]![1]}`, rest]
  }
  const other = ENGLISH_JOINT.exec(text) ?? JAPANESE_JOINT.exec(text) ?? CHINESE_JOINT.exec(text)
  return other ? [other[1]!.trim(), other[2]!.trim()] : undefined
}

// "Print this note and open Quick Notes", "와이파이 끄고서 …": two things may be asked, in words not split above.
const JOINED = /\S\s+(?:and|then)\s+\S|[가-힣](?:고|고서|아서|어서|여서|해서)[,\s]+\S|[^\s,]\s*[,、，]\s*\S/iu

/** More than one thing may be asked for: a control that fits only some of the words is not all of it. */
export function maybeTwoThings(text: string): boolean {
  // "보고 싶어" and "질문 있다고 표시해줘" join nothing: one wish, one thing said.
  const said = text.trim().replace(/고\s*싶(?=어|은|다)/gu, '기 싶').replace(/([가-힣])(?:다|라)고(?=\s)/gu, '$1다는')
  return JOINED.test(said) || requestParts(text).length > 0
}

/** The parts of a request said in one go, each as a request of its own; none when it is not said in parts. */
export function requestParts(text: string): string[] {
  let rest = text.trim().replace(/[.!。！]+$/u, '')
  if (rest.length > MAX_TEXT || asksToBeShown(rest)) return []
  const parts: string[] = []
  while (parts.length < MAX_PARTS - 1) {
    const split = splitOnce(rest)
    if (!split) break
    parts.push(split[0])
    rest = split[1]
  }
  return parts.length > 0 ? [...parts, rest] : []
}
