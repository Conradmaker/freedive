import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installers } from '../src/lib/release.ts'

const asset = (name: string): { name: string; browser_download_url: string } => ({ name, browser_download_url: `https://example.test/${name}` })

test('no assets, no download buttons', () => {
  assert.deepEqual(installers([]), {})
  assert.deepEqual(installers([asset('latest.yml'), asset('Freedive-0.4.0-arm64-mac.zip'), asset('Freedive Setup 0.4.0.exe.blockmap')]), {})
})

test('each system gets its own file, Apple silicon first', () => {
  const files = installers(['Freedive-0.4.0-x64.dmg', 'Freedive-0.4.0-arm64.dmg', 'Freedive-Setup-0.4.0.exe', 'Freedive-0.4.0.AppImage', 'latest-mac.yml'].map(asset))
  assert.equal(files.mac, 'https://example.test/Freedive-0.4.0-arm64.dmg')
  assert.equal(files.windows, 'https://example.test/Freedive-Setup-0.4.0.exe')
  assert.equal(files.linux, 'https://example.test/Freedive-0.4.0.AppImage')
})
