import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import type { Fits } from '../../src/main/core/row-check'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-88: every item of a list is judged by itself beside the plan, and what is pressed is held against that.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }

interface Person { name: string; says: string; fits: Fits; why?: string }
const CLASS: Person[] = [
  { name: '국하람', says: '1월 9일 00:07 제출', fits: 'yes' },
  { name: '도지완', says: '1월 8일 16:02 제출', fits: 'no' },
  { name: '마예준', says: '1월 10일 19:30 제출', fits: 'yes' },
  { name: '안로이', says: '1월 8일 22:47 제출', fits: 'no' }
]

/** `late`, then `undo` once it was pressed. */
async function run(replies: Array<Action[] | { say: string; actions: Action[] }>, options: { people?: Person[]; said?: string; button?: [string, string]; kind?: 'turn' | 'cli'; form?: boolean; settles?: 'yes' | 'no' } = {}) {
  const people = options.people ?? CLASS
  const [button, after] = options.button ?? ['지각', '지각 취소']
  const pressed = new Set<string>()
  const did: string[] = []
  const prompts: string[] = []
  const checks: string[] = []
  const asides: string[] = []
  let frame = 0
  const rest = [...replies]
  const labelOf = (name: string): string => (pressed.has(name) ? after : button)
  const FORM: ScreenElement[] = [...['이름', '주소', '연락처'].map((label, at): ScreenElement => ({ role: 'TextField', label, x: 300, y: 600 + at * 40, width: 200, height: 30, axHandle: `f:${label}`, inPage: true, value: '' })), ...['제품', '증상', '연도', '시간'].map((label, at): ScreenElement => ({ role: 'PopUpButton', label, x: 600, y: 600 + at * 40, width: 200, height: 30, axHandle: `p:${label}`, pressable: true, inPage: true, value: '선택하세요' }))]
  const elements = (): ScreenElement[] => options.form ? FORM : people.map((one, at) => ({ role: 'Button', label: labelOf(one.name), x: 700, y: 100 + at * 50, width: 80, height: 30, axHandle: `h:${one.name}`, pressable: true, inPage: true }))
  const press = (name: string | undefined): void => { if (name) { did.push(name); if (pressed.has(name)) pressed.delete(name); else pressed.add(name); frame += 1 } }
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: options.kind ?? 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false, experimental: false } } as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      if (request.turnId.endsWith('-rows')) {
        checks.push(request.userPrompt ?? '')
        const rawText = JSON.stringify({ items: people.map((one) => ({ name: one.name, why: one.why ?? one.says, fits: pressed.has(one.name) && one.fits === 'yes' ? 'already' : one.fits })), actions: [] })
        request.onText?.(rawText)
        return { providerId: 'scripted', actions: [], rawText }
      }
      if (request.turnId.endsWith('-aside')) {
        asides.push(request.userPrompt ?? '')
        return { providerId: 'scripted', actions: [], rawText: JSON.stringify({ values: '1월 8일 16:02', why: '마감 전에 냄', fits: options.settles ?? 'yes', actions: [] }) }
      }
      prompts.push(request.prompt)
      // The check has its say first, as it has with a brain that takes a second or two to plan.
      await new Promise((done) => setTimeout(done, 5))
      const reply = rest.shift() ?? [{ type: 'done', summary: '다 했습니다' }]
      return { providerId: 'scripted', ...(Array.isArray(reply) ? { actions: reply } : reply) }
    }
  } as Provider
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (action) => { if (action.type === 'click') press(people.find((_, at) => Math.abs(100 + at * 50 - action.y) < 5)?.name); return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Google Chrome', title: '감상문 제출 현황' }),
      isSecureFieldFocused: () => false,
      visibleElements: elements,
      refreshElements: async () => elements(),
      pressElement: async (handle) => { press(handle.slice(2)); return true },
      readPageNames: async () => elements().map((one) => ({ label: one.label, role: one.role, several: true })),
      readPageText: async () => (options.form ? '수리 신청\n제품 | 증상 | 연도 | 시간\n이름 | 주소 | 연락처\n[접수하기]' : ['감상문 제출 현황', '마감 1월 8일 금요일 23:59', ...people.map((one) => `${one.name} | ${one.says} | ${labelOf(one.name)}`)].join('\n')),
      rowTexts: async (handles) => handles.map((handle) => { const one = people.find((person) => person.name === handle.slice(2)); return one ? [one.name, one.says] : [] }),
      revealNamed: async (label, _, row) => {
        const own = people.find((one) => labelOf(one.name) === label && (row === undefined || `${one.name} · ${one.says}`.includes(row)))
        const at = people.findIndex((one) => one === own)
        return own ? { handle: `h:${own.name}`, role: 'Button', x: 700, y: 100 + at * 50 } : false
      }
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, capturedAt: Date.now(), display }),
      detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', ttsEnabled: false, learnNames: false }),
    emit: (event: EngineEvent) => { if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0) },
    // Waits for the screen are over at once; the limit on a question asked beside the plan is not.
    sleep: async (ms) => { if (ms >= 3000) await new Promise((done) => setTimeout(done, 300)) },
    maxSteps: 6
  })
  await orchestrator.sendText(options.said ?? '마감 지나서 낸 애들한테 전부 지각 표시 해줘')
  return { did, prompts, checks, asides, pressed: [...pressed] }
}
const at = (name: string, label = '지각', people = CLASS): Action => ({ type: 'click', x: 0, y: 0, label, byName: true, row: `${name} · ${people.find((one) => one.name === name)!.says}` })
const done: Action = { type: 'done', summary: '표시했습니다' }

