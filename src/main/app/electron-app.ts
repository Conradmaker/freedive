import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  safeStorage,
  Tray
} from 'electron'
import { existsSync, mkdtempSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  BridgeCommandName,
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
import { SettingsStore, type SecretStore } from '../settings/store'
import { AppController } from './controller'
import { runDoctor } from './doctor'
import { appVersion, getPermissions, getPlatformInfo, requestPermission } from './platform-info'

const COMMAND_NAMES: BridgeCommandName[] = [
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
  'window.showMain',
  'doctor.run'
]

const TINY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q=='

function electronSecretStore(): SecretStore {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable()
      } catch {
        return false
      }
    },
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (data) => safeStorage.decryptString(data)
  }
}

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
  const version = appVersion()
  let mainWindow: BrowserWindow | null = null
  let overlayWindow: BrowserWindow | null = null
  let tray: Tray | null = null
  let controller: AppController
  let escapeRegistered = false
  let lastEscapeAt = 0
  let overlayInteractive = false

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

  const broadcast = (event: BridgeEvent): void => {
    for (const win of [mainWindow, overlayWindow]) {
      if (win && !win.isDestroyed()) win.webContents.send('freedive:event', event)
    }
    if (event.type === 'session.state') {
      const active = ACTIVE_STATES.has(event.state)
      updateEscapeShortcut(active)
    }
  }

  const updateEscapeShortcut = (active: boolean): void => {
    if (e2e || process.platform !== 'darwin') return
    if (active && !escapeRegistered) {
      try {
        escapeRegistered = globalShortcut.register('Escape', () => {
          const now = Date.now()
          if (now - lastEscapeAt < 900) {
            lastEscapeAt = 0
            void controller.invoke('session.stop', [{ reason: 'escape' }])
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

  let controllerRef: AppController | undefined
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
      skipCaptureProbe: e2e
    })
  }

  controller = new AppController({
    version,
    store,
    driver,
    frames,
    capture: capture
      ? {
          configure: (options) => capture.configure(options),
          start: () => capture.start(),
          stop: () => capture.stop(),
          invalidate: () => capture.invalidate()
        }
      : undefined,
    stt: e2e ? new LocalStt({ transcriber: async () => '' }) : new LocalStt({ model: store.settings.sttModel }),
    tts: tts ?? undefined,
    speakHook: e2e ? async () => undefined : undefined,
    broadcast,
    platformInfo,
    permissions,
    requestPermission: (kind) => requestPermission(kind),
    doctor: doctorReport,
    setOverlayInteractive: (interactive) => {
      overlayInteractive = interactive
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setIgnoreMouseEvents(!interactive, { forward: true })
        overlayWindow.setFocusable(interactive)
      }
    },
    showMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show()
        mainWindow.focus()
      }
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
      backgroundColor: '#111112',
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
    loadRenderer(win)
    return win
  }

  const createOverlayWindow = (): BrowserWindow | null => {
    if (e2e) return null
    const display = screen.getPrimaryDisplay()
    const win = new BrowserWindow({
      ...display.bounds,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      fullscreenable: false,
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
    win.once('ready-to-show', () => {
      win.showInactive()
      if (overlayInteractive) {
        win.setIgnoreMouseEvents(false)
        win.setFocusable(true)
      }
    })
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

  const createTray = (): void => {
    const candidates = [
      join(process.resourcesPath, 'trayTemplate.png'),
      join(app.getAppPath(), 'resources', 'trayTemplate.png')
    ]
    const iconPath = candidates.find((candidate) => existsSync(candidate))
    if (!iconPath) return
    const icon = nativeImage.createFromPath(iconPath)
    if (process.platform === 'darwin') icon.setTemplateImage(true)
    tray = new Tray(icon)
    tray.setToolTip('Freedive')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Freedive', click: () => controller.invoke('window.showMain', []) },
        { label: 'Toggle listening', click: toggleListening },
        { type: 'separator' },
        { label: 'Stop session', click: () => void controller.invoke('session.stop', [{ reason: 'tray' }]) },
        { type: 'separator' },
        { label: 'Quit Freedive', role: 'quit' }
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
