import { IconBookmark, IconCheck, IconCircleCheck, IconInfoCircle, IconMessageCircle, IconPlayerStop } from '@tabler/icons-react'
import { useState } from 'react'
import type { SessionDoneVerification } from '@shared/events'
import { useOptionalT } from '../../i18n'
import { formatElapsed } from '../../lib/format'
import { localizeSessionText } from '../../lib/session-text'
import { useAppStore } from '../../store/app-store'
import { Button } from '../ui'

// affectUI Message Actions' 16px glyphs (copy and copied are solid, the rest are lines).
const Glyph = ({ d, solid }: { d: string; solid?: boolean }): React.JSX.Element => (
  <svg viewBox="0 0 16 16" className="mac-glyph" data-solid={solid || undefined} aria-hidden="true">
    <path d={d} />
  </svg>
)
const COPY =
  'M5.5 2A1.5 1.5 0 0 0 4 3.5V4h5A3 3 0 0 1 12 7v5h.5a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 12.5 2h-7ZM3.5 5A1.5 1.5 0 0 0 2 6.5v6A1.5 1.5 0 0 0 3.5 14H9a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 9 5H3.5Z'
const COPIED =
  'M1.5 8a6.5 6.5 0 1 1 13 0 6.5 6.5 0 0 1-13 0Zm8.9-1.2a.5.5 0 0 0-.8-.6L7.44 9.23 6.35 8.15a.5.5 0 1 0-.7.7l1.5 1.5a.5.5 0 0 0 .76-.06l2.5-3.5Z'
const AGAIN = 'M13 8a5 5 0 1 1-1.46-3.54M13 2.5v2.5h-2.5'
// The speaker: a solid body with two thin sound waves.
const Speaker = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" className="mac-glyph" aria-hidden="true">
    <path className="mac-fill" d="M7.4 3.2a.6.6 0 0 1 1 .46v8.68a.6.6 0 0 1-1 .46L4.6 10.5H3A1.5 1.5 0 0 1 1.5 9V7A1.5 1.5 0 0 1 3 5.5h1.6l2.8-2.3Z" />
    <path d="M10.6 6.2a2.6 2.6 0 0 1 0 3.6M12.4 4.4a5.2 5.2 0 0 1 0 7.2" />
  </svg>
)
const DETAILS = 'M4 2.5h8A1.5 1.5 0 0 1 13.5 4v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V4A1.5 1.5 0 0 1 4 2.5ZM9.5 2.5v11'

const VERIFICATION_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneVerified',
  unverified: 'doneUnverified',
  asked: 'doneAsked',
  stopped: 'doneStopped',
  rehearsed: 'doneRehearsed'
}

const VERDICT_ICON: Record<SessionDoneVerification, React.JSX.Element> = {
  verified: <IconCircleCheck size={16} aria-hidden="true" />,
  unverified: <IconInfoCircle size={16} aria-hidden="true" />,
  asked: <IconMessageCircle size={16} aria-hidden="true" />,
  stopped: <IconPlayerStop size={16} aria-hidden="true" />,
  rehearsed: <IconInfoCircle size={16} aria-hidden="true" />
}

// The mark in front answers "Did it work?", so the line itself can be what was done. Words for the verdict only where
// there is a doubt (not confirmed, stopped early) or nothing else to say.
const VERDICT_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneSummaryVerified',
  unverified: 'doneSummaryUnverified',
  asked: 'doneSummaryAsked',
  stopped: 'doneSummaryStopped',
  rehearsed: 'doneSummaryRehearsed'
}

