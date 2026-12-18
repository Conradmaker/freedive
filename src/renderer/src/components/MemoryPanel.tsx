import { useEffect, useRef, useState } from 'react'
import { IconInfoCircle } from '@tabler/icons-react'
import { useT } from '../i18n'

const MAX_NOTES = 10

// affectUI Memory Panel's 16px line glyphs.
const Glyph = ({ d }: { d: string }): React.JSX.Element => (
  <svg viewBox="0 0 16 16" className="mem-glyph" aria-hidden="true">
    <path d={d} />
  </svg>
)
const EDIT = 'M9.8 3.7l2.5 2.5M3 13l.6-3 6.9-6.9a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2L6 12.4 3 13Z'
const FORGET = 'M2.5 4.5h11M6.5 4.5V3.2a.7.7 0 0 1 .7-.7h1.6a.7.7 0 0 1 .7.7v1.3M4 4.5l.6 8a1.1 1.1 0 0 0 1.1 1h4.6a1.1 1.1 0 0 0 1.1-1l.6-8M6.8 7.2v3.6M9.2 7.2v3.6'
const UNDO = 'M5.5 3.5 3 6l2.5 2.5M3.2 6h6.3a3.5 3.5 0 0 1 0 7H7'
const ADD = 'M8 3.5v9M3.5 8h9'

/** A note being written: an existing one (its index) or a new one (-1). */
type Draft = { index: number; text: string }

/**
 * affectUI Memory Panel (Clean): what Freedive was asked to remember. Each note
 * edits in place or is forgotten from its row; the foot says how full memory is
 * and, after a forget, offers Undo.
 */
export function MemoryPanel({ notes, onChange }: { notes: string[]; onChange: (next: string[]) => void }): React.JSX.Element {
  const t = useT()
  const [draft, setDraft] = useState<Draft | null>(null)
  // What a forget replaced: one note (shown in the caption) or all of them.
  const [undo, setUndo] = useState<{ notes: string[]; note?: string } | null>(null)
  // Each change removes the control in focus; the keyboard goes where the next move is.
  const root = useRef<HTMLElement>(null)
  const focusNext = useRef<string | undefined>(undefined)
  // The saved notes come back a render later, so the target is kept until it is there.
  useEffect(() => {
    const target = focusNext.current && root.current?.querySelector<HTMLElement>(focusNext.current)
    if (!target) return
    target.focus()
    focusNext.current = undefined
  })
  // Out of the editor: back to that note's Edit, or to New memory for another.
  const back = (from: Draft | null): string => (from && from.index >= 0 ? `.mem-item:nth-child(${from.index + 1}) .mem-icon` : '.mem-add')
  const close = (): void => {
    focusNext.current = back(draft)
    setDraft(null)
  }

  // Undo stays on the tray for a while, like a toast.
  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(timer)
  }, [undo])

  const change = (next: string[], forgot?: { note?: string }): void => {
    // A forget offers Undo; an undo puts Reset back.
    focusNext.current = forgot ? '.mem-action-undo' : draft ? back(draft) : '.mem-action'
    setUndo(forgot ? { notes, ...forgot } : null)
    setDraft(null)
    onChange([...new Set(next)])
  }

  const save = (): void => {
    const text = draft?.text.trim()
    if (!draft || !text) return
    change(draft.index < 0 ? [...notes, text] : notes.map((note, index) => (index === draft.index ? text : note)))
  }

  const editor = (
    <>
      <textarea
        className="mem-edit"
        rows={1}
        maxLength={200}
        autoFocus
        onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
        value={draft?.text ?? ''}
        placeholder={t('settings', 'memoryPlaceholder')}
        aria-label={t('settings', 'memoryNew')}
        onChange={(event) => setDraft((current) => current && { ...current, text: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            save()
          }
        }}
      />
      <div className="mem-edit-acts">
        <button type="button" className="mem-text-btn" onClick={close}>
          {t('common', 'cancel')}
        </button>
        <button type="button" className="mem-text-btn mem-text-btn-main" disabled={!draft?.text.trim()} onClick={save}>
          {t('common', 'save')}
        </button>
      </div>
    </>
  )

  // "Forgot “{note}”" split around the note, so only the note is cut short.
  const [before, after] = t('settings', 'memoryForgot', { note: '\u0000' }).split('\u0000')

  return (
    <section ref={root} className="mem" data-testid="settings-memory" aria-labelledby="mem-title">
      <div className="mem-head">
        <h3 id="mem-title" className="mem-title">
          {t('settings', 'memoryLabel')}
        </h3>
        <span className="mem-count">{notes.length}</span>
      </div>
      <p className="mem-note">
        <IconInfoCircle size={16} stroke={1.25} aria-hidden="true" />
        {t('settings', 'memoryDesc')}
      </p>

      <ul className="mem-list">
        {notes.map((note, index) => (
          // By place, not text: a saved edit keeps its row, and its Edit button keeps focus.
          <li key={index} className="mem-item" data-editing={draft?.index === index || undefined}>
            {draft?.index === index ? (
              editor
            ) : (
              <>
                <p className="mem-text">{note}</p>
                <span className="mem-acts">
                  <button
                    type="button"
                    className="mem-icon"
                    aria-label={t('settings', 'memoryEdit', { note })}
                    onClick={() => setDraft({ index, text: note })}
                  >
                    <Glyph d={EDIT} />
                  </button>
                  <button
                    type="button"
                    className="mem-icon mem-icon-forget"
                    aria-label={t('settings', 'memoryForget', { note })}
                    onClick={() => change(notes.filter((other) => other !== note), { note })}
                  >
                    <Glyph d={FORGET} />
                  </button>
                </span>
              </>
            )}
          </li>
        ))}
        {notes.length === 0 && draft?.index !== -1 && <li className="mem-empty">{t('settings', 'memoryEmpty')}</li>}
      </ul>

      {notes.length < MAX_NOTES && (
        <div className="mem-bottom">
          {draft?.index === -1 ? (
            <div className="mem-new">{editor}</div>
          ) : (
            <button type="button" className="mem-add" onClick={() => setDraft({ index: -1, text: '' })}>
              <Glyph d={ADD} />
              {t('settings', 'memoryNew')}
            </button>
          )}
        </div>
      )}

      <div className="mem-foot">
        <span className="mem-caption" aria-live="polite">
          {undo?.note !== undefined ? (
            <span key={undo.note} className="mem-swap mem-forgot">
              <span className="mem-flat">{before}</span>
              <b className="mem-quote">{undo.note}</b>
              <span className="mem-flat">{after}</span>
            </span>
          ) : undo ? (
            <span key="all" className="mem-swap">
              {t('settings', 'memoryForgotAll', { count: undo.notes.length })}
            </span>
          ) : (
            <span key="count" className="mem-swap">
              {t('settings', 'memoryCount', { count: notes.length })}
            </span>
          )}
        </span>
        {undo ? (
          <button type="button" className="mem-action mem-action-undo" onClick={() => change(undo.notes)}>
            <Glyph d={UNDO} />
            {t('settings', 'memoryUndo')}
          </button>
        ) : (
          notes.length > 0 && (
            <button type="button" className="mem-action" onClick={() => change([], {})}>
              {t('settings', 'memoryReset')}
            </button>
          )
        )}
      </div>
    </section>
  )
}
