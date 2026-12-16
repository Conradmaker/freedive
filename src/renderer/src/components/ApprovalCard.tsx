import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconShieldCheck,
  IconShieldExclamation,
  IconX
} from '@tabler/icons-react'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { translate, useI18n } from '../i18n'
import { describeAction, previewAction } from '../lib/format'
import { Badge, Button, Kbd, cx } from './ui'

const RISK_KEY = { safe: 'riskSafe', risky: 'riskRisky', destructive: 'riskDestructive' } as const

export function ApprovalCard({
  request,
  onRespond,
  compact = false
}: {
  request: ApprovalRequest
  onRespond: (decision: ApprovalDecision) => void
  compact?: boolean
}): React.JSX.Element {
  const i18n = (() => {
    try {
      // Always called exactly once per render.
      return useI18n()
    } catch {
      return null
    }
  })()
  const t = (ns: 'hud' | 'session' | 'common', key: string, params?: Record<string, string | number>): string =>
    i18n ? i18n.t(ns as never, key as never, params) : translate('en', ns, key, params ?? {})
  const reduced = useReducedMotion()
  const [now, setNow] = useState(() => Date.now())
  const [paused, setPaused] = useState(false)
  const [resolved, setResolved] = useState<{ allow: boolean; scope?: string } | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const deadlineRef = useRef(request.expiresAt)
  const remainingRef = useRef(request.expiresAt - Date.now())

  useEffect(() => {
    deadlineRef.current = request.expiresAt
    remainingRef.current = request.expiresAt - Date.now()
    setResolved(null)
    setPaused(false)
  }, [request.id, request.expiresAt])

  useEffect(() => {
    if (paused) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 120)
    return () => clearInterval(timer)
  }, [request.id, paused])

  useEffect(() => {
    cardRef.current?.focus()
  }, [request.id])

  const effectiveNow = paused ? deadlineRef.current - remainingRef.current : now
  const remaining = Math.max(0, (paused ? remainingRef.current : deadlineRef.current - effectiveNow))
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
      const out = i18n
        ? i18n.t(ns as never, key as never, ref.params)
        : translate('en', ns as never, key, ref.params ?? {})
      if (out && out !== `${ns}.${key}`) return out
    }
    return fallback
  }
  const reasonText = request.reasonKey
    ? translateRef({ key: request.reasonKey, params: request.reasonParams }, request.reason)
    : request.reason
  const preview =
    request.preview.length > 0
      ? request.preview.map((row, index) => {
          const ref = request.previewKeys?.[index]
          return ref ? translateRef(ref, row) : row
        })
      : previewAction(request.action, t as never)
  const riskLabel = t('hud', RISK_KEY[request.risk])

  const respond = useCallback(
    (allow: boolean, scope?: ApprovalDecision['scope']): void => {
      onRespond({ requestId: request.id, allow, scope })
      // Brief resolved morph; the parent usually unmounts on approval.resolved.
      // Guarded per-request so a second distinct click in tests still reports.
      setTimeout(() => {
        setResolved({ allow, scope: scope ?? 'once' })
      }, 1200)
    },
    [onRespond, request.id]
  )

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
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
      } else if (key === 'n' || key === 'escape') {
        event.preventDefault()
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
  }, [respond, canSession, canAlways])

  const pauseCountdown = (): void => {
    remainingRef.current = Math.max(0, deadlineRef.current - Date.now())
    setPaused(true)
  }
  const resumeCountdown = (): void => {
    deadlineRef.current = Date.now() + remainingRef.current
    setPaused(false)
  }

  const anim = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: 8, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 4, scale: 0.99 } }

  if (resolved) {
    return (
      <motion.div
        initial={anim.initial}
        animate={anim.animate}
        className={cx('approval-card', `approval-${tone}`, 'approval-resolved', compact && 'approval-compact')}
        role="status"
        data-testid="approval-resolved"
      >
        <span className={cx('approval-icon', `tone-${tone}`)}>
          {resolved.allow ? <IconCheck size={16} stroke={2.2} aria-hidden="true" /> : <IconX size={16} stroke={2.2} aria-hidden="true" />}
        </span>
        <span className="approval-resolved-text">
          {resolved.allow ? t('hud', 'resolvedAllowed') : t('hud', 'resolvedDenied')}
          {resolved.scope && resolved.scope !== 'once' ? ` · ${resolved.scope}` : ''}
        </span>
        <span className="approval-resolved-action">{describeAction(request.action, t as never)}</span>
      </motion.div>
    )
  }

  return (
    <AnimatePresence mode="wait">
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
        exit={anim.exit}
        transition={{ duration: reduced ? 0.1 : 0.32, ease: [0.22, 1, 0.36, 1] }}
        onMouseEnter={pauseCountdown}
        onMouseLeave={resumeCountdown}
        onFocus={pauseCountdown}
        onBlur={resumeCountdown}
      >
        <header className="approval-header">
          <span className={cx('approval-icon', `tone-${tone}`)}>
            <Icon size={18} stroke={1.9} aria-hidden="true" />
          </span>
          <div className="approval-heading">
            <div className="approval-title-row">
              <h2 id={`approval-title-${request.id}`} className="approval-title">
                {t('hud', 'approvalTitle')}
              </h2>
              <Badge tone={tone}>{riskLabel}</Badge>
            </div>
            <p id={`approval-reason-${request.id}`} className="approval-reason">
              {reasonText}
            </p>
          </div>
          <div
            className={cx('approval-countdown', paused && 'is-paused', low && 'is-low')}
            title={paused ? t('hud', 'countdownPaused') : t('hud', 'autoDeniesIn', { seconds })}
            aria-label={paused ? t('hud', 'countdownPaused') : t('hud', 'autoDeniesIn', { seconds })}
          >
            <IconClock size={14} stroke={1.8} aria-hidden="true" />
            <span>{paused ? '❚❚ ' : ''}{seconds}s</span>
          </div>
        </header>

        <div className="approval-body">
          <div className="approval-action-line">{describeAction(request.action, t as never)}</div>
          <dl className="approval-meta">
            <div><dt>{t('hud', 'targetLabel')}</dt><dd>{describeAction(request.action, t as never)}</dd></div>
            <div><dt>{t('hud', 'effectLabel')}</dt><dd>{preview[0] ?? reasonText}</dd></div>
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
          <ul className="approval-preview">
            {preview.map((row, index) => (
              <li key={index}>{row}</li>
            ))}
          </ul>
          {request.risk === 'destructive' && (
            <p className="approval-pinned">
              <IconAlertTriangle size={13} stroke={1.9} aria-hidden="true" />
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
            icon={<IconX size={14} stroke={2} aria-hidden="true" />}
            onClick={() => respond(false)}
            aria-keyshortcuts="n"
          >
            <span>{t('hud', 'deny')}</span>
            <Kbd aria-hidden="true">N</Kbd>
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
              icon={<IconCheck size={14} stroke={2.2} aria-hidden="true" />}
              onClick={() => respond(true, 'once')}
              aria-keyshortcuts="y Control+Shift+Enter Meta+Shift+Enter"
            >
              <span>{t('hud', 'allowOnce')}</span>
              <Kbd aria-hidden="true">Y</Kbd>
            </Button>
          </div>
        </footer>
      </motion.div>
    </AnimatePresence>
  )
}
