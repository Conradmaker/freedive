import {
  isSupportedLocale,
  matchSupportedLocale,
  type LocalePreference,
  type SupportedLocale
} from '../locale'

/**
 * Tray strings in the five shipped locales (promise R3). The tray is a
 * main-process surface, so it cannot use the renderer i18n runtime; these
 * strings live in shared code and the Electron app resolves the effective
 * locale from settings (saved > OS via app.getLocale() > en).
 */

export interface TrayStrings {
  tooltip: string
  openApp: string
  startListening: string
  stopSession: string
  quit: string
}

export const TRAY_STRINGS: Record<SupportedLocale, TrayStrings> = {
  en: {
    tooltip: 'Freedive',
    openApp: 'Open Freedive',
    startListening: 'Start listening',
    stopSession: 'Stop',
    quit: 'Quit Freedive'
  },
  ko: {
    tooltip: 'Freedive',
    openApp: 'Freedive 열기',
    startListening: '듣기 시작',
    stopSession: '중지',
    quit: 'Freedive 종료'
  },
  zh: {
    tooltip: 'Freedive',
    openApp: '打开 Freedive',
    startListening: '开始收听',
    stopSession: '停止',
    quit: '退出 Freedive'
  },
  ja: {
    tooltip: 'Freedive',
    openApp: 'Freedive を開く',
    startListening: '聞き取りを開始',
    stopSession: '停止',
    quit: 'Freedive を終了'
  },
  hi: {
    tooltip: 'Freedive',
    openApp: 'Freedive खोलें',
    startListening: 'सुनना शुरू करें',
    stopSession: 'रोकें',
    quit: 'Freedive बंद करें'
  }
}

/**
 * Resolve the tray locale: a concrete saved preference wins; otherwise the
 * OS locale (app.getLocale()) is narrowed to a shipped locale; else en.
 */
export function resolveTrayLocale(input: {
  saved?: LocalePreference | string | null
  osLocale?: string | null
}): SupportedLocale {
  if (isSupportedLocale(input.saved)) return input.saved
  return matchSupportedLocale(input.osLocale) ?? 'en'
}

export type TrayItem = 'stop' | 'open' | 'listen' | 'quit' | '-'

/** Only what works right now: while Freedive is busy, Stop comes first and nothing starts (Opensky HOME-1). */
export function trayMenuItems(busy: boolean): TrayItem[] {
  return busy ? ['stop', '-', 'open', '-', 'quit'] : ['open', 'listen', '-', 'quit']
}

export function trayStrings(locale: SupportedLocale): TrayStrings {
  return TRAY_STRINGS[locale]
}
