import type {
  Provider,
  ProviderDescriptor,
  ProviderRequest,
  ProviderResponse,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession
} from '@shared/provider'
import { OPENAI_REALTIME_DESCRIPTOR } from './openai-realtime'

export interface RealtimeTurnAdapterOptions {
  onSpeech?: (audioBase64: string, sampleRate: number) => void
  onSpeechDone?: () => void
  onTranscript?: (event: Extract<RealtimeEvent, { type: 'transcript' }>) => void
  timeoutMs?: number
}

/**
 * Adapts the streaming Realtime provider to the turn-based Provider contract so
 * the orchestrator can execute realtime-planned actions with the same safety,
 * approval and epoch guarantees.
 */
export class RealtimeTurnProvider implements Provider {
  readonly descriptor: ProviderDescriptor = { ...OPENAI_REALTIME_DESCRIPTOR }
  private readonly timeoutMs: number

  constructor(
    private readonly realtime: RealtimeProvider,
    private readonly options: RealtimeTurnAdapterOptions = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? 30_000
  }

  plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    return new Promise<ProviderResponse>((resolve, reject) => {
      let settled = false
      let session: RealtimeSession | undefined

      const finish = (fn: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request.signal.removeEventListener('abort', onAbort)
        void session?.close().catch(() => undefined)
        fn()
      }
      const timer = setTimeout(() => {
        finish(() => reject(new Error('Realtime provider timed out waiting for actions')))
      }, this.timeoutMs)
      ;(timer as { unref?: () => void }).unref?.()
      const onAbort = (): void => {
        finish(() => reject(new Error('Realtime request cancelled')))
      }
      if (request.signal.aborted) {
        onAbort()
        return
      }
      request.signal.addEventListener('abort', onAbort, { once: true })

      this.realtime
        .connect({
          sessionId: request.sessionId,
          turnId: request.turnId,
          signal: request.signal,
          onEvent: (event) => {
            if (settled) return
            switch (event.type) {
              case 'actions':
                finish(() =>
                  resolve({
                    providerId: this.descriptor.id,
                    actions: event.actions,
                    say: event.say,
                    latency: { inferenceMs: Date.now() - started }
                  })
                )
                break
              case 'transcript':
                this.options.onTranscript?.(event)
                break
              case 'speech':
                this.options.onSpeech?.(event.audioBase64, event.sampleRate)
                break
              case 'speech.done':
                this.options.onSpeechDone?.()
                break
              case 'error':
                if (!event.recoverable) finish(() => reject(new Error(event.message)))
                break
              default:
                break
            }
          }
        })
        .then((live) => {
          session = live
          if (settled) {
            void live.close().catch(() => undefined)
            return
          }
          if (request.frame) live.sendFrame(request.frame)
          live.sendText(request.prompt)
        })
        .catch((error: unknown) => {
          finish(() => reject(error instanceof Error ? error : new Error(String(error))))
        })
    })
  }
}
