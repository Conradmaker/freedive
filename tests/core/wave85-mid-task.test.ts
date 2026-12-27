import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { aboutTheWork, asksHowFar, besideTheWork, howFar, onlyPleased, saysGoOn } from '../../src/main/core/mid-task'
import { DemoProvider } from '../../src/main/core/demo-provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

describe('words said while Freedive works', () => {
  it.each(['응 좋아', '오케이 계속해', '네', '그래', '빨리 해줘', '잘하고 있어', 'good, go on', 'Okay.', "that's right", 'うん、続けて', '好的，继续', 'ठीक है'])('"%s" changes nothing', (said) => expect(saysGoOn(said)).toBe(true))
  it.each(['응 근데 흰색으로', '좋아 이제 메일 열어줘', '계속 아래로 내려줘', '네이버 열어줘', '그래프 그려줘', 'okay open Safari', 'good morning message to Kim', 'right one please, the red', '好友列表打开', '아니'])('"%s" is something else', (said) => expect(saysGoOn(said)).toBe(false))
  it.each(['얼마나 남았어?', '몇 개 남았어', '아직 얼마나 더 걸려?', 'how many are left?', 'how much longer', 'あとどれくらい？', '还剩几个？', '지금 어디까지 했어?', '다 됐어?', '뭐 하고 있어', '아직 멀었어?', '진행 상황 알려줘', 'how far are you?', "how's it going", 'are you done yet?', '今どこまでできた？', '做到哪里了', 'कहाँ तक हुआ?'])('"%s" asks how far it is', (said) => expect(asksHowFar(said)).toBe(true))
  it.each(['배터리 얼마나 남았어?', '얼마나 남았는지 표에 적어줘', '많이 남은 것부터 지워줘', 'how many people live in Seoul', 'how much is left in my account', '어디까지 왔는지 지도에서 보여줘', '다 됐으면 메일 보내줘', '뭐 하고 있는지 민수한테 물어봐', 'how far is Busan from Seoul', 'what are you doing tonight, send that to Kim'])('"%s" does not', (said) => expect(asksHowFar(said)).toBe(false))
  it('knows thanks for what was done, but not where an answer was asked for (TASK-100)', () => {
    for (const said of ['고마워', '오 좋아', '잘했어', 'thanks', 'great, thank you', 'perfect', 'ありがとう', 'いいね', '谢谢', '太好了', 'शुक्रिया', 'बहुत अच्छा']) expect([said, onlyPleased(said, '소리를 줄였어요.')]).toEqual([said, true])
    for (const said of ['고마워 이제 메일 열어 줘', '좋아 보이는 거 골라 줘', 'thank you note to Kim', 'great barrier reef', '谢谢你的爱', '이거 좋아?', '고맙다고 답장해 줘']) expect([said, onlyPleased(said, '소리를 줄였어요.')]).toEqual([said, false])
    for (const asked of ['이 파일로 보낼까요?', 'Shall I send it?', '送ってもいいですか？']) expect(onlyPleased('좋아', asked)).toBe(false)
  })
  it('says how far in the words of the person', () => {
    expect(howFar('Korean', { steps: 2, last: '무선 이어폰을 검색하겠습니다.', left: '정렬' })).toBe('2단계까지 했어요. 방금: “무선 이어폰을 검색하겠습니다”. 남은 일: “정렬”.')
    expect(howFar(undefined, { steps: 0 })).toBe('I have just started.')
    expect(howFar('English', { steps: 1 })).toBe('1 step done.')
  })
  it('knows a change of the work from talk in the room', () => {
    const goal = '수분 크림 검색해서 후기 좋은 순으로 정렬해줘'
    for (const said of ['아니 수분 크림 말고 선크림으로', '아 그리고 흰색으로', '잠깐, 그거 말고', 'wait, the white one', 'actually make it two', '크림은 큰 걸로']) expect(aboutTheWork(said, goal), said).toBe(true)
    for (const said of ['오늘 저녁 뭐 먹지', '엄마 나 나갔다 올게', "I'll be there in five minutes"]) expect(aboutTheWork(said, goal), said).toBe(false)
  })
  it('does a scroll beside the work, and opens nothing beside it', () => {
    expect(besideTheWork([{ type: 'scroll', direction: 'down', amount: 3 }])).toBe(true)
    expect(besideTheWork([{ type: 'open-app', app: 'Notes' }])).toBe(false)
    expect(besideTheWork([{ type: 'key', keys: ['cmd', 'w'] }])).toBe(false)
    expect(besideTheWork([])).toBe(false)
  })
})

