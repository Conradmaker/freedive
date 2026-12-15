import { useEffect, useRef, useState } from 'react'
import { VoiceOrb } from '../components/VoiceOrb'
import { useAppStore } from '../store/app-store'

/**
 * Quick panel surface (`?panel=1`): the small always-available window.
 * Owns the session start/stop, push-to-talk and text-send entry points;
 * full timeline/approvals live in the main window (TASK-13 will richen this).
 * Rendered by main.tsx with the studio bridge in browser previews.
 */
export function QuickPanel(): React.JSX.Element {
  const phase = useAppStore((state) => state.phase)
  const settings = useAppStore((state) => state.settings)
  const sendText = useAppStore((state) => state.sendText)
  const startListening = useAppStore((state) => state.startListening)
  const stopListening = useAppStore((state) => state.stopListening)
  const stopSession = useAppStore((state) => state.stopSession)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (typeof document !== 'undefined') document.body.classList.add('is-panel')
    return () => {
      if (typeof document !== 'undefined') document.body.classList.remove('is-panel')
    }
  }, [])

  const listening = phase === 'listening'
  const busy = ['thinking', 'acting', 'awaiting_approval', 'transcribing'].includes(phase)

  const [isDragActive, setDragActive] = useState(false)
  useEffect(() => {
    const onDragOver = (event: DragEvent): void => {
      event.preventDefault()
      setDragActive(true)
    }
    const onDragLeave = (): void => setDragActive(false)
    const onDrop = (event: DragEvent): void => {
      event.preventDefault()
      setDragActive(false)
      const file = event.dataTransfer?.files[0]
      if (file) void sendText(`[file] ${file.name}`)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [sendText])

  const submit = (): void => {
    const value = inputRef.current?.value.trim() ?? ''
    if (!value) return
    void sendText(value)
    if (inputRef.current) inputRef.current.value = ''
  }

  const toggleListen = (): void => {
    if (listening) void stopListening()
    else void startListening()
  }

  return (
    <div className="quick-panel" data-testid="quick-panel">
      <div className="quick-panel-orb">
        <button
          type="button"
          className="quick-panel-orb-btn"
          aria-label={listening ? 'Stop listening' : 'Start listening'}
          aria-pressed={listening}
          onClick={toggleListen}
        >
          <VoiceOrb state={phase} size={64} />
        </button>
      </div>
      <div className="quick-panel-main">
        <div className="quick-panel-status" role="status" aria-live="polite">
          {phase === 'idle' ? 'Ready' : phase}
          {settings?.mode === 'drive' ? ' · Drive' : ' · Dry run'}
        </div>
        <div className="quick-panel-row">
          <input
            ref={inputRef}
            className="quick-panel-input"
            type="text"
            placeholder="Ask Freedive…"
            aria-label="Ask Freedive"
            disabled={busy}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
          />
          <button type="button" className="quick-panel-btn" onClick={submit} disabled={busy}>
            Send
          </button>
          <button
            type="button"
            className="quick-panel-btn"
            onClick={toggleListen}
            aria-pressed={listening}
          >
            {listening ? 'Stop' : 'Talk'}
          </button>
          <button type="button" className="quick-panel-btn" onClick={() => void stopSession()}>
            End
          </button>
        </div>
        {isDragActive && <div className="quick-panel-drop">Drop to attach</div>}
      </div>
    </div>
  )
}
