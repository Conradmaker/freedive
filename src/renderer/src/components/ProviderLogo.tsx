import { IconPlayerPlay, IconServer } from '@tabler/icons-react'
import { compatPresetFor } from '@shared/compat-presets'
import { cx } from './ui'

/** The companies' own marks in one color, from Lobe Icons (THIRD_PARTY_NOTICES.md): they take that of the text around them. */
const FILES = import.meta.glob<string>('../assets/brands/*.svg', { query: '?raw', import: 'default', eager: true })
const BRANDS = new Map<string, string>(Object.entries(FILES).map(([path, svg]) => [path.replace(/^.*\/|\.svg$/g, ''), svg]))

const PROVIDERS: Record<string, string> = {
  openai: 'openai',
  'openai-realtime': 'openai',
  'cli-codex': 'openai',
  anthropic: 'claude',
  'cli-claude': 'claude',
  gemini: 'gemini',
  'gemini-live': 'gemini',
  'gemini-duplex': 'gemini',
  'cli-gemini': 'geminicli',
  'cli-antigravity': 'antigravity',
  'cli-copilot': 'copilot',
  'cli-opencode': 'opencode',
  'cli-cursor': 'cursor',
  'cli-kimi': 'kimi',
  'cli-qwen': 'qwen',
  'cli-grok': 'grok',
  'cli-kiro': 'kiro',
  'cli-devin': 'devin',
  'cli-muse': 'muse',
  'plan-step': 'stepfun',
  'plan-alibaba': 'alibaba',
  'plan-alibaba-coding': 'alibaba',
  'plan-minimax': 'minimax',
  'plan-ollama': 'ollama',
  'plan-kimi': 'kimi',
  'api-openrouter': 'openrouter',
  'api-deepseek': 'deepseek',
  'api-xai': 'xai',
  'api-meta': 'meta',
  'api-zai': 'zai',
  'api-mistral': 'mistral',
  'api-groq': 'groq',
  'api-cerebras': 'cerebras',
  'api-nvidia': 'nvidia'
}

/** A model's own family, by its id or name, whoever serves it. */
const FAMILIES: ReadonlyArray<[RegExp, string]> = [
  [/claude|opus|sonnet|haiku|fable/i, 'claude'],
  [/gemma/i, 'gemma'],
  [/gemini/i, 'gemini'],
  [/deepseek/i, 'deepseek'],
  [/nemotron/i, 'nvidia'],
  [/qwen/i, 'qwen'],
  [/grok/i, 'grok'],
  [/\bmuse\b/i, 'muse'],
  [/llama/i, 'meta'],
  [/\bglm\b/i, 'zai'],
  [/kimi/i, 'kimi'],
  [/minimax/i, 'minimax'],
  [/mistral|ministral|devstral/i, 'mistral'],
  [/\bstep\b/i, 'stepfun'],
  [/\bhy\d|hunyuan/i, 'hunyuan'],
  [/\bmimo\b/i, 'xiaomimimo'],
  [/\bclef\b/i, 'cloudflare'],
  [/\bpplx\b/i, 'perplexity'],
  [/(?:^|\/)(?:gpt|o\d|codex)/i, 'openai']
]

/** The mark for a provider, for the service at an address, or for a model's family when `model` is given. */
export function brandOf(id: string, model?: string, baseUrl?: string): string | undefined {
  const family = model ? FAMILIES.find(([test]) => test.test(model))?.[1] : undefined
  if (family) return family
  if (id !== 'openai-compatible') return PROVIDERS[id]
  const preset = compatPresetFor(baseUrl)
  return preset?.brand ?? (preset && BRANDS.has(preset.id) ? preset.id : undefined)
}

/**
 * Whose model it is, at a glance: the company's mark on a white tile (affectUI Integrations `.ui-as-int-logo`), or its
 * first letter. Black on white, white on black: a list stays quiet. `bare` leaves the tile out, for a line of text.
 */
export function ProviderLogo({
  id,
  label,
  model,
  baseUrl,
  size = 30,
  bare = false
}: {
  id: string
  label?: string
  /** Shows the mark of this model's family instead, when it is known. */
  model?: string
  /** Where "OpenAI-compatible" points: a known service there has its own mark. */
  baseUrl?: string
  size?: number
  bare?: boolean
}): React.JSX.Element {
  const name = brandOf(id, model, baseUrl)
  const brand = name ? BRANDS.get(name) : undefined
  const Icon = brand || model ? undefined : id === 'demo' ? IconPlayerPlay : id === 'openai-compatible' ? IconServer : undefined
  const glyph = bare ? size : Math.round(size * 0.6)
  return (
    <span
      className={cx('provider-logo', bare && 'is-bare', name === 'xiaomimimo' && 'is-wide')}
      style={{ width: size, height: size, fontSize: Math.round(glyph * 0.8), ['--glyph' as string]: `${glyph}px` }}
      // Drawn, not written: a letter in the text would become part of the button's name.
      data-letter={brand || Icon ? undefined : (label ?? id).trim().charAt(0).toUpperCase()}
      aria-hidden="true"
    >
      {Icon ? <Icon size={glyph} /> : brand && <span dangerouslySetInnerHTML={{ __html: brand }} />}
    </span>
  )
}
