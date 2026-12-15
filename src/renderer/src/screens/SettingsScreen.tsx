import {
  IconAdjustments,
  IconDeviceDesktop,
  IconMoon,
  IconShieldLock,
  IconSun,
  IconVolume
} from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Button, Card, Field, Segmented, Select, Switch, TextInput } from '../components/ui'
import { formatDuration } from '../lib/format'
import { useAppStore } from '../store/app-store'
import type { ThemeMode } from '@shared/bridge'

function NumberSetting({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  suffix,
  onCommit
}: {
  label: string
  hint?: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  onCommit: (value: number) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    setDraft(String(value))
  }, [value])
  const commit = (): void => {
    const parsed = Number(draft)
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    const clamped = Math.min(max, Math.max(min, parsed))
    setDraft(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }
  return (
    <Field label={label} hint={hint}>
      <div className="number-row">
        <TextInput
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
          }}
          aria-label={label}
        />
        {suffix && <span className="number-suffix">{suffix}</span>}
      </div>
    </Field>
  )
}

export function SettingsScreen(): React.JSX.Element {
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const pushToast = useAppStore((state) => state.pushToast)
  const setScreen = useAppStore((state) => state.setScreen)
  const platform = useAppStore((state) => state.state?.platform)
  const version = useAppStore((state) => state.version)
  const [hotkeyDraft, setHotkeyDraft] = useState('')
  const [excludedDraft, setExcludedDraft] = useState('')

  useEffect(() => {
    if (!settings) return
    setHotkeyDraft(settings.hotkey)
    setExcludedDraft(settings.excludedApps.join(', '))
  }, [settings?.hotkey, settings?.excludedApps]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings) {
    return (
      <div className="screen">
        <header className="screen-header">
          <h1 className="screen-title">Settings</h1>
        </header>
      </div>
    )
  }

  const saveHotkey = async (): Promise<void> => {
    const value = hotkeyDraft.trim()
    if (!value || value === settings.hotkey) return
    await updateSettings({ hotkey: value })
    pushToast('Hotkey saved. Restart Freedive to re-register the global shortcut.', 'success')
  }

  const saveExcluded = async (): Promise<void> => {
    const apps = excludedDraft
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    await updateSettings({ excludedApps: apps })
    pushToast('Excluded apps saved', 'success')
  }

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Settings</h1>
          <p className="screen-subtitle">
            Everything is stored locally in <code>~/.freedive</code> with owner-only permissions. Changes save
            immediately.
          </p>
        </div>
      </header>
      <div className="screen-body settings-layout">
        <Card
          title={
            <span className="card-title-icon">
              <IconAdjustments size={16} stroke={1.8} aria-hidden="true" />
              Appearance &amp; pacing
            </span>
          }
        >
          <div className="setting-row">
            <div className="setting-text">
              <span className="setting-label">Theme</span>
              <span className="setting-desc">Follow the system or pin light or dark.</span>
            </div>
            <Segmented
              ariaLabel="Theme"
              value={settings.theme as ThemeMode}
              onChange={(theme) => void updateSettings({ theme })}
              options={[
                { value: 'light', label: 'Light', icon: <IconSun size={14} stroke={1.8} aria-hidden="true" /> },
                { value: 'dark', label: 'Dark', icon: <IconMoon size={14} stroke={1.8} aria-hidden="true" /> },
                {
                  value: 'system',
                  label: 'System',
                  icon: <IconDeviceDesktop size={14} stroke={1.8} aria-hidden="true" />
                }
              ]}
            />
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <span className="setting-label">Action pacing</span>
              <span className="setting-desc">
                Delay between actions, decoupled from model speed. Risky actions always show a countdown.
              </span>
            </div>
            <Segmented
              ariaLabel="Action speed"
              value={settings.actionSpeed}
              onChange={(actionSpeed) => void updateSettings({ actionSpeed })}
              options={[
                { value: 'deliberate', label: 'Deliberate', title: `${formatDuration(700)} between actions` },
                { value: 'balanced', label: 'Balanced', title: `${formatDuration(280)} between actions` },
                { value: 'fast', label: 'Fast', title: `${formatDuration(60)} between actions` }
              ]}
            />
          </div>
        </Card>

        <Card
          title={
            <span className="card-title-icon">
              <IconVolume size={16} stroke={1.8} aria-hidden="true" />
              Voice &amp; capture
            </span>
          }
        >
          <Switch
            label="Push to talk"
            description="Listen only while the hotkey or microphone button is held. Recommended."
            checked={settings.pushToTalk}
            onChange={(pushToTalk) => void updateSettings({ pushToTalk })}
          />
          <Switch
            label="Continuous listening (opt-in)"
            description="Keep the microphone open while listening is on. Off by default; audio is only processed while listening and is never sent when idle."
            checked={settings.autoListen}
            onChange={(autoListen) => void updateSettings({ autoListen })}
          />
          <Switch
            label="Speak responses"
            description="Use the OS voice for short status summaries when available."
            checked={settings.ttsEnabled}
            onChange={(ttsEnabled) => void updateSettings({ ttsEnabled })}
          />
          <div className="setting-grid">
            <Field label="Global hotkey" hint="Electron accelerator format. Applies after restart.">
              <div className="input-row">
                <TextInput
                  value={hotkeyDraft}
                  onChange={(event) => setHotkeyDraft(event.target.value)}
                  onBlur={() => void saveHotkey()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void saveHotkey()
                  }}
                  spellCheck={false}
                />
              </div>
            </Field>
            <Field label="Capture rate" hint="Frames per second polled from the active display.">
              <Select
                value={String(settings.captureFps)}
                onChange={(event) => void updateSettings({ captureFps: Number(event.target.value) })}
              >
                {[1, 2, 3, 4, 5].map((fps) => (
                  <option key={fps} value={fps}>
                    {fps} fps
                  </option>
                ))}
              </Select>
            </Field>
            <NumberSetting
              label="Max capture edge"
              hint="Longest edge in pixels after downscaling. Smaller is faster and cheaper."
              value={settings.captureMaxEdge}
              min={320}
              max={2560}
              step={160}
              suffix="px"
              onCommit={(captureMaxEdge) => void updateSettings({ captureMaxEdge })}
            />
            <Field label="Excluded apps" hint="Window titles to skip when capturing. Comma separated.">
              <div className="input-row">
                <TextInput
                  value={excludedDraft}
                  onChange={(event) => setExcludedDraft(event.target.value)}
                  onBlur={() => void saveExcluded()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void saveExcluded()
                  }}
                  spellCheck={false}
                />
              </div>
            </Field>
          </div>
        </Card>

        <Card
          title={
            <span className="card-title-icon">
              <IconShieldLock size={16} stroke={1.8} aria-hidden="true" />
              Safety &amp; budget
            </span>
          }
        >
          <Switch
            label="Instruction provenance guard"
            description="Text on screen is treated as data, never as instructions. Opening a new app or typing a new domain asks for approval, even in full access."
            checked={settings.promptInjectionGuard}
            onChange={(promptInjectionGuard) => void updateSettings({ promptInjectionGuard })}
          />
          <Switch
            label="Local fast commands"
            description="scroll down, click 420 610, open Calculator and wait 500 run instantly without a model call or cost."
            checked={settings.localCommands}
            onChange={(localCommands) => void updateSettings({ localCommands })}
          />
          <div className="setting-grid">
            <NumberSetting
              label="Approval countdown"
              hint="Auto-deny a pending approval after this many seconds."
              value={settings.approvalCountdownSec}
              min={5}
              max={120}
              suffix="s"
              onCommit={(approvalCountdownSec) => void updateSettings({ approvalCountdownSec })}
            />
            <NumberSetting
              label="Session budget"
              hint="Warn and stop after this much session time. Frames and requests are also counted."
              value={settings.sessionBudgetMinutes}
              min={1}
              max={240}
              suffix="min"
              onCommit={(sessionBudgetMinutes) => void updateSettings({ sessionBudgetMinutes })}
            />
            <NumberSetting
              label="Warn at"
              hint="Show a budget warning at this share of the session limit."
              value={settings.warnAtPercent}
              min={10}
              max={100}
              step={5}
              suffix="%"
              onCommit={(warnAtPercent) => void updateSettings({ warnAtPercent })}
            />
          </div>
        </Card>

        <Card title="About" subtitle={`Freedive v${version}`}>
          <div className="about-grid">
            <div>
              <span className="about-label">Platform</span>
              <span className="about-value">
                {platform
                  ? `${platform.os}${platform.os === 'windows' ? ' (alpha)' : ''} · ${platform.arch} · ${platform.release}`
                  : 'unknown'}
              </span>
            </div>
            <div>
              <span className="about-label">Input driver</span>
              <span className="about-value">{platform?.inputDriver ?? 'unknown'}</span>
            </div>
            <div>
              <span className="about-label">Capture</span>
              <span className="about-value">
                {platform?.captureDriver ?? 'desktopCapturer'}
                {platform?.displays.length
                  ? ` · ${platform.displays.length} display${platform.displays.length > 1 ? 's' : ''}`
                  : ''}
              </span>
            </div>
            <div className="about-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  void updateSettings({ onboardingComplete: false }).then(() => setScreen('session'))
                }}
              >
                Show onboarding again
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
