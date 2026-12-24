import { IconBrandClaude, IconBrandDeepseek, IconBrandGithubCopilot, IconBrandGoogle, IconBrandGoogleGemini, IconBrandGrok, IconBrandOpenai, IconBrandQwen } from '@tabler/icons-react'
import type { Dict } from '@/i18n'

/** Everything the app connects to (docs/providers.md). Those without a mark in the app's icon set get their first letter, as there. */
const NAMES = [
  ['ChatGPT', IconBrandOpenai],
  ['Claude', IconBrandClaude],
  ['Google Antigravity', IconBrandGoogle],
  ['Gemini', IconBrandGoogleGemini],
  ['GitHub Copilot', IconBrandGithubCopilot],
  ['Cursor', null],
  ['Ollama', null],
  ['Qwen', IconBrandQwen],
  ['Kimi', null],
  ['LM Studio', null],
  ['OpenRouter', null],
  ['DeepSeek', IconBrandDeepseek],
  ['OpenCode', null],
  ['MiniMax', null],
  ['Mistral', null],
  ['Groq', null],
  ['xAI', IconBrandGrok]
] as const

export function Brands({ t }: { t: Dict['brands'] }): React.JSX.Element {
  return (
    <section className="py-20 md:py-28">
      <h2 className="wrap text-center text-[15px] font-normal text-muted">{t.title}</h2>
      <div className="marquee-lane mt-8">
        <div className="marquee">
          {[0, 1].map((half) => (
            <ul key={half} className="flex flex-none items-center" aria-hidden={half === 1 || undefined}>
              {NAMES.map(([name, Icon]) => (
                <li key={name} className="flex items-center gap-2.5 px-6 text-[19px] font-medium tracking-[-0.02em] text-soft">
                  {Icon ? <Icon size={24} stroke={1.7} aria-hidden="true" /> : <span className="grid size-6 place-items-center rounded-md bg-subtle text-[13px]">{name[0]}</span>}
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
