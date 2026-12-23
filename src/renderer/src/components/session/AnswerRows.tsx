import { useEffect } from 'react'
import { useOptionalT } from '../../i18n'
import { useAppStore } from '../../store/app-store'

/** Digits typed into a field are words of an answer; the engine reads a lone "2" as the second row there too. */
const inField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/** affectUI Decision Card's rows: the answers a question offers, by click, by number key or by saying one. */
export function AnswerRows({ options, onOther }: { options: readonly string[]; onOther?: () => void }): React.JSX.Element {
  const t = useOptionalT()
  const sendText = useAppStore((state) => state.sendText)
  useEffect(() => {
    const pick = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat || inField(event.target)) return
      const option = /^[1-4]$/.test(event.key) ? options[Number(event.key) - 1] : undefined
      if (!option) return
      event.preventDefault()
      void sendText(option)
    }
    window.addEventListener('keydown', pick)
    return () => window.removeEventListener('keydown', pick)
  }, [options, sendText])
  return (
    <ol className="answers" data-testid="answers">
      {options.map((option, index) => (
        <li key={option}>
          <button type="button" className="answer" onClick={() => void sendText(option)}>
            <span className="answer-number" aria-hidden="true">
              {index + 1}
            </span>
            <span className="answer-text">{option}</span>
          </button>
        </li>
      ))}
      {onOther && (
        <li>
          <button type="button" className="answer is-other" onClick={onOther} data-testid="answer-other">
            <span className="answer-number" aria-hidden="true">
              {options.length + 1}
            </span>
            <span className="answer-text">{t('session', 'answerOther')}</span>
          </button>
        </li>
      )}
    </ol>
  )
}

/** affectUI Decision Card: a question with its answers, above the box you may answer in your own words. */
export function DecisionCard({ question, options }: { question: string; options: readonly string[] }): React.JSX.Element {
  const t = useOptionalT()
  return (
    <section className="decision" data-testid="decision-card" aria-label={t('session', 'answerNeeded')}>
      <div className="decision-head">
        <span className="decision-tag">{t('session', 'answerNeeded')}</span>
        <span className="decision-hint">{t('session', 'answerHint')}</span>
      </div>
      <p className="decision-question" data-testid="completion-summary">{question}</p>
      <AnswerRows options={options} onOther={() => document.querySelector<HTMLTextAreaElement>('.composer-input')?.focus()} />
    </section>
  )
}
