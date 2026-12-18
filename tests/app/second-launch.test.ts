import { describe, expect, it } from 'vitest'
import { secondLaunchAction } from '../../src/main/app/second-launch'

describe('another launch of Freedive (Opensky linux.md)', () => {
  it('stops with --stop, acts as the hotkey with --listen, and otherwise opens the window', () => {
    expect(secondLaunchAction(['/usr/bin/freedive', '--stop'])).toBe('stop')
    expect(secondLaunchAction(['/usr/bin/freedive', '--listen'])).toBe('listen')
    expect(secondLaunchAction(['/usr/bin/freedive'])).toBe('open')
    expect(secondLaunchAction(undefined)).toBe('open')
  })
})
