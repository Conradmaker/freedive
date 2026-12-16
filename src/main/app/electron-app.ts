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
  DoctorReport,
  PermissionStatus,
  PlatformInfo
} from '@shared/bridge'
import { LocalStt } from '../audio/stt'
import { CaptureController } from '../capture/capture-controller'
import type { FrameSource, ObservedFrame } from '../core/orchestrator'
import { DryRunDriver } from '../platform/dry-run'
import { createPlatformDriver } from '../platform/factory'
import type { PlatformDriver } from '../platform/types'
import { SettingsStore } from '../settings/store'
import { electronSecretStore } from '../settings/electron-secret-store'
import { resolveTrayLocale, trayStrings } from '@shared/i18n/tray'
import { checkCliAuthStatus } from '../providers/cli/cli-runner'
import { isCliProviderId } from '@shared/cli-providers'
import { AppController } from './controller'
import { bindApprovalShortcut } from './approval-shortcut'
import { operationMarker, WindowsOperations } from './windows-operations'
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
import { parseProposal } from '../mcp/proposal'

const COMMAND_NAMES: Array<BridgeCommandName | BridgeCommandNameV2> = [
  'app.getState',
  'settings.get',
  'settings.update',
  'session.start',
  'session.stop',
  'session.sendText',
  'session.sendProposal',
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
  'session.skipStep'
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

const ACTIVE_STATES = new Set(['transcribing', 'thinking', 'acting', 'awaiting_approval', 'speaking', 'listening'])

export async function launchElectronApp(): Promise<void> {
  const e2e = process.env['FREEDIVE_E2E'] === '1'
  // C-01: GUI launches inherit a minimal PATH; pick up the user's login-shell
  // environment once before any CLI discovery or provider probing runs.
  if (!e2e) inheritLoginShellEnv()
  const version = appVersion()
  let mainWindow: BrowserWindow | null = null
  let overlayWindow: BrowserWindow | null = null
  let syncOverlayInset: (() => void) | null = null
  let panelWindow: BrowserWindow | null = null
  let tray: Tray | null = null
  let controller: AppController
  let quitting = false
  let escapeRegistered = false
  let releaseApprovalShortcut: (() => void) | undefined
  let lastEscapeAt = 0
  let controllerRef: AppController | undefined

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

  const operations = process.platform === 'win32' && !e2e ? new WindowsOperations({
    shortcuts: globalShortcut,
    capture: () => driver.captureTarget?.() ?? null,
    visible: () => !!overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible() &&
      !overlayWindow.webContents.isDestroyed() && !overlayWindow.webContents.isCrashed(),
    show(progress) {
      if (!overlayWindow || overlayWindow.isDestroyed() || overlayWindow.webContents.isDestroyed()) return
      if (progress?.stage === 'target' && progress.point) {
        progress = { ...progress, marker: operationMarker(progress.point, screen.getPrimaryDisplay()) }
      }
      const event: BridgeEvent = { type: 'operation.progress', progress }
      overlayWindow.webContents.send('freedive:event', event)
    },
    stop: reason => { void controller.invoke('session.stop', [{ reason }]) }
  }) : undefined

  const broadcast = (event: BridgeEvent): void => {
    if (quitting) return
    for (const win of [mainWindow, overlayWindow, panelWindow]) {
      if (win && !win.isDestroyed()) win.webContents.send('freedive:event', event)
    }
    if (event.type === 'session.state') {
      const active = ACTIVE_STATES.has(event.state)
      operations?.setActive(active)
      updateSessionShortcuts(active)
    }
    if (event.type === 'approval.resolved' || event.type === 'approval.request') {
      releaseApprovalShortcut?.()
      releaseApprovalShortcut = undefined
      if (!e2e && event.type === 'approval.request') {
        releaseApprovalShortcut = bindApprovalShortcut(globalShortcut, process.platform, event.request, requestId => {
          if (BrowserWindow.getFocusedWindow()) return
          void controllerRef?.invoke('approval.respond', [{ requestId, allow: true, scope: 'once' }])
        })
      }
    }
  }

  const updateSessionShortcuts = (active: boolean): void => {
    if (e2e) return
    if (process.platform === 'darwin') {
      if (active && !escapeRegistered) {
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
      } else if (!active && escapeRegistered) {
        globalShortcut.unregister('Escape')
        escapeRegistered = false
      }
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

  controller = new AppController({
    version,
    store,
    driver,
    beforeStep: operations?.beforeStep.bind(operations),
    skipProviderDiscovery: e2e,
    frames,
    capture: capture
      ? {
          configure: (options) => capture.configure(options),
          start: () => capture.start(),
          stop: () => capture.stop(),
          invalidate: () => capture.invalidate()
        }
      : undefined,
    stt: e2e
      ? new LocalStt({ transcriber: async () => '' })
      : new LocalStt({
          model: store.settings.sttModel,
          language: store.settings.sttLanguage ?? 'auto',
          osLocale: () => app.getLocale()
        }),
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
      const result = await dialog.showOpenDialog(owner as BrowserWindow, {
        title: providerId ? `Choose ${providerId} CLI` : 'Choose CLI executable',
        properties: ['openFile']
      })
      return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0] ?? null
    },
    setTheme: (theme) => {
      applyThemeBackground(theme)
      nativeTheme.themeSource = theme === 'system' ? 'system' : theme
    },
    onSettingsChanged: () => refreshTrayMenu(),
    registerHotkey: (hotkey) => registerHotkeyNow(hotkey),
    setOverlayInteractive: (interactive) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setIgnoreMouseEvents(!interactive, { forward: true })
        if (!operations) overlayWindow.setFocusable(interactive)
        // TASK-18: never leave keyboard focus on the overlay when the
        // pointer has left the HUD hit areas.
        if (!interactive && overlayWindow.isFocused()) overlayWindow.blur()
      }
    },
    setOverlayVisible: (visible) => {
      if (!overlayWindow || overlayWindow.isDestroyed()) return
      if (visible) {
        if (!overlayWindow.isVisible()) overlayWindow.showInactive()
        overlayWindow.setIgnoreMouseEvents(true, { forward: true })
        if (!operations) overlayWindow.setFocusable(false)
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

  const createPanelWindow = (): BrowserWindow | null => {
    if (e2e) return null
    const display = screen.getPrimaryDisplay()
    const workArea = display.workArea
    const width = 440
    const height = 240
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
      movable: false,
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
      // An invisible overlay or tray must not keep a Windows input session alive.
      if (operations && !quitting) app.quit()
    })
    win.on('focus', () => pushPermissionsChanged())
    win.on('show', () => pushPermissionsChanged())
    loadRenderer(win)
    return win
  }

  const createOverlayWindow = (): BrowserWindow | null => {
    // TASK-18 E2E: only the dedicated overlay regression run opts in.
    if (e2e && process.env['FREEDIVE_E2E_OVERLAY'] !== '1') return null
    const display = screen.getPrimaryDisplay()
    const win = new BrowserWindow({
      ...(operations ? display.workArea : display.bounds),
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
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
      const d = screen.getPrimaryDisplay()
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
    win.webContents.on('did-finish-load', injectWorkAreaInset)
    win.on('show', syncAndReschedule)
    win.on('move', injectWorkAreaInset)
    win.on('resize', injectWorkAreaInset)
    const syncDisplay = (): void => {
      if (operations && !win.isDestroyed()) {
        operations.cancel('display changed')
        win.setBounds(screen.getPrimaryDisplay().workArea)
      }
      injectWorkAreaInset()
    }
    screen.on('display-metrics-changed', syncDisplay)
    screen.on('display-added', syncDisplay)
    screen.on('display-removed', syncDisplay)
    win.on('closed', () => {
      syncOverlayInset = null
      screen.removeListener('display-metrics-changed', syncDisplay)
      screen.removeListener('display-added', syncDisplay)
      screen.removeListener('display-removed', syncDisplay)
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

  let voiceShortcut: string | undefined
  const registerShortcuts = (): void => {
    const hotkey = store.settings.hotkey
    try {
      registerHotkeyNow(hotkey)
    } catch {
      // invalid accelerator in settings; user can still use the in-app controls
    }
  }

  /** Re-register the push-to-talk hotkey immediately; throws on failure so the controller can roll back. */
  const registerHotkeyNow = (hotkey: string): void => {
    if (e2e || voiceShortcut === hotkey) return
    if (operations && /^(?:Esc|Escape|F8)$/i.test(hotkey.trim())) {
      throw new Error('Reserved for operation controls')
    }
    const ok = globalShortcut.register(hotkey, toggleListening)
    if (!ok) throw new Error(`Hotkey already in use or invalid: ${hotkey}`)
    if (voiceShortcut) globalShortcut.unregister(voiceShortcut)
    voiceShortcut = hotkey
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

  ipcMain.handle('freedive:overlay.operationReady', (event, id: number, rect) => {
    const win = overlayWindow
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !operations) return false
    const { x, y, width, height } = win.getContentBounds()
    const primary = screen.getPrimaryDisplay().workArea
    if (win.webContents.getZoomFactor() !== 1 || x !== primary.x || y !== primary.y || width !== primary.width || height !== primary.height ||
        !rect || ![rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite) ||
        rect.left < 0 || rect.right > width || rect.left >= rect.right ||
        rect.top < 0 || rect.bottom > height || rect.top >= rect.bottom) return false
    // A stationary pointer over a newly painted Cancel button generates no mousemove.
    const cursor = screen.getCursorScreenPoint()
    const over = cursor.x - x >= rect.left && cursor.x - x <= rect.right &&
      cursor.y - y >= rect.top && cursor.y - y <= rect.bottom
    if (!operations.ready(id, () => win.setIgnoreMouseEvents(!over, { forward: true }))) return false
    return over
  })
  for (const name of COMMAND_NAMES) {
    ipcMain.handle(`freedive:${name}`, async (_event, ...args: unknown[]) => {
      return controller.invoke(name, args)
    })
  }

  mainWindow = createMainWindow()
  app.on('second-instance', (_event, _argv, _cwd, data) => {
    if (!data || typeof data !== 'object' || !('freediveProposal' in data)) {
      app.focus({ steal: true })
      return
    }
    const plan = parseProposal(data.freediveProposal)
    if (!plan) return
    if (!mainWindow || mainWindow.isDestroyed() || !store.settings.localCommands) return
    const event: BridgeEvent = { type: 'mcp.proposal', command: plan.command, at: Date.now() }
    mainWindow.webContents.send('freedive:event', event)
    mainWindow.showInactive()
  })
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
    quitting = true
    if (operations && controllerRef && ACTIVE_STATES.has(controllerRef.orchestrator.currentPhase)) {
      void controllerRef.invoke('session.stop', [{ reason: 'quit' }])
    }
    operations?.setActive(false)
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
