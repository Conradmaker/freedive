import { describe, expect, it } from 'vitest'
import { asidePosition, draggedOffset, panelOffset, panelPosition, seenOnScreen, seenParts } from '../../src/main/app/panel-position'

const area = { x: 0, y: 25, width: 1440, height: 875 }
const size = { width: 480, height: 76 }

describe('panel position', () => {
  it('opens top-center until the user drags it', () => {
    expect(panelPosition(area, size)).toEqual({ x: 480, y: 37 })
  })

  it('reopens where it was dragged, kept inside the work area', () => {
    const offset = panelOffset(area, { x: 900, y: 600 })
    expect(panelPosition(area, size, offset)).toEqual({ x: 900, y: 600 })
    // A smaller display clamps the remembered spot instead of losing the panel.
    expect(panelPosition({ x: 0, y: 25, width: 1024, height: 600 }, size, offset)).toEqual({ x: 544, y: 549 })
  })

  it('ignores moves to where Freedive placed the panel and keeps real drags', () => {
    const area = { x: 0, y: 25, width: 1440, height: 875 }
    expect(draggedOffset(area, { x: 480, y: 37 }, { x: 480, y: 37 })).toBeUndefined()
    expect(draggedOffset(area, { x: 100, y: 300 }, { x: 480, y: 37 })).toEqual({ dx: 100, dy: 275 })
    expect(draggedOffset(area, { x: 100, y: 300 }, undefined)).toEqual({ dx: 100, dy: 275 })
  })

  it('steps aside to the top corner on the far side of the target', () => {
    expect(asidePosition(area, size, { x: 800 })).toEqual({ x: 12, y: 37 })
    expect(asidePosition(area, size, { x: 600 })).toEqual({ x: 948, y: 37 })
  })

  it('knows which parts of its window show something: clicks elsewhere go through', () => {
    const window = { x: 428, y: 37, width: 584, height: 300 }
    const parts = seenParts([{ x: 258, y: 8, width: 68, height: 59 }, { x: 180, y: 67, width: 224, height: 40 }])
    expect(seenOnScreen(window, parts)).toEqual([
      { x: 686, y: 45, width: 68, height: 59 },
      { x: 608, y: 104, width: 224, height: 40 }
    ])
    // Until the page has told, or when it tells nonsense, the whole window counts as Freedive's own.
    for (const junk of [undefined, 'x', [{}], [{ x: 0, y: 0, width: -5, height: 2 }], [{ x: 0, y: Number.NaN, width: 5, height: 2 }], Array(20).fill({ x: 1, y: 1, width: 1, height: 1 })]) {
      expect(seenOnScreen(window, seenParts(junk))).toEqual([window])
    }
  })
})
