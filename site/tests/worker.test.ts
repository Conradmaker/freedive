import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import worker, { HEADERS } from '../worker/index.ts'

/** The files of the built page, each answering with its own address. */
const files = { ASSETS: { fetch: async (request: Request) => new Response(`${request.method} ${new URL(request.url).pathname}`, { headers: { ETag: '"1"' } }) } }
const visit = (path: string, headers: Record<string, string> = {}): Promise<Response> => worker.fetch(new Request(`https://freedive.test${path}`, { headers }), files)
const to = (response: Response): string | null => response.headers.get('location')

test('the front page is English, or goes to the browser’s language', async () => {
  const english = await visit('/')
  assert.equal(english.status, 200)
  assert.equal(await english.text(), 'GET /en')
  assert.equal(english.headers.get('etag'), '"1"')
  assert.equal(english.headers.get('vary'), 'Accept-Language, Cookie')

  const korean = await visit('/?from=x', { 'accept-language': 'ko-KR,ko;q=0.9,en;q=0.8' })
  assert.equal(korean.status, 307)
  assert.equal(to(korean), 'https://freedive.test/ko?from=x')
  assert.equal(korean.headers.get('vary'), 'Accept-Language, Cookie')
  assert.equal((await visit('/', { 'accept-language': 'fr-FR' })).status, 200)
})

test('a language picked on the page wins', async () => {
  assert.equal((await visit('/', { 'accept-language': 'ko', cookie: 'a=b; freedive-lang=en' })).status, 200)
  assert.equal(to(await visit('/', { 'accept-language': 'ko', cookie: 'freedive-lang=ja; a=b' })), 'https://freedive.test/ja')
  assert.equal(to(await visit('/', { 'accept-language': 'ko', cookie: 'freedive-lang=xx' })), 'https://freedive.test/ko')
})

test('/en is the front page', async () => {
  const response = await visit('/en?from=x')
  assert.equal(response.status, 308)
  assert.equal(to(response), 'https://freedive.test/?from=x')
})

test('only the three systems have a download', async () => {
  for (const path of ['/download/bsd', '/download/mac/x', '/download/', '/nowhere']) assert.equal(await (await visit(path)).text(), `GET ${path}`)
})

test('the Worker and the files say the same about safety', async () => {
  const [all] = readFileSync(join(import.meta.dirname, '../public/_headers'), 'utf8').trim().split('\n\n')
  const said = Object.fromEntries(all!.split('\n').slice(1).map((line) => line.trim().split(/: (.*)/s).slice(0, 2)))
  assert.deepEqual(said, { ...HEADERS })
  const response = await visit('/')
  for (const [name, value] of Object.entries(HEADERS)) assert.equal(response.headers.get(name), value)
})

// _headers reaches a 404 too: a file asked for while a deployment is still spreading would stay missing in that browser.
test('no file is kept without asking again', () => {
  assert.doesNotMatch(readFileSync(join(import.meta.dirname, '../public/_headers'), 'utf8'), /cache-control/i)
})

test('Cloudflare sends the Worker the addresses it answers', () => {
  const config = JSON.parse(readFileSync(join(import.meta.dirname, '../wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  assert.deepEqual(config.assets.run_worker_first, ['/', '/en', '/download/*'])
})
