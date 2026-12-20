import { describe, expect, it } from 'vitest'
import { WindowsDriver } from '../../src/main/platform/windows'

// Main 1920 px at 150% (1280 DIP wide), a 100% monitor to its right. Electron
// puts the right one at DIP x 1280, but physically it starts at 1920: only
// Electron knows that mapping (Localdive #117: scaling and origins).
const right = { bounds: { x: 1280, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }
const dipToScreen = (p: { x: number; y: number }) => ({ x: 1920 + (p.x - 1280), y: p.y })

type Probe = { screenPoint(x: number, y: number, d: typeof right): { x: number; y: number } }

describe('Windows clicks on monitors with different scaling', () => {
  it('converts through Electron, so the click lands on the right monitor', () => {
    const driver = new WindowsDriver(dipToScreen) as unknown as Probe
    expect(driver.screenPoint(500, 500, right)).toEqual({ x: 2880, y: 540 })
  })

  it('the old calculation was 640 px off here', () => {
    const driver = new WindowsDriver() as unknown as Probe
    expect(driver.screenPoint(500, 500, right)).toEqual({ x: 2240, y: 540 })
  })
})

type GlideProbe = {
  moveTo(p: { x: number; y: number }): void
  pointerPosition(): { x: number; y: number } | null
  glideTo(p: { x: number; y: number }, ctx: { glideMs?: number; signal: AbortSignal }): Promise<boolean>
}

describe('Windows pointer glide (Skydive "Mouse speed")', () => {
  it('glides to the click target, and clicks nothing when Stop comes mid-glide', async () => {
    const driver = new WindowsDriver() as unknown as GlideProbe
    const moves: Array<{ x: number; y: number }> = []
    driver.moveTo = (p) => moves.push(p)
    driver.pointerPosition = () => ({ x: 0, y: 0 })

    expect(await driver.glideTo({ x: 100, y: 50 }, { glideMs: 120, signal: new AbortController().signal })).toBe(true)
    expect(moves).toHaveLength(15)
    // Slow out of the start, fast mid-way, ending exactly on the target.
    expect(moves[0]!.x).toBeLessThan(2)
    expect(moves[7]!.x).toBeGreaterThan(40)
    expect(moves.at(-1)).toMatchObject({ x: 100, y: 50 })

    moves.length = 0
    const stop = new AbortController()
    setTimeout(() => stop.abort(), 30)
    expect(await driver.glideTo({ x: 100, y: 50 }, { glideMs: 120, signal: stop.signal })).toBe(false)
    expect(moves.length).toBeLessThan(15)
  })
})
