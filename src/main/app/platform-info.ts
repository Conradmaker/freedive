import { app, screen, systemPreferences } from 'electron'
import type {
  DisplaySnapshot,
  PermissionKind,
  PermissionState,
  PermissionStatus,
  PlatformInfo
} from '@shared/bridge'
import { currentPlatform, type SupportedPlatform } from '../platform/factory'
import type { PlatformDriver } from '../platform/types'

function mapMediaStatus(status: string): PermissionState {
  if (status === 'granted') return 'granted'
  if (status === 'denied' || status === 'restricted') return 'denied'
  if (status === 'not-determined') return 'not-determined'
  return 'unavailable'
}

function mediaStatus(kind: 'screen' | 'microphone'): PermissionState {
  try {
    return mapMediaStatus(systemPreferences.getMediaAccessStatus(kind))
  } catch {
    return 'unavailable'
  }
}

function accessibilityStatus(): PermissionState {
  try {
    return systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied'
  } catch {
    return 'unavailable'
  }
}

export function getPermissions(platform: SupportedPlatform = currentPlatform()): PermissionStatus[] {
  if (platform === 'macos') {
    const screenStatus = mediaStatus('screen')
    const micStatus = mediaStatus('microphone')
    const axStatus = accessibilityStatus()
    return [
      {
        kind: 'screen',
        status: screenStatus,
        canRequest: screenStatus !== 'granted',
        detail: 'Used to observe the screen and send changed frames to the selected provider.',
        settingsHint: 'System Settings → Privacy & Security → Screen Recording'
      },
      {
        kind: 'accessibility',
        status: axStatus,
        canRequest: axStatus !== 'granted',
        detail: 'Required to inject clicks and keystrokes in Drive mode.',
        settingsHint: 'System Settings → Privacy & Security → Accessibility'
      },
      {
        kind: 'microphone',
        status: micStatus,
        canRequest: micStatus === 'not-determined',
        detail: 'Used for push-to-talk voice input and local transcription.',
        settingsHint: 'System Settings → Privacy & Security → Microphone'
      }
    ]
  }
  if (platform === 'windows') {
    const micStatus = mediaStatus('microphone')
    return [
      {
        kind: 'screen',
        status: 'granted',
        canRequest: false,
        detail: 'desktopCapturer captures the primary display without a prompt on Windows.'
      },
      {
        kind: 'accessibility',
        status: 'granted',
        canRequest: false,
        detail: 'SendInput works without a separate accessibility grant on Windows.'
      },
      {
        kind: 'microphone',
        status: micStatus === 'unavailable' ? 'granted' : micStatus,
        canRequest: micStatus === 'not-determined',
        detail: 'Used for push-to-talk voice input and local transcription.'
      }
    ]
  }
  return [
    {
      kind: 'screen',
      status: 'granted',
      canRequest: false,
      detail: 'desktopCapturer captures the primary display on X11.'
    },
    {
      kind: 'accessibility',
      status: 'granted',
      canRequest: false,
      detail: 'Input relies on xdotool/ydotool on X11; no accessibility grant is required.'
    },
    {
      kind: 'microphone',
      status: 'granted',
      canRequest: false,
      detail: 'Used for push-to-talk voice input and local transcription.'
    }
  ]
}

export async function requestPermission(
  kind: PermissionKind,
  platform: SupportedPlatform = currentPlatform()
): Promise<PermissionStatus> {
  if (platform === 'macos') {
    if (kind === 'microphone') {
      try {
        await systemPreferences.askForMediaAccess('microphone')
      } catch {
        // fall through to status refresh
      }
    }
    if (kind === 'accessibility') {
      try {
        systemPreferences.isTrustedAccessibilityClient(true)
      } catch {
        // fall through
      }
    }
    if (kind === 'screen') {
      // Screen recording cannot be prompted programmatically; open the pane for the user.
      try {
        await import('electron').then(({ shell }) =>
          shell.openExternal(
            'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
          )
        )
      } catch {
        // ignore
      }
    }
  }
  return (
    getPermissions(platform).find((permission) => permission.kind === kind) ?? {
      kind,
      status: 'unavailable',
      canRequest: false
    }
  )
}

const MACOS_SETTINGS_URLS: Record<PermissionKind, string> = {
  screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'
}

/**
 * Open the OS privacy pane for a permission kind. macOS opens the exact
 * System Settings pane; Windows/Linux open the closest settings surface
 * (or a no-op — the renderer still shows the recheck path). Returns the
 * refreshed status so callers can update the readiness UI immediately.
 */
export async function openPermissionSettings(
  kind: PermissionKind,
  platform: SupportedPlatform = currentPlatform()
): Promise<PermissionStatus> {
  if (platform === 'macos') {
    try {
      const { shell } = await import('electron')
      await shell.openExternal(MACOS_SETTINGS_URLS[kind])
    } catch {
      // fall through to status refresh
    }
  } else if (platform === 'windows' && kind === 'microphone') {
    try {
      const { shell } = await import('electron')
      await shell.openExternal('ms-settings:privacy-microphone')
    } catch {
      // ignore
    }
  }
  return (
    getPermissions(platform).find((permission) => permission.kind === kind) ?? {
      kind,
      status: 'unavailable',
      canRequest: false
    }
  )
}

/**
 * The language the Mac is set to. Not `app.getLocale()`: that is the language the app's own files were found in, and a
 * build without them (12-23) said English on a Korean Mac, so Korean speech was read as English.
 */
export function systemLanguage(): string {
  return app.getPreferredSystemLanguages()[0] || app.getLocale()
}

export function getPlatformInfo(driver: PlatformDriver): PlatformInfo {
  const platform = currentPlatform()
  let displays: DisplaySnapshot[] = []
  let activeDisplayId: number | undefined
  try {
    const primaryId = screen.getPrimaryDisplay().id
    activeDisplayId = primaryId
    displays = screen.getAllDisplays().map((display) => ({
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
      primary: display.id === primaryId
    }))
  } catch {
    displays = [
      {
        id: 0,
        bounds: { x: 0, y: 0, width: 1280, height: 800 },
        workArea: { x: 0, y: 0, width: 1280, height: 800 },
        scaleFactor: 1,
        primary: true
      }
    ]
  }
  return {
    os: platform,
    arch: process.arch,
    release: typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : '',
    inputDriver: driver.id,
    captureDriver: 'desktopCapturer',
    displays,
    activeDisplayId,
    capabilities: {
      voice: true,
      localStt: true,
      tts: true,
      accessibility: platform !== 'linux' || driver.available,
      passwordFieldDetection: typeof driver.isSecureFieldFocused === 'function'
    }
  }
}

export function appVersion(): string {
  try {
    return app.getVersion()
  } catch {
    return '0.3.0'
  }
}
