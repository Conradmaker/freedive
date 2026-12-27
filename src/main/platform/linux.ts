import { lookupTable } from '@shared/lookup-table'
import { execFileSync, spawn } from 'node:child_process'
import { pointerPath } from '../core/pointer-path'
import type { Action } from '@shared/actions'
import { systemKeyOf, type SystemKey } from '@shared/system-keys'
import { normalizedToPhysical } from '../core/coordinates'
import type { DispatchContext, DispatchResult } from '../core/orchestrator'
import { parseKeyCombo } from '../core/risk'
import {
  AppInventory,
  appResolutionFailureDetail,
  standardFolder,
  type AppResolution
} from './apps'
import type { PlatformDriver } from './types'

function which(binary: string): string | null {
  try {
    const output = execFileSync('/usr/bin/which', [binary], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 800
    }).trim()
    return output || null
  } catch {
    return null
  }
}

function run(
  binary: string,
  args: string[],
  signal?: AbortSignal,
  timeoutMs = 5000
): Promise<{ ok: boolean; stdout: string; detail?: string }> {
  return new Promise((resolve) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
    }, timeoutMs)
    const onAbort = (): void => {
      child.kill('SIGTERM')
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    child.on('error', (error) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve({ ok: false, stdout, detail: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve({
        ok: code === 0,
        stdout,
        detail: code === 0 ? undefined : stderr.trim() || `${binary} exited with ${code}`
      })
    })
  })
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true }
    )
  })
}

const LINUX_KEYSYMS = lookupTable<string>({
  enter: 'Return',
  return: 'Return',
  escape: 'Escape',
  esc: 'Escape',
  backspace: 'BackSpace',
  tab: 'Tab',
  space: 'space',
  delete: 'Delete',
  'forward-delete': 'Delete',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'Prior',
  pagedown: 'Next',
  cmd: 'super',
  command: 'super',
  meta: 'super',
  '=': 'equal',
  '-': 'minus',
  '/': 'slash',
  '.': 'period',
  ',': 'comma',
  ';': 'semicolon',
  '`': 'grave',
  '[': 'bracketleft',
  ']': 'bracketright',
  '\\': 'backslash',
  "'": 'apostrophe'
})

export function toXdotoolKeySym(key: string): string {
  const lower = key.toLowerCase()
  if (LINUX_KEYSYMS[lower]) return LINUX_KEYSYMS[lower]
  if (/^f([1-9]|1[0-2])$/.test(lower)) return lower.toUpperCase()
  return key
}

const SYSTEM_KEYSYMS: Partial<Record<SystemKey, string>> = {
  'volume-up': 'XF86AudioRaiseVolume',
  'volume-down': 'XF86AudioLowerVolume',
  mute: 'XF86AudioMute',
  unmute: 'XF86AudioMute',
  'brightness-up': 'XF86MonBrightnessUp',
  'brightness-down': 'XF86MonBrightnessDown',
  play: 'XF86AudioPlay',
  pause: 'XF86AudioPause',
  'next-track': 'XF86AudioNext',
  'previous-track': 'XF86AudioPrev'
}

const LINUX_MODIFIERS = lookupTable<string>({
  cmd: 'super',
  command: 'super',
  meta: 'super',
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
  option: 'alt',
  shift: 'shift'
})

/**
 * xdotool arguments that glide the pointer from → to over glideMs in one call
 * (`mousemove … sleep … mousemove …`): one process per glide instead of one per
 * step, and Stop kills it mid-way. Same path as macOS (pointer-path.ts): fast out,
 * slowing into the target. With no start point (ydotool, or no glide) it is a single jump.
 */
export function glideArgs(from: { x: number; y: number } | null, to: { x: number; y: number }, glideMs: number): string[] {
  const path = from && glideMs > 0 ? pointerPath(from, to, glideMs) : [{ ...to, waitMs: 0 }]
  const args: string[] = []
  path.forEach((step, i) => {
    args.push('mousemove', `${Math.round(step.x)}`, `${Math.round(step.y)}`)
    if (i < path.length - 1) args.push('sleep', (step.waitMs / 1000).toFixed(3))
  })
  return args
}

export class LinuxDriver implements PlatformDriver {
  readonly id: string
  readonly label: string
  readonly available: boolean
  readonly unavailableReason?: string
  private readonly xdotool: string | null
  private readonly ydotool: string | null
  private readonly appInventory = new AppInventory({ list: { platform: 'linux' } })
  private activeAppCache: { value: { name: string; title?: string } | null; at: number } | null = null

