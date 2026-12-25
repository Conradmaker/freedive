import { IconCheck, IconSearch } from '@tabler/icons-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { foldRows, searchModels, type ModelGroup, type ModelRow } from '../lib/model-list'
import { cx } from './ui'

const TIER_KEY = {
  realtime: 'modelTierRealtime',
  'ultra-fast': 'modelTierUltraFast',
  fast: 'modelTierFast',
  deep: 'modelTierDeep'
} as const

/** The rows of a group and, after them, the line that unfolds the rest. */
type Item = { key: string; group: string; row?: ModelRow; count?: number }

/**
 * A list of models one can search and walk with the arrow keys (affectUI Command Menu): the focus stays in the search
 * field, Enter picks the marked row. Without a search field the list itself takes the focus.
 */
export function ModelRows({
  groups,
  label,
  onPick,
  search = false,
  searchLabel,
  autoFocus = false,
  headings = true,
  disabled = false,
  empty
}: {
  groups: ModelGroup[]
  label: string
  onPick: (row: ModelRow) => void
  search?: boolean
  /** What the search field asks for, when it is not models and providers. */
  searchLabel?: string
  autoFocus?: boolean
  headings?: boolean
  disabled?: boolean
  /** Shown under the rows when there is nothing to choose from yet. */
  empty?: string
}): React.JSX.Element {
  const t = useT()
  const id = useId()
  const [query, setQuery] = useState('')
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const [marked, setMarked] = useState<string>()
  const list = useRef<HTMLDivElement | null>(null)
  const input = useRef<HTMLInputElement | null>(null)
  const searching = query.trim().length > 0

  const shown = useMemo(
    () =>
      searchModels(groups, query).map((group) => {
        const rows = searching || unfolded.has(group.key) ? group.rows : foldRows(group.rows)
        return { ...group, rows, hidden: group.rows.length - rows.length, total: group.rows.length }
      }),
    [groups, query, searching, unfolded]
  )
  const items = shown.flatMap((group): Item[] => [
    ...group.rows.map((row) => ({ key: row.key, group: group.key, row })),
    ...(group.hidden > 0 ? [{ key: `more:${group.key}`, group: group.key, count: group.total }] : [])
  ])
  const fallback = (searching ? undefined : items.find((item) => item.row?.current)) ?? items[0]
  const at = Math.max(0, items.findIndex((item) => item.key === (marked ?? fallback?.key)))
  const active = items[at]
  const optionId = (key: string): string => `${id}-${items.findIndex((item) => item.key === key)}`

  useEffect(() => {
    if (autoFocus) (input.current ?? list.current)?.focus({ preventScroll: true })
  }, [autoFocus])

  // Only this list scrolls: `scrollIntoView` would move the page around it as well.
  const reveal = (key: string | undefined): void => {
    const box = list.current
    const row = Array.from(box?.querySelectorAll<HTMLElement>('[data-key]') ?? []).find((element) => element.dataset['key'] === key)
    if (!box || !row) return
    const head = headings ? 28 : 0
    if (row.offsetTop - head < box.scrollTop) box.scrollTop = row.offsetTop - head
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight + 4
  }
  const currentKey = items.find((item) => item.row?.current)?.key
  useLayoutEffect(() => reveal(currentKey), []) // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (item: Item | undefined): void => {
    if (!item || disabled) return
    if (item.row) {
      onPick(item.row)
      return
    }
    const all = groups.find((group) => group.key === item.group)?.rows ?? []
    const seen = new Set(shown.find((group) => group.key === item.group)?.rows.map((row) => row.key))
    setUnfolded(new Set([...unfolded, item.group]))
    setMarked(all.find((row) => !seen.has(row.key))?.key)
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    // An unfinished Korean or Japanese syllable takes these keys itself.
    if (event.nativeEvent.isComposing || items.length === 0) return
    const to =
      event.key === 'ArrowDown' ? (at + 1) % items.length
      : event.key === 'ArrowUp' ? (at - 1 + items.length) % items.length
      : event.key === 'PageDown' ? Math.min(items.length - 1, at + 8)
      : event.key === 'PageUp' ? Math.max(0, at - 8)
      : undefined
    if (to !== undefined) {
      event.preventDefault()
      setMarked(items[to]!.key)
      reveal(items[to]!.key)
    } else if (event.key === 'Enter' || (event.key === ' ' && !search)) {
      event.preventDefault()
      choose(active)
    }
  }

  const facts = (row: ModelRow): React.JSX.Element | null => {
    if (row.result) {
      return (
        <span className="model-row-speed is-measured" title={row.resultTitle ?? t('session', 'modelComboTitle')}>
          {row.result}
        </span>
      )
    }
    if (row.ms !== undefined) {
      return (
        <span className="model-row-speed is-measured" title={t('session', 'modelSpeedTitle')}>
          {t('session', 'modelSpeed', { seconds: (row.ms / 1000).toFixed(1) })}
        </span>
      )
    }
    return row.tier ? <span className="model-row-speed">{t('session', TIER_KEY[row.tier])}</span> : null
  }

  const combobox = {
    'aria-activedescendant': active ? optionId(active.key) : undefined,
    'aria-controls': `${id}-list`
  }

  return (
    <>
      {search && (
        <div className="model-list-search">
          <IconSearch size={16} aria-hidden="true" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            {...combobox}
            aria-label={searchLabel ?? t('session', 'modelSearch')}
            placeholder={searchLabel ?? t('session', 'modelSearch')}
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setMarked(undefined)
              if (list.current) list.current.scrollTop = 0
            }}
            onKeyDown={onKeyDown}
            data-testid="model-search"
          />
        </div>
      )}
      <div
        ref={list}
        id={`${id}-list`}
        className="model-list-rows"
        role="listbox"
        aria-label={label}
        aria-disabled={disabled || undefined}
        hidden={items.length === 0}
        data-testid="model-rows"
        {...(search ? {} : { tabIndex: 0, 'aria-activedescendant': combobox['aria-activedescendant'], onKeyDown })}
      >
        {shown.map((group, index) => (
          <div key={group.key} role="group" aria-labelledby={headings ? `${id}-head-${index}` : undefined} aria-label={headings ? undefined : group.label} data-group={group.key}>
            {headings && (
              <div id={`${id}-head-${index}`} className="model-list-head">
                {group.label}
              </div>
            )}
            {group.rows.map((row) => (
              <div
                key={row.key}
                id={optionId(row.key)}
                role="option"
                aria-selected={row.current}
                aria-disabled={disabled || undefined}
                data-key={row.key}
                className={cx('model-list-row', row.current && 'is-current', active?.key === row.key && 'is-marked')}
                // The focus stays where the keys are read.
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => marked !== row.key && setMarked(row.key)}
                onClick={() => choose({ key: row.key, group: group.key, row })}
              >
                <span className="model-row-text">
                  <span className="model-row-name">
                    {row.name}
                    {row.recommended && <span className="model-row-tag">{t('session', 'modelRecommended')}</span>}
                    {row.blind && <span className="model-row-tag is-blind">{t('session', 'modelBlind')}</span>}
                  </span>
                  {row.id && <span className="model-row-id">{row.id}</span>}
                  {row.note && <span className="model-row-id is-note">{row.note}</span>}
                </span>
                {facts(row)}
                <IconCheck className="model-row-check" size={16} aria-hidden="true" />
              </div>
            ))}
            {group.hidden > 0 && (
              <div
                id={optionId(`more:${group.key}`)}
                role="option"
                aria-selected={false}
                data-key={`more:${group.key}`}
                className={cx('model-list-more', active?.key === `more:${group.key}` && 'is-marked')}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setMarked(`more:${group.key}`)}
                onClick={() => choose({ key: `more:${group.key}`, group: group.key })}
              >
                {t('session', 'showAllModels', { count: group.total })}
              </div>
            )}
          </div>
        ))}
      </div>
      {items.length === 0 && (searching || empty) && (
        <p className="model-list-empty" role="status">
          {searching ? t('session', 'modelNoMatch', { query: query.trim() }) : empty}
        </p>
      )}
    </>
  )
}
