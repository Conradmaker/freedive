import { describe, expect, it } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { appPlaybook } from '../../src/main/core/app-playbooks'
import { parseLaunchFirst, parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { evaluateAction, scopeFromRequest, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

function baseCtx(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    approvalMode: 'risky-only',
    executionMode: 'drive',
    approved: new Set(),
    sessionApps: new Set(),
    sessionDomains: new Set(),
    secureFieldFocused: false,
    promptInjectionGuard: true,
    ...overrides
  }
}

describe('Wave 5: browser-targeted search, compound launch_first, playbooks & smart safety precision', () => {
  it('parses browser-targeted web search in English and Korean with zero model calls', () => {
    expect(parseLocalCommand('find flights to Tokyo on Chrome')?.actions).toEqual([
      { type: 'open-app', app: 'https://www.google.com/search?q=flights%20to%20Tokyo', browser: 'Google Chrome' }
    ])
    expect(parseLocalCommand('search Tokyo weather on Safari')?.actions).toEqual([
      { type: 'open-app', app: 'https://www.google.com/search?q=Tokyo%20weather', browser: 'Safari' }
    ])
    expect(parseLocalCommand('크롬에서 도쿄 항공권 찾아줘')?.actions).toEqual([
      { type: 'open-app', app: 'https://www.google.com/search?q=%EB%8F%84%EC%BF%84%20%ED%95%AD%EA%B3%B5%EA%B6%8C', browser: 'Google Chrome' }
    ])
    expect(parseLocalCommand('사파리로 서울 날씨 검색해줘')?.actions).toEqual([
      { type: 'open-app', app: 'https://www.google.com/search?q=%EC%84%9C%EC%9A%B8%20%EB%82%A0%EC%94%A8', browser: 'Safari' }
    ])
    // In-page queries still fall through to the model.
    expect(parseLocalCommand('find prices on this page')).toBeNull()
  })

  it('splits compound "open <App> and <rest>" requests while preserving bare multi-app lists', () => {
    expect(parseLaunchFirst('open Spotify and play lo-fi')).toEqual({ app: 'Spotify', rest: 'play lo-fi' })
    expect(parseLaunchFirst('open Slack and reply to John')).toEqual({ app: 'Slack', rest: 'reply to John' })
    expect(parseLaunchFirst('크롬 열고 도쿄 항공권 검색해줘')).toEqual({ app: 'Google Chrome', rest: '도쿄 항공권 검색해줘' })
    expect(parseLaunchFirst('스포티파이 켜고 재즈 틀어줘')).toEqual({ app: 'Spotify', rest: '재즈 틀어줘' })
    // Bare two-app list is left to parseLocalCommand.
    expect(parseLaunchFirst('open Safari and Mail')).toBeNull()
  })

  it('pre-launches the verified app before Step 1 in Orchestrator and skips the LLM entirely when remainder is local', async () => {
    const executed: unknown[] = []
    const seenPrompts: string[] = []
    const provider: Provider = {
      descriptor: {
        id: 'scripted',
        label: 'Scripted',
        kind: 'turn',
        transport: 'http',
        description: 'test',
        capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
      },
      async plan(req: ProviderRequest): Promise<ProviderResponse> {
        seenPrompts.push(req.prompt)
        return { providerId: 'scripted', actions: [{ type: 'done', summary: 'Playing lo-fi' }] }
      }
    }
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'drive',
      approvalMode: 'risky-only',
      actionSpeed: 'fast',
      localCommands: true,
      providerId: 'scripted'
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'fake',
          execute: async (action) => {
            executed.push(action)
            return { ok: true }
          },
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: 'Finder' }),
        resolveApp: (query) => {
          const allowed = new Set(['spotify', 'google chrome', 'slack'])
          if (!allowed.has(query.toLowerCase())) {
            return { ok: false, reason: 'not-found', candidates: [] }
          }
          return {
            ok: true,
            app: { id: query.toLowerCase(), name: query, path: `/Applications/${query}.app`, aliases: [query.toLowerCase()] }
          }
        }
      },
      frames: {
        snapshot: async () => ({
          mimeType: 'image/jpeg',
          dataBase64: 'AAA',
          width: 1280,
          height: 800,
          display: DISPLAY,
          capturedAt: Date.now()
        })
      },
      getProvider: () => provider,
      settings: () => settings,
      maxSteps: 5,
      emit: () => undefined
    })

    // Case 1: "open Spotify and play lo-fi" -> opens Spotify locally, passes "play lo-fi" + Step 0 ledger to LLM!
    await orchestrator.sendText('open Spotify and play lo-fi')
    expect(executed[0]).toEqual({ type: 'open-app', app: 'Spotify' })
    expect(seenPrompts).toHaveLength(1)
    expect(seenPrompts[0]).toContain('play lo-fi')
    expect(seenPrompts[0]).toContain('Step 0 (pre-launch): ok: open-app (Spotify)')

    // Case 2: "크롬 열고 도쿄 항공권 검색해줘" -> launches Chrome + executes web search with ZERO LLM calls!
    executed.length = 0
    seenPrompts.length = 0
    await orchestrator.sendText('크롬 열고 도쿄 항공권 검색해줘')
    expect(seenPrompts).toHaveLength(0)
    expect(executed).toEqual([
      { type: 'open-app', app: 'Google Chrome' },
      { type: 'open-app', app: 'https://www.google.com/search?q=%EB%8F%84%EC%BF%84%20%ED%95%AD%EA%B3%B5%EA%B6%8C', browser: 'Google Chrome' }
    ])
  })

  it('provides concise playbooks for Spotify, Discord, Figma, Linear, Zoom and KakaoTalk', () => {
    expect(appPlaybook('Spotify', 'darwin')).toContain('cmd+l')
    expect(appPlaybook('스포티파이', 'darwin')).toContain('space plays or pauses')
    expect(appPlaybook('Discord', 'darwin')).toContain('cmd+k')
    expect(appPlaybook('Figma', 'darwin')).toContain('cmd+/')
    expect(appPlaybook('Linear', 'darwin')).toContain('cmd+k')
    expect(appPlaybook('Zoom', 'darwin')).toContain('cmd+shift+a')
    expect(appPlaybook('카카오톡', 'darwin')).toContain('return sends')
  })

  it('allows AXSearchField submission and scoped cmd+l while pinning paste in sensitive windows', () => {
    // Verified AXSearchField allows submit & Enter in risky-only mode.
    expect(
      evaluateAction({ type: 'type', text: 'lo-fi beats', submit: true }, baseCtx({ safeSearchField: true })).effect
    ).toBe('allow')
    expect(
      evaluateAction({ type: 'key', keys: ['enter'] }, baseCtx({ safeSearchField: true })).effect
    ).toBe('allow')
    // Ordinary safeTextField still asks on submit.
    expect(
      evaluateAction({ type: 'type', text: 'hello', submit: true }, baseCtx({ safeTextField: true })).effect
    ).toBe('ask')

    // Scoped cmd+l: asks when nothing is in scope, allows when user requested a domain/search or address bar.
    expect(evaluateAction({ type: 'key', keys: ['cmd', 'l'] }, baseCtx({ approvalMode: 'full-access' })).effect).toBe('ask')
    expect(
      evaluateAction(
        { type: 'key', keys: ['cmd', 'l'] },
        baseCtx({ approvalMode: 'full-access', sessionDomains: new Set(['google.com']) })
      ).effect
    ).toBe('allow')
    expect(
      evaluateAction(
        { type: 'key', keys: ['cmd', 'l'] },
        baseCtx({ approvalMode: 'full-access', requestText: 'focus the address bar' })
      ).effect
    ).toBe('allow')

    // Sensitive window paste guard: cmd+v / ctrl+v / shift+insert always ask (pinned destructive).
    for (const keys of [['cmd', 'v'], ['ctrl', 'v'], ['shift', 'insert']]) {
      const dec = evaluateAction(
        { type: 'key', keys },
        baseCtx({ approvalMode: 'full-access', sensitiveTitle: true })
      )
      expect(dec, keys.join('+')).toMatchObject({ effect: 'ask', risk: 'destructive', pinned: true })
    }

    // scopeFromRequest picks up browser-targeted find/search.
    const scope = scopeFromRequest('find flights to Tokyo on Chrome')
    expect(scope.domains).toContain('google.com')
    expect(scope.apps).toContain('google chrome')
  })
})