/** A brain that writes what it is given; a held reply waits until it is let go or cut off. */
function desk(replies: Array<{ actions: Action[]; say?: string; left?: string; hold?: boolean }>, { onAct, speak }: { onAct?: () => void; speak?: (text: string) => Promise<void> } = {}) {
  const prompts: string[] = []
  const events: EngineEvent[] = []
  const done: Action[] = []
  const provider: Provider = {
    descriptor: new DemoProvider().descriptor,
    plan: (request: ProviderRequest) => {
      prompts.push(request.prompt)
      const { hold, ...reply } = replies[prompts.length - 1] ?? { actions: [{ type: 'done' as const, summary: 'end' }] }
      return new Promise<ProviderResponse>((resolve, reject) => {
        request.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        if (!hold) resolve({ providerId: 'scripted', ...reply })
      })
    }
  }
  const display = { id: 1, name: 'Main', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'desk',
        execute: async (action) => {
          done.push(action)
          onAct?.()
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Notes', title: 'x' })
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'eA==', width: 1000, height: 1000, display, capturedAt: 1 }) },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'scripted', approvalMode: 'full-access', ttsEnabled: speak !== undefined }),
    emit: (event) => void events.push(event),
    ...(speak ? { speak } : {}),
    sleep: () => new Promise((resolve) => setTimeout(resolve, 1)),
    maxSteps: 8
  })
  const until = async (ready: () => boolean): Promise<void> => {
    for (let i = 0; i < 400 && !ready(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5))
    expect(ready()).toBe(true)
  }
  return { orchestrator, prompts, events, done, until, ends: () => events.filter((event) => event.type === 'session.done') }
}
const CLICK: Action = { type: 'click', x: 500, y: 500, label: 'Search' }
const goalOf = (prompt: string): string => prompt.split('USER REQUEST:')[1] ?? prompt

describe('a request that is changed while it runs', () => {
  it('goes on with what was done, and with the new words', async () => {
    const h = desk([{ actions: [CLICK], say: 'Searching', left: 'sort and pick', hold: false }, { actions: [], hold: true }, { actions: [{ type: 'done', summary: 'White one is in the cart' }] }])
    const first = h.orchestrator.sendText('무선 이어폰 검색해서 제일 싼 거 장바구니에 담아줘')
    await h.until(() => h.prompts.length === 2)
    await Promise.all([first, h.orchestrator.steer('아 그리고 흰색으로')])
    const goal = goalOf(h.prompts[2]!)
    expect(goal).toContain('goal: 무선 이어폰 검색해서 제일 싼 거 장바구니에 담아줘')
    expect(goal).toContain('While you worked on it the user said: "아 그리고 흰색으로"')
    expect(goal).toContain('ok: click "Search"')
    expect(goal).not.toContain('interrupted it with the goal above')
    expect(h.ends()).toHaveLength(1)
  })
  it('keeps every change, in order', async () => {
    const h = desk([{ actions: [], hold: true }, { actions: [], hold: true }, { actions: [{ type: 'done', summary: 'ok' }] }])
    const said = [h.orchestrator.sendText('find a cream and sort it by reviews')]
    await h.until(() => h.prompts.length === 1)
    said.push(h.orchestrator.steer('no, sun cream'))
    await h.until(() => h.prompts.length === 2)
    said.push(h.orchestrator.steer('and only small ones'))
    await Promise.all(said)
    expect(goalOf(h.prompts[2]!)).toContain('the user said: "no, sun cream", then "and only small ones"')
  })
  it('is not stopped by "good", and says how far it is without stopping', async () => {
    const h = desk([{ actions: [CLICK], say: 'Searching' }, { actions: [], hold: true }])
    void h.orchestrator.sendText('이어폰 검색해서 정렬하고 첫 번째 거 담아줘')
    await h.until(() => h.prompts.length === 2)
    await h.orchestrator.steer('응 좋아')
    await h.orchestrator.steer('어디까지 했어?', { overheard: true })
    expect(h.prompts).toHaveLength(2)
    expect(h.orchestrator.working).toBe(true)
    expect(h.events.some((event) => event.type === 'transcript' && event.role === 'assistant' && event.text === '1단계까지 했어요. 방금: “Searching”.')).toBe(true)
    await h.orchestrator.stop()
  })
  it('stops at a stop word, typed or said, and takes it up again', async () => {
    const h = desk([{ actions: [CLICK] }, { actions: [], hold: true }, { actions: [{ type: 'done', summary: 'sorted' }] }])
    void h.orchestrator.sendText('이어폰 검색해서 정렬하고 첫 번째 거 담아줘')
    await h.until(() => h.prompts.length === 2)
    await h.orchestrator.steer('잠깐 멈춰')
    expect(h.orchestrator.working).toBe(false)
    await h.orchestrator.sendText('계속해')
    expect(goalOf(h.prompts[2]!)).toContain('이어폰 검색해서 정렬하고 첫 번째 거 담아줘')
  })
  it('scrolls when asked to and goes back to its work', async () => {
    const h = desk([{ actions: [CLICK] }, { actions: [], hold: true }, { actions: [{ type: 'done', summary: 'sorted' }] }])
    const first = h.orchestrator.sendText('이어폰 검색해서 정렬하고 첫 번째 거 담아줘')
    await h.until(() => h.prompts.length === 2)
    await Promise.all([first, h.orchestrator.steer('스크롤 조금만 내려줘')])
    await h.until(() => !h.orchestrator.working)
    expect(h.done.some((action) => action.type === 'scroll')).toBe(true)
    expect(goalOf(h.prompts[2]!)).toContain('goal: 이어폰 검색해서 정렬하고 첫 번째 거 담아줘')
    expect(goalOf(h.prompts[2]!)).toContain('ok: click "Search"')
    expect(h.ends()).toHaveLength(1)
  })
  it('gives way to another command', async () => {
    const h = desk([{ actions: [CLICK] }, { actions: [], hold: true }])
    const first = h.orchestrator.sendText('이어폰 검색해서 정렬하고 첫 번째 거 담아줘')
    await h.until(() => h.prompts.length === 2)
    await Promise.all([first, h.orchestrator.steer('메모 열어줘')])
    await h.until(() => !h.orchestrator.working)
    expect(h.done.at(-1)).toMatchObject({ type: 'open-app', app: 'Notes' })
    expect(h.prompts).toHaveLength(2)
  })
  it('takes a correction for what it is, though its words address nobody', async () => {
    const h = desk([{ actions: [], hold: true }, { actions: [{ type: 'done', summary: 'ok' }] }])
    const first = h.orchestrator.sendText('수분 크림 검색해서 정렬해줘')
    await h.until(() => h.prompts.length === 1)
    await Promise.all([first, h.orchestrator.steer('아니 수분 크림 말고 선크림으로', { overheard: true })])
    expect(goalOf(h.prompts[1]!)).toContain('선크림으로')
  })
})

