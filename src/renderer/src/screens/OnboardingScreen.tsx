import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconCircleCheck,
  IconMicrophone,
  IconRobot,
  IconScreenShare,
  IconShieldCheck,
  IconShieldLock,
  IconSparkles
} from '@tabler/icons-react'
import { useState } from 'react'
import { VoiceOrb } from '../components/VoiceOrb'
import { Badge, Button, Card, StatusDot, type Tone } from '../components/ui'
import { useAppStore } from '../store/app-store'

const PERMISSION_META: Record<
  string,
  { label: string; icon: React.JSX.Element; why: string }
> = {
  screen: {
    label: 'Screen Recording',
    icon: <IconScreenShare size={17} stroke={1.7} aria-hidden="true" />,
    why: 'Freedive captures the active display and sends downscaled frames only when you ask it to act.'
  },
  accessibility: {
    label: 'Accessibility',
    icon: <IconRobot size={17} stroke={1.7} aria-hidden="true" />,
    why: 'Needed only in Drive mode to move the pointer and type. Dry run never injects input.'
  },
  microphone: {
    label: 'Microphone',
    icon: <IconMicrophone size={17} stroke={1.7} aria-hidden="true" />,
    why: 'Push-to-talk voice input. Audio is transcribed locally with Whisper and never stored.'
  }
}

function permissionTone(status: string): Tone {
  if (status === 'granted') return 'success'
  if (status === 'denied') return 'warning'
  return 'neutral'
}

export function OnboardingScreen(): React.JSX.Element {
  const permissions = useAppStore((state) => state.permissions)
  const requestPermission = useAppStore((state) => state.requestPermission)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const dismissOnboarding = useAppStore((state) => state.dismissOnboarding)
  const setScreen = useAppStore((state) => state.setScreen)
  const settings = useAppStore((state) => state.settings)
  const statuses = useAppStore((state) => state.statuses)
  const [busy, setBusy] = useState(false)

  const status = settings ? statuses[settings.providerId] : undefined

  const finish = async (): Promise<void> => {
    setBusy(true)
    try {
      await dismissOnboarding()
      setScreen('session')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="onboarding">
      <div className="onboarding-inner">
        <div className="onboarding-hero">
          <VoiceOrb state="idle" size={132} />
          <p className="hero-eyebrow">
            <IconSparkles size={13} stroke={1.9} aria-hidden="true" />
            Welcome to Freedive
          </p>
          <h1 className="onboarding-title">A computer-use copilot you can actually audit.</h1>
          <p className="onboarding-subtitle">
            Three quick checks and you are ready. Freedive starts in Dry run with push-to-talk, so nothing is clicked
            and no microphone is open until you ask.
          </p>
        </div>

        <Card
          title="Permissions"
          subtitle="Required for live capture and input; Dry run works without them."
          actions={
            <Button size="sm" variant="ghost" onClick={() => void refreshPermissions()}>
              Refresh
            </Button>
          }
        >
          <ul className="onboarding-list">
            {permissions.length === 0 && <li className="onboarding-empty">No permission data reported on this platform.</li>}
            {permissions.map((permission) => {
              const meta = PERMISSION_META[permission.kind] ?? {
                label: permission.kind,
                icon: <IconShieldCheck size={17} stroke={1.7} aria-hidden="true" />,
                why: permission.detail ?? ''
              }
              return (
                <li key={permission.kind} className="onboarding-row">
                  <span className="onboarding-icon">{meta.icon}</span>
                  <div className="onboarding-row-text">
                    <div className="onboarding-row-title">
                      <strong>{meta.label}</strong>
                      <Badge tone={permissionTone(permission.status)} dot>
                        {permission.status}
                      </Badge>
                    </div>
                    <p>{meta.why}</p>
                    {permission.status !== 'granted' && permission.settingsHint && (
                      <p className="onboarding-hint">{permission.settingsHint}</p>
                    )}
                  </div>
                  {permission.status !== 'granted' && permission.canRequest && (
                    <Button size="sm" onClick={() => void requestPermission(permission.kind)}>
                      Request
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>

        <Card
          title="Provider"
          subtitle="The offline demo works immediately. Bring a key or a signed-in CLI whenever you like."
          actions={<StatusDot tone={status?.status === 'ready' ? 'success' : 'warning'} />}
        >
          <div className="onboarding-provider">
            <div>
              <strong>{settings ? status?.providerId ?? settings.providerId : 'Demo'}</strong>
              <p>{status?.detail ?? 'Offline demo provider is always available.'}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setScreen('providers')}>
              Choose provider
              <IconArrowRight size={14} stroke={1.9} aria-hidden="true" />
            </Button>
          </div>
        </Card>

        <Card title="Safety defaults" subtitle="Designed to fail safe, not to look autonomous.">
          <ul className="onboarding-safety">
            <li>
              <IconShieldCheck size={16} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>Dry run by default.</strong> Actions are planned and logged, never injected until you switch to
                Drive.
              </span>
            </li>
            <li>
              <IconShieldLock size={16} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>Risky actions ask.</strong> Destructive actions always ask once and can never be remembered.
              </span>
            </li>
            <li>
              <IconAlertTriangle size={16} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>Passwords are off limits.</strong> Typing into a secure field is blocked without asking, even in
                full access.
              </span>
            </li>
            <li>
              <IconCircleCheck size={16} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>Egress ledger.</strong> See frames, audio seconds, turns and domains per provider. Content is
                never stored.
              </span>
            </li>
          </ul>
        </Card>

        <div className="onboarding-actions">
          <Button variant="primary" size="lg" loading={busy} onClick={() => void finish()} data-testid="onboarding-start">
            <IconCheck size={16} stroke={2.2} aria-hidden="true" />
            Start in Dry run
          </Button>
          <Button variant="ghost" size="lg" onClick={() => setScreen('doctor')}>
            Run diagnostics
          </Button>
        </div>
      </div>
    </div>
  )
}
