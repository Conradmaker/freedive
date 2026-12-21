import { IconCheck, IconX } from '@tabler/icons-react'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOptionalT } from '../i18n'
import { describeAction, formatClock, isMac } from '../lib/format'
import { ActionIcon } from './session/ThinkingSteps'
import { Badge, Button, Checkbox, Kbd, cx } from './ui'

// Freefall: keys typed ahead never answer a card, and Opensky (ASK-9): nor a
// click meant for what was there before. Approving needs a fresh press or click
// after the card has been up this long; denying works at once.
export const APPROVE_ARM_MS = 500

/** Mirrors main-process `needsHandApproval`: true when saying "Yes" can approve this card. */
export function canApproveByVoice(request: ApprovalRequest): boolean {
  if (request.risk === 'destructive') return false
  if (request.reasonKey === 'hud.reasonNumberPick') return false
  if (request.reasonKey === 'hud.reasonBrowser') return false
  const action = request.action
  if (
    (action.type === 'click' ||
      action.type === 'double-click' ||
      action.type === 'triple-click' ||
      action.type === 'right-click') &&
    (!action.label || !action.label.trim())
  ) {
    return false
  }
  return true
}

const RISK_KEY = { safe: 'riskSafe', risky: 'riskRisky', destructive: 'riskDestructive' } as const

/** 40h resolved row used by the 300ms morph in SessionScreen and standalone cards. */
export function ApprovalResolvedRow({
  allow,
  scope,
  at,
  className
}: {
  allow: boolean
  scope?: ApprovalDecision['scope']
  at?: number
  className?: string
}): React.JSX.Element {
  const t = useOptionalT()
  const scopeKey = scope === 'session' ? 'approvalScopeSession' : 'approvalScopeOnce'
  const verdict = allow ? t('session', 'approvalResolvedApproved') : t('session', 'approvalResolvedDenied')
  const scopeLabel = t('session', scopeKey)
  return (
    <div
      className={cx('approval-resolved', !allow && 'is-denied', className)}
      role="status"
      aria-live="polite"
      data-testid="approval-resolved"
    >
      <span className={cx('approval-resolved-icon', !allow && 'is-denied')} aria-hidden="true">
        {allow ? <IconCheck size={16} /> : <IconX size={16} />}
      </span>
      <span className="approval-resolved-text">
        {allow ? `${verdict} · ${scopeLabel}` : verdict}
      </span>
      {typeof at === 'number' && <span className="approval-resolved-time">{formatClock(at)}</span>}
    </div>
  )
}

