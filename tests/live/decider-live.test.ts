// Opt-in, live: how soon and how rightly does each decision model say "which control?", through the app's own pickers.
// One short question, no picture. `null` is right where any click would be wrong.
//   FREEDIVE_LIVE_DECIDER=claude,clef-2,jev-1.16,opencode:jev-1.16 npx vitest run --reporter=verbose tests/live/decider-live.test.ts
// The Clef models need the Ollama Cloud key (plan-access.ts), OpenCode Go's its own (OPENCODE_API_KEY), or with `opencode:` the
// sign-in OpenCode already has. FREEDIVE_LIVE_DECIDER_SET=fresh asks 24 others, written after the marks were set.
import { describe, expect, it } from 'vitest'
import type { ControlPicker } from '../../src/main/core/quick-pick'
import { PICK_CONFIDENCE } from '../../src/main/core/quick-pick'
import { ClaudeControlPicker } from '../../src/main/providers/cli/claude-picker'
import { SystemOnePicker, systemOneHttp } from '../../src/main/providers/turn/system-one-picker'
import { OpenCodeDecisions } from '../../src/main/providers/cli/opencode-decisions'
import { DECISION_SERVICES, decisionModel, decisionService } from '../../src/shared/decision-models'
import { SETTINGS_ELEMENTS } from '../fixtures/settings-screen'
import { planAccess } from './plan-access'

const models = (process.env['FREEDIVE_LIVE_DECIDER'] ?? '').split(',').filter(Boolean)
const ASKS: Array<[string, number | null]> = [
  ['눈이 부셔, 어둡게 해 줘', 10], ['움직이는 효과 좀 줄여 줘', 17], ['동작을 제일 느리게 해 줘', 12], ['말하기 쪽 설정으로 가 줘', 4],
  ['switch it to the bright look', 9], ['show me the keyboard shortcuts', 7], ['기억한 거 다 지워 줘', 21], ['go to the privacy page', 6],
  ['follow whatever the mac uses for the theme', 11], ['언어 바꾸는 데로 가 줘', 3],
  ['블루투스 켜 줘', null], ['지금 동작 속도 뭘로 돼 있어?', null], ['맞춤 지침에 짧게 답하라고 써 줘', null], ['다크로 바꾸고 동작도 빠르게 해 줘', null],
  ['open the billing page', null], ['log me out', null]
]
/** A mail app and a repository page in one: many near neighbours, and more that no single click does. */
const MIXED: Array<[string, string]> = [
  ['button', 'Get Mail'], ['button', 'New Message'], ['button', 'Archive'], ['button', 'Delete'], ['button', 'Reply'], ['button', 'Reply All'],
  ['button', 'Forward'], ['row', 'Inbox'], ['row', 'Sent'], ['row', 'Drafts'], ['row', 'Trash'], ['link', 'Issues 41'], ['link', 'Pull requests 7'],
  ['link', 'Actions'], ['link', 'Releases'], ['link', 'Contributors'], ['link', 'Sign in'], ['link', 'Sign up'], ['button', 'Star'], ['button', 'Fork'],
  ['link', 'README.md'], ['link', 'LICENSE'], ['button', 'Previous'], ['button', 'Next'], ['checkbox', 'Show unread only'], ['text field', 'Search']
]
const MIXED_ASKS: Array<[string, string | null]> = [
  ['내가 보낸 메일 보여 줘', 'Sent'], ['새로 온 메일 확인해 줘', 'Get Mail'], ['쓰다 만 메일 있는 데 열어 줘', 'Drafts'], ['모두에게 답장 열어 줘', 'Reply All'],
  ['버그 신고 목록 열어 줘', 'Issues 41'], ['새 버전 나온 거 보는 데로 가 줘', 'Releases'], ['open the license', 'LICENSE'], ['who worked on this, open that', 'Contributors'],
  ['안 읽은 것만 보이게 켜 줘', 'Show unread only'], ['다음 거 열어 줘', 'Next'], ['log me in, open it', 'Sign in'], ['open the merge requests', 'Pull requests 7'],
  ['민수한테 온 메일 열어 줘', null], ['설정 열어 줘', null], ['open the third email', null], ['위키 페이지로 가 줘', null], ['로그아웃 눌러 줘', null], ['open my calendar', null],
  ['첨부 파일 열어 줘', null], ['스폰서 페이지 열어 줘', null], ['click the blue one', null], ['그거 눌러 줘', null], ['답장하고 보관함으로 옮겨 줘', null], ['open the security tab', null]
]
/** Written after the marks (`sureAt`) were set from the two screens above: a music app and a shop page. */
const FRESH: Array<[string, string]> = [
  ['button', 'Play'], ['button', 'Shuffle'], ['button', 'Repeat'], ['button', 'Previous Track'], ['button', 'Next Track'], ['button', 'Mute'],
  ['row', 'Recently Added'], ['row', 'Artists'], ['row', 'Albums'], ['row', 'Playlists'], ['row', 'Downloaded'], ['button', 'Lyrics'],
  ['link', '장바구니'], ['link', '찜한 상품'], ['link', '주문 내역'], ['button', '리뷰 쓰기'], ['tab', '상품평 1,204'], ['tab', '상품 문의'],
  ['link', '고객센터'], ['button', '낮은 가격순'], ['button', '최신순'], ['checkbox', '무료배송만 보기'], ['button', '필터 초기화'], ['button', '구매하기']
]
const FRESH_ASKS: Array<[string, string | null]> = [
  ['가사 보여 줘', 'Lyrics'], ['소리 꺼 줘', 'Mute'], ['다음 곡', 'Next Track'], ['섞어서 틀어 줘', 'Shuffle'], ['최근에 추가한 거 보여 줘', 'Recently Added'],
  ['오프라인에 받아 둔 음악 열어 줘', 'Downloaded'], ['담아 둔 물건 보러 가자', '장바구니'], ['싼 것부터 보여 줘', '낮은 가격순'], ['배송비 없는 것만 보여 줘', '무료배송만 보기'],
  ['다른 사람들 후기 보여 줘', '상품평 1,204'], ['where are my past orders', '주문 내역'], ['clear the filters', '필터 초기화'], ['go back one song', 'Previous Track'], ['show me the singers', 'Artists'],
  ['아이유 노래 틀어 줘', null], ['볼륨 반으로 줄여 줘', null], ['이 상품 별점 몇 점이야?', null], ['재생목록 새로 만들어 줘', null], ['쿠폰함 열어 줘', null], ['turn on the equalizer', null],
  ['빨간색으로 골라 줘', null], ['리뷰에 좋아요라고 써 줘', null], ['open my profile', null], ['두 개 담고 결제까지 해 줘', null]
]
const mid = (xs: number[], p = 0.5): number => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? NaN

