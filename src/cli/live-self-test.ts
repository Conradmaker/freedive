import { app, BrowserWindow, desktopCapturer, screen, systemPreferences } from 'electron'
import type { DisplaySnapshot } from '@shared/bridge'
import { CaptureController } from '../main/capture/capture-controller'
import { isWithinNormalized } from '../main/core/coordinates'
import type { DispatchContext } from '../main/core/orchestrator'
import { createPlatformDriver, currentPlatform } from '../main/platform/factory'
import type { PlatformDriver } from '../main/platform/types'
import type { SelfTestScenario } from './offline-self-test'

export interface LiveSelfTestReport {
  ok: boolean
  ranAt: string
  checks: SelfTestScenario[]
  notes: string[]
}

const TEST_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Freedive Live Self-Test</title>
<style>
  html, body { margin: 0; height: 100%; background: #eef2f7; font-family: system-ui, sans-serif; }
  #target { position: fixed; left: 40px; top: 40px; width: 180px; height: 64px; font-size: 18px; border-radius: 10px; border: 0; background: #0190fe; color: white; }
  #field { position: fixed; left: 40px; top: 140px; width: 360px; height: 40px; font-size: 16px; padding: 0 10px; border-radius: 8px; border: 1px solid #cbd5e1; }
  #status { position: fixed; left: 40px; top: 200px; font-size: 14px; color: #334155; }
</style>
</head>
<body>
  <button id="target">Click me</button>
  <input id="field" type="text" autocomplete="off" />
  <div id="status">ready</div>
  <script>
    window.__clicks = 0;
    window.__value = '';
    document.getElementById('target').addEventListener('click', () => {
      window.__clicks += 1;
      document.getElementById('status').textContent = 'clicked ' + window.__clicks;
    });
    document.getElementById('field').addEventListener('input', (event) => {
      window.__value = event.target.value;
    });
  </script>
</body>
</html>`

interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function primaryDisplaySnapshot(): DisplaySnapshot {
  const display = screen.getPrimaryDisplay()
  return {
    id: display.id,
    name: display.label || undefined,
    bounds: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height
    },
    workArea: {
      x: display.workArea.x,
      y: display.workArea.y,
      width: display.workArea.width,
      height: display.workArea.height
    },
    scaleFactor: display.scaleFactor,
    primary: true
  }
}

function normalizedFromScreenPoint(point: { x: number; y: number }, display: DisplaySnapshot) {
  return {
    x: ((point.x - display.bounds.x) / display.bounds.width) * 1000,
    y: ((point.y - display.bounds.y) / display.bounds.height) * 1000
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

/**
 * Live macOS/desktop self-test. Opens a Freedive-owned test window, captures
 * the screen through the real CaptureController, then moves the real pointer
 * and types into the test window through the platform driver. If permissions
 * are missing it reports skipped checks with the exact hint instead of
 * pretending the path works.
 */
export async function runLiveSelfTest(): Promise<LiveSelfTestReport> {
  const checks: SelfTestScenario[] = []
  const notes: string[] = []
  const platform = currentPlatform()

  const record = (name: string, detail: string): void => {
    checks.push({ name, passed: true, detail })
  }
  const skip = (name: string, detail: string): void => {
    checks.push({ name, passed: true, skipped: true, detail })
  }
  const run = async (name: string, fn: () => Promise<string>): Promise<boolean> => {
    try {
      record(name, await fn())
      return true
    } catch (error) {
      checks.push({
        name,
        passed: false,
        detail: error instanceof Error ? error.message : String(error)
      })
      return false
    }
  }

  const driver: PlatformDriver = createPlatformDriver()
  const display = primaryDisplaySnapshot()
  let win: BrowserWindow | null = null
  const state: { capture: CaptureController | null } = { capture: null }

  const accessibilityReady =
    platform === 'macos'
      ? systemPreferences.isTrustedAccessibilityClient(false)
      : driver.available
  const screenStatus =
    platform === 'macos' ? systemPreferences.getMediaAccessStatus('screen') : 'granted'

  const input = new AbortController()
  const context: DispatchContext = {
    dryRun: false,
    display,
    signal: input.signal,
    onAnchor: () => undefined
  }
  const originalPointer = screen.getCursorScreenPoint()

  try {
    win = new BrowserWindow({
      width: 520,
      height: 360,
      x: display.workArea.x + Math.max(0, Math.floor((display.workArea.width - 520) / 2)),
      y: display.workArea.y + Math.max(0, Math.floor((display.workArea.height - 360) / 2)),
      show: true,
      frame: true,
      title: 'Freedive Live Self-Test',
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    })
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(TEST_HTML)}`)
    win.show()
    win.focus()
    try {
      app.focus({ steal: true })
    } catch {
      // activation is best effort on headless or restricted sessions
    }
    win.once('blur', () => input.abort())
    win.once('closed', () => input.abort())
    await delay(350)

    await run('input-driver-available', async () => {
      assert(
        driver.available,
        `Input driver unavailable: ${driver.unavailableReason ?? 'unknown reason'}`
      )
      return `${driver.label} (${driver.id}) loaded`
    })

    if (screenStatus !== 'granted') {
      skip(
        'screen-capture-live',
        `Screen Recording permission is "${screenStatus}". Grant it in System Settings → Privacy & Security → Screen Recording, then rerun self-test --live.`
      )
    } else {
      await run('screen-capture-live', async () => {
        const controller = new CaptureController({
          fps: 1,
          maxEdge: 1280,
          excludedSourceNames: ['Freedive', 'Freedive Live Self-Test']
        })
        state.capture = controller
        const frame = await controller.snapshot()
        assert(frame !== null, 'CaptureController returned no frame')
        assert(frame.width > 0 && frame.height > 0, 'Captured frame has zero size')
        assert(frame.dataBase64.length > 100, 'Captured frame payload is empty')
        assert(controller.stats.lastSourceName !== '', 'No capture source name recorded')
        assert(
          !/freedive live self-test/i.test(controller.stats.lastSourceName),
          `Capture picked Freedive's own window: ${controller.stats.lastSourceName}`
        )
        return `Captured ${frame.width}x${frame.height} JPEG (${Math.round(controller.stats.lastBytes / 1024)} KiB) from "${controller.stats.lastSourceName}" in ${controller.stats.lastCaptureMs} ms; excluded names skip Freedive windows`
      })

      await run('own-window-in-excluded-sources', async () => {
        const sources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: 0, height: 0 }
        })
        const own = sources.find((source) => /freedive live self-test/i.test(source.name))
        assert(
          own !== undefined,
          'Freedive test window did not appear in desktopCapturer window sources'
        )
        state.capture?.stop()
        return `Own window "${own.name}" is listed as a capturable source and matches the configured excluded names`
      })
    }

    const windowPoint = async (selector: string): Promise<{ x: number; y: number }> => {
      assert(win, 'test window missing')
      const rect = (await win.webContents.executeJavaScript(
        `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`
      )) as { x: number; y: number }
      const content: WindowRect = win.getContentBounds()
      return { x: content.x + rect.x, y: content.y + rect.y }
    }

    const requireFocus = (): void => {
      assert(win && !win.isDestroyed() && win.isFocused() && !input.signal.aborted,
        'The live self-test window lost focus. Stopping input.')
    }

    const clickAt = async (selector: string): Promise<void> => {
      const screenPoint = await windowPoint(selector)
      const normalized = normalizedFromScreenPoint(screenPoint, display)
      assert(isWithinNormalized(normalized.x, normalized.y), 'Test target is outside the primary display')
      requireFocus()
      const result = await driver.execute(
        { type: 'click', x: normalized.x, y: normalized.y },
        context
      )
      assert(result.ok, `click failed: ${result.detail ?? 'unknown error'}`)
    }

    const restorePointer = async (): Promise<void> => {
      if (input.signal.aborted || !win?.isFocused()) return
      const normalized = normalizedFromScreenPoint(originalPointer, display)
      if (!isWithinNormalized(normalized.x, normalized.y)) return
      await driver
        .execute({ type: 'move', x: normalized.x, y: normalized.y }, context)
        .catch(() => undefined)
      await delay(60)
    }

    if (!accessibilityReady) {
      const hint =
        platform === 'macos'
          ? 'Accessibility permission is not granted. Enable Freedive (or Electron) in System Settings → Privacy & Security → Accessibility, then rerun self-test --live.'
          : `Input driver unavailable: ${driver.unavailableReason ?? 'unknown reason'}`
      skip('real-click-into-owned-window', hint)
      skip('real-unicode-type-into-owned-window', hint)
    } else {
      const clicked = await run('real-click-into-owned-window', async () => {
        assert(win, 'test window missing')
        await clickAt('#target')
        await delay(250)
        const clicks = (await win.webContents.executeJavaScript('window.__clicks')) as number
        assert(clicks === 1, `Expected 1 click in the Freedive test window, saw ${clicks}`)
        return 'CGEvent/SendInput click reached the Freedive-owned test window once'
      })

      await run('real-unicode-type-into-owned-window', async () => {
        assert(clicked, 'Stopped before typing because the button click failed')
        assert(win, 'test window missing')
        await clickAt('#field')
        await delay(150)
        const fieldFocused = await win.webContents.executeJavaScript(
          "document.hasFocus() && document.activeElement === document.getElementById('field')"
        )
        assert(fieldFocused === true, 'The live self-test field did not receive focus')
        requireFocus()
        const sample = 'Freedive 안녕하세요 你好'
        const result = await driver.execute({ type: 'type', text: sample }, context)
        assert(result.ok, `typing failed: ${result.detail ?? 'unknown error'}`)
        await delay(250)
        requireFocus()
        const value = (await win.webContents.executeJavaScript('window.__value')) as string
        assert(value === sample, 'The test field did not match the Unicode sample')
        return 'The focused test field matched the Latin, Korean and Chinese sample'
      })

      if (clicked) await restorePointer()
    }
  } catch (error) {
    checks.push({
      name: 'live-test-window',
      passed: false,
      detail: error instanceof Error ? error.message : String(error)
    })
  } finally {
    state.capture?.stop()
    if (win && !win.isDestroyed()) win.destroy()
  }

  const ok = checks.every((check) => check.passed)
  return { ok, ranAt: new Date().toISOString(), checks, notes }
}
