import { IconArrowUp, IconCheck, IconHandStop, IconMicrophone, IconPlayerPlay, IconShieldExclamation, IconX } from '@tabler/icons-react'
import type { ApprovalMode } from '@shared/events'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { APPROVAL_MODE_KEY, hotkeyParts, isMac } from '../../lib/format'
import { getBridge } from '../../bridge'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'
import { cx, IconButton, Kbd, Select } from '../ui'
import { buildModelGroups, ModelPicker } from './ModelPicker'
import { recallKey, rememberRequest } from '../../lib/recall'
import { VoiceTrace } from './VoiceTrace'

const BUSY_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

// affectUI Chat Composer: when to ask sits on the left of the toolbar.
export const APPROVAL_ICON: Record<ApprovalMode, React.JSX.Element> = {
  ask: <IconHandStop size={16} />,
  'risky-only': <IconShieldExclamation size={16} />,
  'full-access': <IconPlayerPlay size={16} />
}

export function ChatComposer(): React.JSX.Element {
  const t = useT()
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const phase = useAppStore((state) => state.phase)
  const sessionId = useAppStore((state) => state.sessionId)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const asked = useAppStore((state) => state.lastVerification === 'asked')
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const sendText = useAppStore((state) => state.sendText)
  const setScreen = useAppStore((state) => state.setScreen)
  const setApprovalMode = useAppStore((state) => state.setApprovalMode)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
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
  const micOn = useAppStore((state) => state.micOn)
  const micIdle = useAppStore((state) => state.micIdle)
  const micLevel = useAppStore((state) => state.micLevel)
  const listening = phase === 'listening' || micOn
  // affectUI dictation: what was heard fills the empty field in grey, and the mic
  // becomes ✓ next to ✕ (not while the mic button itself is held down).
  const heard = listening && !draft && partialTranscript?.role === 'user' ? partialTranscript.text : undefined
  const dictating = listening && !holding
  const pushToTalk = settings?.pushToTalk ?? false
  const canSend = draft.trim().length > 0 && !awaitingApproval
  const controlsDisabled = busy || awaitingApproval
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const groups = buildModelGroups(providers, statusesV2)
  const modelValue =
    settingsV2?.providers?.[activeProviderId]?.model ??
    (settings?.providerId === activeProviderId ? settings?.model : undefined) ??
    ''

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
      } else if (event.key === 'Escape' && dictating) {
        event.preventDefault()
        void stopListening(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [controlsDisabled, dictating, listening, startListening, stopListening])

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
    rememberRequest(text)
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
      return
    }
    recallKey(event, draft, setDraft)
  }

  const onMicPointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    // Already listening: this press is ✓, and restarting would drop what was heard.
    if (!pushToTalk || controlsDisabled || listening) return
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
        : micIdle
          ? t('hud', 'micIdlePlaceholder')
          : done
          ? t('session', asked ? 'composerAnswerPlaceholder' : 'composerDonePlaceholder')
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
          {heard && (
            <div className="composer-heard" data-testid="composer-partial" aria-live="polite">
              {heard}
            </div>
          )}
          <textarea
            ref={textareaRef}
            className={cx('composer-input', heard && 'is-covered')}
            value={draft}
            onChange={(event) => {
              const next = event.target.value
              if (draft.length === 0 && next.length > 0) {
                void getBridge().invoke('session.warm').catch(() => undefined)
              }
              setDraft(next)
            }}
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
              <Select
                className="composer-approval"
                size="sm"
                aria-label={t('settings', 'askWhenLabel')}
                value={settings.approvalMode}
                disabled={controlsDisabled}
                options={(Object.keys(APPROVAL_ICON) as ApprovalMode[]).map((mode) => ({
                  value: mode,
                  label: t('session', APPROVAL_MODE_KEY[mode] as never),
                  icon: APPROVAL_ICON[mode]
                }))}
                onChange={(mode) => void setApprovalMode(mode as ApprovalMode)}
              />
            </div>
            <div className="composer-right">
              {listening ? (
                <VoiceTrace level={micLevel} />
              ) : (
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
              )}
              {dictating && (
                <IconButton
                  label={`${t('session', 'discard')} (Esc)`}
                  size="md"
                  className="discard-btn"
                  onClick={() => void stopListening(true)}
                  data-testid="discard-button"
                >
                  <IconX size={16} aria-hidden="true" />
                </IconButton>
              )}
              <IconButton
                label={
                  dictating
                    ? t('session', 'doneTalking')
                    : pushToTalk
                      ? t('session', 'holdToTalkHotkey', { hotkey: settings.hotkey })
                      : t('session', 'startListeningHotkey', { hotkey: settings.hotkey })
                }
                variant={dictating ? 'solid' : 'ghost'}
                size="md"
                active={holding}
                className={cx('mic-btn', holding && 'is-holding')}
                onPointerDown={onMicPointerDown}
                onClick={onMicClick}
                disabled={controlsDisabled}
                aria-pressed={dictating ? undefined : listening}
                data-testid="mic-button"
              >
                {dictating ? <IconCheck size={16} aria-hidden="true" /> : <IconMicrophone size={16} aria-hidden="true" />}
              </IconButton>
              {!listening && (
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
              )}
            </div>
          </div>
        </div>
        {/* While it runs, Enter steers. A waiting card locks the field and its placeholder already says why. */}
        {busy && !awaitingApproval && (
          <div className="composer-status" aria-hidden="true">
            <span className="composer-mode-hint">
              <Kbd>{mac ? '↵' : 'Enter'}</Kbd> {t('session', 'steerHint')}
            </span>
          </div>
        )}
      </div>
      <div className="composer-hints" id="composer-hint">
        {settings.hotkeyTaken ? (
          <span className="composer-hint">{t('session', 'hotkeyTaken')}</span>
        ) : (
          <span className="composer-hint">
            {pushToTalk ? t('session', 'hold') : t('session', 'press')}{' '}
            {hotkey.map((part, index) => (
              <Kbd key={`${part}-${index}`}>{part}</Kbd>
            ))}{' '}
            {t('session', 'toTalk')}
          </span>
        )}
        <span className="composer-hint">
          <Kbd>{mac ? '↵' : 'Enter'}</Kbd> {t('session', 'sendHint')}
        </span>
        <span className="composer-hint">
          <Kbd>{mac ? '⇧↵' : 'Shift+Enter'}</Kbd> {t('session', 'newlineHint')}
        </span>
        <span className="composer-hint">
          <Kbd>↑</Kbd> {t('session', 'recallHint')}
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
