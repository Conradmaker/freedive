import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleX,
  IconRefresh,
  IconStethoscope
} from '@tabler/icons-react'
import { useEffect } from 'react'
import { Badge, Button, Card, cx, Spinner, type Tone } from '../components/ui'
import { useAppStore } from '../store/app-store'

function checkTone(status: 'ok' | 'warn' | 'error'): Tone {
  return status === 'ok' ? 'success' : status === 'warn' ? 'warning' : 'danger'
}

export function DoctorScreen(): React.JSX.Element {
  const doctor = useAppStore((state) => state.doctor)
  const running = useAppStore((state) => state.doctorRunning)
  const runDoctor = useAppStore((state) => state.runDoctor)
  const platform = useAppStore((state) => state.state?.platform)

  useEffect(() => {
    if (!doctor && !running) void runDoctor()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const groups = [
    { id: 'platform', label: 'Platform', test: (id: string, label: string) => !label.startsWith('Provider:') && !label.startsWith('Permission:') },
    { id: 'permissions', label: 'Permissions', test: (_id: string, label: string) => label.startsWith('Permission:') },
    { id: 'providers', label: 'Providers', test: (_id: string, label: string) => label.startsWith('Provider:') }
  ]

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Doctor</h1>
          <p className="screen-subtitle">
            Checks input drivers, screen capture, permissions, storage and provider readiness. No billable model calls
            and no credentials are sent.
          </p>
        </div>
        <Button
          variant="primary"
          icon={running ? <Spinner size={14} /> : <IconRefresh size={15} stroke={2} aria-hidden="true" />}
          loading={running}
          onClick={() => void runDoctor()}
          data-testid="doctor-run"
        >
          Run checks
        </Button>
      </header>
      <div className="screen-body doctor-layout">
        {platform && (
          <div className="platform-cards">
            <div className="platform-card">
              <span className="platform-label">OS</span>
              <span className="platform-value">
                {platform.os}
                {platform.os === 'windows' ? ' (alpha)' : ''} · {platform.arch}
              </span>
              <span className="platform-sub">{platform.release}</span>
            </div>
            <div className="platform-card">
              <span className="platform-label">Input driver</span>
              <span className="platform-value">{platform.inputDriver}</span>
              <span className="platform-sub">Dry run never injects input</span>
            </div>
            <div className="platform-card">
              <span className="platform-label">Capture</span>
              <span className="platform-value">{platform.captureDriver}</span>
              <span className="platform-sub">
                {platform.displays.length} display{platform.displays.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        )}

        {!doctor && running && (
          <Card>
            <div className="inspector-empty">
              <Spinner size={16} />
              <span>Running environment checks…</span>
            </div>
          </Card>
        )}

        {doctor && (
          <>
            <div className={cx('doctor-summary', doctor.ok ? 'is-ok' : 'is-error')}>
              {doctor.ok ? (
                <IconCircleCheck size={18} stroke={1.9} aria-hidden="true" />
              ) : (
                <IconAlertTriangle size={18} stroke={1.9} aria-hidden="true" />
              )}
              <span>
                {doctor.ok
                  ? `No blocking errors · ${doctor.checks.filter((check) => check.status === 'ok').length} checks passed`
                  : 'Blocking errors found — review the items below'}
              </span>
            </div>
            {groups.map((group) => {
              const checks = doctor.checks.filter((check) => group.test(check.id, check.label))
              if (checks.length === 0) return null
              return (
                <Card key={group.id} title={group.label} subtitle={`${checks.length} checks`}>
                  <ul className="doctor-list">
                    {checks.map((check) => (
                      <li key={check.id} className={cx('doctor-row', `doctor-${check.status}`)}>
                        <span className={cx('doctor-icon', `tone-${checkTone(check.status)}`)}>
                          {check.status === 'ok' ? (
                            <IconCircleCheck size={17} stroke={1.8} aria-hidden="true" />
                          ) : check.status === 'warn' ? (
                            <IconAlertTriangle size={17} stroke={1.8} aria-hidden="true" />
                          ) : (
                            <IconCircleX size={17} stroke={1.8} aria-hidden="true" />
                          )}
                        </span>
                        <div className="doctor-text">
                          <div className="doctor-title-row">
                            <strong>{check.label}</strong>
                            <Badge tone={checkTone(check.status)}>{check.status}</Badge>
                          </div>
                          <p>{check.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )
            })}
          </>
        )}
        <div className="doctor-footnote">
          <StethoscopeIcon />
          <span>
            Need deeper checks? Run <code>freedive --cli doctor</code>, <code>self-test</code> or <code>bench</code> from
            a terminal for machine-readable output.
          </span>
        </div>
      </div>
    </div>
  )
}

function StethoscopeIcon(): React.JSX.Element {
  return <IconStethoscope size={15} stroke={1.8} aria-hidden="true" />
}