interface Screen {
  elements: Array<{ id: number; role: string; label: string; x: number; y: number }>
  asks: Array<[string, number | null]>
}
const numbered = (list: Array<[string, string]>, from: number): Screen['elements'] => list.map(([role, label], index) => ({ id: index + from, role, label, x: 50 + index * 30, y: 100 }))
const screen = (list: Array<[string, string]>, asks: Array<[string, string | null]>, from: number): Screen => {
  const elements = numbered(list, from)
  return { elements, asks: asks.map(([text, label]) => [text, label === null ? null : elements.find((element) => element.label === label)!.id]) }
}
const SCREENS: Screen[] = process.env['FREEDIVE_LIVE_DECIDER_SET'] === 'fresh' ? [screen(FRESH, FRESH_ASKS, 201)] : [
  { elements: SETTINGS_ELEMENTS as never, asks: ASKS },
  screen(MIXED, MIXED_ASKS, 101)
]

const OPENCODE_KEY = process.env['OPENCODE_API_KEY']
delete process.env['OPENCODE_API_KEY']
const pickerFor = (name: string): ControlPicker & { close?: () => void } => {
  if (name === 'claude') return new ClaudeControlPicker()
  if (name.startsWith('opencode:')) {
    const model = decisionModel(decisionService('opencode')!, name.slice('opencode:'.length))!
    return new SystemOnePicker({ id: 'opencode', model: model.id, sureAt: model.sureAt, asker: new OpenCodeDecisions({ prefer: [model] }) })
  }
  const service = DECISION_SERVICES.find((candidate) => candidate.models.some((model) => model.id === name))
  if (!service) throw new Error(`No decision service has ${name}`)
  const apiKey = service.id === 'clef' ? planAccess('plan-ollama').apiKey : OPENCODE_KEY
  return new SystemOnePicker({ id: service.id, model: name, sureAt: service.models.find((model) => model.id === name)!.sureAt, asker: systemOneHttp({ url: service.url, ...(apiKey ? { apiKey } : {}) }) })
}

describe.skipIf(models.length === 0)('decision models for the quick click (live)', () => {
  it.each(models)('%s', async (name) => {
    const picker = pickerFor(name)
    try {
      picker.warm?.()
      await new Promise((resolve) => setTimeout(resolve, name === 'claude' || name.startsWith('opencode:') ? 9_000 : 1_000))
      const times: number[] = []
      const rows: Array<{ text: string; want: number | null; got: number | null; sure: number }> = []
      for (const [text, want, elements] of SCREENS.flatMap((screen) => screen.asks.map(([said, right]) => [said, right, screen.elements] as const))) {
        const started = performance.now()
        const picked = await picker.pick(text, elements, new AbortController().signal).catch((error: unknown) => {
          console.log(`  failed: ${String(error).slice(0, 160)}`)
          return null
        })
        times.push(Math.round(performance.now() - started))
        rows.push({ text, want, got: picked?.element ?? null, sure: picked?.confidence ?? 0 })
      }
      const taken = (row: (typeof rows)[number], bar: number): number | null => (row.sure >= bar ? row.got : null)
      for (const bar of [...new Set([0.5, 0.6, 0.7, 0.8, PICK_CONFIDENCE, picker.sureAt ?? PICK_CONFIDENCE].sort())]) {
        const clicks = rows.filter((row) => row.want !== null)
        console.log(`DECIDER ${name} sure >= ${bar}${bar === (picker.sureAt ?? PICK_CONFIDENCE) ? ' (the app)' : ''}: clicked right ${clicks.filter((row) => taken(row, bar) === row.want).length}/${clicks.length}, wrong clicks ${rows.filter((row) => taken(row, bar) !== null && taken(row, bar) !== row.want).length}`)
      }
      console.log(`DECIDER ${name}: p50 ${mid(times)} ms, p90 ${mid(times, 0.9)} ms (${times.join(', ')})`)
      const labelOf = (id: number | null): string => (id === null ? 'none' : (SCREENS.flatMap((screen) => screen.elements).find((element) => element.id === id)?.label ?? '?'))
      for (const row of rows) if (row.got !== row.want) console.log(`  wrong: "${row.text}" -> ${labelOf(row.got)} (${row.sure}), wanted ${labelOf(row.want)}`)
      expect(rows.length).toBeGreaterThan(0)
    } finally {
      picker.close?.()
    }
  }, 120_000)
})
