import { ControlNames, controlNamesBinary } from '../platform/control-names'
import { AppleSpeech, appleSpeechBinary } from '../audio/apple-speech'
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  powerMonitor,
  screen,
  session,
  shell,
  Tray,
  type MenuItemConstructorOptions,
  type NativeImage
} from 'electron'
import { execFile } from 'node:child_process'
import { secondLaunchAction } from './second-launch'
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
import { DryRunDriver } from '../platform/dry-run'
import { displayChangeMoves, selectTargetDisplay, toDisplaySnapshot } from '../platform/displays'
import { createPlatformDriver } from '../platform/factory'
import type { PlatformDriver } from '../platform/types'
import { SettingsStore } from '../settings/store'
import { electronSecretStore } from '../settings/electron-secret-store'
import { resolveTrayLocale, trayMenuItems, trayStrings, type TrayItem } from '@shared/i18n/tray'
import {
  dialogStrings,
  formatDialogString,
  resolveDialogLocale
} from '@shared/i18n/dialogs'
import { checkCliAuthStatus } from '../providers/cli/cli-runner'
import { isCliProviderId } from '@shared/cli-providers'
import { AppController } from './controller'
import { hitsOwnUi } from '../core/own-ui'
import { asidePosition, draggedOffset, panelPosition, type PanelOffset } from './panel-position'
import { runDoctor, runDoctorV2 } from './doctor'
import { inheritLoginShellEnv } from './login-shell-env'
import { guardPermissions, guardWebContents } from './window-guard'
import { loginItem } from './login-item'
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
  'speech.read',
  'speech.stop',
  'providers.list',
  'providers.status',
  'providers.check',
  'permissions.get',
  'permissions.request',
  'activity.list',
  'overlay.setInteractive',
  'overlay.setVisible',
  'window.showMain',
  'login.get',
  'login.set',
  'updates.check',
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
  'history.clear',
  'panel.show',
  'panel.hide',
  'panel.resize',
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