export function DoneCard({
  text,
  verification,
  elapsedMs,
  instruction,
  quiet,
  onOpenInspector,
  correction,
  onRemember
}: {
  text: string
  verification?: SessionDoneVerification
  elapsedMs?: number
  /** What the user asked for this run: Run again sends it once more. */
  instruction?: string
  /** An older answer: its bar stays dim until pointed at. */
  quiet?: boolean
  onOpenInspector?: () => void
  correction?: string
  onRemember?: (text: string) => void
}): React.JSX.Element {
  const tr = useOptionalT()
  const t = (key: string, params?: Record<string, string | number>): string => tr('session', key, params)
  // After a rehearsal the model's "Sent the reply" never happened: the verdict alone says what did (as the panel does).
  const summary = verification === 'rehearsed' ? '' : localizeSessionText(text, t)
  const label = verification ? t(VERIFICATION_KEY[verification]) : t('headerDone')
  const verdict = verification ? t(VERDICT_KEY[verification]) : t('doneSummaryDone')
  // An instant command has no words of its own: the verdict says it all, so Copy and Read aloud use it.
  const detail = summary || verdict
  const [remembered, setRemembered] = useState(false)
  const [copied, setCopied] = useState(false)
  const [spins, setSpins] = useState(0)
  const sendText = useAppStore((state) => state.sendText)
  const readAloud = useAppStore((state) => state.readAloud)
  const reading = useAppStore((state) => Boolean(detail.trim()) && state.speaking === detail.trim())
  const readLabel = reading ? t('doneStopReading') : t('doneReadAloud')

  const doubt = summary && (verification === 'unverified' || verification === 'stopped') ? verdict : ''

  // affectUI AI Chat / Agents: the answer is plain text in the thread, its next steps quiet pill chips.
  return (
    <section className="done" data-testid="done-card" data-verification={verification} aria-label={label}>
      <p className="done-verdict">
        {VERDICT_ICON[verification ?? 'verified']}
        {summary ? <span data-testid="completion-summary">{summary}</span> : <span>{verdict}</span>}
        {typeof elapsedMs === 'number' && elapsedMs >= 1000 && <span className="done-elapsed">{formatElapsed(elapsedMs)}</span>}
      </p>
      {doubt && <p className="done-note">{doubt}</p>}
      {correction && onRemember && (
        <div className="done-remember" data-testid="done-remember">
          <span className="done-remember-text">
            {t('doneRememberPrompt')} <q>{correction}</q>
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={remembered}
            icon={remembered ? <IconCheck size={13} aria-hidden="true" /> : <IconBookmark size={13} aria-hidden="true" />}
            onClick={() => {
              onRemember(correction)
              setRemembered(true)
            }}
          >
            {remembered ? t('doneRemembered') : t('doneRemember')}
          </Button>
        </div>
      )}
      {/* affectUI Message Actions: the quiet bar under an answer. New session and the next
          instruction already live in the header and the composer, so they are not repeated here. */}
      <div className="mac" data-quiet={quiet || undefined} data-testid="done-actions">
        <span className="mac-item" data-flash={copied || undefined}>
          <button
            type="button"
            className="mac-btn"
            data-done={copied || undefined}
            aria-label={copied ? t('doneCopied') : t('doneCopy')}
            onClick={() =>
              void navigator.clipboard?.writeText(detail).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1600)
              })
            }
          >
            <span className="mac-morph">
              <span className="mac-layer" data-on={!copied || undefined}>
                <Glyph d={COPY} solid />
              </span>
              <span className="mac-layer" data-on={copied || undefined}>
                <Glyph d={COPIED} solid />
              </span>
            </span>
          </button>
          <span className="mac-tip" aria-hidden="true">
            {copied ? t('doneCopied') : t('doneCopy')}
          </span>
        </span>
        {/* A question gets an answer, not the same request again. */}
        {instruction && verification !== 'asked' && (
          <span className="mac-item">
            <button
              type="button"
              className="mac-btn"
              aria-label={t('doneRunAgain')}
              onClick={() => {
                setSpins((count) => count + 1)
                void sendText(instruction)
              }}
            >
              <span key={spins} className="mac-spin" data-spin={spins > 0 || undefined}>
                <Glyph d={AGAIN} />
              </span>
            </button>
            <span className="mac-tip" aria-hidden="true">
              {t('doneRunAgain')}
            </span>
          </span>
        )}
        {/* Read aloud: the speaker turns into a small equalizer while it speaks; a second press stops it. */}
        <span className="mac-item">
          <button type="button" className="mac-btn" aria-pressed={reading} aria-label={readLabel} onClick={() => readAloud(detail.trim())}>
            <span className="mac-morph">
              <span className="mac-layer" data-on={!reading || undefined}>
                <Speaker />
              </span>
              <span className="mac-layer mac-eq" data-on={reading || undefined}>
                <i />
                <i />
                <i />
                <i />
              </span>
            </span>
          </button>
          <span className="mac-tip" aria-hidden="true">
            {readLabel}
          </span>
        </span>
        {/* Left out while the details panel is already open. */}
        {onOpenInspector && (
          <span className="mac-item">
            <button type="button" className="mac-btn" aria-label={t('viewInInspector')} onClick={onOpenInspector}>
              <Glyph d={DETAILS} />
            </button>
            <span className="mac-tip" aria-hidden="true">
              {t('viewInInspector')}
            </span>
          </span>
        )}
      </div>
    </section>
  )
}
