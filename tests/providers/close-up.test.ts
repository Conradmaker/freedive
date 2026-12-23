import { describe, expect, it } from 'vitest'
import type { FramePayload } from '@shared/provider'
import { buildClaudeInput } from '../../src/main/providers/cli/claude'
import { buildAnthropicRequest } from '../../src/main/providers/turn/anthropic'
import { buildGeminiRequest } from '../../src/main/providers/turn/gemini'
import { buildOpenAIResponsesRequest } from '../../src/main/providers/turn/openai'
import { buildChatCompletionsRequest } from '../../src/main/providers/turn/openai-compatible'

// TASK-65: a tooltip's code was misread at the size the whole screen is sent in, so what came up goes along magnified.
const frame: FramePayload = { mimeType: 'image/jpeg', dataBase64: 'SCREEN', width: 1280, height: 800, closeUp: { mimeType: 'image/jpeg', dataBase64: 'CLOSER', width: 512, height: 208 } }
const input = { model: 'm', prompt: 'look' }
const requests = (picture: FramePayload | undefined): Record<string, string> => ({
  claude: buildClaudeInput('look', picture),
  anthropic: JSON.stringify(buildAnthropicRequest({ ...input, frame: picture } as Parameters<typeof buildAnthropicRequest>[0])),
  gemini: JSON.stringify(buildGeminiRequest({ ...input, frame: picture } as Parameters<typeof buildGeminiRequest>[0])),
  openai: JSON.stringify(buildOpenAIResponsesRequest({ ...input, frame: picture } as Parameters<typeof buildOpenAIResponsesRequest>[0])),
  compatible: JSON.stringify(buildChatCompletionsRequest({ ...input, frame: picture } as Parameters<typeof buildChatCompletionsRequest>[0]))
})

describe('a magnified part beside the screen', () => {
  it('goes along second, in every provider that takes one', () => {
    for (const [name, sent] of Object.entries(requests(frame))) {
      expect([name, sent.indexOf('SCREEN') >= 0, sent.indexOf('CLOSER') > sent.indexOf('SCREEN')]).toEqual([name, true, true])
    }
  })
  it('changes nothing when there is none', () => {
    const { closeUp: _closeUp, ...plain } = frame
    for (const sent of Object.values(requests(plain))) expect(sent).not.toContain('CLOSER')
    for (const sent of Object.values(requests(undefined))) expect(sent).not.toContain('SCREEN')
  })
})
