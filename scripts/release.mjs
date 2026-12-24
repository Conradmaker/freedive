// pnpm release 0.4.0                       gives the version its date, commits and tags it; pushing stays yours
// node scripts/release.mjs notes 0.4.0     prints what CHANGELOG.md says of a version
// node scripts/release.mjs page 0.4.0 dir  the GitHub release's text: which installer in dir to take, then those notes
// node scripts/release.mjs check v0.4.0    fails unless the tag, package.json, the website and CHANGELOG.md agree
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const FILES = { app: 'package.json', site: 'site/src/lib/site.ts', log: 'CHANGELOG.md' }
const REPO = 'https://github.com/Conradmaker/freedive'
const VERSION = /^\d+\.\d+\.\d+(-[0-9a-z.]+)?$/

/** The text under a version's heading; empty when there is none. */
export function notes(changelog, version) {
  const lines = changelog.split('\n')
  const start = lines.findIndex((line) => line === `## ${version}` || line.startsWith(`## ${version} - `))
  if (start < 0) return ''
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim()
}

const SYSTEMS = [
  ['macOS 13+, Apple silicon', /\.dmg$/, 'Not signed by Apple yet: open it once, then *System Settings › Privacy & Security › Open Anyway*'],
  ['Windows 10 / 11 (alpha)', /\.exe$/, 'SmartScreen: *More info › Run anyway*'],
  ['Linux, X11, 64-bit (beta)', /\.AppImage$/, 'Make the file executable']
]

/** The release's page: one file for each system before what changed, as the list of files also holds those of the app's updates. */
export function page(changelog, version, files) {
  const text = notes(changelog, version)
  if (!text) throw new Error(`CHANGELOG.md has no text for ${version}`)
  const rows = SYSTEMS.map(([system, kind, first]) => {
    const file = files.find((name) => kind.test(name))
    if (!file) throw new Error(`No installer for ${system}`)
    return `| ${system} | [**${file}**](${REPO}/releases/download/v${version}/${file}) | ${first} |`
  })
  return ['## Download', '', '| System | File | First open |', '| --- | --- | --- |', ...rows, '', "The other files are for the app's own updates and for checking a download (`SHA256SUMS`).", '', "## What's new", '', text].join('\n')
}

/** What is under Unreleased becomes the version, and Unreleased starts empty. */
export function dated(changelog, version, date) {
  if (!notes(changelog, 'Unreleased')) throw new Error('CHANGELOG.md has nothing under "## Unreleased"')
  if (notes(changelog, version)) throw new Error(`CHANGELOG.md already has ${version}`)
  return changelog.replace('## Unreleased\n', () => `## Unreleased\n\n## ${version} - ${date}\n`)
}

/** What does not agree with the version, in words. */
export function mismatches(version, { app, site, log }) {
  const found = []
  if (JSON.parse(app).version !== version) found.push(`${FILES.app} says ${JSON.parse(app).version}`)
  if (!site.includes(`VERSION = '${version}'`)) found.push(`${FILES.site} names another version`)
  if (!notes(log, version)) found.push(`${FILES.log} has no text for ${version}`)
  return found
}

const read = () => Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, readFileSync(join(root, file), 'utf8')]))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

function release(version) {
  if (!VERSION.test(version)) throw new Error('Name the version, such as: pnpm release 0.4.0')
  if (git('branch', '--show-current') !== 'main') throw new Error('Releases are made from main')
  if (git('status', '--porcelain', '--', ...Object.values(FILES))) throw new Error(`Commit ${Object.values(FILES).join(', ')} first`)
  if (git('tag', '--list', `v${version}`)) throw new Error(`v${version} is already tagged`)
  const { app, site, log } = read()
  const next = {
    app: app.replace(/"version": "[^"]+"/, `"version": "${version}"`),
    site: site.replace(/VERSION = '[^']+'/, `VERSION = '${version}'`),
    log: dated(log, version, new Date().toLocaleDateString('sv'))
  }
  const wrong = mismatches(version, next)
  if (wrong.length) throw new Error(wrong.join('\n'))
  for (const [key, file] of Object.entries(FILES)) writeFileSync(join(root, file), next[key])
  git('commit', '-m', `chore(release): ${version}`, '--', ...Object.values(FILES))
  git('tag', '-a', `v${version}`, '-m', `Freedive ${version}`)
  console.log(`Tagged v${version}. This builds and publishes it:\n\n  git push origin main v${version}\n`)
}

function main([command = '', argument = '', folder = '']) {
  const version = argument.replace(/^v/, '')
  if (command === 'notes') {
    const text = notes(read().log, version)
    if (!text) throw new Error(`CHANGELOG.md has no text for ${version}`)
    console.log(text)
  } else if (command === 'page') {
    console.log(page(read().log, version, readdirSync(folder)))
  } else if (command === 'check') {
    const wrong = mismatches(version, read())
    if (wrong.length) throw new Error(`${argument} can't be released:\n${wrong.join('\n')}`)
  } else release(command.replace(/^v/, ''))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
