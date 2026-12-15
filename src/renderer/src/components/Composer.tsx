import {
  IconArrowUp,
  IconCommand,
  IconMicrophone,
  IconPlayerStop,
  IconShieldCheck,
  IconShieldExclamation,
  IconSparkles
} from '@tabler/icons-react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import {
  APPROVAL_MODE_HINT,
  APPROVAL_MODE_LABEL,
  hotkeyParts,
  isMac
} from '../lib/format'
import { isStudioBridge } from '../bridge'
import { useAppStore } from '../store/app-store'
import { cx, IconButton, Kbd, Segmented } from './ui'

const BUSY_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function Composer(): React.JSX.Element {
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const sendText = useAppStore((state) => state.sendText)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const setApprovalMode = useAppStore((state) => state.setApprovalMode)
  const stopSession = useAppStore((state) => state.stopSession)
  const startListening = useAppStore((state) => state.startListening)
  const stopListening = useAppStore((state) => state.stopListening)

  const [draft, setDraft] = useState('')
  const [holding, setHolding] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft

  const busy = BUSY_PHASES.has(phase)
  const listening = phase === 'listening'
  const pushToTalk = settings?.pushToTalk ?? true
  const provider = providers.find((candidate) => candidate.id === settings?.providerId)
  const canSend = draft.trim().length > 0 && !busy && !pendingApproval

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
    if (!text || busy || pendingApproval) return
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
  void mac

  return (
    <div className="composer-wrap">
      <div className={cx('composer', listening && 'is-listening', busy && 'is-busy')}>
        <textarea
          ref={textareaRef}
          className="composer-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            listening
              ? 'Listening… speak, or release to transcribe'
              : busy
                ? 'Freedive is working… press Stop or Esc Esc to cancel'
                : 'Tell Freedive what to do on your screen…'
          }
          rows={1}
          aria-label="Message Freedive"
          spellCheck={false}
        />
        <div className="composer-bar">
          <div className="composer-left">
            <label className="composer-select-wrap" title="Provider">
              <IconSparkles size={14} stroke={1.8} aria-hidden="true" />
              <select
                className="composer-select"
                aria-label="Provider"
                value={settings.providerId}
                onChange={(event) => {
                  const providerId = event.target.value
                  const next = providers.find((candidate) => candidate.id === providerId)
                  void updateSettings({ providerId, model: next?.defaultModel })
                }}
              >
                {providers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {provider && (provider.models?.length ?? 0) > 1 && (
              <select
                className="composer-select composer-model"
                aria-label="Model"
                value={settings.model ?? provider.defaultModel ?? ''}
                onChange={(event) => void updateSettings({ model: event.target.value })}
              >
                {provider.models?.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            )}
            <Segmented
              size="sm"
              ariaLabel="Approval mode"
              value={settings.approvalMode}
              onChange={(mode) => void setApprovalMode(mode)}
              options={[
                { value: 'ask', label: 'Ask', title: APPROVAL_MODE_HINT.ask },
                { value: 'risky-only', label: 'Risky', title: APPROVAL_MODE_HINT['risky-only'] },
                { value: 'full-access', label: 'Full', title: APPROVAL_MODE_HINT['full-access'] }
              ]}
              className="composer-mode"
            />
          </div>
          <div className="composer-right">
            <span className="composer-mode-hint" title={APPROVAL_MODE_HINT[settings.approvalMode]}>
              {settings.approvalMode === 'full-access' ? (
                <IconShieldExclamation size={14} stroke={1.8} aria-hidden="true" />
              ) : (
                <IconShieldCheck size={14} stroke={1.8} aria-hidden="true" />
              )}
              <span>{APPROVAL_MODE_LABEL[settings.approvalMode]}</span>
            </span>
            <IconButton
              label={
                pushToTalk
                  ? `Hold to talk (${settings.hotkey})`
                  : listening
                    ? 'Stop listening'
                    : `Start listening (${settings.hotkey})`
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
                label="Stop session"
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
                label="Send"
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
      </div>
      <div className="composer-hints">
        <span className="composer-hint">
          {pushToTalk ? 'Hold' : 'Press'}{' '}
          {hotkey.map((part, index) => (
            <Kbd key={`${part}-${index}`}>{part}</Kbd>
          ))}{' '}
          to talk
        </span>
        <span className="composer-hint">
          <IconCommand size={12} stroke={1.8} aria-hidden="true" />
          <Kbd>{mac ? '↵' : 'Enter'}</Kbd> send · <Kbd>{mac ? '⇧↵' : 'Shift+Enter'}</Kbd> newline
        </span>
        <span className="composer-hint">
          <Kbd>Esc</Kbd> <Kbd>Esc</Kbd> stop
        </span>
        {settings.localCommands && (
          <span className="composer-hint composer-hint-local">
            Local command: <code>scroll down</code>
            {studio ? ' · studio preview' : ''}
          </span>
        )}
      </div>
    </div>
  )
}