  constructor() {
    this.xdotool = which('xdotool')
    this.ydotool = which('ydotool')
    const isWayland = Boolean(process.env['WAYLAND_DISPLAY']) && !process.env['DISPLAY']
    if (isWayland) {
      this.id = 'linux-wayland-unavailable'
      this.label = 'Linux input unavailable on Wayland (X11/Hyprland required)'
      this.available = false
      this.unavailableReason =
        'Wayland does not allow synthetic input without a compositor-specific portal. Run an X11 session (or Hyprland with ydotool) to enable Drive mode.'
      return
    }
    if (this.xdotool) {
      this.id = 'linux-xdotool'
      this.label = 'Linux xdotool'
      this.available = true
      return
    }
    if (this.ydotool) {
      this.id = 'linux-ydotool'
      this.label = 'Linux ydotool'
      this.available = true
      return
    }
    this.id = 'linux-unavailable'
    this.label = 'Linux input unavailable (install xdotool or ydotool)'
    this.available = false
    this.unavailableReason =
      'Neither xdotool nor ydotool was found. Install xdotool (X11) or ydotool (Wayland/Hyprland) to enable Drive mode.'
  }

  private async xdo(args: string[], signal?: AbortSignal): Promise<{ ok: boolean; stdout: string; detail?: string }> {
    if (this.xdotool) return run(this.xdotool, args, signal)
    if (this.ydotool) {
      // Minimal ydotool mapping: mousemove/click/key/type share names for our subset.
      return run(this.ydotool, args, signal)
    }
    return { ok: false, stdout: '', detail: this.unavailableReason }
  }

  /** Move to a click target, gliding like macOS and Windows; false when Stop came first. */
  private async glideTo(to: { x: number; y: number }, ctx: DispatchContext): Promise<boolean> {
    const from = ctx.glideMs && this.xdotool ? this.pointerPosition() : null
    await this.xdo(glideArgs(from, to, ctx.glideMs ?? 0), ctx.signal)
    return !ctx.signal.aborted
  }

