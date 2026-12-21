import type { InputDriver } from '../core/orchestrator'
import type { AppResolution } from './apps'

export interface FocusedFieldInfo {
  role: string
  label?: string
  editable: boolean
  secure: boolean
}

export interface UiElementHint {
  role: string
  label: string
  /** Normalized display coordinates in [0, 1000]. */
  x: number
  y: number
  /** Optional normalized element width/height in [0, 1000] for exact hit-testing. */
  width?: number
  height?: number
  /** Ephemeral native AX handle from `freedive-ax` for direct AXPress/AXFocus. */
  axHandle?: string
  /** True when the AX element explicitly advertises AXPress. */
  pressable?: boolean
  /** On/off state of a checkbox, switch or radio button, when the platform reports it. */
  on?: boolean
  /** Greyed out: it does nothing when clicked. */
  disabled?: boolean
  /** A setting's current value: a pop-up's chosen item, a slider's position. */
  value?: string
}

export interface PlatformDriver extends InputDriver {
  /** Human-readable driver name shown in doctor/platform info. */
  readonly label: string
  /** False when native APIs could not be loaded (guarded fallback to dry-run). */
  readonly available: boolean
  /** Optional detail when unavailable. */
  readonly unavailableReason?: string
  /** Current pointer position in display DIP if the platform can read it. */
  pointerPosition?(): { x: number; y: number } | null
  /** Keys/buttons currently held down (names only, never characters). */
  pressedInputs?(): string[]
  /** True when the focused element is a secure password field. */
  isSecureFieldFocused?(): boolean
  /** Metadata about the currently focused UI element (for fast-path typing into SearchField/TextField). */
  focusedField?(): FocusedFieldInfo | null
  /** Name and title of the frontmost application. */
  activeApp?(): { name: string; title?: string } | null
  /** Fresh live active-app check (<5ms via native AX helper) for security-sensitive boundaries. */
  refreshActiveApp?(): Promise<{ name: string; title?: string } | null>
  /** Bounds (global DIP) of the last front window that is not Freedive's own. */
  frontWindowBounds?(): { x: number; y: number; width: number; height: number } | null
  /** The last app in front other than Freedive (macOS). */
  appBehindFreedive?(): string | null
  /** Background mode (macOS): lock the window in front now, or let it go. */
  lockTarget?(on: boolean): Promise<void>
  /** The locked background window, if any. */
  backgroundTarget?(): { windowId: number; bounds: { x: number; y: number; width: number; height: number } } | null
  /** Compact list of visible interactive AX elements on the frontmost window. */
  visibleElements?(displayBounds?: { x: number; y: number; width: number; height: number }): UiElementHint[] | null
  /** Live async AX refresh (parallelizable with screen capture so AX matches Step N). */
  refreshElements?(displayBounds?: { x: number; y: number; width: number; height: number }): Promise<UiElementHint[] | null>
  /** Drops cached AX elements immediately after a mutating action. */
  invalidateElements?(): void
  /** Directly invoke native AXPress on a live element handle (no cursor hijack). */
  pressElement?(handle: string): Promise<boolean>
  /** Directly focus an AX element handle before typing. */
  focusElement?(handle: string): Promise<boolean>
  /** Fast native application activation (~10ms via NSRunningApplication). */
  activateApp?(appName: string): Promise<boolean>
  /** Release any resident native helper processes. */
  dispose?(): void
  /** Resolve an open-app query against installed apps (fail-open if empty). */
  resolveApp?(query: string): Promise<AppResolution> | AppResolution
}

export interface InputMonitorLike {
  start(): void
  stop(): void
  readonly running: boolean
}
