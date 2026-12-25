import { FACT_MAX, type MemoryFact } from '@shared/facts'
import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n'
import { ModelSwitcher } from './ModelSwitcher'
import { PageGroup, PageRow } from './Page'
import { Switch } from './ui'

const MAX_NOTES = 10
const NOTE_MAX = 200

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

/** What a change saves: only the list it touched. */
type MemoryPatch = { memory?: string[]; facts?: MemoryFact[] }

/** A line being written: a note (its index, or -1 for a new one) or a learned fact (its id: more may be learned meanwhile). */
type Draft = { at: number | string; text: string; was?: string }

/**
 * affectUI Memory Panel (Clean): what Freedive was asked to remember, then what it picked up by itself. Each line
 * edits in place or is forgotten from its row; the foot adds a note and says how full the notes are, and the head
 * offers Reset or, after a forget, Undo.
 */
export function MemoryPanel({
  notes,
  facts,
  learn,
  onChange,
  onLearn
}: {
  notes: string[]
  facts: MemoryFact[]
  learn: boolean
  onChange: (patch: MemoryPatch) => void
  onLearn: (learn: boolean) => void
}): React.JSX.Element {
  const t = useT()
  const factsId = useId()
  const [draft, setDraft] = useState<Draft | null>(null)
  // What a forget took away: one line (shown in the caption) or all of them.
  const [undo, setUndo] = useState<(MemoryPatch & { line?: string }) | null>(null)
  // Each change removes the control in focus; the keyboard goes where the next move is.
  const root = useRef<HTMLElement>(null)
  const focusNext = useRef<string | undefined>(undefined)
  // The saved lines come back a render later, so the target is kept until it is there.
  useEffect(() => {
    const target = focusNext.current && root.current?.querySelector<HTMLElement>(focusNext.current)
    if (!target) return
    target.focus()
    focusNext.current = undefined
  })
  // Out of the editor: back to that line's Edit, or to New memory for another.
  const back = (from: Draft | null): string => (from && from.at !== -1 ? `[data-line="${from.at}"] .mem-icon` : '.mem-add')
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

  const change = (patch: MemoryPatch, forgot?: { line?: string }): void => {
    // A forget offers Undo; an undo puts Reset back.
    focusNext.current = forgot ? '.mem-action-undo' : draft ? back(draft) : '.mem-action'
    setUndo(forgot ? { ...(patch.memory && { memory: notes }), ...(patch.facts && { facts }), ...forgot } : null)
    setDraft(null)
    onChange(patch)
  }

  const restore = ({ memory, facts: before }: MemoryPatch): void =>
    change({
      ...(memory && { memory }),
      // What was learned since the forget stays.
      ...(before && { facts: [...before, ...facts.filter((fact) => !before.some((old) => old.id === fact.id))] })
    })

  const save = (): void => {
    const text = draft?.text.trim()
    if (!draft || !text) return
    if (typeof draft.at === 'string') change({ facts: facts.map((fact) => (fact.id === draft.at ? { ...fact, text } : fact)) })
    else change({ memory: [...new Set(draft.at < 0 ? [...notes, text] : notes.map((note, index) => (index === draft.at ? text : note)))] })
  }

  const editor = (
    <>
      <textarea
        className="mem-edit"
        rows={1}
        maxLength={typeof draft?.at === 'string' ? FACT_MAX : NOTE_MAX}
        autoFocus
        onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
        value={draft?.text ?? ''}
        placeholder={t('settings', 'memoryPlaceholder')}
        aria-label={draft?.was ? t('settings', 'memoryEdit', { note: draft.was }) : t('settings', 'memoryNew')}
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

  const row = (at: number | string, text: string, forget: () => void, tag?: string): React.JSX.Element => (
    <li key={at} className="mem-item" data-line={at} data-editing={draft?.at === at || undefined}>
      {draft?.at === at ? (
        editor
      ) : (
        <>
          <p className="mem-text">
            {text}
            {tag && (
              <>
                {' '}
                <span className="mem-tag">{tag}</span>
              </>
            )}
          </p>
          <span className="mem-acts">
            <button type="button" className="mem-icon" aria-label={t('settings', 'memoryEdit', { note: text })} onClick={() => setDraft({ at, text, was: text })}>
              <Glyph d={EDIT} />
            </button>
            <button type="button" className="mem-icon mem-icon-forget" aria-label={t('settings', 'memoryForget', { note: text })} onClick={forget}>
              <Glyph d={FORGET} />
            </button>
          </span>
        </>
      )}
    </li>
  )

  // "Forgot “{note}”" split around the note, so only the note is cut short.
  const [before, after] = t('settings', 'memoryForgot', { note: '\u0000' }).split('\u0000')

  return (
    <PageGroup
      sectionRef={root}
      testId="settings-memory"
      title={t('settings', 'memoryLabel')}
      sub={t('settings', 'memoryDesc')}
      aside={
        undo ? (
          <button type="button" className="mem-action mem-action-undo" onClick={() => restore(undo)}>
            <Glyph d={UNDO} />
            {t('settings', 'memoryUndo')}
          </button>
        ) : (
          notes.length + facts.length > 0 && (
            <button
              type="button"
              className="mem-action"
              onClick={() => change({ ...(notes.length > 0 && { memory: [] }), ...(facts.length > 0 && { facts: [] }) }, {})}
            >
              {t('settings', 'memoryReset')}
            </button>
          )
        )
      }
    >
      <div className="page-card">
        <Switch label={t('settings', 'learnFactsLabel')} description={t('settings', 'learnFactsDesc')} checked={learn} onChange={onLearn} />
        {learn && (
          <PageRow label={t('settings', 'learnFactsModel')}>
            <ModelSwitcher look="field" view="side" />
          </PageRow>
        )}
      </div>
      <div className="mem">
      <ul className="mem-list">
        {/* By place, not text: a saved edit keeps its row, and its Edit button keeps focus. */}
        {notes.map((note, index) => row(index, note, () => change({ memory: notes.filter((other) => other !== note) }, { line: note })))}
        {notes.length + facts.length === 0 && draft?.at !== -1 && <li className="mem-empty">{t('settings', 'memoryEmpty')}</li>}
      </ul>

      <div className="mem-foot">
        {draft?.at === -1 ? (
          <div className="mem-new">{editor}</div>
        ) : (
          <button type="button" className="mem-add" disabled={notes.length >= MAX_NOTES} onClick={() => setDraft({ at: -1, text: '' })}>
            <Glyph d={ADD} />
            {t('settings', 'memoryNew')}
          </button>
        )}
        <span className="mem-caption" aria-live="polite">
          {undo?.line !== undefined ? (
            <span key={undo.line} className="mem-swap mem-forgot">
              <span className="mem-flat">{before}</span>
              <b className="mem-quote">{undo.line}</b>
              <span className="mem-flat">{after}</span>
            </span>
          ) : undo ? (
            <span key="all" className="mem-swap">
              {t('settings', 'memoryForgotAll', { count: (undo.memory?.length ?? 0) + (undo.facts?.length ?? 0) })}
            </span>
          ) : (
            <span key="count" className="mem-swap">
              {t('settings', 'memoryCount', { count: notes.length })}
            </span>
          )}
        </span>
      </div>

      {facts.length > 0 && (
        <div className="mem-facts">
          <h3 id={factsId}>{t('settings', 'memoryFacts')}</h3>
          <ul className="mem-list" aria-labelledby={factsId}>
            {facts.map((fact) =>
              row(
                fact.id,
                fact.text,
                () => change({ facts: facts.filter((other) => other.id !== fact.id) }, { line: fact.text }),
                fact.from === 'habit' ? t('settings', 'memoryHabit') : undefined
              )
            )}
          </ul>
        </div>
      )}
      </div>
    </PageGroup>
  )
}