  async execute(action: Action, ctx: DispatchContext): Promise<DispatchResult> {
    if (!this.available) return { ok: false, detail: this.unavailableReason }
    if (ctx.dryRun) return { ok: true, detail: 'Dry run: input not injected' }
    const point = (x: number, y: number): { x: number; y: number } =>
      normalizedToPhysical(x, y, ctx.display)
    try {
      switch (action.type) {
        case 'move': {
          const to = point(action.x, action.y)
          const result = await this.xdo(['mousemove', `${to.x}`, `${to.y}`], ctx.signal)
          if (result.ok) ctx.onAnchor(to)
          return { ok: result.ok, detail: result.detail }
        }
        case 'click':
        case 'double-click':
        case 'triple-click':
        case 'right-click': {
          const to = point(action.x, action.y)
          if (!(await this.glideTo(to, ctx))) return { ok: false, detail: 'Stopped' }
          const mods = (action.modifiers ?? []).map((m) => LINUX_MODIFIERS[m.toLowerCase()] ?? m)
          const button = action.type === 'right-click' ? '3' : '1'
          const args =
            action.type === 'triple-click'
              ? ['click', '--repeat', '3', '--delay', '50', button]
              : action.type === 'double-click'
                ? ['click', '--repeat', '2', '--delay', '60', button]
                : ['click', button]
          let result: { ok: boolean; stdout: string; detail?: string }
          if (mods.length > 0 && this.xdotool) {
            await this.xdo(['keydown', ...mods], ctx.signal)
            try {
              result = await this.xdo(args, ctx.signal)
            } finally {
              await this.xdo(['keyup', ...mods])
            }
          } else {
            result = await this.xdo(args, ctx.signal)
          }
          if (result.ok) ctx.onAnchor(to)
          return { ok: result.ok, detail: result.detail }
        }
        case 'drag': {
          const from = point(action.from.x, action.from.y)
          const to = point(action.to.x, action.to.y)
          await this.xdo(['mousemove', `${from.x}`, `${from.y}`], ctx.signal)
          await delay(20, ctx.signal)
          const down = await this.xdo(['mousedown', '1'], ctx.signal)
          if (!down.ok) return { ok: false, detail: down.detail }
          let result: { ok: boolean; stdout: string; detail?: string } = { ok: false, stdout: '' }
          try {
            const steps = 8
            for (let i = 1; i <= steps; i += 1) {
              if (ctx.signal.aborted) break
              const t = i / steps
              await this.xdo(
                ['mousemove', `${Math.round(from.x + (to.x - from.x) * t)}`, `${Math.round(from.y + (to.y - from.y) * t)}`],
                ctx.signal
              )
              await delay(18, ctx.signal)
            }
          } finally {
            // Release without ctx.signal so aborting mid-drag never leaves button 1 stuck down.
            result = await this.xdo(['mouseup', '1'])
          }
          if (result.ok) ctx.onAnchor(to)
          return { ok: result.ok && !ctx.signal.aborted, detail: result.detail }
        }
        case 'scroll': {
          if (action.x !== undefined && action.y !== undefined) {
            const to = point(action.x, action.y)
            await this.xdo(['mousemove', `${to.x}`, `${to.y}`], ctx.signal)
          }
          const button =
            action.direction === 'up'
              ? '4'
              : action.direction === 'down'
                ? '5'
                : action.direction === 'left'
                  ? '6'
                  : '7'
          const args = ['click', '--repeat', `${Math.max(1, Math.round(action.amount))}`, button]
          const result = await this.xdo(args, ctx.signal)
          return { ok: result.ok, detail: result.detail }
        }
        case 'type': {
          const result = await this.xdo(['type', '--delay', '8', '--', action.text], ctx.signal)
          return { ok: result.ok, detail: result.detail }
        }
        case 'key': {
          const system = systemKeyOf(action.keys)
          if (system) {
            const sym = SYSTEM_KEYSYMS[system.key]
            if (!sym) return { ok: false, detail: `no key for ${system.key} here` }
            const pressed = await this.xdo(['key', '--repeat', String(Math.min(16, Math.max(1, system.amount ?? 1))), '--', sym], ctx.signal)
            return { ok: pressed.ok, detail: pressed.detail }
          }
          const combo = parseKeyCombo(action.keys)
          const parts = combo.modifiers.map((m) => LINUX_MODIFIERS[m] ?? m)
          if (combo.key) parts.push(toXdotoolKeySym(combo.key))
          const result = await this.xdo(['key', '--', parts.join('+')], ctx.signal)
          return { ok: result.ok, detail: result.detail }
        }
        case 'open-app': {
          const trimmed = action.app.trim()
          const target = standardFolder(trimmed, 'linux') ?? (/^https?:\/\//i.test(trimmed) ? trimmed : undefined)
          // A named browser opens the page itself (its Exec line, field codes dropped); otherwise xdg-open.
          if (target === trimmed && action.browser) {
            const browser = await this.resolveApp(action.browser)
            const exec = browser.ok ? browser.app.exec?.filter((part) => !/^%[a-zA-Z]$/.test(part)) : undefined
            if (exec && exec.length > 0) {
              const own = spawn(exec[0]!, [...exec.slice(1), trimmed], { detached: true, stdio: 'ignore' })
              own.on('error', () => undefined)
              own.unref()
              return { ok: true, detail: `Open requested: ${trimmed}` }
            }
          }
          if (target) {
            const child = spawn('xdg-open', [target], { detached: true, stdio: 'ignore' })
            child.on('error', () => undefined)
            child.unref()
            return { ok: true, detail: `Open requested: ${trimmed}` }
          }
          const resolution = await this.resolveApp(action.app)
          if (!resolution.ok) {
            return { ok: false, detail: appResolutionFailureDetail(action.app, resolution) }
          }
          const exec = resolution.app.exec
          const child =
            exec && exec.length > 0
              ? spawn(exec[0]!, exec.slice(1), { detached: true, stdio: 'ignore' })
              : spawn('xdg-open', [trimmed], { detached: true, stdio: 'ignore' })
          child.on('error', () => undefined)
          child.unref()
          return { ok: true, detail: `Open requested: ${action.app}` }
        }
        case 'wait': {
          await delay(Math.min(action.ms, 60000), ctx.signal)
          return { ok: true }
        }
        case 'say':
        case 'annotate':
        case 'inspect':
        case 'read':
        case 'ask':
        case 'done':
          return { ok: true, detail: 'Handled by the engine' }
        default:
          return { ok: false, detail: 'Unsupported action' }
      }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  }

  async releaseKeys(): Promise<void> {
    if (!this.available) return
    await this.xdo(['mouseup', '1'])
    await this.xdo(['keyup', 'super', 'ctrl', 'alt', 'shift'])
  }

  installedApps(): ReadonlyArray<{ name: string; aliases?: readonly string[] }> {
    return this.appInventory.list()
  }

  async resolveApp(query: string): Promise<AppResolution> {
    try {
      return this.appInventory.resolve(query)
    } catch {
      return { ok: true, app: { id: query, name: query, path: query, aliases: [] } }
    }
  }

  activeApp(): { name: string; title?: string } | null {
    if (!this.xdotool) return null
    const now = Date.now()
    if (this.activeAppCache && now - this.activeAppCache.at < 500) {
      return this.activeAppCache.value
    }
    try {
      const title = execFileSync(this.xdotool, ['getactivewindow', 'getwindowname'], {
        encoding: 'utf8',
        timeout: 400,
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim()
      if (!title) {
        this.activeAppCache = { value: null, at: now }
        return null
      }
      const segments = title.split(/\s+[-—–]\s+/).filter(Boolean)
      const name = segments.length > 1 ? segments.at(-1)! : title
      const value = title !== name ? { name, title } : { name }
      this.activeAppCache = { value, at: now }
      return value
    } catch {
      this.activeAppCache = { value: null, at: now }
      return null
    }
  }

  pointerPosition(): { x: number; y: number } | null {
    if (!this.xdotool) return null
    try {
      const output = execFileSync(this.xdotool, ['getmouselocation', '--shell'], {
        encoding: 'utf8',
        timeout: 800,
        stdio: ['ignore', 'pipe', 'ignore']
      })
      const x = /X=(-?\d+)/.exec(output)?.[1]
      const y = /Y=(-?\d+)/.exec(output)?.[1]
      if (x === undefined || y === undefined) return null
      return { x: Number(x), y: Number(y) }
    } catch {
      return null
    }
  }
}
