// Opt-in, live: how rightly and how soon does a model say of every row of a list whether the request means it (src/main/core/row-check.ts)?
// Pages of our own in a hidden Chromium; one text-only call a page.
//   npx electron tests/live/with-saved-keys.cjs zsh -c 'FREEDIVE_LIVE_ROWS=plan-step npx vitest run --silent=false tests/live/row-check-live.test.ts'
//   FREEDIVE_LIVE_ROWS_ONLY=studio,table  _ROUNDS=2  _DEBUG=1
import { describe, expect, it } from 'vitest'
import { chromium } from '@playwright/test'
import { createProvider } from '../../src/main/providers/registry'
import { twiceOn } from '../../src/main/core/twice'
import { rowCheckPrompt, verdictsIn } from '../../src/main/core/row-check'
import { finalPage, BOOKS, HOMEWORK, SHARED } from '../fixtures/final-sites'
import { FINAL_TASKS } from '../fixtures/final-tasks'
import { longPage, CHORES, FOLKS } from '../fixtures/long-sites'
import { LONG_TASKS } from '../fixtures/long-tasks'
import { unseenPage, GUESTS, PLANS, STORE } from '../fixtures/unseen-sites'
import { UNSEEN_TASKS } from '../fixtures/unseen-tasks'
import { PAGE_LINES } from './page-hand'
import { planAccess } from './plan-access'

const env = (name: string): string => process.env[`FREEDIVE_LIVE_ROWS${name}`] ?? ''
const brains = env('').split(',').filter(Boolean)
const only = env('_ONLY').split(',').filter(Boolean)
const amount = (text: string): number => Number(/[\d.,]+/.exec(text)?.[0].replace(/,/g, '') ?? NaN)
const CASES: Array<{ name: string; press?: string[]; want: string[] }> = [
  { name: 'z table', press: ['1월 15일'], want: ['18:00 남시온'] },
  { name: 'z table', want: [] },
  { name: 'z room', press: ['1월 11일 (월)', '19'], want: ['다온실'] },
  ...['1', '2', '3'].map((page) => ({ name: 'z homework', press: page === '1' ? [] : [page], want: HOMEWORK.filter(([, when, marked]) => !marked && Number(/^1월 (\d+)일/.exec(when)?.[1] ?? 0) > 8).map(([name]) => name) })),
  { name: 'z sharing', want: SHARED.filter(([, mail, may]) => may === 'Can edit' && !mail.endsWith('@brightoak.example')).map(([name]) => name) },
  { name: 'z studio', press: ['더 보기', '더 보기', '더 보기'], want: ['214', '208', '202'] },
  { name: 'z library', want: BOOKS.filter(([, due, wait, longer]) => !longer && wait === 0 && Number(/月(\d+)日/.exec(due)![1]) <= 10).map(([name]) => name) },
  ...['1', '2'].map((page) => ({ name: 'u stock', press: page === '1' ? [] : [page], want: STORE.filter(([, has, least, coming]) => !coming && amount(has) < amount(least)).map(([name]) => name) })),
  { name: 'u plans', want: PLANS.filter(([, , used, off]) => !off && /^(?:Jun|Jul|Aug|Sep) /.test(used)).map(([name]) => name) },
  { name: 'u party', want: GUESTS.filter(([, , state, last]) => state === '未回答' && !last.startsWith('本日')).map(([name]) => name) },
  { name: 'g overdue', want: CHORES.filter(([, day]) => day.startsWith('12월') && Number(/ (\d+)일/.exec(day)![1]) < 25).map(([name]) => name) },
  { name: 'g follow', want: FOLKS.filter((one) => one.group === '백엔드 모임').map((one) => one.name) }
]
const TASKS = [...FINAL_TASKS, ...UNSEEN_TASKS, ...LONG_TASKS]

