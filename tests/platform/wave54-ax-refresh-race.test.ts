import { describe, expect, it, vi } from 'vitest'
import type { AxQueryResult, MacOsAxClient } from '../../src/main/platform/macos-ax'
import { MacOsDriver } from '../../src/main/platform/macos'

const bounds = { x: 0, y: 0, width: 1000, height: 800 }
const list = (label: string): AxQueryResult => ({ app: null, secure: false, elements: [{ role: 'Button', label, x: 100, y: 100 }] })

describe('TASK-54: a control list read before a click is never served as the list after it', () => {
  it('asks again when the read in flight began before the screen changed, and keeps the old list out of the cache', async () => {
    let releaseFirst: (value: AxQueryResult) => void = () => undefined
    const replies: Array<Promise<AxQueryResult>> = [
      new Promise((resolve) => {
        releaseFirst = resolve
      }),
      Promise.resolve(list('After'))
    ]
    const query = vi.fn(async () => replies.shift() ?? list('After'))
    const client = { available: true, query, close: () => undefined } as unknown as MacOsAxClient
    const driver = new MacOsDriver(client)
    vi.spyOn(driver, 'isSecureFieldFocused').mockReturnValue(false)

    const before = driver.refreshElements(bounds)
    // A click lands while that read is still running.
    driver.invalidateElements()
    const after = driver.refreshElements(bounds)
    releaseFirst(list('Before'))

    expect((await before)?.[0]?.label).toBe('Before')
    expect((await after)?.[0]?.label).toBe('After')
    expect(query).toHaveBeenCalledTimes(2)
    expect(driver.visibleElements(bounds)?.[0]?.label).toBe('After')
  })

  it('shares the read in flight when nothing changed since it began', async () => {
    const query = vi.fn(async () => list('Same'))
    const client = { available: true, query, close: () => undefined } as unknown as MacOsAxClient
    const driver = new MacOsDriver(client)
    vi.spyOn(driver, 'isSecureFieldFocused').mockReturnValue(false)
    const [a, b] = await Promise.all([driver.refreshElements(bounds), driver.refreshElements(bounds)])
    expect(a?.[0]?.label).toBe('Same')
    expect(b?.[0]?.label).toBe('Same')
    expect(query).toHaveBeenCalledTimes(1)
  })
})