export function ApprovalCard({
  request,
  onRespond,
  compact = false
}: {
  request: ApprovalRequest
  onRespond: (decision: ApprovalDecision) => void
  compact?: boolean
}): React.JSX.Element {
  const t = useOptionalT()
  const reduced = useReducedMotion()
  const [now, setNow] = useState(() => Date.now())
  const [paused, setPaused] = useState(false)
  const [resolved, setResolved] = useState<{ allow: boolean; scope?: string } | null>(null)
  const [remember, setRemember] = useState(false)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const deadlineRef = useRef(request.expiresAt)
  const remainingRef = useRef(request.expiresAt - Date.now())
  const escapeLockRef = useRef<string | null>(null)
  const shownAtRef = useRef({ id: '', at: 0 })
  if (shownAtRef.current.id !== request.id) shownAtRef.current = { id: request.id, at: Date.now() }
  const resolvedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    deadlineRef.current = request.expiresAt
    remainingRef.current = request.expiresAt - Date.now()
    escapeLockRef.current = null
    setResolved(null)
    setRemember(false)
    setPaused(false)
    if (resolvedTimerRef.current) {
      clearTimeout(resolvedTimerRef.current)
      resolvedTimerRef.current = null
    }
  }, [request.id, request.expiresAt])

  useEffect(
    () => () => {
      if (resolvedTimerRef.current) clearTimeout(resolvedTimerRef.current)
    },
    []
  )

  useEffect(() => {
    if (paused) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 120)
    return () => clearInterval(timer)
  }, [request.id, paused])

  useEffect(() => {
    // Focus the card without scrolling overlay / panel scroll containers.
    cardRef.current?.focus({ preventScroll: true })
  }, [request.id])

  const effectiveNow = paused ? deadlineRef.current - remainingRef.current : now
  const remaining = Math.max(0, paused ? remainingRef.current : deadlineRef.current - effectiveNow)
  const seconds = Math.ceil(remaining / 1000)
  const low = seconds <= 10 && !paused
  const tone = request.risk === 'destructive' ? 'danger' : request.risk === 'risky' ? 'warning' : 'info'
  const canSession = request.scopes.includes('session') && request.risk !== 'destructive'
  // affectUI Approval Card: one "remember for the session" checkbox.

  const translateRef = (
    ref: { key: string; params?: Record<string, string | number> },
    fallback: string
  ): string => {
    const [ns, ...rest] = ref.key.split('.')
    const key = rest.join('.')
    if (ns === 'hud' || ns === 'session' || ns === 'common' || ns === 'errors') {
      const out = t(ns, key, ref.params)
      if (out && out !== `${ns}.${key}`) return out
    }
    return fallback
  }

  const reasonText = request.reasonKey
    ? translateRef({ key: request.reasonKey, params: request.reasonParams }, request.reason)
    : request.reason
  const preview = request.preview.map((row, index) => {
    const ref = request.previewKeys?.[index]
    return ref ? translateRef(ref, row) : row
  })
  const riskLabel = t('hud', RISK_KEY[request.risk])

  const respond = useCallback(
    (allow: boolean, scope?: ApprovalDecision['scope']): void => {
      onRespond({ requestId: request.id, allow, scope })
      // Brief resolved fallback for standalone cards; Session/HUD containers
      // usually unmount this card as soon as the decision is applied.
      if (resolvedTimerRef.current) clearTimeout(resolvedTimerRef.current)
      resolvedTimerRef.current = setTimeout(() => {
        setResolved({ allow, scope: scope ?? 'once' })
      }, 1200)
    },
    [onRespond, request.id]
  )

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const armed = !event.repeat && Date.now() - shownAtRef.current.at >= APPROVE_ARM_MS
      if (!armed && !['n', 'escape'].includes(event.key.toLowerCase())) return
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === 'Enter') {
        // Global approve shortcut (TASK-26 P1-3): works even outside card focus.
        event.preventDefault()
        respond(true, 'once')
        return
      }
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (typing) return
      const key = event.key.toLowerCase()
      if (key === 'y') {
        event.preventDefault()
        respond(true, 'once')
      } else if (key === 'n') {
        event.preventDefault()
        respond(false)
      } else if (key === 'escape') {
        event.preventDefault()
        // One Escape press = one deny; repeated Esc while the decision settles is ignored.
        if (escapeLockRef.current === request.id) return
        escapeLockRef.current = request.id
        respond(false)
      } else if (key === '1') {
        event.preventDefault()
        respond(true, 'once')
      } else if (key === '2' && canSession) {
        event.preventDefault()
        respond(true, 'session')
      } else if (key === 'enter') {
        const active = document.activeElement
        const inCard = cardRef.current?.contains(active)
        if (inCard) {
          event.preventDefault()
          respond(true, 'once')
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [respond, canSession, request.id])

  const pauseCountdown = (): void => {
    remainingRef.current = Math.max(0, deadlineRef.current - Date.now())
    setPaused(true)
  }
  const resumeCountdown = (): void => {
    deadlineRef.current = Date.now() + remainingRef.current
    setPaused(false)
  }

  const anim = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
    : { initial: { opacity: 0, y: 8, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 } }

  if (resolved) {
    return (
      <motion.div
        initial={anim.initial}
        animate={anim.animate}
        transition={{ duration: reduced ? 0.12 : 0.3, ease: [0.22, 1, 0.36, 1] }}
        className={cx('approval-resolved-wrap', compact && 'approval-compact-wrap')}
      >
        <ApprovalResolvedRow
          allow={resolved.allow}
          scope={resolved.scope as ApprovalDecision['scope']}
          at={Date.now()}
        />
      </motion.div>
    )
  }

  const modEnter = isMac() ? '⌘⇧↵' : 'Ctrl⇧↵'
  const targetBrief = (() => {
    const a = request.action
    switch (a.type) {
      case 'click':
      case 'double-click':
      case 'triple-click':
      case 'right-click':
        return a.label ?? `${Math.round(a.x)}, ${Math.round(a.y)}`
      case 'move':
        return `${Math.round(a.x)}, ${Math.round(a.y)}`
      case 'drag':
        return `${Math.round(a.from.x)}, ${Math.round(a.from.y)} → ${Math.round(a.to.x)}, ${Math.round(a.to.y)}`
      case 'type':
        return t('hud', 'focusedField') !== 'hud.focusedField' ? t('hud', 'focusedField') : 'Focused field'
      case 'key':
        return a.keys.join(' + ')
      case 'open-app':
        return a.app
      default:
        return a.type
    }
  })()

  return (
    <motion.div
      key={request.id}
      ref={cardRef}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={`approval-title-${request.id}`}
      aria-describedby={`approval-reason-${request.id}`}
      className={cx('approval-card', `approval-${tone}`, compact && 'approval-compact', low && 'is-low')}
      initial={anim.initial}
      animate={anim.animate}
      transition={{ duration: reduced ? 0.12 : 0.2, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={pauseCountdown}
      onMouseLeave={resumeCountdown}
      onFocus={(event) => {
        // Ignore programmatic container focus on mount so countdown runs live;
        // pause only when keyboard focus enters an inner interactive button.
        if (event.target !== cardRef.current) pauseCountdown()
      }}
      onBlur={(event) => {
        if (!cardRef.current?.contains(event.relatedTarget as Node | null)) resumeCountdown()
      }}
    >
      <header className="approval-header">
        <span className="approval-icon" aria-hidden="true">
          <ActionIcon action={request.action} />
        </span>
        <div className="approval-heading">
          {/* The action is the title; "Approval needed" stays for screen readers. */}
          <h2 id={`approval-title-${request.id}`} className="approval-title">
            <span className="sr-only">{t('hud', 'approvalTitle')}: </span>
            {describeAction(request.action, t as never)}
          </h2>
          <p id={`approval-reason-${request.id}`} className="approval-reason">
            {reasonText}
          </p>
        </div>
        <div className="approval-side">
          <Badge tone={tone} className="approval-risk">
            {riskLabel}
          </Badge>
          <span
            className={cx('approval-countdown', paused && 'is-paused', low && 'is-low')}
            title={paused ? t('hud', 'countdownPaused') : t('hud', 'autoDeniesIn', { seconds })}
            aria-label={paused ? t('hud', 'countdownPaused') : t('hud', 'autoDeniesIn', { seconds })}
          >
            {t('common', 'durationSeconds', { count: seconds })}
          </span>
        </div>
      </header>

      {/* The panel's compact card skips the target/undo list; the body shows only when it has something. */}
      {(!compact || request.targetCrop || preview.length > 0) && (
        <div className="approval-body">
          {!compact && (
            <dl className="approval-meta">
              <div>
                <dt>{t('hud', 'targetLabel')}</dt>
                <dd>{targetBrief}</dd>
              </div>
              <div>
                <dt>{t('hud', 'undoLabel')}</dt>
                <dd>{request.risk === 'destructive' ? t('hud', 'undoNone') : t('session', 'undoNextInstruction')}</dd>
              </div>
              <div data-testid="approval-voice-hint">
                <dt>{t('hud', 'voiceApprovalLabel') !== 'hud.voiceApprovalLabel' ? t('hud', 'voiceApprovalLabel') : 'Voice'}</dt>
                <dd>
                  {canApproveByVoice(request)
                    ? (t('hud', 'voiceApprovalAllowed') !== 'hud.voiceApprovalAllowed' ? t('hud', 'voiceApprovalAllowed') : 'Say Yes / No')
                    : (t('hud', 'voiceApprovalClickOnly') !== 'hud.voiceApprovalClickOnly' ? t('hud', 'voiceApprovalClickOnly') : 'Click required')}
                </dd>
              </div>
            </dl>
          )}
          {request.targetCrop && (
            <figure className="approval-crop" data-testid="approval-crop">
              <img
                src={request.targetCrop.dataUrl}
                alt={t('hud', 'targetCropAlt')}
                width={request.targetCrop.width}
                height={request.targetCrop.height}
              />
            </figure>
          )}
          {preview.length > 0 && (
            <ul className="approval-preview">
              {preview.map((row, index) => (
                <li key={index}>{row}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <footer className="approval-actions">
        {canSession ? (
          <Checkbox
            className="approval-remember"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            label={t('hud', 'allowSession')}
          />
        ) : (
          <span className="approval-remember is-pinned">
            {request.risk === 'destructive' ? t('hud', 'destructivePinned') : ''}
          </span>
        )}
        <Button variant="ghost" size="sm" className="approval-btn" onClick={() => respond(false)} aria-keyshortcuts="n Escape">
          <span>{t('hud', 'deny')}</span>
          <Kbd aria-hidden="true">Esc</Kbd>
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="approval-btn allow"
          onClick={() => {
            if (Date.now() - shownAtRef.current.at >= APPROVE_ARM_MS) respond(true, remember && canSession ? 'session' : 'once')
          }}
          aria-keyshortcuts="y 1 Control+Shift+Enter Meta+Shift+Enter"
        >
          <span>{t('hud', 'approve')}</span>
          <Kbd aria-hidden="true">{modEnter}</Kbd>
        </Button>
      </footer>
    </motion.div>
  )
}
