import { IconArrowUp, IconMicrophone } from '@tabler/icons-react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { hotkeyParts, isMac } from '../../lib/format'
import { providerLabel as localizedProviderLabel } from '../../lib/provider-ui'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'
import { cx, IconButton, Kbd } from '../ui'
import { AutonomyDial } from './AutonomyDial'
import { buildModelGroups, ModelPicker } from './ModelPicker'

const BUSY_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function ChatComposer(): React.JSX.Element {
  const t = useT()
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const phase = useAppStore((state) => state.phase)
  const sessionId = useAppStore((state) => state.sessionId)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const sendText = useAppStore((state) => state.sendText)
  const setScreen = useAppStore((state) => state.setScreen)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const setApprovalMode = useAppStore((state) => state.setApprovalMode)
  const startListening = useAppStore((state) => state.startListening)
  const stopListening = useAppStore((state) => state.stopListening)
  const steer = useAppStore((state) => state.steer)
  const bridgeKind = useAppStore((state) => state.bridgeKind)

  const [draft, setDraft] = useState('')
  const [holding, setHolding] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft

  const awaitingApproval = Boolean(pendingApproval) || phase === 'awaiting_approval'
  const busy = BUSY_PHASES.has(phase)
  const done = !busy && !awaitingApproval && timeline.some((entry) => entry.kind === 'note' && entry.id.startsWith('summary-'))
  const listening = phase === 'listening'
  const pushToTalk = settings?.pushToTalk ?? true
  const canSend = draft.trim().length > 0 && !awaitingApproval
  const controlsDisabled = busy || awaitingApproval
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const activeProvider = providers.find((provider) => provider.id === activeProviderId)
  const providerLabel = activeProvider
    ? localizedProviderLabel(activeProvider, t as never)
    : activeProviderId
  const groups = buildModelGroups(providers, statusesV2)
  const modelValue =
    settingsV2?.providers?.[activeProviderId]?.model ??
    (settings?.providerId === activeProviderId ? settings?.model : undefined) ??
    ''
  const modeLabel = settings?.mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')

  useEffect(() => {
    // Autofocus the composer on first mount (hero / after onboarding), on a
    // new session, and when a turn completes (D-13, TASK-27).
    const node = textareaRef.current
    if (!node) return
    if (BUSY_PHASES.has(phase) || pendingApproval) return
    const active = document.activeElement as HTMLElement | null
    const inOtherField =
      active &&
      active !== node &&
      (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
    if (inOtherField) return
    node.focus({ preventScroll: true })
  }, [phase, pendingApproval, sessionId])

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        textareaRef.current?.focus()
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && !controlsDisabled) {
        event.preventDefault()
        if (listening) void stopListening()
        else void startListening()
      } else if (event.key === '/' && !typing) {
        event.preventDefault()
        textareaRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [controlsDisabled, listening, startListening, stopListening])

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
    node.style.height = `${Math.min(160, node.scrollHeight)}px`
  }

  useEffect(() => {
    resize()
  }, [draft])

  const submit = (): void => {
    const text = draftRef.current.trim()
    if (!text) return
    if (awaitingApproval) return
    if (busy) {
      setDraft('')
      void steer(text)
      return
    }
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
    if (!pushToTalk || controlsDisabled) return
    if (event.button !== 0) return
    setHolding(true)
    void startListening()
  }

  const onMicClick = (): void => {
    if (controlsDisabled) return
    if (pushToTalk) {
      // Allow keyboard activation (Enter/Space) to toggle listening cleanly.
      if (holding) return
      if (listening) void stopListening()
      else void startListening()
      return
    }
    if (listening) void stopListening()
    else void startListening()
  }

  if (!settings) return <div className="composer" />

  const mac = isMac()
  const hotkey = hotkeyParts(settings.hotkey)
  const placeholder = awaitingApproval
    ? t('session', 'composerWaitingPlaceholder')
    : listening
      ? t('session', 'listeningPlaceholder')
      : busy
        ? t('session', 'busyPlaceholder')
        : done
          ? t('session', 'composerDonePlaceholder')
          : t('session', 'typePlaceholder')

  return (
    <div className="composer-wrap">
      <div
        className={cx(
          'composer',
          'chat-composer',
          listening && 'is-listening',
          busy && 'is-busy',
          awaitingApproval && 'is-waiting-approval'
        )}
      >
        <div className="composer-surface">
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
            placeholder={placeholder}
            disabled={awaitingApproval}
            rows={1}
            aria-label={t('session', 'messageFreedive')}
            aria-describedby="composer-hint"
            spellCheck={false}
            data-testid="composer-input"
          />
          <div className="composer-bar">
            <div className="composer-left">
              <ModelPicker
                value={modelValue}
                groups={groups}
                activeProviderId={activeProviderId}
                disabled={controlsDisabled}
                onOpenProviders={() => setScreen('providers')}
                onChange={(model) => {
                  void updateSettingsV2({
                    provider: {
                      providerId: activeProviderId,
                      model: model.length > 0 ? model : null
                    }
                  })
                }}
              />
              <AutonomyDial
                value={settings.approvalMode}
                disabled={controlsDisabled}
                onChange={(mode) => void setApprovalMode(mode)}
              />
            </div>
            <div className="composer-right">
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
                disabled={controlsDisabled}
                aria-pressed={listening}
                data-testid="mic-button"
              >
                <IconMicrophone size={16} aria-hidden="true" />
              </IconButton>
              <IconButton
                label={t('session', 'send')}
                variant="solid"
                size="md"
                className="send-btn"
                disabled={!canSend}
                onClick={submit}
                data-testid="send-button"
              >
                <IconArrowUp size={16} aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        </div>
        <div className="composer-status">
          <div className="composer-status-left">
            <span className={cx('composer-mode-dot', (settingsV2?.mode ?? settings.mode) === 'drive' && 'is-drive')} aria-hidden="true" />
            <span className="composer-provider-label">{providerLabel}</span>
            <span className="composer-mode-sep" aria-hidden="true">·</span>
            <span className="composer-mode-text">{modeLabel}</span>
            {awaitingApproval && (
              <span
                className="composer-approval-note"
                role="status"
                title={t('session', 'composerWaitingNote')}
              >
                {t('session', 'awaitingApproval')}
              </span>
            )}
          </div>
          <div className="composer-status-right" aria-hidden="true">
            {draft.length > 0 && <span className="composer-char-count">{draft.length}</span>}
            <span className="composer-mode-hint">
              <Kbd>{mac ? '↵' : 'Enter'}</Kbd> {busy && !awaitingApproval ? t('session', 'steerHint') : t('session', 'sendHint')}
            </span>
          </div>
        </div>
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
          <Kbd>{mac ? '↵' : 'Enter'}</Kbd> {t('session', 'sendHint')}
        </span>
        <span className="composer-hint">
          <Kbd>{mac ? '⇧↵' : 'Shift+Enter'}</Kbd> {t('session', 'newlineHint')}
        </span>
        <span className="composer-hint">
          <Kbd>Esc</Kbd> <Kbd>Esc</Kbd> {t('session', 'escStop')}
        </span>
        <span className="composer-hint">
          <Kbd>{mac ? '⌘K' : 'Ctrl+K'}</Kbd> / <Kbd>/</Kbd> {t('session', 'focusHint')}
        </span>
        {bridgeKind === 'studio' && (
          <span className="composer-hint composer-stt-note" data-testid="stt-studio-note">
            {t('session', 'sttStudioNote')}
          </span>
        )}
      </div>
    </div>
  )
}
