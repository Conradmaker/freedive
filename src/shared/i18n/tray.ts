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
  toggleListening: string
  stopSession: string
  quit: string
}

export const TRAY_STRINGS: Record<SupportedLocale, TrayStrings> = {
  en: {
    tooltip: 'Freedive',
    openApp: 'Open Freedive',
    toggleListening: 'Toggle listening',
    stopSession: 'Stop session',
    quit: 'Quit Freedive'
  },
  ko: {
    tooltip: 'Freedive',
    openApp: 'Freedive 열기',
    toggleListening: '듣기 켜기/끄기',
    stopSession: '세션 중지',
    quit: 'Freedive 종료'
  },
  zh: {
    tooltip: 'Freedive',
    openApp: '打开 Freedive',
    toggleListening: '切换收听',
    stopSession: '停止会话',
    quit: '退出 Freedive'
  },
  ja: {
    tooltip: 'Freedive',
    openApp: 'Freedive を開く',
    toggleListening: 'リスニングを切り替え',
    stopSession: 'セッションを停止',
    quit: 'Freedive を終了'
  },
  hi: {
    tooltip: 'Freedive',
    openApp: 'Freedive खोलें',
    toggleListening: 'सुनना चालू/बंद करें',
    stopSession: 'सेशन रोकें',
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

export function trayStrings(locale: SupportedLocale): TrayStrings {
  return TRAY_STRINGS[locale]
}
