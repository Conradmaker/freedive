/**
 * The sound picture small speech models were trained on: Kaldi's log-mel filter banks, 80 bands every 10 ms of 16 kHz
 * sound. Their training recipes differ only in the few settings below.
 */
export interface FbankOptions {
  window: 'povey' | 'hamming'
  /** Highest frequency in Hz. */
  high: number
  /** true: only whole frames (Kaldi's snip_edges). false: frames centred on their time, the sound mirrored at both ends. */
  whole: boolean
  /** The samples' full scale: 1, or 32768 as 16-bit numbers. */
  scale: number
}

export const BANDS = 80
const LENGTH = 400
const SHIFT = 160
const FFT = 512
const LOW = 20
const EPSILON = 1.1920929e-7

const mel = (hz: number): number => 1127 * Math.log(1 + hz / 700)

/** For each band: the first frequency bin it covers, and the weight of that bin and the ones after it. */
function bands(high: number): Array<{ from: number; weights: Float64Array }> {
  const low = mel(LOW)
  const step = (mel(high) - low) / (BANDS + 1)
  return Array.from({ length: BANDS }, (_, band) => {
    const left = low + band * step
    const weights: number[] = []
    let from = 0
    for (let bin = 0; bin < FFT / 2; bin++) {
      const at = mel((bin * 16000) / FFT)
      if (at <= left || at >= left + 2 * step) continue
      if (weights.length === 0) from = bin
      weights.push(1 - Math.abs(at - left - step) / step)
    }
    return { from, weights: Float64Array.from(weights) }
  })
}

/** In place, radix 2. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j]!, re[i]!]
      ;[im[i], im[j]] = [im[j]!, im[i]!]
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1
    for (let k = 0; k < half; k++) {
      const cos = Math.cos((-2 * Math.PI * k) / size)
      const sin = Math.sin((-2 * Math.PI * k) / size)
      for (let i = k; i < n; i += size) {
        const j = i + half
        const r = re[j]! * cos - im[j]! * sin
        const m = re[j]! * sin + im[j]! * cos
        re[j] = re[i]! - r
        im[j] = im[i]! - m
        re[i]! += r
        im[i]! += m
      }
    }
  }
}

/** `frames` × 80 numbers, frame by frame. */
export function fbank(samples: Float32Array, options: FbankOptions): { data: Float32Array; frames: number } {
  const n = samples.length
  const frames = options.whole ? (n < LENGTH ? 0 : 1 + Math.floor((n - LENGTH) / SHIFT)) : Math.floor((n + SHIFT / 2) / SHIFT)
  const window = Float64Array.from({ length: LENGTH }, (_, i) => {
    const cos = Math.cos((2 * Math.PI * i) / (LENGTH - 1))
    return options.window === 'hamming' ? 0.54 - 0.46 * cos : (0.5 - 0.5 * cos) ** 0.85
  })
  const filters = bands(options.high)
  const data = new Float32Array(frames * BANDS)
  const re = new Float64Array(FFT)
  const im = new Float64Array(FFT)
  for (let f = 0; f < frames; f++) {
    re.fill(0)
    im.fill(0)
    const start = options.whole ? f * SHIFT : f * SHIFT + SHIFT / 2 - LENGTH / 2
    let mean = 0
    for (let i = 0; i < LENGTH; i++) {
      let at = start + i
      while (at < 0 || at >= n) at = at < 0 ? -at - 1 : 2 * n - 1 - at
      re[i] = samples[at]! * options.scale
      mean += re[i]!
    }
    mean /= LENGTH
    let before = re[0]! - mean
    for (let i = 0; i < LENGTH; i++) {
      const now = re[i]! - mean
      re[i] = (now - 0.97 * before) * window[i]!
      before = now
    }
    fft(re, im)
    filters.forEach(({ from, weights }, band) => {
      let sum = 0
      for (let i = 0; i < weights.length; i++) sum += weights[i]! * (re[from + i]! ** 2 + im[from + i]! ** 2)
      data[f * BANDS + band] = Math.log(Math.max(sum, EPSILON))
    })
  }
  return { data, frames }
}
