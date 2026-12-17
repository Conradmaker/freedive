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
