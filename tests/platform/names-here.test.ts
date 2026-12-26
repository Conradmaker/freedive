import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { AppInventory } from '../../src/main/platform/apps'
import { MacOsDriver } from '../../src/main/platform/macos'
import type { MacOsAxClient } from '../../src/main/platform/macos-ax'

// TASK-97: on a Korean Mac the app in front is "메모" and its file is "Notes.app". Whoever knew only one of the names waited 2 to 6 s
// for an app that was in front already, and did not know "연락처 열어 줘" at all.
const root = mkdtempSync(join(tmpdir(), 'freedive-names-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const NAMES: Record<string, string> = { Contacts: '연락처', Notes: '메모' }

function setup() {
  const apps = ['Contacts', 'Notes', ...Array.from({ length: 30 }, (_, at) => `App ${at}`)]
  for (const name of apps) mkdirSync(join(root, `${name}.app`), { recursive: true })
  const appNames = vi.fn(async (paths: readonly string[]) => paths.map((path) => NAMES[path.slice(root.length + 1, -4)] ?? ''))
  let front: Record<string, unknown> = { name: '메모', pid: 41, file: 'Notes', title: '장보기' }
  const ax = { available: true, active: async () => ({ app: front, secure: false, focused: null }), close: () => undefined } as unknown as MacOsAxClient
  const driver = new MacOsDriver(ax, { menuClient: { available: true, appNames, close: () => undefined } as unknown as MacOsAxClient })
  ;(driver as unknown as { appInventory: AppInventory }).appInventory = new AppInventory({ list: { platform: 'darwin', roots: [root] } })
  return { driver, appNames, comes: (next: Record<string, unknown>) => void (front = next) }
}

describe('the names of apps in the language of the Mac', () => {
  it('tells what the app in front is called on disk, too', async () => {
    const { driver, comes } = setup()
    expect(await driver.refreshActiveApp()).toEqual({ name: '메모', title: '장보기', file: 'Notes' })
    comes({ name: 'Slack', pid: 42 })
    expect(await driver.refreshActiveApp()).toEqual({ name: 'Slack' })
    // While it is developed Freedive runs in "Electron.app".
    comes({ name: 'Electron', pid: process.pid, file: 'Electron Dev' })
    expect(await driver.refreshActiveApp()).toEqual({ name: 'Freedive' })
  })

  it('looks them up once, a few at a time, before anybody asks', async () => {
    const { driver, appNames } = setup()
    driver.activeApp()
    await vi.waitFor(() => expect(appNames).toHaveBeenCalledTimes(2))
    expect(appNames.mock.calls.map(([paths]) => paths.length)).toEqual([20, 12])
    await vi.waitFor(() => expect(driver.appCalled('연락처')).toBe('Contacts'))
    expect([driver.appCalled('메모'), driver.appCalled('notes'), driver.appCalled('사운드')]).toEqual(['Notes', 'Notes', undefined])
    await new Promise((done) => setTimeout(done, 20))
    expect(appNames).toHaveBeenCalledTimes(2)
  })
})
