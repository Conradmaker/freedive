import {
  IconArrowUp,
  IconCommand,
  IconMicrophone,
  IconPlayerStop,
  IconPlayerSkipForward
} from '@tabler/icons-react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { isStudioBridge } from '../../bridge'
import { useT } from '../../i18n'
import { hotkeyParts, isMac } from '../../lib/format'
import { useAppStore } from '../../store/app-store'
import { cx, IconButton, Kbd } from '../ui'
import { AutonomyDial } from './AutonomyDial'
import { buildModelGroups, ModelPicker } from './ModelPicker'

const BUSY_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function ChatComposer(): React.JSX.Element {
  const t = useT()
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const sendText = useAppStore((state) => state.sendText)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const setApprovalMode = useAppStore((state) => state.setApprovalMode)
  const stopSession = useAppStore((state) => state.stopSession)
  const startListening = useAppStore((state) => state.startListening)
  const stopListening = useAppStore((state) => state.stopListening)
  const steer = useAppStore((state) => state.steer)
  const skipStep = useAppStore((state) => state.skipStep)

  const [draft, setDraft] = useState('')
  const [holding, setHolding] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft

  const busy = BUSY_PHASES.has(phase)
  const listening = phase === 'listening'
  const pushToTalk = settings?.pushToTalk ?? true
  const canSend = draft.trim().length > 0 && !busy && !pendingApproval
  const groups = buildModelGroups(providers)
  const modelValue = settings?.model ?? providers.find((p) => p.id === settings?.providerId)?.defaultModel ?? ''

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        textareaRef.current?.focus()
      } else if (event.key === '/' && !typing) {
        event.preventDefault()
        textareaRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (!holding) return
    const release = (): void => {
      setHolding(false)
      void stopListening()
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', release)
    }
  }, [holding, stopListening])

  const resize = (): void => {
    const node = textareaRef.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${Math.min(180, node.scrollHeight)}px`
  }

  useEffect(() => {
    resize()
  }, [draft])

  const submit = (): void => {
    const text = draftRef.current.trim()
    if (!text) return
    if (busy) {
      setDraft('')
      void steer(text)
      return
    }
    if (pendingApproval) return
    setDraft('')
    void sendText(text)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  const onMicPointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (!pushToTalk || busy) return
    if (event.button !== 0) return
    setHolding(true)
    void startListening()
  }

  const onMicClick = (): void => {
    if (pushToTalk) return
    if (listening) void stopListening()
    else void startListening()
  }

  if (!settings) return <div className="composer" />

  const mac = isMac()
  const hotkey = hotkeyParts(settings.hotkey)
  const studio = isStudioBridge()
  const providerLabel = providers.find((p) => p.id === settings.providerId)?.label ?? settings.providerId

  return (
    <div className="composer-wrap">
      <div className={cx('composer', 'chat-composer', listening && 'is-listening', busy && 'is-busy')}>
        {partialTranscript && (
          <div className="composer-partial" data-testid="composer-partial" aria-live="polite">
            <span className="composer-partial-label">{t('session', 'partialHeard')}</span>
            <span className="composer-partial-text">{partialTranscript.text}</span>
          </div>
        )}
        <textarea
          ref={textareaRef}
          className="composer-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            listening
              ? t('session', 'listeningPlaceholder')
              : busy
                ? t('session', 'busyPlaceholder')
                : t('session', 'typePlaceholder')
          }
          rows={1}
          aria-label={t('session', 'messageFreedive')}
          aria-describedby="composer-hint"
          spellCheck={false}
        />
        <div className="composer-bar">
          <div className="composer-left">
            <ModelPicker
              value={modelValue}
              groups={groups}
              disabled={busy}
              onChange={(model, providerId) => {
                void updateSettings({
                  model,
                  ...(providerId ? { providerId } : {})
                })
              }}
            />
            <span className="composer-provider-label" title={providerLabel}>
              {providerLabel}
            </span>
            <AutonomyDial value={settings.approvalMode} onChange={(mode) => void setApprovalMode(mode)} />
          </div>
          <div className="composer-right">
            {busy && (
              <button type="button" className="composer-skip" onClick={() => void skipStep()} title={t('common', 'skipTitle')}>
                <IconPlayerSkipForward size={13} stroke={2} aria-hidden="true" />
                {t('session', 'skip')}
              </button>
            )}
            <IconButton
              label={
                pushToTalk
                  ? t('session', 'holdToTalkHotkey', { hotkey: settings.hotkey })
                  : listening
                    ? t('session', 'stopListening')
                    : t('session', 'startListeningHotkey', { hotkey: settings.hotkey })
              }
              variant="ghost"
              size="md"
              active={listening}
              className={cx('mic-btn', listening && 'is-listening', holding && 'is-holding')}
              onPointerDown={onMicPointerDown}
              onClick={onMicClick}
              disabled={busy && !listening}
              aria-pressed={listening}
              data-testid="mic-button"
            >
              <IconMicrophone size={18} stroke={1.9} aria-hidden="true" />
            </IconButton>
            {busy || pendingApproval ? (
              <IconButton
                label={t('session', 'stopSession')}
                variant="solid"
                size="md"
                className="send-btn stop-btn"
                onClick={() => void stopSession()}
                data-testid="stop-button"
              >
                <IconPlayerStop size={16} stroke={2} aria-hidden="true" />
              </IconButton>
            ) : (
              <IconButton
                label={t('session', 'send')}
                variant="azure"
                size="md"
                className="send-btn"
                disabled={!canSend}
                onClick={submit}
                data-testid="send-button"
              >
                <IconArrowUp size={18} stroke={2.2} aria-hidden="true" />
              </IconButton>
            )}
          </div>
        </div>
        {busy && <div className="composer-busy-note">{t('session', 'busySteerNote')}</div>}
      </div>
      <div className="composer-hints" id="composer-hint">
        <span className="composer-hint">
          {pushToTalk ? t('session', 'hold') : t('session', 'press')}{' '}
          {hotkey.map((part, index) => (
            <Kbd key={`${part}-${index}`}>{part}</Kbd>
          ))}{' '}
          {t('session', 'toTalk')}
        </span>
        <span className="composer-hint">
          <IconCommand size={12} stroke={1.8} aria-hidden="true" />
          <Kbd>{mac ? '↵' : 'Enter'}</Kbd> {t('session', 'sendHint')} · <Kbd>{mac ? '⇧↵' : 'Shift+Enter'}</Kbd> {t('session', 'newlineHint')}
        </span>
        <span className="composer-hint">
          <Kbd>Esc</Kbd> <Kbd>Esc</Kbd> {t('session', 'escStop')}
        </span>
        {settings.localCommands && (
          <span className="composer-hint composer-hint-local">
            {t('session', 'localCommand')} <code>{t('common', 'localCommandExample')}</code>
            {studio ? t('common', 'studioPreview') : ''}
          </span>
        )}
      </div>
    </div>
  )
}
