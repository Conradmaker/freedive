// Opt-in, on this Mac: the same spoken requests written down by every recognizer there is, in quiet, over Freedive's own
// voice and over talk in the room. Apple's and the downloaded Whisper cost nothing; a service is asked only when named.
//   FREEDIVE_LIVE_STT=apple,whisper-base,sense pnpm vitest run tests/live/stt-compare-live.test.ts   (models already on this Mac)
//   FREEDIVE_LIVE_STT=apple,custom FREEDIVE_LIVE_STT_URL=http://127.0.0.1:8080/v1 …          (a server of one's own)
//   FREEDIVE_LIVE_STT_PEOPLE=<folder> …   people's recordings instead of the Mac's voices (FREEDIVE_LIVE_STT_FEW=6 of them)
//   npx electron tests/live/with-saved-keys.cjs zsh -c 'FREEDIVE_LIVE_STT=step npx vitest run …' (the saved Step Plan key)
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { AppleSpeech, appleSpeechBinary } from '../../src/main/audio/apple-speech'
import { ServerSpeech } from '../../src/main/audio/server-speech'
import { LocalStt } from '../../src/main/audio/stt'
import { sttService } from '../../src/shared/stt-services'
import { planAccess } from './plan-access'
import { clip, lastVoicedBlock, BLOCK } from './spoken'

