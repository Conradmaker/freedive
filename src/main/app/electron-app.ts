import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  screen,
  Tray,
  type NativeImage
} from 'electron'
import { existsSync, mkdtempSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  BridgeCommandName,
  BridgeCommandNameV2,
  BridgeEvent,
  DisplaySnapshot,
  DoctorReport,
  PermissionStatus,
  PlatformInfo
} from '@shared/bridge'
import { LocalStt, type SttConsent, type SttConsentHook } from '../audio/stt'
import { CaptureController } from '../capture/capture-controller'
import type { Bounds } from '../core/coordinates'
import type { FrameSource, ObservedFrame } from '../core/orchestrator'
import { hudDomRectToBounds } from '../core/own-ui'
import { DryRunDriver } from '../platform/dry-run'
import { selectTargetDisplay, toDisplaySnapshot } from '../platform/displays'
import { createPlatformDriver } from '../platform/factory'
import type { PlatformDriver } from '../platform/types'
import { SettingsStore } from '../settings/store'
import { electronSecretStore } from '../settings/electron-secret-store'
import { resolveTrayLocale, trayStrings } from '@shared/i18n/tray'
import {
  dialogStrings,
  formatDialogString,
  resolveDialogLocale
} from '@shared/i18n/dialogs'
import { checkCliAuthStatus } from '../providers/cli/cli-runner'
import { isCliProviderId } from '@shared/cli-providers'
import { AppController } from './controller'
import { runDoctor, runDoctorV2 } from './doctor'
import { inheritLoginShellEnv } from './login-shell-env'
import {
  appVersion,
  getPermissions,
  getPlatformInfo,
  openPermissionSettings,
  requestPermission
} from './platform-info'
import { PROVIDER_DESCRIPTORS } from '../providers/registry'

const COMMAND_NAMES: Array<BridgeCommandName | BridgeCommandNameV2> = [
  'app.getState',
  'settings.get',
  'settings.update',
  'session.start',
  'session.stop',
  'session.sendText',
  'session.setMode',
  'session.setApprovalMode',
  'approval.respond',
  'audio.startListening',
  'audio.stopListening',
  'audio.chunk',
  'audio.level',
  'audio.interrupt',
  'providers.list',
  'providers.status',
  'providers.check',
  'permissions.get',
  'permissions.request',
  'activity.list',
  'overlay.setInteractive',
  'overlay.setVisible',
  'window.showMain',
  'doctor.run',
  // v2 surface (TASK-13)
  'settings.getV2',
  'settings.updateV2',
  'providers.statusV2',
  'providers.checkV2',
  'providers.checkAllV2',
  'providers.refreshModelsV2',
  'doctor.runV2',
  'permissions.openSettings',
  'permissions.changed',
  'cli.browse',
  'panel.show',
  'panel.hide',
  'panel.showMain',
  'window.setTheme',
  'locale',
  'session.steer',
  'session.skipStep',
  'session.pause',
  'session.resume'
]

const TINY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q=='

function stubFrames(): FrameSource {
  return {
    snapshot: async (): Promise<ObservedFrame> => ({
      mimeType: 'image/jpeg',
      dataBase64: TINY_JPEG_BASE64,
      width: 1280,
      height: 800,
      display: {
        id: 1,
        name: 'E2E Display',
        bounds: { x: 0, y: 0, width: 1280, height: 800 },
        workArea: { x: 0, y: 0, width: 1280, height: 800 },
        scaleFactor: 1,
        primary: true
      },
      capturedAt: Date.now()
    })
  }
}

const ACTIVE_STATES = new Set(['thinking', 'acting', 'awaiting_approval', 'speaking', 'listening'])

