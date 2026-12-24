import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMPAT_PRESETS, compatPresetFor } from '../../src/shared/compat-presets'
import { SettingsStore } from '../../src/main/settings/store'

describe('OpenAI-compatible services one click away', () => {
  it('knows the cloud gateways and local servers the other open-source agents ship', () => {
    const ids = COMPAT_PRESETS.map((preset) => preset.id)
    for (const id of ['openrouter', 'vercel', 'groq', 'deepseek', 'xai', 'mistral', 'ollama', 'lmstudio', 'llamacpp', 'vllm', 'ollama-cloud', 'gemini-openai', 'moonshot', 'dashscope', 'zai', 'huggingface', 'deepinfra', 'siliconflow', 'novita', 'sambanova', 'stepfun', 'xiaomi']) {
      expect(ids).toContain(id)
    }
    for (const preset of COMPAT_PRESETS) {
      expect(preset.baseUrl).toMatch(preset.local ? /^http:\/\/(localhost|127\.0\.0\.1):\d+\/v1$/ : /^https:\/\//)
    }
  })

  it('recognises an address as a service by host, and a local server by port', () => {
    expect(compatPresetFor('https://api.groq.com/openai/v1')?.id).toBe('groq')
    expect(compatPresetFor('https://openrouter.ai/api/v1/')?.id).toBe('openrouter')
    expect(compatPresetFor('http://127.0.0.1:11434/v1')?.id).toBe('ollama')
    expect(compatPresetFor('http://localhost:1234/v1')?.id).toBe('lmstudio')
    expect(compatPresetFor('http://localhost:9999/v1')).toBeUndefined()
    // Ollama's cloud is its own service, apart from the local server.
    expect(compatPresetFor('https://ollama.com/v1')?.id).toBe('ollama-cloud')
    expect(compatPresetFor('http://localhost:11434/v1')?.id).toBe('ollama')
    expect(compatPresetFor('https://api.moonshot.ai/v1')?.keyEnv).toEqual(['MOONSHOT_API_KEY'])
    expect(compatPresetFor('https://api.groq.com.evil.test/v1')).toBeUndefined()
  })

  it("reads the service's own key variable for that address before the generic ones", async () => {
    const store = new SettingsStore(mkdtempSync(join(tmpdir(), 'freedive-compat-')))
    await store.updateV2({ providerId: 'openai-compatible', provider: { providerId: 'openai-compatible', baseUrl: 'https://api.groq.com/openai/v1' } } as never)
    expect(store.resolveApiKey('openai-compatible', { GROQ_API_KEY: 'gsk_x', OPENAI_API_KEY: 'sk-openai' })).toBe('gsk_x')
    await store.updateV2({ provider: { providerId: 'openai-compatible', baseUrl: 'http://localhost:11434/v1' } } as never)
    expect(store.resolveApiKey('openai-compatible', { GROQ_API_KEY: 'gsk_x' })).toBeUndefined()
  })

  it('keeps the speech server for reading aloud (Kokoro on this machine)', async () => {
    const store = new SettingsStore(mkdtempSync(join(tmpdir(), 'freedive-tts-')))
    const { view } = await store.updateV2({ tts: { mode: 'server', server: { voice: ' af_bella ' } } } as never)
    expect(view.tts).toMatchObject({ mode: 'server', server: { voice: 'af_bella' } })
    const { view: back } = await store.updateV2({ tts: { server: { voice: '' } } } as never)
    expect(back.tts.server).toEqual({})
  })

  it('keeps the fast-click decider choice (auto by default)', async () => {
    const store = new SettingsStore(mkdtempSync(join(tmpdir(), 'freedive-decider-')))
    expect(store.viewV2().decider).toBe('auto')
    const { view } = await store.updateV2({ decider: 'gemini' } as never)
    expect(view.decider).toBe('gemini')
    expect(store.settings.decider).toBe('gemini')
    const { view: local } = await store.updateV2({ decider: 'compat' } as never)
    expect(local.decider).toBe('compat')
  })
})
