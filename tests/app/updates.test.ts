import { describe, expect, it, vi } from 'vitest'
import type { UpdateState } from '../../src/shared/bridge'
import { canReplaceItself } from '../../src/main/app/update-engine'
import { checkForUpdate, isNewer, Updates, type UpdateEngine } from '../../src/main/app/updates'

const reply = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch

describe('checking for updates (Opensky UPD-1…6)', () => {
  it('compares versions by number, not by text', () => {
    expect(isNewer('v0.10.0', '0.9.1')).toBe(true)
    expect(isNewer('v0.3.0', '0.3.0')).toBe(false)
    expect(isNewer('v0.2.9', '0.3.0')).toBe(false)
    expect(isNewer('v1.0', '0.9.9')).toBe(true)
  })

  it('links a newer release instead of installing it', async () => {
    const url = 'https://github.com/Conradmaker/freedive/releases/tag/v0.4.0'
    expect(await checkForUpdate('0.3.0', reply({ tag_name: 'v0.4.0', html_url: url }))).toEqual({
      status: 'available',
      version: '0.4.0',
      url
    })
    expect(await checkForUpdate('0.4.0', reply({ tag_name: 'v0.4.0', html_url: url }))).toEqual({ status: 'current' })
  })

  it('says it could not check, without an error code, when GitHub is out of reach or odd', async () => {
    const offline = (async () => {
      throw new Error('ENOTFOUND')
    }) as unknown as typeof fetch
    expect(await checkForUpdate('0.3.0', offline)).toEqual({ status: 'failed' })
    expect(await checkForUpdate('0.3.0', reply({}, false))).toEqual({ status: 'failed' })
    // A link that isn't a GitHub page is never shown.
    expect(await checkForUpdate('0.3.0', reply({ tag_name: 'v9.0.0', html_url: 'https://evil.example/x' }))).toEqual({
      status: 'failed'
    })
  })
})

describe('installing an update', () => {
  const url = 'https://github.com/Conradmaker/freedive/releases/tag/v0.4.0'
  const release = reply({ tag_name: 'v0.4.0', html_url: url })

  function updates(engine?: Partial<UpdateEngine>) {
    const seen: UpdateState[] = []
    const whole: UpdateEngine = { offers: async () => true, download: async () => undefined, restart: vi.fn(), ...engine }
    const made = new Updates({ version: '0.3.0', engine: async () => (engine ? whole : undefined), changed: (state) => seen.push(state), fetchImpl: release })
    return { made, seen, engine: whole }
  }

  it('fetches only when told to, tells how far it is, and installs with a restart only once it is there', async () => {
    let finish!: () => void
    let tell!: (percent: number) => void
    const { made, seen, engine } = updates({
      download: (onPercent) => {
        tell = onPercent
        return new Promise((done) => (finish = done))
      }
    })
    expect(await made.check()).toEqual({ status: 'available', version: '0.4.0', url, installable: true })
    await made.restart()
    expect(engine.restart).not.toHaveBeenCalled()

    expect(await made.download()).toEqual({ status: 'downloading', version: '0.4.0', url, percent: 0 })
    tell(41.2)
    tell(41.9)
    // A check in the middle does not start over.
    expect(await made.check()).toEqual({ status: 'downloading', version: '0.4.0', url, percent: 41 })
    finish()
    await vi.waitFor(async () => expect((await made.state()).update).toEqual({ status: 'ready', version: '0.4.0', url }))
    expect(seen.map((state) => state.update?.status)).toEqual(['available', 'downloading', 'downloading', 'ready'])
    await made.restart()
    expect(engine.restart).toHaveBeenCalledOnce()
  })

  it('links to the release where it cannot install: no engine, no files for this system, or a download that broke', async () => {
    const link = { status: 'available', version: '0.4.0', url }
    const source = updates()
    expect(await source.made.check()).toEqual(link)
    expect(await source.made.download()).toEqual(link)
    expect((await source.made.state()).canInstall).toBe(false)

    expect(await updates({ offers: async () => false }).made.check()).toEqual(link)
    expect(await updates({ offers: () => Promise.reject(new Error('no latest.yml')) }).made.check()).toEqual(link)

    const broken = updates({ download: () => Promise.reject(new Error('sha512 mismatch')) })
    await broken.made.check()
    await broken.made.download()
    await vi.waitFor(async () => expect((await broken.made.state()).update).toEqual(link))
  })

  it('knows which copies can replace themselves', async () => {
    const copy = { packaged: true, platform: 'darwin' as NodeJS.Platform, exe: '/Applications/Freedive.app/Contents/MacOS/Freedive', env: {} }
    const signed = vi.fn(async () => true)
    expect(await canReplaceItself(copy, signed)).toBe(true)
    expect(signed).toHaveBeenCalledWith('/Applications/Freedive.app')
    expect(await canReplaceItself(copy, async () => false)).toBe(false)
    expect(await canReplaceItself({ ...copy, packaged: false }, signed)).toBe(false)
    expect(await canReplaceItself({ ...copy, platform: 'win32' }, signed, () => true)).toBe(true)
    expect(await canReplaceItself({ ...copy, platform: 'win32' }, signed, () => false)).toBe(false)
    expect(await canReplaceItself({ ...copy, platform: 'linux', env: { APPIMAGE: '/home/me/Freedive.AppImage' } }, signed)).toBe(true)
    expect(await canReplaceItself({ ...copy, platform: 'linux' }, signed)).toBe(false)
  })
})
