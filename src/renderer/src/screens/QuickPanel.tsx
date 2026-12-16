import { IconArrowUp, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge } from '../bridge'
import { BrandMark } from '../components/brand/BrandMark'
import { Button, Spinner, TextInput, cx } from '../components/ui'
import { VoiceOrb } from '../components/VoiceOrb'
import { useT } from '../i18n'
import { localizeSessionText } from '../lib/session-text'
import { PHASE_LABEL_KEY } from '../lib/format'
import { useAppStore } from '../store/app-store'
import '../styles/session.css'

type QuickStatus = 'idle' | 'sending' | 'error'

function hidePanel(): void {
  try {
    void (getBridge() as unknown as { invoke: (channel: string) => Promise<void> }).invoke('panel.hide').catch(() => undefined)
  } catch {
    // panel window is owned by TASK-13 in the main process
  }
}

/**
 * Quick panel surface (`?panel=1`, design bible D7): 420px popover with
 * three rows (status/mode/open, input/send, orb/Talk/End/hint). The panel
 * stays compact at 420×260 and 520×360; a pending approval shows as an amber
 * status pill with Open to review it in the main window.
 */
export function QuickPanel(): React.JSX.Element {
  const t = useT()
  const initialized = useAppStore((state) => state.initialized)
  const init = useAppStore((state) => state.init)
  const phase = useAppStore((state) => state.phase)
  const settings = useAppStore((state) => state.settings)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const micLevel = useAppStore((state) => state.micLevel)
  const sendText = useAppStore((state) => state.sendText)
  const startListening = useAppStore((state) => state.startListening)
  const stopListening = useAppStore((state) => state.stopListening)
  const stopSession = useAppStore((state) => state.stopSession)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [draft, setDraft] = useState('')
  const [sendState, setSendState] = useState<QuickStatus>('idle')
  const [lastFailed, setLastFailed] = useState('')

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  useEffect(() => {
    if (typeof document !== 'undefined') document.body.classList.add('is-panel')
    return () => {
      if (typeof document !== 'undefined') document.body.classList.remove('is-panel')
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // The panel window has no AppShell, so mirror the app's theme resolution
  // (settings theme, system fallback) on the document root.
  useEffect(() => {
    if (typeof document === 'undefined') return
    const theme = settings?.theme ?? 'system'
    const apply = (): void => {
      const prefersDark =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
          : false
      const resolved = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
      document.documentElement.dataset['theme'] = resolved
      document.documentElement.classList.toggle('dark', resolved === 'dark')
    }
    apply()
    if (theme !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (): void => apply()
    media.addEventListener?.('change', listener)
    return () => media.removeEventListener?.('change', listener)
  }, [settings?.theme])

  const listening = phase === 'listening'
  const active = !['idle', 'done', 'error'].includes(phase)
  const busy = ['thinking', 'acting', 'awaiting_approval', 'transcribing'].includes(phase)
  const sending = sendState === 'sending'
  const sendFailed = sendState === 'error'

  useEffect(() => {
    if (pendingApproval) panelRef.current?.focus({ preventScroll: true })
  }, [pendingApproval])

  const [isDragActive, setDragActive] = useState(false)
  useEffect(() => {
    const onDragOver = (event: DragEvent): void => {
      event.preventDefault()
      setDragActive(true)
    }
    const onDragLeave = (): void => setDragActive(false)
    const onDrop = (event: DragEvent): void => {
      event.preventDefault()
      setDragActive(false)
      const file = event.dataTransfer?.files[0]
      if (file) void submitValue(`[file] ${file.name}`)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
    // submitValue closes over sendText/sendState; re-register when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendText, sending])

  const submitValue = async (raw: string): Promise<void> => {
    const value = raw.trim()
    if (!value || sending || pendingApproval) return
    setSendState('sending')
    setLastFailed('')
    try {
      const result = await sendText(value)
      if (result === false) {
        setSendState('error')
        setLastFailed(value)
        return
      }
      setSendState('idle')
    } catch {
      setSendState('error')
      setLastFailed(value)
    }
  }

  const submit = (): void => {
    const value = draft.trim()
    if (!value || sending || pendingApproval) return
    setDraft('')
    void submitValue(value)
  }

  const retry = (): void => {
    if (!lastFailed) return
    void submitValue(lastFailed)
  }

  const toggleListen = (): void => {
    if (listening) void stopListening()
    else void startListening()
  }

  const openMain = (): void => {
    void getBridge().invoke('window.showMain').catch(() => undefined)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        hidePanel()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && !busy && !pendingApproval) {
        event.preventDefault()
        if (listening) void stopListening()
        else void startListening()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, listening, pendingApproval, startListening, stopListening])

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      hidePanel()
      return
    }
    if (event.key !== 'Tab') return
    const root = panelRef.current
    if (!root) return
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.getAttribute('aria-hidden') !== 'true')
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const current = document.activeElement
    if (event.shiftKey && (current === first || !root.contains(current))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (current === last || !root.contains(current))) {
      event.preventDefault()
      first.focus()
    }
  }

  const statusTone = pendingApproval
    ? 'warning'
    : sendFailed || phase === 'error'
      ? 'danger'
      : listening || busy
        ? 'info'
        : phase === 'done'
          ? 'success'
          : 'neutral'

  const statusText = pendingApproval
    ? t('hud', 'approvalWaitingCount', { count: 1 })
    : sendFailed || phase === 'error'
      ? t('session', PHASE_LABEL_KEY.error as never)
      : phase === 'done' && lastSummary
        ? localizeSessionText(lastSummary, (key) => t('session', key as never))
        : t('session', PHASE_LABEL_KEY[phase] as never)

  const modeText = settings?.mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')
  const hint = pendingApproval
    ? t('hud', 'quickHintApproval')
    : sendFailed
      ? t('hud', 'quickHintError')
      : sending
        ? t('hud', 'quickHintSending')
        : listening
          ? t('hud', 'quickHintListening')
          : t('hud', 'quickHintIdle')
  const showDot = listening || busy || pendingApproval || sendFailed
  const canSend = draft.trim().length > 0 && !sending && !busy && !pendingApproval

  return (
    <div
      ref={panelRef}
      className="quick-panel qp2"
      data-testid="quick-panel"
      role="region"
      tabIndex={-1}
      aria-label={t('hud', 'quickPanelTitle')}
      onKeyDown={onPanelKeyDown}
    >
      <div className="quick-panel-head">
        <span
          className={cx('quick-panel-pill', `is-${statusTone}`)}
          role="status"
          aria-live="polite"
          data-testid="quick-panel-status"
        >
          {showDot && <span className="quick-panel-pill-dot" aria-hidden="true" />}
          {sending && <Spinner size={12} />}
          <span className="quick-panel-pill-text">{statusText}</span>
        </span>
        {pendingApproval && (
          <button type="button" className="quick-panel-open-action" onClick={openMain}>
            {t('hud', 'openAction')}
          </button>
        )}
        <span className="quick-panel-mode">{modeText}</span>
        <span className="quick-panel-head-spacer" />
        <button type="button" className="quick-panel-open" onClick={openMain}>
          <BrandMark size={14} />
          {t('hud', 'openFreedive')}
        </button>
        <button
          type="button"
          className="quick-panel-close"
          aria-label={t('common', 'close')}
          title={t('common', 'close')}
          onClick={hidePanel}
        >
          <IconX size={14} aria-hidden="true" />
        </button>
      </div>

      {partialTranscript && (
        <div className="quick-panel-partial" data-testid="panel-partial" aria-live="polite">
          {partialTranscript.text}
        </div>
      )}

      <div className="quick-panel-input-row">
        <TextInput
          ref={inputRef}
          className="quick-panel-input"
          value={draft}
          placeholder={t('session', 'typePlaceholder')}
          aria-label={t('hud', 'quickPanelTitle')}
          disabled={busy || sending || Boolean(pendingApproval)}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              submit()
            }
          }}
        />
        <button
          type="button"
          className={cx('quick-panel-send', canSend && 'is-ready')}
          aria-label={t('session', 'send')}
          title={t('session', 'send')}
          disabled={!canSend}
          onClick={submit}
        >
          {sending ? <Spinner size={14} /> : <IconArrowUp size={16} aria-hidden="true" />}
        </button>
      </div>

      {sendFailed && (
        <div className="quick-panel-error" role="alert">
          <span>{t('hud', 'quickHintError')}</span>
          <Button size="sm" variant="ghost" onClick={retry}>
            {t('common', 'retry')}
          </Button>
        </div>
      )}

      <div className="quick-panel-actions-row">
        <span className={cx('quick-panel-orb', listening && 'is-listening')} aria-hidden="true">
          <VoiceOrb state={phase} level={listening ? micLevel : 0} size={38} />
        </span>
        <Button
          variant="primary"
          size="md"
          className="quick-panel-talk"
          onClick={toggleListen}
          aria-pressed={listening}
          disabled={busy || sending || Boolean(pendingApproval)}
        >
          {listening ? t('session', 'stop') : t('session', 'talk')}
        </Button>
        <Button
          variant="ghost"
          size="md"
          className={cx('quick-panel-end', active && 'is-danger')}
          onClick={() => void stopSession()}
          disabled={!active}
        >
          {t('session', 'end')}
        </Button>
        <span className="quick-panel-hint">{hint}</span>
      </div>

      {isDragActive && <div className="quick-panel-drop">{t('session', 'dropToAttach')}</div>}
    </div>
  )
}