// Measure the HUD's real hit areas (capsule + approval slot) inside the
// overlay renderer. Only reads DOM geometry; no renderer UI changes needed.
const HUD_RECTS_SCRIPT = `(() => {
  const out = []
  for (const selector of ['.hud-capsule', '.hud-approval-slot']) {
    const el = document.querySelector(selector)
    if (!el) continue
    const rect = el.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      out.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
    }
  }
  return out
})()`

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms)
        ;(timer as { unref?: () => void }).unref?.()
      })
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function launchElectronApp(): Promise<void> {
  const e2e = process.env['FREEDIVE_E2E'] === '1'
  // C-01: GUI launches inherit a minimal PATH; pick up the user's login-shell
  // environment once before any CLI discovery or provider probing runs.
  if (!e2e) inheritLoginShellEnv()
  const version = appVersion()
  let mainWindow: BrowserWindow | null = null
  let overlayWindow: BrowserWindow | null = null
  let syncOverlayInset: (() => void) | null = null
  let repositionOverlay: (() => void) | null = null
  let panelWindow: BrowserWindow | null = null
  let tray: Tray | null = null
  let controller: AppController
  let escapeRegistered = false
  let approvalShortcutRegistered = false
  let lastEscapeAt = 0
  let controllerRef: AppController | undefined
  let cachedHudRects: Bounds[] = []

  // Freedive own-UI bounds for the coordinate action guard (TASK-35): visible
  // main/QuickPanel windows plus the HUD capsule/approval slot measured from
  // the overlay DOM. E2E uses a dry-run driver, so only the HUD is included
  // there to keep existing dry-run click scenarios deterministic.
  const collectOwnUiRects = async (): Promise<Bounds[]> => {
    const rects: Bounds[] = []
    const overlay = overlayWindow
    if (overlay && !overlay.isDestroyed() && overlay.isVisible()) {
      const bounds = overlay.getBounds()
      if (!overlay.webContents.isDestroyed()) {
        try {
          const measured = await withTimeout(
            overlay.webContents.executeJavaScript(HUD_RECTS_SCRIPT, true) as Promise<unknown>,
            200,
            null
          )
          if (Array.isArray(measured)) {
            const next: Bounds[] = []
            for (const entry of measured) {
              if (!entry || typeof entry !== 'object') continue
              const value = entry as Record<string, unknown>
              if (
                typeof value['left'] === 'number' &&
                typeof value['top'] === 'number' &&
                typeof value['right'] === 'number' &&
                typeof value['bottom'] === 'number'
              ) {
                const converted = hudDomRectToBounds(bounds, {
                  left: value['left'],
                  top: value['top'],
                  right: value['right'],
                  bottom: value['bottom']
                })
                if (converted) next.push(converted)
              }
            }
            cachedHudRects = next
          }
        } catch {
          // keep the last measured HUD rects while the overlay is visible
        }
      }
      rects.push(...cachedHudRects)
    } else {
      cachedHudRects = []
    }
    const windows = e2e ? [panelWindow] : [mainWindow, panelWindow]
    for (const win of windows) {
      if (win && !win.isDestroyed() && win.isVisible()) rects.push(win.getBounds())
    }
    return rects
  }

  const homeDir = e2e
    ? process.env['FREEDIVE_HOME'] ?? mkdtempSync(join(tmpdir(), 'freedive-e2e-'))
    : process.env['FREEDIVE_HOME'] ?? join(homedir(), '.freedive')

  const store = new SettingsStore(homeDir, e2e ? undefined : electronSecretStore())
  const driver: PlatformDriver = e2e ? new DryRunDriver() : createPlatformDriver()
  const capture = e2e
    ? undefined
    : new CaptureController({
        fps: store.settings.captureFps,
        maxEdge: store.settings.captureMaxEdge,
        excludedSourceNames: store.settings.excludedApps
      })
  const frames: FrameSource = capture ?? stubFrames()
  const tts = e2e ? { speak: async () => undefined, stop: async () => undefined } : undefined
  const currentDialogStrings = () =>
    dialogStrings(resolveDialogLocale({ saved: store.settings.locale, osLocale: app.getLocale() }))

  // Local STT downloads require an explicit choice. Saved settings can grant
  // it persistently; otherwise ask through a native dialog right before the
  // first download (audio itself never leaves the device).
  const sttConsentHook: SttConsentHook = async ({ model, cacheDir, reason }) => {
    const strings = currentDialogStrings()
    const recover =
      reason === 'recover'
        ? `${formatDialogString(strings.sttConsentRecoverDetail, { cacheDir })}\n`
        : ''
    const { response } = await dialog.showMessageBox({
      type: 'question',
      buttons: [strings.sttConsentCancel, strings.sttConsentDownload],
      defaultId: 0,
      cancelId: 0,
      title: strings.sttConsentTitle,
      message: formatDialogString(strings.sttConsentMessage, { model }),
      detail: recover + strings.sttConsentDetail
    })
    return response === 1
  }
  const sttConsentForRuntime = (): SttConsent =>
    store.settings.sttConsent === true ? true : sttConsentHook
  const stt = e2e
    ? new LocalStt({ transcriber: async () => '' })
    : new LocalStt({
        model: store.settings.sttModel,
        language: store.settings.sttLanguage ?? 'auto',
        osLocale: () => app.getLocale(),
        consent: sttConsentForRuntime()
      })

  const targetDisplayForWindows = (): DisplaySnapshot | undefined => {
    const primary = screen.getPrimaryDisplay()
    const fromCapture = capture?.currentTargetDisplay()
    if (fromCapture) return fromCapture
    return selectTargetDisplay(
      screen.getAllDisplays().map((display) => toDisplaySnapshot(display, primary.id)),
      { point: screen.getCursorScreenPoint(), primaryId: primary.id }
    )
  }

  const ESCAPE_STATES = new Set(['thinking', 'acting', 'speaking'])
  let escapeSuppressed = false

  const registerEscapeShortcut = (): void => {
    if (e2e || process.platform !== 'darwin' || escapeRegistered || escapeSuppressed) return
    try {
      escapeRegistered = globalShortcut.register('Escape', () => {
        const now = Date.now()
        if (now - lastEscapeAt < 900) {
          lastEscapeAt = 0
          void controllerRef?.invoke('session.stop', [{ reason: 'escape' }])
        } else {
          lastEscapeAt = now
        }
      })
    } catch {
      escapeRegistered = false
    }
  }

  const unregisterEscapeShortcut = (): void => {
    if (!escapeRegistered) return
    try {
      globalShortcut.unregister('Escape')
    } catch {
      // ignore
    }
    escapeRegistered = false
  }

  let escapeDesired = false

  const broadcast = (event: BridgeEvent): void => {
    for (const win of [mainWindow, overlayWindow, panelWindow]) {
      if (win && !win.isDestroyed()) win.webContents.send('freedive:event', event)
    }
    if (event.type === 'session.state') {
      updateSessionShortcuts(ACTIVE_STATES.has(event.state), ESCAPE_STATES.has(event.state))
    }
  }

  const updateSessionShortcuts = (active: boolean, wantEscape = active): void => {
    if (e2e) return
    escapeDesired = wantEscape
    if (process.platform === 'darwin') {
      if (wantEscape) registerEscapeShortcut()
      else unregisterEscapeShortcut()
    }
    // OS-global approve-once shortcut (Opensky review panel): works while
    // Freedive is not focused; the renderer keydown handler covers the card.
    if (active && !approvalShortcutRegistered) {
      try {
        approvalShortcutRegistered = globalShortcut.register(
          'CommandOrControl+Shift+Enter',
          () => {
            const pending = controllerRef?.getState().pendingApproval
            if (!pending) return
            void controllerRef?.invoke('approval.respond', [
              { requestId: pending.id, allow: true, scope: 'once' }
            ])
          }
        )
      } catch {
        approvalShortcutRegistered = false
      }
    } else if (!active && approvalShortcutRegistered) {
      globalShortcut.unregister('CommandOrControl+Shift+Enter')
      approvalShortcutRegistered = false
    }
  }

  const platformInfo = (): PlatformInfo => getPlatformInfo(driver)
  const permissions = (): Promise<PermissionStatus[]> => Promise.resolve(getPermissions())

  const doctorReport = async (): Promise<DoctorReport> => {
    return runDoctor({
      driver,
      store,
      permissions: () => getPermissions(),
      secretStorageAvailable: e2e ? false : electronSecretStore().isAvailable(),
      platformInfo: platformInfo(),
      checkProvider: (id) => controller.checkProvider(id),
      checkProviderV2: (id) => controller.checkProviderV2Cached(id),
      providerDescriptors: PROVIDER_DESCRIPTORS,
      sttStatus: () => stt.cacheStatus(),
      sttConsent: store.settings.sttConsent === true,
      skipCaptureProbe: e2e
    })
  }

  const doctorReportV2 = async (): Promise<Awaited<ReturnType<typeof runDoctorV2>>> => {
    return runDoctorV2({
      driver,
      store,
      permissions: () => getPermissions(),
      secretStorageAvailable: e2e ? false : electronSecretStore().isAvailable(),
      platformInfo: platformInfo(),
      checkProvider: (id) => controller.checkProvider(id),
      checkProviderV2: (id) => controller.checkProviderV2Cached(id),
      providerDescriptors: PROVIDER_DESCRIPTORS,
      sttStatus: () => stt.cacheStatus(),
      sttConsent: store.settings.sttConsent === true,
      skipCaptureProbe: e2e
    })
  }

  const resolveThemeBackground = (theme: 'light' | 'dark' | 'system'): string => {
    const resolved =
      theme === 'system' ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light') : theme
    return resolved === 'dark' ? '#111112' : '#f5f5f4'
  }

  const applyThemeBackground = (theme: 'light' | 'dark' | 'system'): void => {
    const color = resolveThemeBackground(theme)
    for (const win of [mainWindow]) {
      if (win && !win.isDestroyed()) win.setBackgroundColor(color)
    }
  }

  const pushPermissionsChanged = (): void => {
    const list = getPermissions()
    for (const win of [mainWindow, panelWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send('freedive:event', { type: 'permissions.changed', permissions: list, at: Date.now() })
      }
    }
  }

  // Temporarily yield global Escape while the agent itself presses Escape so
  // synthetic Escape keys never trigger Freedive's own stop hotkey.
  const guardedDriver: typeof driver = {
    id: driver.id,
    label: driver.label,
    available: driver.available,
    unavailableReason: driver.unavailableReason,
    execute: async (action, ctx) => {
      const pressesEscape =
        !ctx.dryRun &&
        action.type === 'key' &&
        action.keys.some((k) => k.toLowerCase() === 'escape' || k.toLowerCase() === 'esc')
      if (!pressesEscape) return driver.execute(action, ctx)
      escapeSuppressed = true
      unregisterEscapeShortcut()
      try {
        return await driver.execute(action, ctx)
      } finally {
        escapeSuppressed = false
        if (escapeDesired) registerEscapeShortcut()
      }
    },
    releaseKeys: (signal) => driver.releaseKeys(signal),
    ...(driver.pointerPosition ? { pointerPosition: () => driver.pointerPosition!() } : {}),
    ...(driver.pressedInputs ? { pressedInputs: () => driver.pressedInputs!() } : {}),
    ...(driver.isSecureFieldFocused
      ? { isSecureFieldFocused: () => driver.isSecureFieldFocused!() }
      : {}),
    ...(driver.activeApp ? { activeApp: () => driver.activeApp!() } : {}),
    ...(driver.visibleElements ? { visibleElements: (b) => driver.visibleElements!(b) } : {}),
    ...(driver.resolveApp ? { resolveApp: (q) => driver.resolveApp!(q) } : {})
  }

  controller = new AppController({
    version,
    store,
    driver: guardedDriver,
    frames,
    capture: capture
      ? {
          configure: (options) => capture.configure(options),
          start: () => capture.start(),
          stop: () => capture.stop(),
          invalidate: () => capture.invalidate()
        }
      : undefined,
    stt,
    getSttConsent: sttConsentForRuntime,
    getOsLocale: () => app.getLocale(),
    // Official login-status probe for subscription CLIs (TASK-25). Returns the
    // full structured status; 'unknown' maps to `unverified`, never ready.
    cliLoginProbe: async (providerId, cliPath) => {
      if (!isCliProviderId(providerId)) {
        return { state: 'unknown' as const, error: 'CLI_PROBE_UNSUPPORTED' }
      }
      return checkCliAuthStatus(providerId, cliPath)
    },
    tts: tts ?? undefined,
    speakHook: e2e ? async () => undefined : undefined,
    broadcast,
    platformInfo,
    permissions,
    requestPermission: (kind) => requestPermission(kind),
    doctor: doctorReport,
    doctorV2: doctorReportV2,
    openPermissionSettings: (kind) => openPermissionSettings(kind),
    browseCli: async (providerId) => {
      const parent = panelWindow ?? mainWindow ?? undefined
      const owner = parent && !parent.isDestroyed() ? parent : undefined
      const strings = currentDialogStrings()
      const result = await dialog.showOpenDialog(owner as BrowserWindow, {
        title: providerId
          ? formatDialogString(strings.chooseProviderCliTitle, { provider: providerId })
          : strings.chooseCliTitle,
        properties: ['openFile']
      })
      return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0] ?? null
    },
    ownUiRects: collectOwnUiRects,
    isOwnWindowFocused: () =>
      [mainWindow, overlayWindow, panelWindow].some(
        (win) => Boolean(win && !win.isDestroyed() && win.isFocused())
      ),
    setTheme: (theme) => {
      applyThemeBackground(theme)
      nativeTheme.themeSource = theme === 'system' ? 'system' : theme
    },
    onSettingsChanged: () => refreshTrayMenu(),
    registerHotkey: (hotkey) => registerHotkeyNow(hotkey),
    setOverlayInteractive: (interactive) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setIgnoreMouseEvents(!interactive, { forward: true })
        overlayWindow.setFocusable(interactive)
        // TASK-18: never leave keyboard focus on the overlay when the
        // pointer has left the HUD hit areas.
        if (!interactive && overlayWindow.isFocused()) overlayWindow.blur()
      }
    },
    setOverlayVisible: (visible) => {
      if (!overlayWindow || overlayWindow.isDestroyed()) return
      if (visible) {
        repositionOverlay?.()
        if (!overlayWindow.isVisible()) overlayWindow.showInactive()
        overlayWindow.setIgnoreMouseEvents(true, { forward: true })
        overlayWindow.setFocusable(false)
        // Re-measure after showing: macOS may shift the frameless overlay
        // below the menu bar while keeping its full height.
        syncOverlayInset?.()
      } else {
        if (overlayWindow.isFocused()) overlayWindow.blur()
        overlayWindow.hide()
      }
    },
    showMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show()
        mainWindow.focus()
      }
    },
    showPanel: () => {
      if (!panelWindow || panelWindow.isDestroyed()) panelWindow = createPanelWindow()
      if (panelWindow && !panelWindow.isDestroyed()) {
        positionPanelOnTargetDisplay(panelWindow)
        panelWindow.show()
        panelWindow.focus()
      }
    },
    hidePanel: () => {
      if (panelWindow && !panelWindow.isDestroyed()) panelWindow.hide()
    }
  })
  controllerRef = controller

  const loadRenderer = (win: BrowserWindow, hash?: string): void => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) {
      void win.loadURL(hash ? `${devUrl}#${hash}` : devUrl)
    } else if (hash) {
      void win.loadFile(join(__dirname, '../renderer/index.html'), { hash })
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'))
    }
  }

  const loadPanelRenderer = (win: BrowserWindow): void => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) {
      const base = devUrl.endsWith('/') ? devUrl.slice(0, -1) : devUrl
      void win.loadURL(`${base}/panel.html?panel=1`)
    } else {
      void win.loadFile(join(__dirname, '../renderer/panel.html'), { search: 'panel=1' })
    }
  }

  const positionPanelOnTargetDisplay = (win: BrowserWindow): void => {
    const display = targetDisplayForWindows() ?? screen.getPrimaryDisplay()
    const wa = display.workArea
    const { width } = win.getBounds()
    win.setPosition(Math.round(wa.x + (wa.width - width) / 2), wa.y + 12)
  }

  const createPanelWindow = (): BrowserWindow | null => {
    if (e2e) return null
    const display = targetDisplayForWindows() ?? screen.getPrimaryDisplay()
    const workArea = display.workArea
    const width = 440
    const height = 184
    const x = Math.round(workArea.x + (workArea.width - width) / 2)
    const y = workArea.y + 12
    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      transparent: true,
      frame: false,
      resizable: false,
      movable: true,
      focusable: true,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      fullscreenable: false,
      acceptFirstMouse: true,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        // The panel is a drag anchor: its top strip is the window drag region.
        backgroundThrottling: false
      }
    })
    win.setAlwaysOnTop(true, 'floating')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    // The panel stays hidden until the hotkey or panel.show asks for it;
    // ready-to-show only marks the renderer loaded, never reveals the window.
    win.once('ready-to-show', () => {
      // no-op: visibility is driven by showPanel()/hotkey toggle
    })
    win.on('closed', () => {
      panelWindow = null
    })
    win.on('blur', () => {
      // Hover/close-out behavior: losing focus hides the panel (it never
      // stays floating over the user's other work).
      if (panelWindow && !panelWindow.isDestroyed() && panelWindow === win) {
        win.hide()
      }
    })
    loadPanelRenderer(win)
    return win
  }

  const windowIcon = (): string | undefined => {
    if (process.platform === 'darwin') return undefined
    const candidates = [
      join(process.resourcesPath, 'icon.png'),
      join(app.getAppPath(), 'resources', 'icon.png')
    ]
    return candidates.find((candidate) => existsSync(candidate))
  }

  const createMainWindow = (): BrowserWindow => {
    const win = new BrowserWindow({
      width: 1240,
      height: 820,
      minWidth: 1000,
      minHeight: 660,
      show: false,
      backgroundColor: resolveThemeBackground(store.settings.theme),
      title: 'Freedive',
      icon: windowIcon(),
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    })
    win.once('ready-to-show', () => win.show())
    win.on('closed', () => {
      mainWindow = null
    })
    win.on('focus', () => pushPermissionsChanged())
    win.on('show', () => pushPermissionsChanged())
    loadRenderer(win)
    return win
  }

  const createOverlayWindow = (): BrowserWindow | null => {
    // TASK-18 E2E: only the dedicated overlay regression run opts in.
    if (e2e && process.env['FREEDIVE_E2E_OVERLAY'] !== '1') return null
    const display = targetDisplayForWindows() ?? screen.getPrimaryDisplay()
    const win = new BrowserWindow({
      ...display.bounds,
      transparent: true,
      frame: false,
      resizable: false,
      movable: true,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      fullscreenable: false,
      acceptFirstMouse: true,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    })
    win.setIgnoreMouseEvents(true, { forward: true })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    try {
      win.setContentProtection(true)
    } catch {
      // fallback: overlay hides while capturing is handled by content protection where supported
    }
    // TASK-24: lift the HUD above the Dock/taskbar using the window's real
    // bounds. On macOS a frameless full-display window is shown below the menu
    // bar (y=39) without shrinking, so its bottom edge sits past the display
    // bottom. Measuring getBounds() instead of assuming window bottom ==
    // display bottom keeps the capsule/orb/approval slot inside the display.
    const injectWorkAreaInset = (): void => {
      if (win.isDestroyed() || win.webContents.isDestroyed()) return
      const d = screen.getDisplayMatching(win.getBounds())
      const wb = win.getBounds()
      const displayBottom = d.bounds.y + d.bounds.height
      const windowBottom = wb.y + wb.height
      const bottomOverflow = Math.max(0, windowBottom - displayBottom)
      const topInset = Math.max(0, wb.y - d.bounds.y)
      // CSS `bottom` is measured from the window's viewport bottom, so the
      // offset must cover both the Dock strip and any window overflow below
      // the display.
      const workAreaInset = Math.max(0, windowBottom - (d.workArea.y + d.workArea.height))
      const script =
        `document.documentElement.style.setProperty('--hud-workarea-bottom', '${Math.round(workAreaInset)}px');` +
        `document.documentElement.style.setProperty('--hud-bottom-overflow', '${Math.round(bottomOverflow)}px');` +
        `document.documentElement.style.setProperty('--hud-top-inset', '${Math.round(topInset)}px');`
      void win.webContents.executeJavaScript(script, true).catch(() => undefined)
    }
    const syncAndReschedule = (): void => {
      injectWorkAreaInset()
      setTimeout(injectWorkAreaInset, 120)
    }
    syncOverlayInset = syncAndReschedule
    const onDisplayChange = (): void => {
      if (win.isDestroyed()) return
      const target = targetDisplayForWindows()
      if (target) {
        const b = target.bounds
        const cur = win.getBounds()
        if (cur.x !== b.x || cur.y !== b.y || cur.width !== b.width || cur.height !== b.height) {
          win.setBounds(b)
        }
        // Display origin/metrics changed; cached HUD rects belong to the old
        // screen coordinate space and would cause false own-UI matches.
        cachedHudRects = []
      }
      injectWorkAreaInset()
      if (panelWindow && !panelWindow.isDestroyed() && panelWindow.isVisible()) {
        positionPanelOnTargetDisplay(panelWindow)
      }
    }
    repositionOverlay = onDisplayChange
    win.webContents.on('did-finish-load', injectWorkAreaInset)
    win.on('show', syncAndReschedule)
    win.on('move', injectWorkAreaInset)
    win.on('resize', injectWorkAreaInset)
    screen.on('display-metrics-changed', onDisplayChange)
    screen.on('display-added', onDisplayChange)
    screen.on('display-removed', onDisplayChange)
    win.on('closed', () => {
      syncOverlayInset = null
      if (repositionOverlay === onDisplayChange) repositionOverlay = null
      screen.removeListener('display-metrics-changed', onDisplayChange)
      screen.removeListener('display-added', onDisplayChange)
      screen.removeListener('display-removed', onDisplayChange)
    })
    // TASK-18: stay hidden until the renderer asks via overlay.setVisible
    // (idle => no floating indicator, no click interception).
    win.on('closed', () => {
      overlayWindow = null
    })
    loadRenderer(win, 'overlay')
    return win
  }

  const toggleListening = (): void => {
    if (!controller.orchestrator.currentSessionId) {
      void controller.invoke('session.start', [{ voice: true }])
      return
    }
    if (controller.audio.isListening) {
      void controller.invoke('audio.stopListening', [])
    } else {
      void controller.invoke('audio.startListening', [])
    }
  }

  const registerShortcuts = (): void => {
    const hotkey = store.settings.hotkey
    try {
      globalShortcut.register(hotkey, toggleListening)
    } catch {
      // invalid accelerator in settings; user can still use the in-app controls
    }
  }

  /** Re-register the push-to-talk hotkey immediately; throws on failure so the controller can roll back. */
  const registerHotkeyNow = (hotkey: string): void => {
    if (e2e) return
    const previous = store.settings.hotkey
    if (previous && previous !== hotkey) {
      try {
        globalShortcut.unregister(previous)
      } catch {
        // ignore
      }
    }
    const ok = globalShortcut.register(hotkey, toggleListening)
    if (!ok) throw new Error(`Hotkey already in use or invalid: ${hotkey}`)
  }

  const resourcePath = (...parts: string[]): string | undefined => {
    const relative = join(...parts)
    return [
      join(process.resourcesPath, relative),
      join(app.getAppPath(), 'resources', relative)
    ].find((candidate) => existsSync(candidate))
  }

  const createTray = (): void => {
    // macOS needs a black+alpha template image it can tint; Windows/Linux get
    // the full-colour tile so the mark stays visible on any taskbar theme.
    const trayFile = process.platform === 'darwin' ? 'trayTemplate.png' : 'trayIcon.png'
    const iconPath = resourcePath(trayFile)
    if (!iconPath) return
    const icon = nativeImage.createFromPath(iconPath)
    if (process.platform === 'darwin') icon.setTemplateImage(true)
    tray = new Tray(icon)
    refreshTrayMenu()
  }

  type TrayMenuIconName = 'open' | 'listen' | 'stop' | 'quit'
  const trayMenuIcon = (name: TrayMenuIconName): { icon: NativeImage } | Record<string, never> => {
    // Native context menus outside macOS conventionally omit item icons.
    if (process.platform !== 'darwin') return {}
    const iconPath = resourcePath('tray-menu', `${name}Template.png`)
    if (!iconPath) return {}
    const icon = nativeImage.createFromPath(iconPath)
    icon.setTemplateImage(true)
    return { icon }
  }

  const refreshTrayMenu = (): void => {
    if (!tray) return
    // Settings v2 locale wins; 'auto' defers to the OS locale. Rebuilt on
    // every settings change so a language switch applies without restart.
    const strings = trayStrings(
      resolveTrayLocale({ saved: store.settings.locale, osLocale: app.getLocale() })
    )
    tray.setToolTip(strings.tooltip)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: strings.openApp, ...trayMenuIcon('open'), click: () => controller.invoke('window.showMain', []) },
        { label: strings.toggleListening, ...trayMenuIcon('listen'), click: toggleListening },
        { type: 'separator' },
        {
          label: strings.stopSession,
          ...trayMenuIcon('stop'),
          click: () => void controller.invoke('session.stop', [{ reason: 'tray' }])
        },
        { type: 'separator' },
        { label: strings.quit, role: 'quit', ...trayMenuIcon('quit') }
      ])
    )
  }

  for (const name of COMMAND_NAMES) {
    ipcMain.handle(`freedive:${name}`, async (_event, ...args: unknown[]) => {
      return controller.invoke(name, args)
    })
  }

  mainWindow = createMainWindow()
  overlayWindow = createOverlayWindow()
  panelWindow = createPanelWindow()
  controller.start()

  if (!e2e) {
    registerShortcuts()
    createTray()
  }

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createMainWindow()
    else mainWindow.show()
  })

  app.on('before-quit', () => {
    controllerRef?.dispose()
    globalShortcut.unregisterAll()
    tray?.destroy()
  })

  if (process.platform !== 'darwin') {
    app.on('window-all-closed', () => {
      if (e2e) return
      app.quit()
    })
  }
}
