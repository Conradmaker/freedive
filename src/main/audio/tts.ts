import { spawn, type ChildProcess } from 'node:child_process'
import { currentPlatform, type SupportedPlatform } from '../platform/factory'

export interface Tts {
  readonly available: boolean
  readonly backend: string
  speak(text: string, signal?: AbortSignal): Promise<void>
  stop(): Promise<void>
}

interface Command {
  binary: string
  args: string[]
}

function commandFor(platform: SupportedPlatform, text: string): Command | null {
  if (platform === 'macos') return { binary: '/usr/bin/say', args: [text] }
  if (platform === 'windows') {
    const escaped = text.replace(/'/g, "''")
    return {
      binary: 'powershell.exe',
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Speak('${escaped}')`
      ]
    }
  }
  // Linux: prefer spd-say, fall back to espeak-ng/espeak.
  return null
}

function linuxCommand(text: string): Command {
  return { binary: 'spd-say', args: ['--wait', text] }
}

/** Platform text-to-speech adapter. Stop() kills any in-flight utterance immediately. */
export class PlatformTts implements Tts {
  readonly available = true
  readonly backend: string
  private child: ChildProcess | null = null

  constructor(private readonly platform: SupportedPlatform = currentPlatform()) {
    this.backend =
      platform === 'macos' ? 'say' : platform === 'windows' ? 'System.Speech' : 'spd-say'
  }

  speak(text: string, signal?: AbortSignal): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed) return Promise.resolve()
    if (this.platform === 'linux') {
      return this.run(linuxCommand(trimmed), signal).catch(() =>
        this.run({ binary: 'espeak-ng', args: [trimmed] }, signal).catch(() =>
          this.run({ binary: 'espeak', args: [trimmed] }, signal).catch(() => undefined)
        )
      )
    }
    const command = commandFor(this.platform, trimmed)
    if (!command) return Promise.resolve()
    return this.run(command, signal).catch(() => undefined)
  }

  private run(command: Command, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        resolve()
        return
      }
      const child = spawn(command.binary, command.args, { stdio: 'ignore' })
      this.child = child
      const cleanup = (): void => {
        signal?.removeEventListener('abort', onAbort)
        if (this.child === child) this.child = null
      }
      const onAbort = (): void => {
        child.kill('SIGTERM')
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      child.on('error', (error) => {
        cleanup()
        reject(error)
      })
      child.on('close', () => {
        cleanup()
        resolve()
      })
    })
  }

  async stop(): Promise<void> {
    const child = this.child
    this.child = null
    if (child && !child.killed) {
      child.kill('SIGTERM')
    }
  }
}
