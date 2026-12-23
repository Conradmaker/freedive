import type { Action } from '@shared/actions'
import { searchUrl } from './known-names'
import { asksToBeShown, isChained, parseLocalCommand, plainWords, type LocalCommandContext } from './local-commands'

// "유튜브에서 아이유 검색해서 첫 번째 영상 틀어줘": where the first part leads is known without a model, and so is the page a
// song is found on. That page opens at once; the model takes over on it, one look and one answer (1-4 s) further on.

type Opening = Extract<Action, { type: 'open-app' }>

/** How a first part ends in the middle of a sentence, and how it would end if it were all. */
const KO_JOINTS: ReadonlyArray<[RegExp, string]> = [
  [/검색(?:하고(?:\s*나서)?|해서|한\s*(?:다음|뒤|후)에?)/g, '검색해줘'],
  [/찾(?:고(?:\s*나서)?|아서|아보고|은\s*(?:다음|뒤|후)에?)/g, '찾아줘'],
  [/(?:열고(?:\s*나서)?|열어서|연\s*(?:다음|뒤|후)에?)/g, '열어줘'],
  [/(?:켜고(?:\s*나서)?|켜서|키고|켠\s*(?:다음|뒤|후)에?)/g, '켜줘'],
  [/(?:띄우고|띄워서|띄운\s*(?:다음|뒤|후)에?)/g, '열어줘'],
  [/(?:들어\s?가(?:서|고)|들어\s?간\s*(?:다음|뒤|후)에?|(?:접속|이동)(?:해서|하고|한\s*(?:다음|뒤|후)에?)|(?<=[에로\s])가서)/g, '들어가줘']
]
const JA_JOINTS = /(?:検索して|開いて|探して)(?=[、,\s]*[^、,\s])(?!\s*(?:ください|くれ|もらえ|ほしい))/g
const ZH_JOINTS = /[，,]?\s*(?:然后|然後|再|并|並|接着)(?=\S)/g
/** After "and" there has to be something to do: "salt and pepper" is one thing to look for. */
const EN_DEED =
  "(?:open|play|click|press|tap|read|write|add|find|show|tell|copy|pick|choose|select|download|watch|go|scroll|sort|filter|put|save|send|summari[sz]e|compare|check|buy|order|book|get|log|sign|turn|make|create|start|reply|give|see|look|type|enter|fill|search|note|list|translate)"
const EN_JOINTS = new RegExp(`,?\\s+(?:and\\s+then|then|and)\\s+(?=${EN_DEED}\\b)|,\\s+(?=${EN_DEED}\\b)`, 'gi')

/** "유튜브 열고 싶지 않아", "구글 열고 있어?": nothing follows, it is one verb. */
const NO_DEED = /^(?:싶|있(?:어|는|나|니|었|습)|나니|보니|났|난\s)/

/** Asked how it is done, not to do it. */
const HOW_TO = /방법|하는\s*법|\bhow\s+to\b|やり方|方法/i

/** A page the request begins with and what is still to do on it, or null: then the model starts, as before. */
export function pageFirst(input: string, context?: LocalCommandContext): { action: Opening; rest: string } | null {
  const text = plainWords(input)
  if (text.length < 8 || text.length > 400 || asksToBeShown(text) || HOW_TO.test(text)) return null
  const playing = playOn(text, context)
  if (playing) return playing
  const cuts: Array<{ head: string; rest: string }> = []
  const cut = (at: number, length: number, end: string): void => {
    const rest = text.slice(at + length).replace(/^[\s,，、]+/, '')
    if (at > 0 && rest.length >= 2 && !NO_DEED.test(rest)) cuts.push({ head: `${text.slice(0, at)}${end}`.trim(), rest })
  }
  for (const [joint, end] of KO_JOINTS) for (const found of text.matchAll(joint)) if (/^[\s,]/.test(text.slice(found.index + found[0].length))) cut(found.index, found[0].length, end)
  for (const found of text.matchAll(JA_JOINTS)) cut(found.index, found[0].length, found[0])
  for (const found of text.matchAll(ZH_JOINTS)) cut(found.index, found[0].length, '')
  for (const found of text.matchAll(EN_JOINTS)) cut(found.index, found[0].length, '')
  // As far as it goes by itself: "크롬 열고 유튜브에서 재즈 찾아서" is one page, in that browser.
  for (const { head, rest } of cuts.sort((a, b) => b.head.length - a.head.length)) {
    const [action, ...more] = parseLocalCommand(head, context)?.actions ?? []
    if (action?.type === 'open-app' && more.length === 0 && /^https?:\/\//i.test(action.app)) return { action, rest }
  }
  return null
}

/**
 * While the person is still speaking: the page these words lead to, once what follows can no longer belong to them.
 * "유튜브에서 아이유 검색해서 (첫 번째 영상 틀어줘)" loads while the rest is said. "…검색하고" may still become "검색하고 싶지 않아".
 */
export function pageSoFar(input: string, context?: LocalCommandContext): Opening | null {
  const text = plainWords(input)
  // Any word does for what is not said yet.
  return (pageFirst(text, context) ?? (/고$/.test(text) ? null : pageFirst(`${text} 계속`, context)))?.action ?? null
}

/** "유튜브에서 아이유 노래 틀어줘", "play lofi on YouTube": its search page, and the model chooses there. */
const PLAY = [
  /^(.*?(?:유튜브|유투브|youtube))\s*(?:에서|로|에|을|를)?\s*(?:들어가서|열고|열어서|켜고|켜서|가서)?\s+(.+?)\s*(?:을|를)?\s*(?:좀\s*)?(?:틀어|재생|들려|보여)(?:해)?\s*(?:줘요?|주세요)?$/i,
  /^()play\s+(.+?)\s+(?:on|in|from)\s+youtube$/i,
  /^()(?:open|go\s+to|start)\s+youtube\s+(?:and|then|and\s+then)\s+(?:play|put\s+on|watch)\s+(.+)$/i,
  /^(.*?ユーチューブ|.*?YouTube)で\s*(.+?)\s*を?\s*(?:再生して|流して|かけて|見せて)(?:ください|くれる)?$/i
]
/** Something on the page or in the player, not what to look for. */
const ON_THE_PAGE =
  /첫|두\s*번째|\d\s*번|번째|마지막|구독|재생\s*목록|목록|이어|탭|볼륨|소리|최근|시청|기록|쇼츠|이거|그거|저거|이\s*영상|다음|이전|아무|추천|인기|댓글|자막|설정|\b(?:first|second|last|next|previous|this|that|it|subscriptions?|playlists?|history|shorts|volume|something|anything|trending|comments?)\b|最初|次の|これ|それ|チャンネル登録|履歴/i

function playOn(text: string, context?: LocalCommandContext): { action: Opening; rest: string } | null {
  for (const pattern of PLAY) {
    const [, where = '', what = ''] = pattern.exec(text) ?? []
    const query = what.trim()
    if (query.length < 2 || query.length > 80 || ON_THE_PAGE.test(query) || isChained(query) || !searchUrl('youtube', query)) continue
    const app = searchUrl('youtube', query)!
    // "크롬에서 유튜브 …": the browser that was named.
    const opened = where ? parseLocalCommand(`${where} 열어줘`, context)?.actions[0] : undefined
    const browser = opened?.type === 'open-app' ? opened.browser : undefined
    return { action: { type: 'open-app', app, ...(browser ? { browser } : {}) }, rest: text }
  }
  return null
}