describe('every item of a list judged beside the plan', () => {
  it('lets through what agrees, and asks no more', async () => {
    const { did, prompts, checks } = await run([[at('국하람'), at('마예준'), done]])
    expect(did).toEqual(['국하람', '마예준'])
    expect(checks[0]).toContain('도지완 | 1월 8일 16:02 제출')
    expect(prompts.join('\n')).not.toMatch(/hecked item by item/)
  })

  it('holds a press on an item that does not fit, and says why', async () => {
    const { did, prompts } = await run([[at('국하람'), at('도지완'), at('마예준'), done], [at('마예준'), done]])
    expect(did).toEqual(['국하람', '마예준'])
    expect(prompts[1]).toContain('Nothing was pressed for "도지완"')
  })

  it('does not take the word done while one that fits is left', async () => {
    const { did, prompts } = await run([[at('국하람'), done], [at('마예준'), done]])
    expect(prompts[1]).toContain('these fit and were not picked: "마예준"')
    expect(did).toEqual(['국하람', '마예준'])
  })

  it('is not told the same twice when it stands by its done, and is when it picked something else', async () => {
    const stands = await run([[at('국하람'), done], [done], [at('마예준'), done]])
    expect(stands.did).toEqual(['국하람'])
    expect(stands.prompts).toHaveLength(2)
    expect(stands.prompts[1]).toContain('If the check is wrong, reply with done alone')
    const other = await run([[at('국하람'), done], [{ type: 'scroll', direction: 'down', amount: 3 }], [at('마예준'), done]])
    expect(other.did).toEqual(['국하람', '마예준'])
  })

  it('gives way when the brain has looked again, for the others with that reason too', async () => {
    const people: Person[] = [{ name: '鈴木 健太', says: '未回答 1/5 送信', fits: 'no', why: '1/5 送信' }, { name: '小林 恵', says: '未回答 1/5 送信済', fits: 'no', why: '1/5 送信' }, { name: '渡辺 大輔', says: '未回答', fits: 'yes' }]
    const press = (name: string): Action => at(name, '送る', people)
    const { did } = await run([[press('鈴木 健太')], [press('鈴木 健太'), press('小林 恵'), press('渡辺 大輔'), done]], { people, button: ['送る', '取り消す'], said: 'まだ返事をくれていない人全員にリマインドを送って' })
    expect(did.slice(0, 3)).toEqual(['鈴木 健太', '小林 恵', '渡辺 大輔'])
  })

  it('has the one item looked at alone when they do not agree, and goes by that', async () => {
    const insists: Action[][] = [[at('국하람'), at('도지완'), done], [at('도지완'), at('마예준'), done], [at('마예준'), done], [done]]
    const no = await run(insists, { settles: 'no' })
    expect(no.did).toEqual(['국하람', '마예준'])
    expect(no.asides).toHaveLength(1)
    expect(no.asides[0]).toContain('Item: "도지완"')
    expect(no.prompts.join('\n')).toContain('looked at once more by itself, and it does not fit: 마감 전에 냄')
    const yes = await run(insists, { settles: 'yes' })
    expect(yes.did).toEqual(['국하람', '도지완', '마예준'])
    // The check misread that one, and is not held against the done either.
    expect(yes.prompts.join('\n')).not.toContain('were picked and do not fit')
  })

  it('counts what was pressed before, though the button is called otherwise by now', async () => {
    const { did, prompts } = await run([[at('국하람')], [at('국하람'), at('마예준'), done]])
    expect(did).toEqual(['국하람', '마예준'])
    expect(prompts.join('\n')).not.toContain('No single "지각"')
  })

  it('leaves a list alone that was copied, not pressed', async () => {
    const { prompts } = await run([[{ type: 'type', text: '국하람\n마예준' }, done]], { said: '마감 지나서 낸 애들만 표에 정리해줘' })
    expect(prompts.join('\n')).not.toMatch(/hecked item by item/)
  })

  it('takes an answer whose list was said, and holds one that leaves somebody out', async () => {
    const said = '마감 지나서 낸 애들 전부 말해줘'
    const all: Action = { type: 'done', summary: '늦게 낸 사람을 모두 알려드렸습니다' }
    const whole = await run([{ say: '늦게 낸 사람은 국하람, 마예준입니다', actions: [all] }], { said })
    expect(whole.checks).toHaveLength(1)
    expect(whole.prompts).toHaveLength(1)
    const part = await run([{ say: '늦게 낸 사람은 국하람입니다', actions: [all] }, [{ type: 'done', summary: '국하람, 마예준입니다' }]], { said })
    expect(part.prompts[1]).toContain('these fit and were not picked: "마예준"')
    expect(part.did).toEqual([])
  })

  it('is not asked about a form, of a CLI, or for a request that names its item', async () => {
    expect((await run([[done]], { form: true })).checks).toEqual([])
    expect((await run([[at('국하람'), done]], { kind: 'cli' })).checks).toEqual([])
    expect((await run([[at('국하람'), done]], { said: '국하람 지각 표시 해줘' })).checks).toEqual([])
  })
})
