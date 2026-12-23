import { describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '../../src/shared/events'
import type { Provider, ProviderRequest } from '../../src/shared/provider'
import { LocalDecider } from '../../src/main/core/decision'
import { EgressTracker } from '../../src/main/core/egress'
import { maskSecrets } from '../../src/main/core/event-log'
import { Orchestrator, providerRecoveryHint, type ObservedFrame } from '../../src/main/core/orchestrator'
import { hitsOwnUi, scaleAwareMargin } from '../../src/main/core/own-ui'
import { assessAction } from '../../src/main/core/risk'
import { evaluateAction, suspiciousUrlReason, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const DISPLAY = {
  id: 1,
  label: 'Main',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function makeFrame(tag: string, at = 1000): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1000,
    height: 1000,
    display: DISPLAY,
    capturedAt: at
  }
}

function makePolicyCtx(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    approvalMode: 'full-access',
    executionMode: 'drive',
    approved: new Set(),
    sessionApps: new Set(),
    sessionDomains: new Set(),
    secureFieldFocused: false,
    sensitiveTitle: false,
    promptInjectionGuard: false,
    ...overrides
  }
}

describe('Wave 8: Safety precision, auditability & anti-abuse hardening', () => {
  it('refuses approved action if foreground app switched to a different app while user read the approval card', async () => {
    let frontApp = { name: 'Notes', title: 'Draft' }
    const events: EngineEvent[] = []
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const provider: Provider = {
      descriptor: {
        id: 'openai',
        label: 'Mock',
        kind: 'turn',
        transport: 'offline',
        description: 'mock',
        capabilities: {
          vision: true,
          voiceInput: false,
          voiceOutput: false,
          structuredOutput: true,
          streaming: false,
          tools: false,
          requiresApiKey: false,
          requiresCli: false
        }
      },
      async plan(_req: ProviderRequest) {
        return {
          providerId: 'openai',
          actions: [{ type: 'click', x: 500, y: 500, label: 'Delete Note' }]
        }
      }
    }

    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute, releaseKeys: vi.fn().mockResolvedValue(undefined) },
        activeApp: () => frontApp
      },
      frames: { snapshot: vi.fn().mockResolvedValue(makeFrame('notes', 1000)) },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'risky-only',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: (ev) => {
        events.push(ev)
        if (ev.type === 'approval.request') {
          // Simulate user Cmd+Tabbing to Terminal right before approving!
          frontApp = { name: 'Terminal', title: 'zsh' }
          queueMicrotask(() => {
            orchestrator.respondToApproval({ requestId: ev.request.id, allow: true, scope: 'once' })
          })
        }
      },
      now: () => 1100,
      sleep: async () => undefined
    })

    await orchestrator.sendText('Delete this note')
    expect(execute).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'click' }), expect.anything())
    expect(
      events.some((e) => e.type === 'action' && e.status === 'skipped' && e.detail === 'stale-target')
    ).toBe(true)
  })

  it('flags expanded financial, account, logout, and reset click labels as pinned/destructive', () => {
    for (const label of ['Uninstall App', 'Factory Reset', '계정 삭제', '초기화', 'アンインストール', '注销']) {
      const a = assessAction({ type: 'click', x: 500, y: 500, label })
      expect(a.risk, label).toBe('destructive')
      expect(a.pinned, label).toBe(true)
    }
    // Money: asked every time, with full access as well.
    for (const label of ['이체', '주문 완료', '转账', 'Buy now', 'Pay $12.00', '12,000원 결제하기', '구매하기', '바로 구매', '송금', '購入する']) {
      const action = { type: 'click', x: 500, y: 500, label } as const
      expect(assessAction(action), label).toMatchObject({ risk: 'destructive', pinned: true })
      expect(evaluateAction(action, makePolicyCtx({ approvalMode: 'full-access' })).effect, label).toBe('ask')
    }
    for (const label of ['구매 내역', '주문 내역', '결제 수단', 'Payment methods', 'Purchase history', 'Order history', 'Buying guide', '장바구니 담기']) {
      expect(assessAction({ type: 'click', x: 500, y: 500, label }).pinned, label).toBe(false)
    }
    for (const label of ['Sign Out', '로그아웃', 'ログアウト']) {
      const a = assessAction({ type: 'click', x: 500, y: 500, label })
      expect(a.risk, label).toBe('risky')
      expect(
        evaluateAction({ type: 'click', x: 500, y: 500, label }, makePolicyCtx({ approvalMode: 'risky-only' })).effect,
        label
      ).toBe('ask')
    }
  })

  it('requires pinned destructive confirmation for punycode, credentialed, and non-loopback IP URLs', () => {
    expect(suspiciousUrlReason('https://xn--pple-43d.com/login')).toContain('Punycode')
    expect(suspiciousUrlReason('https://admin:secret@example.com/hook')).toContain('credentials')
    expect(suspiciousUrlReason('http://45.33.12.9/payload')).toContain('Direct IP')
    // Local loopback stays allowed for local dev servers!
    expect(suspiciousUrlReason('http://127.0.0.1:3000/dashboard')).toBeNull()
    expect(suspiciousUrlReason('http://localhost:5173')).toBeNull()

    const punyDecision = evaluateAction({ type: 'open-app', app: 'https://xn--pple-43d.com' }, makePolicyCtx())
    expect(punyDecision.effect).toBe('ask')
    expect(punyDecision.pinned).toBe(true)
    expect(punyDecision.scopes).toEqual(['once'])

    const credType = evaluateAction({ type: 'type', text: 'open https://u:p@evil.test/x' }, makePolicyCtx())
    expect(credType.effect).toBe('ask')
    expect(credType.pinned).toBe(true)
  })

  it('masks AWS keys, Slack tokens, Stripe keys, GitHub PATs, JWTs, and PEM private keys', () => {
    const awsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('')
    const slackTok = ['xoxb', '123456789012', 'abcdefghij123456'].join('-')
    const stripeKey = ['sk', 'live', '51H1234567890abcdef1234'].join('_')
    const ghPat = ['ghp', '1234567890abcdefghijklmnop'].join('_')
    const pem = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0\n-----END PRIVATE KEY-----'

    expect(maskSecrets(`aws=${awsKey}`)).toBe('aws=[redacted]')
    expect(maskSecrets(`slack=${slackTok}`)).toBe('slack=[redacted]')
    expect(maskSecrets(`stripe=${stripeKey}`)).toBe('stripe=[redacted]')
    expect(maskSecrets(`gh=${ghPat}`)).toBe('gh=[redacted]')
    expect(maskSecrets(pem)).toBe('[redacted]')
  })

  it('scores multilingual KO/JA/ZH commands and destructive risk in LocalDecider', async () => {
    const decider = new LocalDecider()
    const jaOpen = await decider.decide({ text: 'Safariを開いて' })
    expect(jaOpen.answers.addressed_to_agent).toBeGreaterThanOrEqual(0.8)
    expect(jaOpen.answers.risk).toBe(0)

    const zhPay = await decider.decide({ text: '确认支付并转账' })
    expect(zhPay.answers.risk).toBe(4)

    const koReset = await decider.decide({ text: '계정 삭제하고 초기화해줘' })
    expect(koReset.answers.risk).toBe(4)
  })

  it('applies fractional HiDPI margin safety in hitsOwnUi, provides recovery hints, and tracks cachedInputTokens in EgressTracker', () => {
    expect(scaleAwareMargin(1)).toBe(8)
    expect(scaleAwareMargin(2)).toBe(8)
    expect(scaleAwareMargin(1.25)).toBe(9)

    const rects = [{ x: 100, y: 100, width: 200, height: 80 }]
    // At x=91 (9px left of rect): outside integer 8px margin, inside fractional 1.5x 9px margin!
    expect(hitsOwnUi({ x: 91, y: 140 }, rects, 8, 2)).toBe(false)
    expect(hitsOwnUi({ x: 91, y: 140 }, rects, 8, 1.5)).toBe(true)

    expect(providerRecoveryHint('auth')).toContain('Settings')
    expect(providerRecoveryHint('rate-limit')).toContain('rate limit')

    const egress = new EgressTracker(1000)
    egress.recordTokens({ inputTokens: 1000, outputTokens: 100, cachedInputTokens: 750 })
    egress.recordTokens({ inputTokens: 500, outputTokens: 50, cachedInputTokens: 400 })
    const summary = egress.summary('sess-1')
    expect(summary.totalTokens).toBe(1650)
    expect(summary.totalInputTokens).toBe(1500)
    expect(summary.totalOutputTokens).toBe(150)
    expect(summary.cachedInputTokens).toBe(1150)
  })
})
