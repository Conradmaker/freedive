import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appToInstall, caskTokens, installsOnTheWay } from '../../src/main/core/installing'
import { assessAction } from '../../src/main/core/risk'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { evaluateAction } from '../../src/main/core/safety-policy'
import { createInstaller, defaultInstallDeps, installableFrom, type InstallDeps } from '../../src/main/platform/install-app'

describe('a request to install an app (TASK-85)', () => {
  it('names one app and nothing else', () => {
    for (const [said, app] of [['피그마 깔아줘', '피그마'], ['슬랙 앱 좀 설치해줘', '슬랙'], ['맥에 노션 설치해 주세요', '노션'], ['Install Figma', 'Figma'], ['can you install VS Code on my mac?', 'VS Code'], ['Figmaをインストールして', 'Figma'], ['帮我安装一下微信', '微信'], ['फिग्मा इंस्टॉल करो', 'फिग्मा']] as const) expect(appToInstall(said), said).toBe(app)
    for (const said of ['업데이트 설치해줘', '이거 깔아줘', '피그마 깔고 새 파일 만들어줘', 'install it', 'install the update', 'npm install 해줘', '피그마 열어줘', '플러그인 설치해줘']) expect(appToInstall(said), said).toBeUndefined()
    expect(installsOnTheWay('피그마 깔고 새 파일 하나 만들어줘')).toBe(true)
  })

  it('knows the name the list uses', () => {
    expect(caskTokens('피그마')).toEqual(['figma'])
    expect(caskTokens('Google Chrome')[0]).toBe('google-chrome')
    expect(caskTokens('VS Code')[0]).toBe('visual-studio-code')
    expect(caskTokens('Some New App')).toEqual(['some-new-app'])
    expect(caskTokens('../../etc')).not.toContain('../../etc')
    expect(caskTokens('카카오톡')).toEqual([])
  })

  it('always asks, full access or not, and takes no address from a reply', () => {
    const action = { type: 'install-app' as const, app: 'Figma', from: 'desktop.figma.com' }
    expect(assessAction(action)).toMatchObject({ risk: 'destructive', pinned: true, reasonKey: 'hud.reasonInstall' })
    const ctx = { approvalMode: 'full-access', executionMode: 'drive', approved: new Set(['install-app:figma:desktop.figma.com']), sessionApps: new Set(['figma']), sessionDomains: new Set<string>(), secureFieldFocused: false, sensitiveTitle: false, promptInjectionGuard: true } as unknown as Parameters<typeof evaluateAction>[1]
    expect(evaluateAction(action, ctx)).toMatchObject({ effect: 'ask', pinned: true, scopes: ['once'] })
    expect(validateActionPlan({ actions: [{ type: 'install-app', app: 'Figma', from: 'evil.example' }] }).actions).toEqual([{ type: 'install-app', app: 'Figma' }])
  })

  it('reads an entry of the list for this Mac', () => {
    const cask = {
      name: ['Figma'], url: 'https://desktop.figma.com/mac-arm/F.zip', sha256: 'a'.repeat(64), depends_on: { macos: { '>=': ['13'] } }, artifacts: [{ uninstall: [{}] }, { app: ['Figma.app'] }],
      variations: { tahoe: { url: 'https://desktop.figma.com/mac/F.zip', sha256: 'b'.repeat(64) }, x86_64_linux: { url: 'https://desktop.figma.com/linux' } }
    }
    expect(installableFrom(cask, { arch: 'arm64', system: 26 })).toEqual({ name: 'Figma', appFile: 'Figma.app', url: 'https://desktop.figma.com/mac-arm/F.zip', from: 'desktop.figma.com', sha256: 'a'.repeat(64) })
    expect(installableFrom(cask, { arch: 'x64', system: 26 })?.sha256).toBe('b'.repeat(64))
    expect(installableFrom(cask, { arch: 'arm64', system: 12 })).toBeNull()
    expect(installableFrom({ ...cask, url: 'http://desktop.figma.com/F.zip' }, { arch: 'arm64', system: 26 })).toBeNull()
    expect(installableFrom({ ...cask, artifacts: [{ app: ['../Figma.app'] }] }, { arch: 'arm64', system: 26 })).toBeNull()
    expect(installableFrom({ ...cask, artifacts: [{ binary: ['figma'] }] }, { arch: 'arm64', system: 26 })).toBeNull()
    expect(installableFrom({ ...cask, sha256: 'no_check', artifacts: [{ pkg: ['Zoom.pkg'] }] }, { arch: 'arm64', system: 26 })).toEqual({ name: 'Figma', url: cask.url, from: 'desktop.figma.com' })
  })
})

