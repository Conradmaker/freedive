import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  APP_CACHE_TTL_MS,
  AppInventory,
  isLikelyUrlOrDomain,
  listInstalledApps,
  parseDesktopEntry,
  parseDesktopExec,
  resolveApp,
  runningIn,
  standardFolder,
  type InstalledApp
} from '../../src/main/platform/apps'

describe('standardFolder', () => {
  it('opens the five standard folders, Videos as Movies on macOS (Opensky commands.md)', () => {
    expect(standardFolder('downloads', 'darwin', '/Users/a')).toBe(join('/Users/a', 'Downloads'))
    expect(standardFolder('my pictures folder', 'win32', '/home/a')).toBe(join('/home/a', 'Pictures'))
    expect(standardFolder('Videos', 'darwin', '/Users/a')).toBe(join('/Users/a', 'Movies'))
    expect(standardFolder('the desktop', 'linux', '/home/a')).toBe(join('/home/a', 'Desktop'))
    expect(standardFolder('Safari', 'darwin', '/Users/a')).toBeUndefined()
    expect(standardFolder('music', 'darwin', '/Users/a')).toBeUndefined()
  })

  it('opens them by their Korean names, and folders that share a name with an app only when "folder" is said (TASK-57)', () => {
    expect(standardFolder('다운로드 폴더', 'darwin', '/Users/a')).toBe(join('/Users/a', 'Downloads'))
    expect(standardFolder('바탕화면', 'darwin', '/Users/a')).toBe(join('/Users/a', 'Desktop'))
    expect(standardFolder('문서 폴더', 'darwin', '/Users/a')).toBe(join('/Users/a', 'Documents'))
    expect(standardFolder('문서', 'darwin', '/Users/a')).toBeUndefined()
    expect(standardFolder('music folder', 'darwin', '/Users/a')).toBe(join('/Users/a', 'Music'))
    expect(standardFolder('applications folder', 'darwin', '/Users/a')).toBe('/Applications')
    expect(standardFolder('applications folder', 'linux', '/home/a')).toBeUndefined()
  })
})

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

const apps: InstalledApp[] = [
  { id: 'chrome', name: 'Google Chrome', path: '/Applications/Google Chrome.app', aliases: [] },
  {
    id: 'chrome-beta',
    name: 'Google Chrome Beta',
    path: '/Applications/Google Chrome Beta.app',
    aliases: []
  },
  { id: 'code', name: 'Visual Studio Code', aliases: ['VS Code'] },
  { id: 'slack', name: 'Slack', aliases: [] },
  { id: 'cafe', name: 'Café', aliases: [] },
  { id: 'kakao', name: '카카오톡', aliases: ['KakaoTalk'] }
]

