// Opt-in: what a page says, read by the real helper from a real Chrome window with a throwaway profile (TASK-85). No model.
//   FREEDIVE_LIVE_PAGE_TEXT=1 pnpm vitest run tests/live/page-text-real.test.ts
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rowsPicked } from '../../src/main/core/reading'
import { pageWords } from '../../src/main/core/telling'
import { longPage } from '../fixtures/long-sites'
import { unseenPage } from '../fixtures/unseen-sites'
import { openRealChrome, untilMacIsFree, type RealWindow } from './real-chrome'

const live = process.env['FREEDIVE_LIVE_PAGE_TEXT'] === '1' && process.platform === 'darwin'
let window: RealWindow

describe.skipIf(!live)('the words of a page in a real window (live)', () => {
  beforeAll(async () => {
    await untilMacIsFree()
    window = await openRealChrome(1280, 860)
  }, 300_000)
  afterAll(() => window?.close())

  it.each([
    ['https://ko.wikipedia.org/wiki/진관사', /진관사/],
    ['https://search.naver.com/search.naver?ssc=tab.blog.all&query=%EC%A7%84%EA%B4%80%EC%82%AC%20%ED%9B%84%EA%B8%B0', /진관사/],
    ['https://news.ycombinator.com/', /points/],
    ['https://www.python.org/downloads/', /Python 3/]
  ])('%s', async (url, holds) => {
    await window.page.goto(url, { waitUntil: 'load' })
    await window.page.waitForTimeout(1200)
    // As in the app: the list of controls is read first, which wakes what the browser tells about its pages.
    const woke = performance.now()
    const listed = await window.driver.refreshElements({ x: -20000, y: -20000, width: 40000, height: 40000 })
    while (!(await window.driver.readPageText()) && performance.now() - woke < 6000) await window.page.waitForTimeout(50)
    console.log(`  first words after ${Math.round(performance.now() - woke)} ms`)
    const times: number[] = []
    let text: string | null = null
    for (let i = 0; i < 3; i += 1) {
      const from = performance.now()
      text = await window.driver.readPageText()
      times.push(Math.round(performance.now() - from))
    }
    const words = pageWords(text ?? '')?.text
    console.log(`${url} | ${listed?.length ?? 0} controls | read ${text?.length ?? 0} characters, ${words?.length ?? 0} for the brain, in ${times.join(', ')} ms`)
    expect(words ?? '').toMatch(holds)
  }, 60_000)
})

const EVERYWHERE = { x: -20000, y: -20000, width: 40000, height: 40000 }

