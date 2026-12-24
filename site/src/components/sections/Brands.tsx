import type { Dict } from '@/i18n'

/** What the app connects to (docs/providers.md), with the app's own one-color marks (public/brands, THIRD_PARTY_NOTICES.md). */
const NAMES = [
  ['ChatGPT', 'openai'],
  ['Claude', 'claude'],
  ['Gemini', 'gemini'],
  ['GitHub Copilot', 'copilot'],
  ['Cursor', 'cursor'],
  ['Ollama', 'ollama'],
  ['OpenCode', 'opencode'],
  ['OpenRouter', 'openrouter'],
  ['DeepSeek', 'deepseek'],
  ['Grok', 'grok'],
  ['Kimi', 'kimi'],
  ['Qwen', 'qwen'],
  ['Z.ai', 'zai'],
  ['MiniMax', 'minimax'],
  ['Google Antigravity', 'antigravity'],
  ['StepFun', 'stepfun'],
  ['Muse Code', 'muse'],
  ['Kiro', 'kiro'],
  ['Devin', 'devin'],
  ['Mistral', 'mistral'],
  ['Groq', 'groq'],
  ['Cerebras', 'cerebras'],
  ['NVIDIA', 'nvidia'],
  ['LM Studio', 'lmstudio']
] as const

export function Brands({ t }: { t: Dict['brands'] }): React.JSX.Element {
  return (
    <section className="py-20 md:py-28">
      <h2 className="wrap text-center text-[15px] font-normal text-muted">{t.title}</h2>
      <div className="marquee-lane mt-8">
        <div className="marquee">
          {[0, 1].map((half) => (
            <ul key={half} aria-hidden={half === 1 || undefined}>
              {NAMES.map(([name, mark]) => (
                <li key={name} className="flex items-center gap-2.5 px-6 text-[19px] font-medium tracking-[-0.02em] text-soft">
                  <span aria-hidden="true" className="size-6 flex-none bg-current" style={{ mask: `url(/brands/${mark}.svg) center / contain no-repeat` }} />
                  <span className="whitespace-nowrap">{name}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  )
}