export async function launchElectronApp(): Promise<void> {
  const e2e = process.env['FREEDIVE_E2E'] === '1'
  // Every window, including ones made later: links open in the browser, never inside Freedive.
  app.on('web-contents-created', (_event, contents) => guardWebContents(contents, (url) => shell.openExternal(url)))
  void app.whenReady().then(() => guardPermissions(session.defaultSession))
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
  const login = loginItem(app)
  const busy = (phase: string | undefined): boolean =>
    phase != null && (ACTIVE_STATES.has(phase) || phase === 'paused' || phase === 'transcribing')
  const sessionActive = (): boolean => busy(controllerRef?.getState().phase)
  let trayBusy = false

  // Freedive own-UI bounds for the coordinate action guard (TASK-35): the
  // visible main and panel windows. The overlay is click-through.
  const collectOwnUiRects = async (): Promise<Bounds[]> => {
    const rects: Bounds[] = []
    const windows = e2e ? [panelWindow] : [mainWindow, panelWindow]
    for (const win of windows) {
      if (win && !win.isDestroyed() && win.isVisible()) rects.push(win.getBounds())
    }
    return rects
  }

  const homeDir = e2e
    ? process.env['FREEDIVE_HOME'] ?? mkdtempSync(join(tmpdir(), 'freedive-e2e-'))
    : process.env['FREEDIVE_HOME'] ?? join(homedir(), '.freedive')

  const store = e2e ? new SettingsStore(homeDir) : await SettingsStore.open(homeDir, electronSecretStore())
  const driver: PlatformDriver = e2e
    ? new DryRunDriver()
    : createPlatformDriver(undefined, undefined, (point) => screen.dipToScreenPoint(point))
  const capture = e2e
    ? undefined
    : new CaptureController({
        fps: store.settings.captureFps,
        maxEdge: store.settings.captureMaxEdge,
        frontOnly: store.settings.captureFrontOnly === true,
        frontWindow: () => driver.frontWindowBounds?.() ?? null,
        targetWindow: () => driver.backgroundTarget?.() ?? null,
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
  const speechBinary = e2e ? undefined : appleSpeechBinary()
  const onDeviceSpeech = speechBinary ? new AppleSpeech(speechBinary) : undefined
  const stt = e2e
    ? new LocalStt({ transcriber: async () => '' })
    : new LocalStt({
        model: store.settings.sttModel,
        language: store.settings.sttLanguage ?? 'auto',
        osLocale: () => app.getLocale(),
        consent: sttConsentForRuntime(),
        engine: store.settings.sttEngine ?? 'auto',
        ...(onDeviceSpeech ? { onDevice: onDeviceSpeech } : {})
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
    if (e2e || escapeRegistered || escapeSuppressed) return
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
      const isDrive = controllerRef?.getState().settings.mode === 'drive'
      // Only intercept double-Escape in Drive mode so normal single-Escape passes through untouched in rehearsal.
      updateSessionShortcuts(ACTIVE_STATES.has(event.state), isDrive && ESCAPE_STATES.has(event.state))
      // The panel is the session's control surface: keep it up while a
      // session runs, even one started from the main window.
      if (ACTIVE_STATES.has(event.state) && !e2e) showPanelInactive()
      if (busy(event.state) !== trayBusy) {
        trayBusy = busy(event.state)
        refreshTrayMenu()
      }
    }
  }

  const updateSessionShortcuts = (active: boolean, wantEscape = active): void => {
    if (e2e) return
    escapeDesired = wantEscape
    // Esc twice stops a run on every platform (the panel says so). The agent's own Esc presses are let through below.
    if (wantEscape) registerEscapeShortcut()
    else unregisterEscapeShortcut()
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
      secretStorageAvailable: store.secureStorageAvailable,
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
      secretStorageAvailable: store.secureStorageAvailable,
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
    ...(driver.appBehindFreedive ? { appBehindFreedive: () => driver.appBehindFreedive!() } : {}),
    ...(driver.lockTarget ? { lockTarget: (on) => driver.lockTarget!(on) } : {}),
    ...(driver.backgroundTarget ? { backgroundTarget: () => driver.backgroundTarget!() } : {}),
    ...(driver.resolveApp ? { resolveApp: (q) => driver.resolveApp!(q) } : {})
  }

  const namesBinary = controlNamesBinary()
  controller = new AppController({
    version,
    store,
    ...(namesBinary ? { controlNames: new ControlNames(namesBinary) } : {}),
    ...(onDeviceSpeech ? { onDeviceSpeech } : {}),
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
    movePanelAside: (point) => {
      const win = panelWindow
      if (!win || win.isDestroyed() || !win.isVisible() || !hitsOwnUi(point, [win.getBounds()])) return false
      panelAsideOf = point
      positionPanelOnTargetDisplay(win)
      return true
    },
    isOwnWindowFocused: () =>
      [mainWindow, overlayWindow, panelWindow].some(
        (win) => Boolean(win && !win.isDestroyed() && win.isFocused())
      ),
    refocusTarget: async () => {
      const ownFocused = (): boolean =>
        [mainWindow, overlayWindow, panelWindow].some((win) => Boolean(win && !win.isDestroyed() && win.isFocused()))
      if (!ownFocused()) return true
      const from = BrowserWindow.getFocusedWindow()
      const behind = driver.appBehindFreedive?.()
      focusReturn = from && from !== overlayWindow ? { win: from, app: behind ?? null } : null
      from?.blur()
      if (behind && process.platform === 'darwin') {
        const activated = driver.activateApp ? await driver.activateApp(behind).catch(() => false) : false
        if (!activated) {
          await new Promise((resolve) => execFile('/usr/bin/open', ['-a', behind], { timeout: 1000 }, () => resolve(null)))
        }
      }
      for (let waited = 0; waited < 600 && ownFocused(); waited += 15) {
        await new Promise((resolve) => setTimeout(resolve, 15))
      }
      return !ownFocused()
    },
    returnFocus: () => {
      const back = focusReturn
      focusReturn = null
      if (!back || back.win.isDestroyed() || !back.win.isVisible()) return
      // The user went on to another app themselves: leave the keyboard there.
      if (back.app && driver.activeApp?.()?.name !== back.app) return
      back.win.focus()
    },
    setTheme: (theme) => {
      applyThemeBackground(theme)
      nativeTheme.themeSource = theme === 'system' ? 'system' : theme
    },
    onSettingsChanged: () => refreshTrayMenu(),
    ...(e2e ? {} : { controlFile: join(homeDir, 'control.json') }),
    registerHotkey: (hotkey) => registerHotkeyNow(hotkey),
    loginItem: login,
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
    showMainWindow: () => openMainWindow(),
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
    },
    resizePanel: (height: number) => {
      if (!panelWindow || panelWindow.isDestroyed()) return
      const next = Math.max(64, Math.min(560, Math.round(height)))
      const { width } = panelWindow.getBounds()
      panelWindow.setSize(width, next)
    }
  })
  controllerRef = controller
  // Every spot a running task planned is wrong on a screen that changed under it: stop (Opensky ACT-7).
  const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval'])
  const stopOnDisplayChange = (_event: unknown, _display: unknown, changedMetrics?: string[]): void => {
    if (!displayChangeMoves(changedMetrics) || !ACTIVE_PHASES.has(controller.getState().phase)) return
    void controller.invoke('session.stop', [{ reason: 'display' }])
  }
  screen.on('display-metrics-changed', stopOnDisplayChange)
  screen.on('display-added', stopOnDisplayChange)
  screen.on('display-removed', stopOnDisplayChange)
  // A locked or sleeping computer: nothing to click and no one to hear, so a task or listening stops (Skydive
  // doesn't run on a locked Mac). Stop also turns the microphone off.
  const stopWhenLocked = (): void => {
    if (sessionActive()) void controller.invoke('session.stop', [{ reason: 'locked' }])
  }
  powerMonitor.on('lock-screen', stopWhenLocked)
  powerMonitor.on('suspend', stopWhenLocked)

  const showPanelInactive = (): void => {
    if (!panelWindow || panelWindow.isDestroyed()) panelWindow = createPanelWindow()
    if (!panelWindow || panelWindow.isDestroyed() || panelWindow.isVisible()) return
    positionPanelOnTargetDisplay(panelWindow)
    panelWindow.showInactive()
  }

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

  // Opensky-style: the panel reopens where the user last dragged it.
  let draggedPanelOffset: PanelOffset | undefined
  let placedPanelAt: { x: number; y: number } | undefined
  // The agent's target the panel stepped away from; kept until it hides or is dragged.
  let panelAsideOf: { x: number } | undefined
  // Skydive's Keep focus: the Freedive window that keys were typed away from, and the app they went to.
  let focusReturn: { win: BrowserWindow; app: string | null } | null = null
  const panelWorkArea = () => (targetDisplayForWindows() ?? screen.getPrimaryDisplay()).workArea
  const positionPanelOnTargetDisplay = (win: BrowserWindow): void => {
    const area = panelWorkArea()
    const { x, y } = panelAsideOf
      ? asidePosition(area, win.getBounds(), panelAsideOf)
      : panelPosition(area, win.getBounds(), draggedPanelOffset)
    placedPanelAt = { x, y }
    win.setPosition(x, y)
  }

  const createPanelWindow = (): BrowserWindow | null => {
    if (e2e) return null
    const width = 480
    const height = 76
    const { x, y } = panelPosition(panelWorkArea(), { width, height }, draggedPanelOffset)
    placedPanelAt = { x, y }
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
    // Windows keeps 'floating' right behind the taskbar, which a full-screen app pushes down,
    // and an approval question could end up behind the browser (Opensky 0.9.2).
    win.setAlwaysOnTop(true, process.platform === 'win32' ? 'pop-up-menu' : 'floating')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    // Unlike the click-through overlay, the panel stays visible in captures:
    // it takes clicks, so the model must see it to avoid aiming underneath.
    // The panel stays hidden until the hotkey or panel.show asks for it;
    // ready-to-show only marks the renderer loaded, never reveals the window.
    win.once('ready-to-show', () => {
      // no-op: visibility is driven by showPanel()/hotkey toggle
    })
    win.on('closed', () => {
      panelWindow = null
    })
    win.on('move', () => {
      const dragged = draggedOffset(panelWorkArea(), win.getBounds(), placedPanelAt)
      if (!dragged) return
      draggedPanelOffset = dragged
      panelAsideOf = undefined
    })
    win.on('hide', () => {
      panelAsideOf = undefined
    })
    win.on('blur', () => {
      // Idle panel closes on blur; a live session keeps it up (the agent
      // works in other apps, so the panel always loses focus mid-run).
      if (sessionActive()) return
      if (panelWindow && !panelWindow.isDestroyed() && panelWindow === win) win.hide()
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

  const createMainWindow = (show = true): BrowserWindow => {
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
    if (show) win.once('ready-to-show', () => win.show())
    win.on('closed', () => {
      mainWindow = null
    })
    win.on('focus', () => pushPermissionsChanged())
    win.on('show', () => pushPermissionsChanged())
    loadRenderer(win)
    return win
  }

  /** The tray, the Dock and opening Freedive again all land here: a closed window is made again (Opensky HOME-6). */
  const openMainWindow = (): void => {
    if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createMainWindow()
    else mainWindow.show()
    mainWindow.focus()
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

  // Skydive model: the hotkey opens the panel and starts a voice session;
  // pressing it again during a session stops and exits.
  const toggleListening = (): void => {
    if (sessionActive()) {
      void controller.invoke('session.stop', [{ reason: 'hotkey' }])
      void controller.invoke('panel.hide', [])
      return
    }
    void controller.invoke('panel.show', [])
    void controller.invoke('session.start', [{ voice: true }])
  }

  const registerShortcuts = (): void => {
    // Another app may hold the keys: say so instead of showing keys that do nothing (Opensky HOME-3).
    try {
      store.hotkeyTaken = !globalShortcut.register(store.settings.hotkey, toggleListening)
    } catch {
      store.hotkeyTaken = true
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
    store.hotkeyTaken = false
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
    const items: Record<TrayItem, MenuItemConstructorOptions> = {
      open: { label: strings.openApp, ...trayMenuIcon('open'), click: () => controller.invoke('window.showMain', []) },
      listen: { label: strings.startListening, ...trayMenuIcon('listen'), click: toggleListening },
      stop: {
        label: strings.stopSession,
        ...trayMenuIcon('stop'),
        click: () => void controller.invoke('session.stop', [{ reason: 'tray' }])
      },
      quit: { label: strings.quit, role: 'quit', ...trayMenuIcon('quit') },
      '-': { type: 'separator' }
    }
    tray.setContextMenu(Menu.buildFromTemplate(trayMenuItems(trayBusy).map((item) => items[item])))
  }

  for (const name of COMMAND_NAMES) {
    ipcMain.handle(`freedive:${name}`, async (_event, ...args: unknown[]) => {
      return controller.invoke(name, args)
    })
  }

  // Opened at login: wait quietly in the menu bar or tray, no window and no microphone (Opensky HOME-4).
  mainWindow = createMainWindow(!login.launchedAtLogin())
  overlayWindow = createOverlayWindow()
  panelWindow = createPanelWindow()
  controller.start()

  if (!e2e) {
    registerShortcuts()
    createTray()
  }

  app.on('activate', openMainWindow)
  app.on('second-instance', (_event, argv) => {
    const action = secondLaunchAction(argv)
    if (action === 'stop') {
      void controller.invoke('session.stop', [{ reason: 'hotkey' }])
      void controller.invoke('panel.hide', [])
    } else if (action === 'listen') toggleListening()
    else {
      app.focus({ steal: true })
      openMainWindow()
    }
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