// What several pages and long lists stand on (TASK-88): rows as rows, the button of one row, and where links lead.
describe.skipIf(!live)('rows and links in a real window (live)', () => {
  beforeAll(async () => {
    await untilMacIsFree()
    window = await openRealChrome(1100, 640)
    await window.page.context().route('**/*', (route) => {
      const body = longPage(route.request().url()) ?? unseenPage(route.request().url())
      return body === undefined ? route.abort() : route.fulfill({ contentType: 'text/html; charset=utf-8', body })
    })
  }, 300_000)
  afterAll(() => window?.close())

  const open = async (url: string): Promise<NonNullable<Awaited<ReturnType<RealWindow['driver']['refreshElements']>>>> => {
    await window.page.goto(url, { waitUntil: 'load' })
    await window.page.waitForTimeout(700)
    const until = performance.now() + 6000
    let listed = await window.driver.refreshElements(EVERYWHERE)
    // The first look wakes what the browser tells about its pages.
    while (!((await window.driver.readPageText()) ?? '').includes('\n') && performance.now() < until) await window.page.waitForTimeout(100)
    listed = await window.driver.refreshElements(EVERYWHERE)
    console.log(`  ${listed?.length ?? 0} controls: ${[...new Set(listed?.map((one) => one.role))].join(', ')}`)
    return listed ?? []
  }

  it('reads a list as rows, and finds the button of a row out of view', async () => {
    await open('https://meet.practice.kr/')
    const text = (await window.driver.readPageText()) ?? ''
    const picked = rowsPicked('백엔드 모임 사람들 전부 팔로우해줘', text)
    console.log(`  ${text.split('\n').length} lines, picked ${picked?.names.length ?? 0}: ${picked?.names.join(', ') ?? text.slice(0, 300)}`)
    expect(picked?.names.length ?? 0).toBeGreaterThan(3)
    const last = picked!.names.at(-1)!
    const from = performance.now()
    const shown = await window.driver.revealNamed('팔로우', EVERYWHERE, last)
    console.log(`  the button of ${last}: ${JSON.stringify(shown)} in ${Math.round(performance.now() - from)} ms`)
    expect(typeof shown).toBe('object')
    const at = await window.page.evaluate(`(() => { const row = document.querySelector('[data-who="${last}"]').getBoundingClientRect(); return row.top >= 0 && row.bottom <= innerHeight })()`)
    expect(at).toBe(true)
  }, 60_000)

  it('tells the rows of buttons that share a name', async () => {
    const listed = await open('https://meet.practice.kr/')
    const alike = listed.filter((one) => one.label === '팔로우' && one.axHandle)
    const from = performance.now()
    const rows = await window.driver.rowTexts(alike.map((one) => one.axHandle!), alike.map((one) => one.label))
    console.log(`  the rows of ${alike.length} buttons in ${Math.round(performance.now() - from)} ms: ${JSON.stringify(rows?.slice(0, 3))}`)
    expect(alike.length).toBeGreaterThan(1)
    expect(new Set(rows?.map((row) => row?.[0])).size).toBe(alike.length)
  }, 60_000)

  // Cards of plain boxes: the browser tells nothing of the boxes, and every button of the page stands beside every other.
  it('tells the rows of cards, and presses the button of one', async () => {
    const listed = await open('https://mart.practice.kr/aisle/greens')
    const alike = listed.filter((one) => one.label === '담기' && one.axHandle)
    const rows = await window.driver.rowTexts(alike.map((one) => one.axHandle!), alike.map((one) => one.label))
    console.log(`  cards: ${alike.length} "담기": ${JSON.stringify(rows)}`)
    if (process.env['FREEDIVE_LIVE_AX_DUMP']) console.log(execFileSync(process.env['FREEDIVE_LIVE_AX_DUMP'], [String(window.pid), '대파 1단', '2'], { encoding: 'utf8' }))
    console.log(`  its text: ${JSON.stringify(((await window.driver.readPageText()) ?? '').slice(0, 500))}`)
    const found = await window.driver.revealNamed('담기', EVERYWHERE, '대파 1단')
    console.log(`  the button of 대파: ${JSON.stringify(found)}`)
    expect(rows?.map((row) => row?.[0])).toEqual(['쪽파 1단', '대파 1단', '양파 3개', '시금치 1단', '무농약 콩나물'])
    expect(typeof found).toBe('object')
    const more = await window.driver.revealNamed('수량 늘리기', EVERYWHERE, '대파 1단')
    expect(typeof more).toBe('object')
    await window.driver.pressElement((more as { handle: string }).handle)
    await expect.poll(() => window.page.locator('[data-name="대파 1단"] output').textContent()).toBe('2')
    const again = await window.driver.revealNamed('담기', EVERYWHERE, '대파 1단')
    await window.driver.pressElement((again as { handle: string }).handle)
    await expect.poll(() => window.page.locator('[data-name="대파 1단"] .did').textContent()).toContain('2개')
    // Sold out: there is no such button in its card, and none is taken from the one beside it.
    expect(await window.driver.revealNamed('담기', EVERYWHERE, '콩나물')).toBe(false)
  }, 60_000)

  it('finds a checkbox out of view by the words beside it', async () => {
    const listed = await open('https://party.practice.kr/')
    console.log(`  boxes in view: ${listed.filter((one) => /check/i.test(one.role)).map((one) => one.label).join(', ')}`)
    if (process.env['FREEDIVE_LIVE_AX_DUMP']) console.log(execFileSync(process.env['FREEDIVE_LIVE_AX_DUMP'], [String(window.pid), '松本 結衣', '2'], { encoding: 'utf8' }))
    const from = performance.now()
    const found = await window.driver.revealNamed('松本 結衣')
    console.log(`  found in ${Math.round(performance.now() - from)} ms: ${JSON.stringify(found)}`)
    expect(found).not.toBe(false)
  }, 60_000)

  it('knows where the links lead', async () => {
    const listed = await open('https://town.practice.kr/')
    const links = listed.filter((one) => /link/i.test(one.role) && one.axHandle)
    const from = performance.now()
    const places = await window.driver.linkTargets(links.map((one) => one.axHandle!), [links[0]!.label, '없는 이름'])
    console.log(`  ${links.length} links in ${Math.round(performance.now() - from)} ms: ${JSON.stringify(places)}`)
    // "오시는 길" leads to "#", which is no other place.
    expect(places?.slice(0, links.length).filter((one) => typeof one === 'string' && one.startsWith('https://town.practice.kr/notice/')).length).toBeGreaterThan(4)
    expect(places?.[1]).toBeNull()
    expect(places?.at(-2)).toBe(places?.[0])
    expect(places?.at(-1)).toBeNull()
  }, 60_000)
})
