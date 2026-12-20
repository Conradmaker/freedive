// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalRequest } from '../../src/shared/events'
import { nativeHelpersCheck } from '../../src/main/app/doctor'
import { ApprovalCard, canApproveByVoice } from '../../src/renderer/src/components/ApprovalCard'
import { ModelPicker } from '../../src/renderer/src/components/session/ModelPicker'
import { en } from '../../src/renderer/src/i18n/locales/en'
import { hi, ja, ko, zh } from '../../src/renderer/src/i18n/locales'
import { formatCacheHitRate } from '../../src/renderer/src/lib/format'
import { applyBridgeEvent, initialSessionState } from '../../src/renderer/src/store/reducer'

afterEach(cleanup)

function makeApproval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: 'req-1',
    sessionId: 'sess-1',
    turnId: 'turn-1',
    action: { type: 'click', x: 400, y: 500, label: 'Send' },
    risk: 'risky',
    reason: 'Clicking it may send',
    preview: ['Clicks “Send”'],
    scopes: ['once', 'session'],
    createdAt: Date.now(),
    expiresAt: Date.now() + 30_000,
    countdownMs: 30_000,
    ...overrides
  }
}

describe('Wave 9: Studio UX, telemetry, native doctor & i18n parity', () => {
  it('caps timeline entries at 300 in the session reducer ring buffer', () => {
    let state = initialSessionState
    for (let i = 0; i < 340; i += 1) {
      state = applyBridgeEvent(state, {
        type: 'transcript',
        sessionId: 'sess-1',
        role: 'user',
        text: `message ${i}`,
        final: true,
        at: 1000 + i
      })
    }
    expect(state.timeline.length).toBe(300)
    const last = state.timeline[state.timeline.length - 1]
    expect(last?.kind === 'user' && last.text).toBe('message 339')
  })

  it('formats prompt cache hit rates cleanly', () => {
    expect(formatCacheHitRate(800, 1000)).toBe('80% cached')
    expect(formatCacheHitRate(1200, 1000)).toBe('100% cached')
    expect(formatCacheHitRate(0, 1000)).toBeNull()
    expect(formatCacheHitRate(undefined, 1000)).toBeNull()
  })

  it('determines voice-approval eligibility and displays it on ApprovalCard', () => {
    const labeledRisky = makeApproval()
    expect(canApproveByVoice(labeledRisky)).toBe(true)

    const destructive = makeApproval({ risk: 'destructive', scopes: ['once'] })
    expect(canApproveByVoice(destructive)).toBe(false)

    const unlabeled = makeApproval({ action: { type: 'click', x: 500, y: 500 } })
    expect(canApproveByVoice(unlabeled)).toBe(false)

    const numberPick = makeApproval({ reasonKey: 'hud.reasonNumberPick' })
    expect(canApproveByVoice(numberPick)).toBe(false)

    const { rerender } = render(<ApprovalCard request={labeledRisky} onRespond={vi.fn()} />)
    expect(screen.getByTestId('approval-voice-hint').textContent).toContain('Say Yes / No')

    rerender(<ApprovalCard request={destructive} onRespond={vi.fn()} />)
    expect(screen.getByTestId('approval-voice-hint').textContent).toContain('Click required')
  })

  it('shows model speed-tier badges in ModelPicker dropdown rows', () => {
    render(
      <ModelPicker
        value="gemini-3.5-flash-lite"
        activeProviderId="gemini"
        groups={[
          {
            providerId: 'gemini',
            label: 'Gemini',
            kind: 'turn',
            models: [
              { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tested: true },
              { id: 'gemini-live-duplex-1', label: 'Gemini Live Duplex', tested: true },
              { id: 'gemini-4.0-pro', label: 'Gemini 4.0 Pro', tested: true }
            ]
          }
        ]}
        onChange={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText(/Ultra-fast/)).toBeTruthy()
    expect(screen.getByText(/Realtime/)).toBeTruthy()
    expect(screen.getByText(/Deep/)).toBeTruthy()
  })

  it('checks all 3 macOS native helpers in Doctor and skips on non-macOS', () => {
    const macCheck = nativeHelpersCheck({
      platformInfo: { os: 'macos', arch: 'arm64', release: '26.0', inputDriver: 'mac', captureDriver: 'mac', displays: [], capabilities: { voice: true, localStt: true, realtime: true, nativeInput: true } }
    } as never)
    expect(macCheck?.id).toBe('native-helpers')
    expect(macCheck?.labelKey).toBe('doctor.nativeHelpers')
    expect(macCheck?.detail).toContain('freedive-ax')

    const winCheck = nativeHelpersCheck({
      platformInfo: { os: 'windows', arch: 'x64', release: '10.0', inputDriver: 'win', captureDriver: 'win', displays: [], capabilities: { voice: true, localStt: true, realtime: true, nativeInput: true } }
    } as never)
    expect(winCheck).toBeNull()
  })

  it('ships all new Wave 9 i18n keys across all 5 locales (en, ko, ja, zh, hi)', () => {
    const bundles = { en, ko, ja, zh, hi } as const
    for (const locale of ['en', 'ko', 'ja', 'zh', 'hi'] as const) {
      const bundle = bundles[locale]
      expect(bundle.hud.voiceApprovalLabel, `${locale}.hud.voiceApprovalLabel`).toBeTruthy()
      expect(bundle.hud.voiceApprovalAllowed, `${locale}.hud.voiceApprovalAllowed`).toBeTruthy()
      expect(bundle.hud.voiceApprovalClickOnly, `${locale}.hud.voiceApprovalClickOnly`).toBeTruthy()
      expect(bundle.doctor.nativeHelpers, `${locale}.doctor.nativeHelpers`).toBeTruthy()
    }
  })
})
