import { describe, expect, it } from 'vitest'
import { CompatControlPicker, readPick } from '../../src/main/providers/turn/compat-picker'
import { pickedAction } from '../../src/main/core/quick-pick'

const elements = [
  { id: 1, role: 'Button', label: 'Settings', x: 120, y: 40 },
  { id: 2, role: 'Button', label: 'Search', x: 300, y: 40 }
]

function server(replies: Array<{ status: number; content?: string }>) {
  const seen: Array<{ url: string; body: Record<string, unknown>; auth?: string }> = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>)['authorization'] })
    const reply = replies.shift() ?? { status: 200, content: '{}' }
    return new Response(JSON.stringify(reply.status === 200 ? { choices: [{ message: { content: reply.content } }] } : { error: 'x' }), {
      status: reply.status,
      headers: { 'content-type': 'application/json' }
    })
  }) as unknown as typeof fetch
  return { seen, fetchImpl }
}

describe('the OpenAI-compatible model as the fast-click decider (Ollama, LM Studio, Groq …)', () => {
  it('asks one short text question and clicks the control it is sure of', async () => {
    const { seen, fetchImpl } = server([{ status: 200, content: '{"element": 2, "confidence": 0.96}' }])
    const picker = new CompatControlPicker({ baseUrl: 'http://127.0.0.1:11434/v1/', model: 'qwen3.5:0.8b', fetchImpl })
    const picked = await picker.pick('검색 눌러', elements, new AbortController().signal)
    expect(seen[0]!.url).toBe('http://127.0.0.1:11434/v1/chat/completions')
    expect(seen[0]!.body).toMatchObject({ model: 'qwen3.5:0.8b', temperature: 0, response_format: { type: 'json_object' } })
    expect(JSON.stringify(seen[0]!.body)).toContain('#2 [Button] \\"Search\\"')
    expect(seen[0]!.auth).toBeUndefined()
    expect(pickedAction(picked, elements as never)).toMatchObject({ type: 'click', element: 2 })
  })

  it('leaves the full plan to answer when unsure, "none", or naming a control that is not listed', () => {
    expect(pickedAction(readPick('{"element": 2, "confidence": 0.6}', elements), elements as never)).toBeUndefined()
    expect(readPick('{"element": null, "confidence": 0.9}', elements)).toBeNull()
    expect(readPick('{"element": 9, "confidence": 1}', elements)).toBeNull()
    expect(readPick('Sure! {"element": "#1", "confidence": 0.95}', elements)).toEqual({ element: 1, confidence: 0.95 })
    expect(readPick('no json here', elements)).toBeNull()
  })

  it('asks in plain text after a server refuses JSON mode, and stops asking a server without the model', async () => {
    const { seen, fetchImpl } = server([{ status: 400 }, { status: 200, content: '{"element":1,"confidence":0.99}' }, { status: 404 }])
    const picker = new CompatControlPicker({ baseUrl: 'https://api.groq.com/openai/v1', model: 'llama', apiKey: 'k', fetchImpl })
    await expect(picker.pick('설정 열어줘', elements, new AbortController().signal)).rejects.toThrow()
    expect(await picker.pick('설정 열어줘', elements, new AbortController().signal)).toEqual({ element: 1, confidence: 0.99 })
    expect(seen[1]!.body['response_format']).toBeUndefined()
    expect(seen[1]!.auth).toBe('Bearer k')
    await expect(picker.pick('설정 열어줘', elements, new AbortController().signal)).rejects.toThrow()
    expect(picker.available).toBe(false)
  })
})
