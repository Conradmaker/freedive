// Opt-in: what a page says, read by the real helper from a real Chrome window with a throwaway profile (TASK-85). No model.
//   FREEDIVE_LIVE_PAGE_TEXT=1 pnpm vitest run tests/live/page-text-real.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pageWords } from '../../src/main/core/telling'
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
    let first = ''
    while (!(first = (await window.driver.readPageText()) ?? '') && performance.now() - woke < 6000) await window.page.waitForTimeout(50)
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
