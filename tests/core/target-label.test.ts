import { describe, expect, it } from 'vitest'
import { withTargetLabel } from '../../src/main/core/orchestrator'
import { assessAction } from '../../src/main/core/risk'

const elements = [
  { label: 'Send', x: 900, y: 950 },
  { label: 'Inbox', x: 100, y: 200 }
]

describe('clicks are checked by the control under them (Freefall gate.py)', () => {
  it('names an unlabelled click after the nearest control, so Send asks', () => {
    const action = withTargetLabel({ type: 'click', x: 905, y: 960 }, elements)
    expect(action).toEqual({ type: 'click', x: 905, y: 960, label: 'Send' })
    expect(assessAction(action).risk).toBe('risky')
  })

  it('keeps the model’s label beside the real one, so its name can add a question but not remove one (Opensky ASK-8)', () => {
    // A page told the model the Pay button is "OK": the control's own name still asks.
    const pay = withTargetLabel({ type: 'click', x: 905, y: 960, label: 'OK' }, [{ label: 'Pay', x: 900, y: 950 }])
    expect(pay).toMatchObject({ label: 'Pay (OK)' })
    expect(assessAction(pay)).toMatchObject({ risk: 'destructive', pinned: true })
    // The model saw a Delete the accessibility name misses: that still asks too.
    const vague = withTargetLabel({ type: 'click', x: 102, y: 201, label: 'Delete' }, elements)
    expect(vague).toMatchObject({ label: 'Inbox (Delete)' })
    expect(assessAction(vague).risk).toBe('destructive')
    // The same name once; a model label with nothing near keeps its own name; far controls are ignored.
    expect(withTargetLabel({ type: 'click', x: 905, y: 960, label: 'send' }, elements)).toMatchObject({ label: 'Send' })
    expect(withTargetLabel({ type: 'click', x: 500, y: 500, label: 'Reply all' }, elements)).toMatchObject({ label: 'Reply all' })
    expect(withTargetLabel({ type: 'click', x: 500, y: 500 }, elements)).not.toHaveProperty('label')
  })

  it('a double-click on Delete is as destructive as a click', () => {
    expect(assessAction({ type: 'double-click', x: 1, y: 1, label: 'Delete' }).risk).toBe('destructive')
  })

  it('a click that quits or closes a window asks like ⌘Q, but a dialog’s plain Close does not (localdive #148)', () => {
    const closeButton = withTargetLabel({ type: 'click', x: 12, y: 8 }, [{ label: 'close button', x: 10, y: 10 }])
    expect(assessAction(closeButton)).toMatchObject({ risk: 'destructive', pinned: true, reasonKey: 'hud.reasonQuitClose' })
    for (const label of ['Quit Pages', 'Close Window', 'Close all tabs', '앱 종료', '탭 닫기', 'ウィンドウを閉じる', '关闭窗口', 'टैब बंद करें']) {
      expect(assessAction({ type: 'click', x: 1, y: 1, label }).risk, label).toBe('destructive')
    }
    for (const label of ['Close', '닫기', 'Closed tickets', 'Exit full screen']) {
      expect(assessAction({ type: 'click', x: 1, y: 1, label }).risk, label).toBe('safe')
    }
  })
})
