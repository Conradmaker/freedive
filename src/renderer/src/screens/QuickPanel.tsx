import { IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge } from '../bridge'
import { ApprovalCard } from '../components/ApprovalCard'
import { BrandMark } from '../components/brand/BrandMark'
import { Badge, Button, TextInput } from '../components/ui'
import { VoiceOrb } from '../components/VoiceOrb'
import { useT } from '../i18n'
import { localizeSessionText } from '../lib/session-text'
import { PHASE_LABEL_KEY } from '../lib/format'
import { useAppStore } from '../store/app-store'
import '../styles/session.css'

/**
 * Quick panel surface (`?panel=1`): compact always-on-top entry point.
 * Main-process panel window + `panel.show/hide` handling belongs to TASK-13;
 * this renderer uses the existing bridge commands when available.
 */
export function QuickPanel(): React.JSX.Element {
  const t = useT()
  const phase = useAppStore((state) => state.phase)
  const settings = useAppStore((state) => state.settings)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const sendText = useAppStore((state) => state.sendText)
  const startListening = useAppStore((state) => state.startListening)
  const stopListening = useAppStore((state) => state.stopListening)
  const stopSession = useAppStore((state) => state.stopSession)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (typeof document !== 'undefined') document.body.classList.add('is-panel')
    return () => {
      if (typeof document !== 'undefined') document.body.classList.remove('is-panel')
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
    // Studio preview only: `?theme=dark` on the panel URL (main window theme
    // comes from settings via AppShell in the real Electron panel).
    if (typeof location !== 'undefined' && location.search.includes('theme=dark')) {
      document.documentElement.dataset['theme'] = 'dark'
      document.documentElement.classList.add('dark')
    }
  }, [])

  const listening = phase === 'listening'
  const busy = ['thinking', 'acting', 'awaiting_approval', 'transcribing'].includes(phase)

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
      if (file) void sendText(`[file] ${file.name}`)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [sendText])

  const submit = (): void => {
    const value = inputRef.current?.value.trim() ?? ''
    if (!value) return
    void sendText(value)
    if (inputRef.current) inputRef.current.value = ''
  }

  const toggleListen = (): void => {
    if (listening) void stopListening()
    else void startListening()
  }

  const hidePanel = (): void => {
    try {
      void (getBridge() as unknown as { invoke: (channel: string) => Promise<void> }).invoke('panel.hide').catch(() => undefined)
    } catch {
      // panel window is owned by TASK-13 in the main process
    }
  }
  const openMain = (): void => {
    void getBridge().invoke('window.showMain').catch(() => undefined)
  }

  const statusTone = pendingApproval
    ? 'warning'
    : listening
      ? 'azure'
      : busy
        ? 'info'
        : phase === 'done'
          ? 'success'
          : 'neutral'

  const statusText = pendingApproval
    ? t('hud', 'approvalNeeded')
    : phase === 'done' && lastSummary
      ? localizeSessionText(lastSummary, (key) => t('session', key as never))
      : `${t('session', PHASE_LABEL_KEY[phase] as never)}${settings?.mode === 'drive' ? ` · ${t('session', 'drive')}` : ` · ${t('session', 'dryRun')}`}`

  return (
    <div className="quick-panel qp2" data-testid="quick-panel">
      <div className="quick-panel-orb">
        <button type="button" className="quick-panel-orb-btn" aria-label={listening ? t('session', 'stopListening') : t('session', 'startListening')} aria-pressed={listening} onClick={toggleListen}>
          <VoiceOrb state={phase} size={64} />
        </button>
      </div>
      <div className="quick-panel-main">
        <Badge
          size="sm"
          dot
          tone={statusTone}
          className="quick-panel-status"
          role="status"
          aria-live="polite"
        >
          {statusText}
        </Badge>
        {partialTranscript && (
          <div className="quick-panel-partial" data-testid="panel-partial" aria-live="polite">
            {partialTranscript.text}
          </div>
        )}
        {pendingApproval ? (
          <ApprovalCard request={pendingApproval} onRespond={(d) => void respondApproval(d)} compact />
        ) : (
          <div className="quick-panel-row">
            <TextInput
              ref={inputRef}
              className="quick-panel-input"
              placeholder={t('session', 'typePlaceholder')}
              aria-label={t('common', 'appName')}
              disabled={busy}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit()
                if (event.key === 'Escape') hidePanel()
              }}
            />
            <Button variant="secondary" size="md" className="quick-panel-btn" onClick={submit} disabled={busy}>
              {t('session', 'send')}
            </Button>
            <Button
              variant="secondary"
              size="md"
              className="quick-panel-btn"
              onClick={toggleListen}
              aria-pressed={listening}
            >
              {listening ? t('session', 'stop') : t('session', 'talk')}
            </Button>
            <Button variant="secondary" size="md" className="quick-panel-btn" onClick={() => void stopSession()}>
              {t('session', 'end')}
            </Button>
          </div>
        )}
        {isDragActive && <div className="quick-panel-drop">{t('session', 'dropToAttach')}</div>}
        <div className="quick-panel-foot">
          <button type="button" className="quick-panel-open" onClick={openMain}>
            <BrandMark size={14} />
            {t('hud', 'openFreedive')}
          </button>
          <button type="button" className="quick-panel-close" aria-label={t('common', 'close')} title={t('common', 'close')} onClick={hidePanel}>
            <IconX size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
