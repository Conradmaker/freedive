import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installer } from '../src/lib/release.ts'

const REPO = 'https://github.com/Conradmaker/freedive'
const MAC = `version: 0.10.0
files:
  - url: Freedive-0.10.0-mac-arm64.zip
    sha512: aaaa==
    size: 1
  - url: Freedive-0.10.0-mac-arm64.dmg
    sha512: bbbb==
    size: 2
path: Freedive-0.10.0-mac-arm64.zip
releaseDate: '2026-12-27T05:08:08.507Z'
`
const one = (name: string): string => `version: 0.10.0\nfiles:\n  - url: ${name}\n    size: 1\npath: ${name}\n`

test('each system gets its installer from the latest release', async () => {
  const asked: string[] = []
  const ask = (text: string) => async (url: string | URL | Request) => {
    asked.push(String(url))
    return new Response(text)
  }
  // On a Mac the updates come from the zip; people get the dmg.
  assert.equal(await installer('mac', ask(MAC)), `${REPO}/releases/download/v0.10.0/Freedive-0.10.0-mac-arm64.dmg`)
  assert.equal(await installer('windows', ask(one('Freedive-0.10.0-win-x64.exe'))), `${REPO}/releases/download/v0.10.0/Freedive-0.10.0-win-x64.exe`)
  assert.equal(await installer('linux', ask(one('Freedive-0.10.0-linux-x86_64.AppImage'))), `${REPO}/releases/download/v0.10.0/Freedive-0.10.0-linux-x86_64.AppImage`)
  assert.deepEqual(asked, ['latest-mac.yml', 'latest.yml', 'latest-linux.yml'].map((name) => `${REPO}/releases/latest/download/${name}`))
})

test('when GitHub does not tell, the release’s page has them all', async () => {
  for (const ask of [
    async () => new Response('Not Found', { status: 404 }),
    async () => new Response(one('Freedive-0.10.0-mac-arm64.zip')),
    async () => new Response('<html>'),
    async () => Promise.reject(new Error('timeout'))
  ])
    assert.equal(await installer('mac', ask), `${REPO}/releases/latest`)
})
