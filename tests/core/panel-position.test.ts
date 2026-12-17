import { describe, expect, it } from 'vitest'
import { draggedOffset, panelOffset, panelPosition } from '../../src/main/app/panel-position'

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
})