describe('installed app inventory', () => {
  it('parses .desktop entries and quoted Exec argv without a shell', () => {
    const parsed = parseDesktopEntry(`[Desktop Entry]
Type=Application
Name=카카오톡
GenericName=메신저
Keywords=chat;messenger;
Exec="/opt/Kakao Talk/kakao" --profile %U --title=Hello\\sWorld
NoDisplay=false
Hidden=false`)
    expect(parsed?.name).toBe('카카오톡')
    expect(parsed?.aliases).toEqual(
      expect.arrayContaining(['카카오톡', '메신저', 'chat', 'messenger'])
    )
    expect(parsed?.exec).toEqual([
      '/opt/Kakao Talk/kakao',
      '--profile',
      '--title=Hello World'
    ])
  })

  it('excludes NoDisplay, Hidden, non-Application and nameless entries', () => {
    const base = '[Desktop Entry]\nType=Application\nName=Tool\nExec=tool %F\n'
    expect(parseDesktopEntry(`${base}NoDisplay=true\n`)).toBeNull()
    expect(parseDesktopEntry(`${base}Hidden=true\n`)).toBeNull()
    expect(
      parseDesktopEntry('[Desktop Entry]\nType=Link\nName=Site\nExec=https://example.com\n')
    ).toBeNull()
    expect(parseDesktopEntry('[Desktop Entry]\nType=Application\nExec=tool\n')).toBeNull()
    expect(
      parseDesktopEntry('[Desktop Entry]\nType=Application\nName=Empty\nExec=%U\n')?.exec
    ).toEqual([])
  })

  it('parses Exec escaping, single quotes and percent field codes', () => {
    expect(parseDesktopExec(`/usr/bin/tool --name='A B' "C\\"D" %% %f %u`)).toEqual([
      '/usr/bin/tool',
      '--name=A B',
      'C"D',
      '%'
    ])
  })

  it('scans Linux application roots and honors NoDisplay and limits', () => {
    const root = makeTempDir('freedive-linux-apps-')
    writeFileSync(
      join(root, 'slack.desktop'),
      '[Desktop Entry]\nType=Application\nName=Slack\nExec=/usr/bin/slack %U\n'
    )
    writeFileSync(
      join(root, 'hidden.desktop'),
      '[Desktop Entry]\nType=Application\nName=Hidden\nExec=/usr/bin/hidden\nNoDisplay=true\n'
    )
    writeFileSync(
      join(root, 'link.desktop'),
      '[Desktop Entry]\nType=Link\nName=Link\nExec=https://example.com\n'
    )
    mkdirSync(join(root, 'nested'))
    writeFileSync(
      join(root, 'nested', 'kakao.desktop'),
      '[Desktop Entry]\nType=Application\nName=카카오톡\nExec="/opt/Kakao Talk/kakao" -- %U\n'
    )
    writeFileSync(join(root, 'readme.txt'), 'not an entry')
    const listed = listInstalledApps({
      platform: 'linux',
      roots: [root],
      env: {},
      homeDir: root,
      limit: 50
    })
    expect(listed.map((app) => app.name).sort()).toEqual(['Slack', '카카오톡'])
    expect(listed.find((app) => app.name === 'Slack')?.exec).toEqual(['/usr/bin/slack'])
    expect(listed.find((app) => app.name === '카카오톡')?.exec).toEqual([
      '/opt/Kakao Talk/kakao',
      '--'
    ])
    expect(
      listInstalledApps({ platform: 'linux', roots: [root], env: {}, homeDir: root, limit: 1 })
    ).toHaveLength(1)
  })

  it('scans macOS app bundles two levels deep and skips hidden bundles', () => {
    const root = makeTempDir('freedive-mac-apps-')
    mkdirSync(join(root, 'Safari.app'))
    mkdirSync(join(root, 'Utilities', 'Terminal.app'), { recursive: true })
    mkdirSync(join(root, 'Utilities', 'Deep', 'Nested.app'), { recursive: true })
    mkdirSync(join(root, '.Hidden.app'))
    writeFileSync(join(root, 'readme.txt'), 'not an app')
    const listed = listInstalledApps({ platform: 'darwin', roots: [root], homeDir: root })
    expect(listed.map((app) => app.name)).toEqual(['Safari', 'Terminal'])
    expect(listed.find((app) => app.name === 'Terminal')?.path).toBe(
      join(root, 'Utilities', 'Terminal.app')
    )
  })

  it('scans Windows Start Menu .lnk files recursively', () => {
    const root = makeTempDir('freedive-win-apps-')
    mkdirSync(join(root, 'Vendor'), { recursive: true })
    writeFileSync(join(root, 'Tool.lnk'), '')
    writeFileSync(join(root, 'Vendor', 'App One.lnk'), '')
    writeFileSync(join(root, 'readme.txt'), 'not a shortcut')
    const listed = listInstalledApps({ platform: 'win32', roots: [root], homeDir: root })
    expect(listed.map((app) => app.name)).toEqual(['App One', 'Tool'])
    expect(listed.find((app) => app.name === 'App One')?.path).toBe(
      join(root, 'Vendor', 'App One.lnk')
    )
  })

  it('scores exact, prefix, partial and alias matches and reports ties', () => {
    expect(resolveApp('Slack', apps)).toMatchObject({ ok: true, app: { id: 'slack' } })
    expect(resolveApp('vs code', apps)).toMatchObject({ ok: true, app: { id: 'code' } })
    expect(resolveApp('visual studio code', apps)).toMatchObject({ ok: true, app: { id: 'code' } })
    expect(resolveApp('code', apps)).toMatchObject({ ok: true, app: { id: 'code' } })
    expect(resolveApp('cafe', apps)).toMatchObject({ ok: true, app: { id: 'cafe' } })
    expect(resolveApp('카카오톡', apps)).toMatchObject({ ok: true, app: { id: 'kakao' } })

    const ambiguous = resolveApp('Chrome', apps)
    expect(ambiguous).toEqual({
      ok: false,
      reason: 'ambiguous',
      candidates: ['Google Chrome', 'Google Chrome Beta']
    })
  })

  it('returns close candidates for a not-found query and distinguishes same-name apps', () => {
    expect(resolveApp('Slaak', apps)).toEqual({
      ok: false,
      reason: 'not-found',
      candidates: ['Slack']
    })
    expect(resolveApp('zzzzzz', apps)).toEqual({
      ok: false,
      reason: 'not-found',
      candidates: []
    })
    const duplicates: InstalledApp[] = [
      { id: '/a/Notes.app', name: 'Notes', path: '/a/Notes.app', aliases: [] },
      { id: '/b/Notes.app', name: 'Notes', path: '/b/Notes.app', aliases: [] }
    ]
    expect(resolveApp('Notes', duplicates)).toEqual({
      ok: false,
      reason: 'ambiguous',
      candidates: ['Notes (/a/Notes.app)', 'Notes (/b/Notes.app)']
    })
  })

  it('breaks a same-name tie with the copy that is running, and only when exactly one is', () => {
    const duplicates: InstalledApp[] = [
      { id: '/Applications/Notes.app', name: 'Notes', path: '/Applications/Notes.app', aliases: [] },
      { id: '/Volumes/Old/Notes.app', name: 'Notes', path: '/Volumes/Old/Notes.app', aliases: [] }
    ]
    const one = runningIn(['/sbin/launchd', '/Volumes/Old/Notes.app/Contents/MacOS/Notes'])
    expect(resolveApp('Notes', duplicates, one)).toEqual({ ok: true, app: duplicates[1] })
    // A bundle whose path only starts the same way is not running.
    const prefix = runningIn(['/Applications/Notes.app.bak/Contents/MacOS/Notes'])
    expect(resolveApp('Notes', duplicates, prefix)).toMatchObject({ ok: false, reason: 'ambiguous' })
    const both = runningIn(duplicates.map((app) => `${app.path}/Contents/MacOS/Notes`))
    expect(resolveApp('Notes', duplicates, both)).toMatchObject({ ok: false, reason: 'ambiguous' })
  })

  it('detects URLs and domains so they bypass app lookup', () => {
    for (const value of [
      'https://example.com/docs',
      'http://localhost:3000',
      'example.com/path',
      'www.example.org',
      'mailto:user@example.com'
    ]) {
      expect(isLikelyUrlOrDomain(value)).toBe(true)
    }
    for (const value of ['Safari', 'Safari.app', 'Visual Studio Code', 'Calculator', '']) {
      expect(isLikelyUrlOrDomain(value)).toBe(false)
    }
  })

  it('knows an app by what it is called in the language of this computer as well (TASK-97)', () => {
    const root = makeTempDir('freedive-named-apps-')
    for (const name of ['Contacts', 'Notes', 'VoiceMemos', 'Arc']) mkdirSync(join(root, `${name}.app`))
    let now = 1000
    const inventory = new AppInventory({ list: { platform: 'darwin', roots: [root] }, ttlMs: 1000, now: () => now })
    const at = (name: string): string => join(root, `${name}.app`)
    expect([inventory.called('연락처'), inventory.called('contacts'), inventory.unnamed().length]).toEqual([undefined, 'Contacts', 4])
    inventory.nameHere([[at('Contacts'), '연락처'], [at('Notes'), '메모'], [at('VoiceMemos'), '음성 메모'], [at('Arc'), '']])
    expect(['연락처', '메모', '음성메모', '음성 메모', '연락', '', 'Arc'].map((name) => inventory.called(name))).toEqual(['Contacts', 'Notes', 'VoiceMemos', 'VoiceMemos', undefined, undefined, 'Arc'])
    expect(inventory.resolve('연락처')).toMatchObject({ ok: true, app: { name: 'Contacts', path: at('Contacts') } })
    // What is on a page may be called that too, and is asked for by its label first: an app is "here" by its own name.
    expect([inventory.has('Contacts'), inventory.has('연락처')]).toEqual([true, false])
    // An app that is put there later has no name yet, and the others keep theirs.
    mkdirSync(join(root, 'Books.app'))
    now += 1001
    expect([inventory.unnamed(), inventory.called('연락처')]).toEqual([[at('Books')], 'Contacts'])
  })

  it('caches inventory for the TTL, supports invalidation and fails open when empty', () => {
    const root = makeTempDir('freedive-cache-apps-')
    writeFileSync(
      join(root, 'slack.desktop'),
      '[Desktop Entry]\nType=Application\nName=Slack\nExec=/usr/bin/slack\n'
    )
    let now = 1000
    const inventory = new AppInventory({
      list: { platform: 'linux', roots: [root], env: {}, homeDir: root },
      ttlMs: 1000,
      now: () => now
    })
    expect(inventory.resolve('Slack')).toMatchObject({ ok: true, app: { name: 'Slack' } })

    writeFileSync(
      join(root, 'notes.desktop'),
      '[Desktop Entry]\nType=Application\nName=Notes\nExec=/usr/bin/notes\n'
    )
    expect(inventory.resolve('Notes')).toMatchObject({ ok: false, reason: 'not-found' })
    now += 1001
    expect(inventory.resolve('Notes')).toMatchObject({ ok: true, app: { name: 'Notes' } })

    inventory.invalidate()
    expect(inventory.list().map((app) => app.name).sort()).toEqual(['Notes', 'Slack'])
    // Whether an app is there, by its whole name ("open Claude": the app or the site).
    expect([inventory.has('slack'), inventory.has('Slac'), inventory.has('Claude')]).toEqual([true, false, false])
    expect(APP_CACHE_TTL_MS).toBe(5 * 60_000)

    const empty = new AppInventory({
      list: { platform: 'linux', roots: [makeTempDir('freedive-empty-apps-')], env: {} }
    })
    expect(empty.resolve('Unknown App')).toMatchObject({
      ok: true,
      app: { id: 'Unknown App', path: 'Unknown App' }
    })
    expect(empty.resolve('https://example.com')).toMatchObject({
      ok: true,
      app: { id: 'https://example.com', path: 'https://example.com' }
    })
  })
})
