import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { hotkeyParts } from '../lib/format'
import { pressedKeys, type Pressed } from '../lib/hotkey'
import { PageRow } from './Page'
import { KeyCombo, cx } from './ui'

/**
 * A shortcut is pressed, not spelled out: a click on the keys listens for the next ones. The field is affectUI's select
 * trigger with its key caps inside; Esc or a click elsewhere leaves the old shortcut.
 */
export function HotkeyField({ label, value, onChange }: { label: string; value: string; onChange: (hotkey: string) => void }): React.JSX.Element {
  const t = useT()
  const [listening, setListening] = useState(false)
  const [pressed, setPressed] = useState<Pressed>({ held: [] })
  const stop = (): void => {
    setListening(false)
    setPressed({ held: [] })
  }

  useEffect(() => {
    if (!listening) return
    const onKey = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      if (event.type === 'keyup') {
        setPressed((before) => ({ ...before, held: pressedKeys(event).held }))
        return
      }
      if (event.repeat) return
      if (event.code === 'Escape') return stop()
      const next = pressedKeys(event)
      if (!next.hotkey) return setPressed(next)
      stop()
      onChange(next.hotkey)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
    }
  }, [listening, onChange])

  const hint = !listening ? t('settings', 'hotkeyDesc') : pressed.refused === 'needs-modifier' ? t('settings', 'hotkeyNeedsModifier', { keys: hotkeyParts('Control+Alt+Command').join(' ') }) : pressed.refused === 'reserved' ? t('settings', 'hotkeyReserved') : t('settings', 'hotkeyCancel')
  const keys = hotkeyParts(listening ? pressed.held.join('+') : value)
  return (
    <PageRow label={label} hint={hint} live>
      <button
        type="button"
        className={cx('hotkey-field', listening && 'is-listening')}
        data-testid="settings-hotkey"
        aria-label={`${label}: ${listening ? t('settings', 'hotkeyPress') : keys.join(' ')}`}
        aria-pressed={listening}
        onClick={() => setListening(true)}
        onBlur={stop}
      >
        {listening && keys.length === 0 ? <span>{t('settings', 'hotkeyPress')}</span> : <KeyCombo hotkey={listening ? pressed.held.join('+') : value} />}
      </button>
    </PageRow>
  )
}
