import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconShieldCheck,
  IconShieldExclamation,
  IconX
} from '@tabler/icons-react'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { translate, useI18n } from '../i18n'
import { describeAction, formatClock, isMac } from '../lib/format'
import { Badge, Button, Kbd, cx } from './ui'

// Freefall: keys typed ahead never answer a card. Approving needs a fresh
// press after the card has been up this long; denying works at once.
export const APPROVE_ARM_MS = 500

const RISK_KEY = { safe: 'riskSafe', risky: 'riskRisky', destructive: 'riskDestructive' } as const

function useApprovalT(): (ns: 'hud' | 'session' | 'common' | 'errors', key: string, params?: Record<string, string | number>) => string {
  const i18n = (() => {
    try {
      // Always called exactly once per render.
      return useI18n()
    } catch {
      return null
    }
  })()
  return (ns, key, params) =>
    i18n ? i18n.t(ns as never, key as never, params) : translate('en', ns, key, params ?? {})
}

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
  const t = useApprovalT()
  const scopeKey =
    scope === 'session'
      ? 'approvalScopeSession'
      : scope === 'always'
        ? 'approvalScopeAlways'
        : 'approvalScopeOnce'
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
  const t = useApprovalT()
  const reduced = useReducedMotion()
  const [now, setNow] = useState(() => Date.now())
  const [paused, setPaused] = useState(false)
  const [resolved, setResolved] = useState<{ allow: boolean; scope?: string } | null>(null)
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
  const total = Math.max(1, request.countdownMs)
  const ratio = Math.max(0, Math.min(1, remaining / total))
  const seconds = Math.ceil(remaining / 1000)
  const low = seconds <= 10 && !paused
  const tone = request.risk === 'destructive' ? 'danger' : request.risk === 'risky' ? 'warning' : 'info'
  const Icon = request.risk === 'safe' ? IconShieldCheck : IconShieldExclamation
  const canSession = request.scopes.includes('session') && request.risk !== 'destructive'
  const canAlways = request.scopes.includes('always') && request.risk !== 'destructive'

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
      } else if (key === '3' && canAlways) {
        event.preventDefault()
        respond(true, 'always')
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
  }, [respond, canSession, canAlways, request.id])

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
        <span className={cx('approval-icon', `tone-${tone}`)} aria-hidden="true">
          <Icon size={16} />
        </span>
        <div className="approval-heading">
          <div className="approval-title-row">
            {/* affectUI Approval Card: the action is the title; "Approval needed" stays for screen readers. */}
            <h2 id={`approval-title-${request.id}`} className="approval-title">
              <span className="sr-only">{t('hud', 'approvalTitle')}: </span>
              {describeAction(request.action, t as never)}
            </h2>
            <Badge tone={tone} className="approval-risk">
              {riskLabel}
            </Badge>
          </div>
          {compact && (
            <p id={`approval-reason-${request.id}`} className="approval-reason">
              {reasonText}
            </p>
          )}
        </div>
        <div
          className={cx('approval-countdown', paused && 'is-paused', low && 'is-low')}
          title={paused ? t('hud', 'countdownPaused') : t('hud', 'autoDeniesIn', { seconds })}
          aria-label={paused ? t('hud', 'countdownPaused') : t('hud', 'autoDeniesIn', { seconds })}
        >
          <IconClock size={14} aria-hidden="true" />
          <span>
            {paused ? '❚❚ ' : ''}
            {seconds}s
          </span>
        </div>
      </header>

      <div className="approval-body">
        <dl className="approval-meta">
          <div>
            <dt>{t('hud', 'targetLabel')}</dt>
            <dd>{targetBrief}</dd>
          </div>
          <div>
            <dt>{t('hud', 'effectLabel')}</dt>
            <dd
              id={!compact ? `approval-reason-${request.id}` : undefined}
              className={!compact ? 'approval-reason' : undefined}
            >
              {reasonText}
            </dd>
          </div>
          <div>
            <dt>{t('hud', 'undoLabel')}</dt>
            <dd>{request.risk === 'destructive' ? t('hud', 'undoNone') : t('session', 'undoNextInstruction')}</dd>
          </div>
        </dl>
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
        {request.risk === 'destructive' && (
          <p className="approval-pinned">
            <IconAlertTriangle size={14} aria-hidden="true" />
            {t('hud', 'destructivePinned')}
          </p>
        )}
      </div>

      <div className="approval-progress" aria-hidden="true">
        <span
          className={cx('approval-progress-fill', ratio < 0.25 && 'is-low')}
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>

      <footer className="approval-actions">
        <Button
          variant="ghost"
          size="sm"
          className="hud-quick-btn deny"
          icon={<IconX size={14} aria-hidden="true" />}
          onClick={() => respond(false)}
          aria-keyshortcuts="n Escape"
        >
          <span>{t('hud', 'deny')}</span>
          <Kbd aria-hidden="true">Esc</Kbd>
        </Button>
        <div className="approval-allow-group">
          {canSession && (
            <Button
              variant="secondary"
              size="sm"
              className="hud-quick-btn"
              onClick={() => respond(true, 'session')}
              aria-keyshortcuts="2"
            >
              <span>{t('hud', 'allowSession')}</span>
              <Kbd aria-hidden="true">2</Kbd>
            </Button>
          )}
          {canAlways && (
            <Button
              variant="secondary"
              size="sm"
              className="hud-quick-btn"
              onClick={() => respond(true, 'always')}
              aria-keyshortcuts="3"
            >
              <span>{t('hud', 'allowAlways')}</span>
              <Kbd aria-hidden="true">3</Kbd>
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            className="hud-quick-btn allow"
            icon={<IconCheck size={14} aria-hidden="true" />}
            onClick={() => respond(true, 'once')}
            aria-keyshortcuts="y 1 Control+Shift+Enter Meta+Shift+Enter"
          >
            <span>{t('hud', 'allowOnce')}</span>
            <Kbd aria-hidden="true">{modEnter}</Kbd>
          </Button>
        </div>
      </footer>
    </motion.div>
  )
}