describe.skipIf(brains.length === 0)('a word on every row (live)', () => {
  it('says which rows a request means', { timeout: 600_000 }, async () => {
    const browser = await chromium.launch()
    for (const id of brains) {
      const [brain, model] = id.split('@') as [string, string | undefined]
      const provider = createProvider({ config: { providerId: brain, ...(model ? { model } : {}), ...planAccess(brain) } })
      const times: number[] = []
      let right = 0
      let asked = 0
      for (let round = 0; round < Number(env('_ROUNDS') || 1); round += 1) {
        for (const one of CASES.filter(({ name }) => only.length === 0 || only.some((part) => name.includes(part)))) {
          const task = TASKS.find(({ name }) => name === one.name)!
          const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR' })
          await context.route('**/*', async (route) => {
            const url = route.request().url()
            const body = route.request().resourceType() === 'document' ? (longPage(url) ?? unseenPage(url) ?? finalPage(url)) : undefined
            return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body }) : route.fulfill({ status: 204 })
          })
          const page = await context.newPage()
          await page.goto(task.start!)
          await page.waitForTimeout(1200)
          for (const name of one.press ?? []) {
            await page.getByText(name, { exact: true }).first().click({ timeout: 1500 }).catch(() => undefined)
            await page.waitForTimeout(1200)
          }
          const text = (await page.evaluate(PAGE_LINES)) as string
          const buttons = (await page.evaluate(`[...new Set([...document.querySelectorAll('button')].filter((one) => one.offsetParent).map((one) => (one.getAttribute('aria-label') || one.textContent || '').trim()))]`)) as string[]
          const states = (await page.evaluate(`(() => {
            const kinds = 'select, input[type=checkbox], input[type=radio], [role=switch], [role=checkbox], [aria-pressed]'
            const tab = document.querySelector('[role=tab][aria-selected=true]')
            const all = [...document.querySelectorAll(kinds)].filter((one) => one.offsetParent || one.parentElement?.offsetParent)
            return [...(tab ? ['chosen: ' + tab.textContent.trim() + ' (not chosen: ' + [...document.querySelectorAll('[role=tab]')].filter((one) => one !== tab).map((one) => one.textContent.trim()).join(', ') + ')'] : []), ...all.map((one) => {
              let at = one; while (at.parentElement && at.parentElement.querySelectorAll(kinds).length === 1) at = at.parentElement
              const row = at.innerText.split(/[\\n\\t]/).map((text) => text.trim()).filter((text) => text && !(one.options && [...one.options].some((each) => each.textContent.trim() === text)))
              const label = (one.getAttribute('aria-label') || (one.options ? '' : one.textContent) || '').trim()
              const now = one.options ? one.selectedOptions[0].textContent.trim() : (one.checked ?? (one.getAttribute('aria-checked') ?? one.getAttribute('aria-pressed')) === 'true') ? 'on' : 'off'
              return row.slice(0, 3).join(' · ') + ': ' + (label && !row.slice(0, 3).includes(label) ? label + ' is ' : '') + now
            })]
          })()`)) as string[]
          await context.close()
          const want = one.want.filter((name) => name.split(' ').every((part) => text.includes(part)))
          const prompt = rowCheckPrompt(task.said, text, new Date('2026-12-25T09:00:00'), buttons, states, [twiceOn(task.said, text)].flatMap((fact) => fact ?? []))
          const from = performance.now()
          let first = 0
          let reply = ''
          const answer = await provider.plan({ sessionId: 's', turnId: 't', prompt: `${prompt.system}\n\n${prompt.user}`, systemPrompt: prompt.system, userPrompt: prompt.user, signal: AbortSignal.timeout(40_000), onText: (more) => { first ||= performance.now() - from; reply += more } }).catch((error: unknown) => ({ rawText: String(error), usage: undefined }))
          const ms = performance.now() - from
          const verdicts = verdictsIn(reply || (answer.rawText ?? ''))
          const fit = verdicts.filter(({ fits }) => fits === 'yes').map(({ name }) => name)
          const left = want.filter((name) => !fit.some((row) => name.split(' ').every((part) => row.includes(part))))
          const more = fit.filter((row) => !want.some((name) => name.split(' ').every((part) => row.includes(part))))
          asked += 1
          if (left.length === 0 && more.length === 0) right += 1
          times.push(ms)
          console.log(`${id} | ${one.name} ${one.press?.join('+') ?? ''} | ${verdicts.length} judged | ${left.length === 0 && more.length === 0 ? 'right' : `WRONG left out: ${left.join(', ')}; too many: ${more.join(' / ')}`} | ${(ms / 1000).toFixed(1)} s (first ${(first / 1000).toFixed(1)}) ${answer.usage?.outputTokens ?? '?'} tokens`)
          if (env('_DEBUG')) console.log(prompt.user, '\n', reply || answer.rawText)
        }
      }
      times.sort((a, b) => a - b)
      console.log(`${id}: right ${right}/${asked}, p50 ${(times[Math.floor(times.length / 2)]! / 1000).toFixed(1)} s, most ${(times.at(-1)! / 1000).toFixed(1)} s`)
      expect(asked).toBeGreaterThan(0)
    }
    await browser.close()
  })
})
