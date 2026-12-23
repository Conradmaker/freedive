import {
  IconBrandClaude,
  IconBrandDeepseek,
  IconBrandGithubCopilot,
  IconBrandGoogle,
  IconBrandGoogleGemini,
  IconBrandGrok,
  IconBrandMeta,
  IconBrandOpenai,
  IconBrandQwen,
  IconPlayerPlay,
  IconServer
} from '@tabler/icons-react'
import { cx } from './ui'

type Mark = { icon: typeof IconBrandOpenai; tone?: 'claude' | 'gemini' | 'qwen' | 'deepseek' | 'meta' } | { letter: string }

const OPENAI: Mark = { icon: IconBrandOpenai }
const CLAUDE: Mark = { icon: IconBrandClaude, tone: 'claude' }
const GEMINI: Mark = { icon: IconBrandGoogleGemini, tone: 'gemini' }
const QWEN: Mark = { icon: IconBrandQwen, tone: 'qwen' }

const PROVIDERS: Record<string, Mark> = {
  demo: { icon: IconPlayerPlay },
  'openai-compatible': { icon: IconServer },
  openai: OPENAI,
  'openai-realtime': OPENAI,
  'cli-codex': OPENAI,
  anthropic: CLAUDE,
  'cli-claude': CLAUDE,
  gemini: GEMINI,
  'gemini-live': GEMINI,
  'gemini-duplex': GEMINI,
  'cli-gemini': GEMINI,
  'cli-antigravity': { icon: IconBrandGoogle },
  'cli-copilot': { icon: IconBrandGithubCopilot },
  'cli-qwen': QWEN,
  'plan-alibaba': QWEN,
  'plan-alibaba-coding': QWEN
}

/** A model's own family, by its id, when a plan serves other companies' models. */
const FAMILIES: Array<[RegExp, Mark]> = [
  [/claude|opus|sonnet|haiku|fable/i, CLAUDE],
  [/gemini|gemma/i, GEMINI],
  [/^(?:openai\/)?(?:gpt|o\d|codex)/i, OPENAI],
  [/deepseek/i, { icon: IconBrandDeepseek, tone: 'deepseek' }],
  [/qwen/i, QWEN],
  [/grok/i, { icon: IconBrandGrok }],
  [/llama/i, { icon: IconBrandMeta, tone: 'meta' }]
]

function markOf(id: string, label: string | undefined, model: string | undefined): Mark {
  const family = model ? FAMILIES.find(([test]) => test.test(model))?.[1] : undefined
  if (family) return family
  const known = PROVIDERS[id]
  if (known) return known
  return { letter: (label ?? id).trim().charAt(0).toUpperCase() }
}

/**
 * Whose model it is, at a glance: the company's mark on a white tile (affectUI Integrations `.ui-as-int-logo`), or its
 * first letter. The logos are the only color in a list. `bare` leaves the tile out, for a line of text.
 */
export function ProviderLogo({
  id,
  label,
  model,
  size = 30,
  bare = false
}: {
  id: string
  label?: string
  /** Shows the mark of this model's family instead, when it is known. */
  model?: string
  size?: number
  bare?: boolean
}): React.JSX.Element {
  const mark = markOf(id, label, model)
  const glyph = bare ? size : Math.round(size * 0.6)
  return (
    <span
      className={cx('provider-logo', bare && 'is-bare', 'tone' in mark && mark.tone && `is-${mark.tone}`)}
      style={{ width: size, height: size, fontSize: Math.round(glyph * 0.8) }}
      // Drawn, not written: a letter in the text would become part of the button's name.
      data-letter={'letter' in mark ? mark.letter : undefined}
      aria-hidden="true"
    >
      {'icon' in mark && <mark.icon size={glyph} />}
    </span>
  )
}