// A real disk image and a real zip of a tiny app made here, served from this computer into a temporary folder.
describe.runIf(process.platform === 'darwin')('installing (TASK-85)', () => {
  let work = ''
  let server: Server
  let base = ''
  const files: Record<string, Buffer> = {}
  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'freedive-install-test-'))
    const app = join(work, 'src', 'Tiny.app', 'Contents')
    mkdirSync(join(app, 'MacOS'), { recursive: true })
    writeFileSync(join(app, 'Info.plist'), '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>tiny</string><key>CFBundleIdentifier</key><string>app.freedive.tiny</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>')
    writeFileSync(join(app, 'MacOS', 'tiny'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', join(work, 'src', 'Tiny.app')], { stdio: 'ignore' })
    execFileSync('/usr/bin/hdiutil', ['create', '-quiet', '-volname', 'Tiny', '-srcfolder', join(work, 'src'), '-format', 'UDZO', join(work, 'tiny.dmg')])
    execFileSync('/usr/bin/ditto', ['-c', '-k', join(work, 'src'), join(work, 'tiny.zip')])
    for (const name of ['tiny.dmg', 'tiny.zip']) files[`/${name}`] = readFileSync(join(work, name))
    server = createServer((request, response) => {
      const file = files[request.url ?? '']
      response.writeHead(file ? 200 : 404, file ? { 'content-length': file.length } : {}).end(file)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  }, 60_000)
  afterAll(() => {
    server?.close()
    if (work) rmSync(work, { recursive: true, force: true })
  })

  /** macOS accepts only registered developers, which this app has none of: that one answer is given here. */
  const deps = (folder: string, accepted = true): InstallDeps => {
    const real = defaultInstallDeps()
    mkdirSync(folder, { recursive: true })
    return { ...real, allowHttp: true, applications: [folder], run: (command, args, signal) => (command.endsWith('spctl') && accepted ? Promise.resolve({ ok: true, out: '' }) : real.run(command, args, signal)) }
  }
  const tiny = (name: string, sha256?: string) => ({ name: 'Tiny', appFile: 'Tiny.app', url: `${base}/${name}`, from: '127.0.0.1', ...(sha256 ? { sha256 } : {}) })
  const signal = new AbortController().signal

  it.each(['tiny.dmg', 'tiny.zip'])('copies the app out of %s and marks it as downloaded', async (name) => {
    const folder = join(work, `apps-${name}`)
    const shares: number[] = []
    const result = await createInstaller(deps(folder)).install(tiny(name, createHash('sha256').update(files[`/${name}`]!).digest('hex')), { signal, onProgress: (share) => shares.push(share) })
    expect(result).toEqual({ ok: true, name: 'Tiny', path: join(folder, 'Tiny.app') })
    expect(readdirSync(folder)).toEqual(['Tiny.app'])
    expect(shares.at(-1)).toBe(1)
    expect(execFileSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', join(folder, 'Tiny.app')]).toString()).toContain('Freedive')
    // A second time nothing is replaced.
    expect(await createInstaller(deps(folder)).install(tiny(name), { signal })).toMatchObject({ ok: false, detail: 'Tiny.app is there already' })
  }, 60_000)

  it('leaves nothing behind when the file, the signature or the developer is wrong, or it is stopped', async () => {
    const folder = join(work, 'apps-none')
    expect(await createInstaller(deps(folder)).install(tiny('tiny.zip', '0'.repeat(64)), { signal })).toMatchObject({ ok: false, detail: 'the file is not the one that was expected' })
    expect(await createInstaller(deps(folder, false)).install(tiny('tiny.zip'), { signal })).toMatchObject({ ok: false, detail: 'macOS does not accept its developer' })
    expect(await createInstaller(deps(folder)).install({ ...tiny('tiny.zip'), appFile: 'Other.app' }, { signal })).toMatchObject({ ok: false, detail: 'Other.app is not in the download' })
    expect(await createInstaller(deps(folder)).install(tiny('missing.zip'), { signal })).toMatchObject({ ok: false, detail: 'the download answered 404' })
    expect(await createInstaller(deps(folder)).install(tiny('tiny.zip'), { signal: AbortSignal.abort() })).toMatchObject({ ok: false, detail: 'stopped' })
    expect(readdirSync(folder)).toEqual([])
    expect(existsSync('/Volumes/Tiny')).toBe(false)
  }, 60_000)
})
