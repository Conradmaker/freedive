import { describe, expect, it } from 'vitest'
import { checkForUpdate, isNewer } from '../../src/main/app/updates'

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
