import type { SoundNow } from '@shared/system-keys'
import type { InputDriver } from '../core/orchestrator'
import type { MenuCommand } from '../core/menu-commands'
import type { PageName } from '../core/page-names'
import type { AppResolution } from './apps'

export interface FocusedFieldInfo {
  role: string
  label?: string
  editable: boolean
  secure: boolean
  /** It looks like a field and takes no text: a click on it opens the real one. */
  readOnly?: boolean
}

export interface UiElementHint {
  role: string
  label: string
  /** The whole name (up to 300 characters) when `label` holds only its first 64. */
  whole?: string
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
  /** A row of a list that is chosen now. */
  selected?: boolean
  /** Part of a web page (true) or of the app's own window (false), when known. */
  inPage?: boolean
  /** Greyed out: it does nothing when clicked. */
  disabled?: boolean
  /** A setting's current value: a pop-up's chosen item, a slider's position. */
  value?: string
  /** The dialog or sheet it is in: its number in this list. */
  dialog?: number
}

/** One window at a point on the screen: whose it is and how high it floats (0: an ordinary window). */
export interface WindowAt {
  pid: number
  owner: string
  bundleId: string
  /** What the app is called on disk. */
  file?: string
  layer: number
}

/** 'sent': pressed, but the app had not answered in time (a button that opens a sheet does not until it is open). */
export type Pressed = boolean | 'sent'

/** A link or button scrolled into view: it can be pressed itself while the page still glides. x, y: about where it ends up. */
export interface Revealed {
  handle: string
  role: string
  x: number
  y: number
}

/** Where the links asked about lead, null for what is no link, and the address of the page they stand in. */
export interface PageLinks {
  page?: string
  to: Array<string | null>
}

/** A link of a web page, in view or not: where it leads and what it says. */
export interface PageLink {
  handle: string
  to: string
  label: string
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
  /** Name and title of the frontmost application. `file`: what it is called on disk, where that is another name ("Notes" for 메모). */
  activeApp?(): { name: string; title?: string; file?: string } | null
  /** Fresh live active-app check (<5ms via native AX helper) for security-sensitive boundaries. */
  refreshActiveApp?(): Promise<{ name: string; title?: string; file?: string } | null>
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
  /** The names of the controls in view at this moment, read beside the list: its numbers and what they stand for stay as they are. */
  labelsNow?(displayBounds?: { x: number; y: number; width: number; height: number }): Promise<string[] | null>
  /** Drops cached AX elements immediately after a mutating action. */
  invalidateElements?(): void
  /** Directly invoke native AXPress on a live element handle (no cursor hijack). */
  pressElement?(handle: string): Promise<Pressed>
  /** AXPress only when something else lies over the control (a cookie banner); false when a click reaches it. */
  pressIfCovered?(handle: string): Promise<Pressed>
  /** Remembers where the link under this handle leads, inside the helper; false when it is no link to another place. */
  noteLink?(handle: string): Promise<boolean>
  /** The page in front is now where that link leads. `within`: another place on the same page. */
  followedLink?(handle: string): Promise<{ within: boolean } | null>
  /** The short texts drawn in the front window (never what a field holds); null when it has too many. They stay on this Mac. */
  readTexts?(): Promise<string[] | null>
  /** The text of the web page in front, in view or not; null for an app without a page. */
  readPageText?(): Promise<string | null>
  /**
   * Where these links of the page in front lead, first those by handle, then those by name; null for what is no link, all of them
   * where several have the name. Never shown or sent.
   */
  linkTargets?(handles: readonly string[], labels: readonly string[]): Promise<Array<string | string[] | null> | null>
  /** Where these listed links lead, in their order, and the address of the page they stand in. Never shown, sent or kept. */
  pageLinks?(handles: readonly string[]): Promise<PageLinks | null>
  /** Every link of the page this one stands in, in the page's own order, in view or not. Never shown, sent or kept. */
  allLinks?(handle: string): Promise<PageLink[] | null>
  /** Scrolls one of those into view. */
  bringUp?(handle: string): Promise<boolean>
  /** The first words of the row each of these controls stands in, given with its name: only for names that several have. */
  rowTexts?(handles: readonly string[], labels: readonly string[]): Promise<Array<string[] | null> | null>
  /** Scrolls the one control of this name in the front window into view; false when there is none, or several. `near`: words of its row. */
  revealNamed?(label: string, displayBounds?: { x: number; y: number; width: number; height: number }, near?: string): Promise<boolean | Revealed>
  /** The middle of the one thing of this name in view, a plain text included, in 0-1000 of the display; null when there is none, or several. */
  placeNamed?(label: string, displayBounds?: { x: number; y: number; width: number; height: number }): Promise<{ x: number; y: number } | null>
  /** Where this listed control is now, in 0-1000 of the display; 'gone' when the page has taken it away, null when unknown. */
  placeNow?(handle: string, displayBounds?: { x: number; y: number; width: number; height: number }): Promise<{ x: number; y: number } | 'gone' | null>
  /** A click on this control would get to it: nothing lies over it. */
  reachesElement?(handle: string): Promise<boolean>
  /** What the web page in front has, in view or not, by name; null for an app without a page. */
  readPageNames?(): Promise<PageName[] | null>
  /** Directly focus an AX element handle before typing. */
  focusElement?(handle: string): Promise<boolean>
  /** Sets a slider or stepper to "70" or "70%"; the value it reads afterwards, or undefined when it did not take it. */
  setElement?(handle: string, value: string): Promise<string | undefined>
  /** The menu bar commands of the app in front as last read, without the person's own lists; null when not read yet. */
  menuCommands?(): MenuCommand[] | null
  /** Reads them now (macOS, 40-150 ms, no menu opens). */
  refreshMenu?(): Promise<MenuCommand[] | null>
  /** Runs one command without opening its menu. */
  pressMenu?(path: readonly string[]): Promise<{ ok: boolean; detail?: string }>
  /** Whose windows lie at each point (global DIP), front to back, down to the first ordinary one; null when unknown. */
  windowsAt?(points: ReadonlyArray<{ x: number; y: number }>, ignore?: readonly number[]): Promise<WindowAt[][] | null>
  /** An app of exactly this name is installed. */
  hasApp?(name: string): boolean
  /** The own name of the installed app that is called this in the person's language ("Contacts" for 연락처), or by its own name. */
  appCalled?(name: string): string | undefined
  /** The apps on this computer, by name: only to see which of them a request names. */
  installedApps?(): ReadonlyArray<{ name: string; aliases?: readonly string[] }>
  /** Another app plays sound now (`ignore`: process ids that do not count); null when unknown. */
  playing?(ignore: readonly number[]): Promise<boolean | null>
  /** What plays and how loud (macOS); null when unknown. `ignore` as above. */
  soundNow?(ignore?: readonly number[]): Promise<SoundNow | null>
  /** Fast native application activation (~10ms via NSRunningApplication). */
  activateApp?(appName: string): Promise<boolean>
  /** Release any resident native helper processes. */
  dispose?(): void
  /** Resolve an open-app query against installed apps (fail-open if empty); `askRunning` also says whether it runs (one `ps`). */
  resolveApp?(query: string, askRunning?: boolean): Promise<AppResolution> | AppResolution
}

export interface InputMonitorLike {
  start(): void
  stop(): void
  readonly running: boolean
}
