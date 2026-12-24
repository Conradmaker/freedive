/**
 * The speech models that run on this computer, for where Apple's recognizer is missing (macOS before 26, Windows,
 * Linux) or not wanted. Measured 2026-12-25 on 20 recordings of people per language (docs/benchmarks.md): each one made
 * for a language or a few beats Whisper base there, in less memory.
 */
export interface SttModelFile {
  path: string
  bytes: number
  sha256: string
}

export interface SttModel {
  id: string
  name: string
  /** Size of the download. */
  mb: number
  /** Absent: many languages. */
  languages?: readonly string[]
  kind: 'whisper' | 'transducer' | 'sensevoice' | 'wav2vec2'
  /** The version these files were measured at. Whisper's come through transformers.js instead. */
  commit?: string
  files?: readonly SttModelFile[]
}

/** The best one for the language spoken. */
export const AUTO_STT_MODEL = 'auto'
/** For the languages that have no model of their own here. */
export const WHISPER_BASE = 'Xenova/whisper-base'

const SENSE_VOICE: SttModel = {
  id: 'onnx-community/SenseVoiceSmall-ONNX',
  name: 'SenseVoice Small',
  mb: 240,
  languages: ['en', 'ko', 'zh', 'ja', 'yue'],
  kind: 'sensevoice',
  commit: '4467dde565bc7156c181252ad1d22e09a2b9991a',
  files: [
    { path: 'config.json', bytes: 423, sha256: '45c269853dfab6c4de8c9c3749cf62ef010959e38dd25e78ac537f50676feaaf' },
    { path: 'preprocessor_config.json', bytes: 28009, sha256: 'bb894f02998c9576374717051ed70e45c909049ca196993724f2f2226a16f358' },
    { path: 'tokenizer.json', bytes: 1590219, sha256: '0676cf3f899b878249c25768977b1332aaccf756aaa7e69205e1c5d1e8376b2d' },
    { path: 'onnx/model_int8.onnx', bytes: 237993227, sha256: '0786edc9755970e7df315279c9d70045e18b9ef171c3405f3565dd10d4bd59d7' }
  ]
}
const REAZON_SPEECH: SttModel = {
  id: 'reazon-research/reazonspeech-k2-v2',
  name: 'ReazonSpeech',
  mb: 169,
  languages: ['ja'],
  kind: 'transducer',
  commit: '291488c8151be24d7da4bf7af26e533fad96e407',
  files: [
    { path: 'tokens.txt', bytes: 45754, sha256: '2c3ac659818a48a0c04010e0593bbc4d7c8a24a054340b01131499c05fd52def' },
    { path: 'joiner-epoch-99-avg-1.int8.onnx', bytes: 2696970, sha256: '49cc7ea1d3d35a40a27442db5e89996da64bf0e683a903dce76e99e57a12e4de' },
    { path: 'decoder-epoch-99-avg-1.onnx', bytes: 11767836, sha256: '58b18211ae06265466bfa17172dab574df94f76c8bcb61a3640c28ba860e4124' },
    { path: 'encoder-epoch-99-avg-1.int8.onnx', bytes: 154670139, sha256: '2c7bd08a8a99f9ddd0d9e458456577b1f6279214e51426f114f9eced44c54e1d' }
  ]
}
const INDIC_WAV2VEC: SttModel = {
  id: 'onnx-community/indicwav2vec-hindi-ONNX',
  name: 'IndicWav2Vec',
  mb: 197,
  languages: ['hi'],
  kind: 'wav2vec2',
  commit: 'abfc14a6a5bc18d8757ec27d2dc03fe4e322b984',
  files: [
    { path: 'vocab.json', bytes: 880, sha256: '9fc45a96d1020e03131a412574d87ec72cc72bf79c2c813679699234b2f509f1' },
    { path: 'onnx/model_q4f16.onnx', bytes: 196724566, sha256: '084265cbb3b1b020f5213b1dccf42f3c4236c2020f79d646055fc4ca69308a1a' }
  ]
}

export const STT_MODELS: readonly SttModel[] = [
  SENSE_VOICE,
  REAZON_SPEECH,
  INDIC_WAV2VEC,
  { id: 'Xenova/whisper-tiny', name: 'Whisper Tiny', mb: 147, kind: 'whisper' },
  { id: WHISPER_BASE, name: 'Whisper Base', mb: 280, kind: 'whisper' },
  { id: 'Xenova/whisper-small', name: 'Whisper Small', mb: 970, kind: 'whisper' }
]

const BEST: Record<string, SttModel> = { en: SENSE_VOICE, ko: SENSE_VOICE, zh: SENSE_VOICE, yue: SENSE_VOICE, ja: REAZON_SPEECH, hi: INDIC_WAV2VEC }

export const sttModelInfo = (id: string): SttModel | undefined => STT_MODELS.find((model) => model.id === id)

export const knowsLanguage = (model: SttModel, language: string | undefined): boolean => !model.languages || (language !== undefined && model.languages.includes(language))

/** The picked model's id, or the best one for the language when none is picked or the picked one does not know it. */
export function sttModelFor(picked: string, language: string | undefined): string {
  const model = sttModelInfo(picked)
  if (picked !== AUTO_STT_MODEL && (!model || knowsLanguage(model, language))) return picked
  return (language ? BEST[language]?.id : undefined) ?? WHISPER_BASE
}