const engines = (process.env['FREEDIVE_LIVE_STT'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const langs = (process.env['FREEDIVE_LIVE_STT_LANGS'] ?? 'ko,en,ja,zh,hi').split(',')
const SAID: Record<string, { voices: string[]; other: string; own: string; talk: string; lines: string[] }> = {
  ko: {
    voices: ['Yuna', 'Flo (한국어(한국))'], other: 'Grandma (한국어(한국))', own: '이번 사진에 별표를 달았어요. 이어서 다음 사진으로 넘어갈게요', talk: '어제 그 식당 진짜 맛있더라 다음에 너도 같이 가자',
    lines: ['아니 별표 말고 하트로 해줘', '크롬에서 네이버 지도 열어줘', '깃허브 열고 알림 확인해줘', '마지막 사진은 빼 줘', '설정에서 다크 모드 켜줘', '내일 오전에 회의 잡아줘', '이 표를 노션으로 옮겨줘', '제일 싼 걸로 장바구니에 담아줘', '메일은 보내지 말고 저장만 해', '유튜브에서 재즈 틀어줘', '피그마 파일 이름 바꿔줘', '스크롤 조금만 내려줘']
  },
  en: {
    voices: ['Samantha', 'Daniel'], other: 'Grandma (영어(미국))', own: 'This photo has its star now. I am moving on to the next photo', talk: 'I told him the same thing yesterday and he just laughed',
    lines: ['No, use a heart instead of a star', 'Open GitHub and check my notifications', 'Leave the last photo out please', 'Turn on dark mode in settings', 'Move this table into Notion', 'Put the cheapest one in the cart', "Don't send the email, just save it", 'Scroll down a little']
  },
  ja: { voices: ['Kyoko'], other: 'Grandma (일본어(일본))', own: 'この写真に星を付けました。次の写真に進みます', talk: '昨日のお店は本当においしかったね', lines: ['設定を開いてダークモードにして', '最後の写真は外してください', '星じゃなくてハートにして', '一番安いものをカートに入れて', 'メールは送らずに保存だけして', '少し下にスクロールして'] },
  zh: { voices: ['Tingting'], other: 'Grandma (중국어(중국 본토))', own: '这张照片已经加了星标。我继续处理下一张', talk: '昨天那家餐厅真的很好吃', lines: ['打开设置并开启深色模式', '最后一张照片不要', '不要星标，换成爱心', '把最便宜的放进购物车', '邮件先别发，只保存', '往下滚动一点'] },
  hi: { voices: ['Lekha'], other: 'Lekha', own: 'इस फ़ोटो पर तारा लगा दिया है', talk: 'कल वाला खाना बहुत अच्छा था', lines: ['सेटिंग्स खोलो और डार्क मोड चालू करो', 'आखिरी फ़ोटो को छोड़ दो', 'सबसे सस्ता वाला कार्ट में डालो', 'थोड़ा नीचे स्क्रॉल करो'] }
}
const PLACES = [{ name: 'quiet' }, { name: 'own voice -6', of: 'own' as const, db: -6 }, { name: 'room talk -12', of: 'talk' as const, db: -12 }]

/** The same name in the other script is no mistake. */
const NAMES: Array<[RegExp, string]> = [[/github/g, '깃허브'], [/chrome/g, '크롬'], [/naver/g, '네이버'], [/notion/g, '노션'], [/youtube/g, '유튜브'], [/figma/g, '피그마'], [/jazz/g, '재즈']]
/** Whisper writes Chinese in the traditional letters; the same words are no mistake. */
const SIMPLE: Record<string, string> = Object.fromEntries([...'開开設设啟启並并後后張张換换愛爱進进購购車车郵邮別别發发標标滾滚動动點点'].reduce<string[][]>((pairs, c, i, all) => (i % 2 ? pairs : [...pairs, [c, all[i + 1]!]]), []))
/** Hindi comes in its own letters or in Latin ones: compared by their consonants. */
const SOUNDS: Record<string, string> = { क: 'k', ख: 'k', ग: 'g', घ: 'g', च: 'c', छ: 'c', ज: 'j', झ: 'j', ट: 't', ठ: 't', ड: 'd', ढ: 'd', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n', ण: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 's', ष: 's', स: 's', ह: 'h', 'ं': 'n' }
const hindi = (text: string): string =>
  /[\u0900-\u097f]/.test(text)
    ? [...text.normalize('NFD')].map((c) => SOUNDS[c] ?? '').join('')
    : text.toLowerCase().replace(/ph/g, 'f').replace(/w/g, 'v').replace(/ch+/g, 'c').replace(/([kgjtdpbs])h/g, '$1').replace(/n?g\b/g, 'ng').replace(/z/g, 'j').replace(/([^aeiou\s])\1/g, '$1').replace(/[^kgcjtdnpfbmyrlvsh]/g, '')
const letters = (text: string, korean = /\p{Script=Hangul}/u.test(text)): string =>
  (korean ? NAMES.reduce((t, [name, is]) => t.replace(name, is), text.toLowerCase()) : text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
/** Share of letters wrong (0 is word for word, spaces and marks aside). */
function wrong(heard: string, said: string): number {
  const as = /[\u0900-\u097f]/.test(said) ? hindi : letters
  const a = [...as([...heard].map((c) => SIMPLE[c] ?? c).join(''))]
  const b = [...as(said)]
  let row = b.map((_, i) => i + 1)
  row.unshift(0)
  a.forEach((x, i) => {
    const next = [i + 1]
    b.forEach((y, j) => next.push(Math.min(next[j]! + 1, row[j + 1]! + 1, row[j]! + (x === y ? 0 : 1))))
    row = next
  })
  return row[b.length]! / b.length
}
const loud = (pcm: Int16Array): number => Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length)
/** Recordings of people reading (FLEURS): <folder>/<language>/list.json and 0.wav, 1.wav … in 32-bit floats. */
const PEOPLE = process.env['FREEDIVE_LIVE_STT_PEOPLE']
function people(lang: string): Array<{ line: string; pcm: Int16Array }> {
  if (!PEOPLE) return []
  const list = JSON.parse(readFileSync(join(PEOPLE, lang, 'list.json'), 'utf8')) as Array<{ raw: string }>
  return list.slice(0, Number(process.env['FREEDIVE_LIVE_STT_FEW'] ?? list.length)).map(({ raw }, i) => {
    const wav = readFileSync(join(PEOPLE, lang, `${i}.wav`))
    const data = wav.indexOf('data') + 8
    return { line: raw, pcm: Int16Array.from({ length: Math.floor((wav.length - data) / 4) }, (_, s) => Math.max(-1, Math.min(1, wav.readFloatLE(data + s * 4))) * 32767) }
  })
}
/** The words with `behind` under them from the start, so much quieter. */
function over(voice: Int16Array, behind: Int16Array | undefined, db: number): Int16Array {
  if (!behind) return voice
  const gain = (loud(voice) / loud(behind)) * 10 ** (db / 20)
  return voice.map((v, i) => Math.max(-32768, Math.min(32767, v + Math.round((behind[i] ?? 0) * gain))))
}

type Read = (pcm: Int16Array, lang: string) => Promise<string | null>
const cacheDir = process.env['FREEDIVE_LIVE_STT_MODELS'] ?? join(homedir(), '.freedive', 'models', 'transformers')
/** Our own models by a short name, through LocalStt as the app uses them; "-auto" leaves the language to them. */
const OURS: Record<string, string> = { sense: 'onnx-community/SenseVoiceSmall-ONNX', reazon: 'reazon-research/reazonspeech-k2-v2', indic: 'onnx-community/indicwav2vec-hindi-ONNX', 'whisper-tiny': 'Xenova/whisper-tiny', 'whisper-base': 'Xenova/whisper-base', 'whisper-small': 'Xenova/whisper-small' }
const work = mkdtempSync(join(tmpdir(), 'freedive-stt-'))
const apple = appleSpeechBinary() ? new AppleSpeech(appleSpeechBinary()!) : undefined
afterAll(() => {
  apple?.close()
  rmSync(work, { recursive: true, force: true })
})
function reader(name: string): Read {
  if (name === 'apple') return (pcm, lang) => apple!.transcribe(pcm, lang)
  if (name === 'both') {
    // As the app does it: Apple first, the server for what it is unsure of.
    const stt = new LocalStt({ engine: 'server', server: new ServerSpeech({ baseUrl: process.env['FREEDIVE_LIVE_STT_URL']!, model: 'whisper-1', service: sttService('custom') }), onDevice: apple! })
    return async (pcm, lang) => (stt.updateOptions({ language: lang }), (await stt.hear(pcm, 16000, true)).text)
  }
  const [short, auto] = name.endsWith('-auto') ? [name.slice(0, -5), true] : [name, false]
  if (OURS[short]) {
    let language = ''
    const stt = new LocalStt({ engine: 'whisper', model: OURS[short], cacheDir, osLocale: () => language })
    return async (pcm, lang) => {
      language = lang
      stt.updateOptions({ language: auto ? 'auto' : lang })
      return stt.transcribe(pcm, 16000)
    }
  }
  const service = sttService(name)
  const saved = name === 'step' ? planAccess('plan-step') : {}
  const speech = new ServerSpeech({ baseUrl: process.env['FREEDIVE_LIVE_STT_URL'] ?? saved.baseUrl ?? service.baseUrl, model: service.model, service, timeoutMs: 20_000, ...(saved.apiKey ? { apiKey: saved.apiKey } : {}) })
  return (pcm, lang) => speech.transcribe(pcm, lang)
}

describe.runIf(engines.length > 0 && process.platform === 'darwin')('who writes down best what a person says', () => {
  it('compares them', async () => {
    const readers = engines.map((name) => ({ name, read: reader(name) }))
    const recorded = langs.flatMap((lang) => {
      const read = people(lang)
      return read.flatMap(({ line, pcm }, i) => [
        { lang, line, place: 'people', pcm },
        { lang, line, place: 'people over talk -10', pcm: over(pcm, read[(i + Math.floor(read.length / 3) + 1) % read.length]!.pcm, -10) }
      ])
    })
    const clips = PEOPLE ? recorded : langs.flatMap((lang) => {
      const { voices, other, own, talk, lines } = SAID[lang]!
      const behind = { own: clip(work, own, other, `${lang}-own`), talk: clip(work, talk, other, `${lang}-talk`) }
      return lines.flatMap((line, i) => {
        const whole = clip(work, line, voices[i % voices.length]!, `${lang}-${i}`)
        // As the app cuts it: a little before the first word, half a second after the last.
        const voice = whole.slice(16000 * 0.4, (lastVoicedBlock(whole) + 25) * BLOCK)
        return PLACES.map((place) => ({ lang, line, place: place.name, pcm: over(voice, place.of && behind[place.of].slice(16000 * 0.4), place.db ?? 0) }))
      })
    })
    for (const { name, read } of readers) {
      const before = process.memoryUsage().rss
      const from = performance.now()
      for (const lang of langs) await read(clips.find((c) => c.lang === lang)!.pcm, lang).catch(() => null) // the first one loads
      const loaded = performance.now() - from
      const rows: Array<{ lang: string; place: string; wrong: number; ms: number }> = []
      for (const c of clips) {
        const at = performance.now()
        const heard = await read(c.pcm, c.lang).catch(() => null)
        rows.push({ lang: c.lang, place: c.place, wrong: wrong(heard ?? '', c.line), ms: performance.now() - at })
        if (process.env['FREEDIVE_LIVE_STT_DEBUG'] && rows.at(-1)!.wrong > 0) console.log(`  ${name} ${c.lang} ${c.place}: "${c.line}" → "${heard ?? '-'}"`)
      }
      for (const lang of langs) {
        const cells = [...new Set(rows.map((r) => r.place))].map((place) => {
          const of = rows.filter((r) => r.lang === lang && r.place === place)
          return `${place} ${of.filter((r) => r.wrong === 0).length}/${of.length} right, ${(100 * of.reduce((s, r) => s + Math.min(1, r.wrong), 0) / of.length).toFixed(1)}% letters wrong`
        })
        const ms = rows.filter((r) => r.lang === lang).map((r) => r.ms).sort((a, b) => a - b)
        console.log(`${name.padEnd(12)} ${lang} | ${cells.join(' | ')} | p50 ${Math.round(ms[ms.length >> 1]!)} ms`)
      }
      console.log(`${name.padEnd(12)} loads in ${Math.round(loaded)} ms, takes ${Math.round((process.memoryUsage().rss - before) / 1e6)} MB`)
      expect(rows.length).toBe(clips.length)
    }
  }, 1_800_000)
})