describe('someone talks over the work', () => {
  const two = { actions: [CLICK, { ...CLICK, x: 200, label: 'Sort' }] as Action[] }
  const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

  it('starts no step until it is clear, and none at all when it was a change', async () => {
    const h = desk([two, { actions: [{ type: 'done', summary: 'ok' }] }], { onAct: () => h.orchestrator.voiceHeard(3_000) })
    const first = h.orchestrator.sendText('search and sort them')
    await h.until(() => h.done.length === 1)
    await wait(60)
    expect(h.done).toHaveLength(1)
    await Promise.all([first, h.orchestrator.steer('no, do not sort them, only show me')])
    expect(h.done.filter((action) => action.type === 'click')).toEqual([CLICK])
    expect(h.prompts).toHaveLength(2)
  })
  it('goes on at once after a noise, and by itself when nothing comes of it', async () => {
    for (const release of [true, false]) {
      let heard = false
      const h = desk([two, { actions: [{ type: 'done', summary: 'ok' }] }], {
        onAct: () => {
          if (heard) return
          heard = true
          h.orchestrator.voiceHeard(release ? 4_000 : 80)
          if (release) setTimeout(() => h.orchestrator.voiceWasNothing(), 40)
        }
      })
      const began = Date.now()
      await h.orchestrator.sendText('search and sort them')
      expect(h.done.flatMap((action) => (action.type === 'click' ? [action.label] : []))).toEqual(['Search', 'Sort'])
      expect(Date.now() - began).toBeGreaterThanOrEqual(35)
      expect(Date.now() - began).toBeLessThan(2_500)
    }
  })
  it('is not held up again and again by a television', async () => {
    const h = desk([two])
    h.orchestrator.voiceHeard(1_000)
    h.orchestrator.voiceWasNothing()
    h.orchestrator.voiceHeard(1_000)
    h.orchestrator.voiceWasNothing()
    h.orchestrator.voiceHeard(4_000)
    const began = Date.now()
    await h.orchestrator.sendText('search and sort them')
    expect(Date.now() - began).toBeLessThan(2_500)
    expect(h.done.filter((action) => action.type === 'click')).toHaveLength(2)
  })
  it('does not hold up what was asked for with those very words', async () => {
    const h = desk([two])
    h.orchestrator.voiceHeard(5_000)
    const began = Date.now()
    await h.orchestrator.steer('search and sort them')
    expect(Date.now() - began).toBeLessThan(2_500)
    expect(h.done.filter((action) => action.type === 'click')).toHaveLength(2)
  })
  it('never talks over the person', async () => {
    const spoken: string[] = []
    const h = desk([{ actions: [{ type: 'done', summary: 'It is 3 o’clock' }], say: 'It is 3 o’clock' }], { speak: async (text) => void spoken.push(text) })
    const first = h.orchestrator.sendText('what time is the meeting on this page?')
    h.orchestrator.voiceHeard(3_000)
    await wait(80)
    expect(spoken).toEqual([])
    h.orchestrator.voiceWasNothing()
    await first
    await h.until(() => spoken.length > 0)
  })
})
