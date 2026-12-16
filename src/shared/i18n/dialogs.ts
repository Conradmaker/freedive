import {
  isSupportedLocale,
  matchSupportedLocale,
  type LocalePreference,
  type SupportedLocale
} from '../locale'

/**
 * Native main-process dialog strings in the five shipped locales (promise
 * R3/R13). Like the tray, Electron dialogs run outside the renderer i18n
 * runtime, so they resolve settings locale > OS locale > en here.
 */

export interface DialogStrings {
  sttConsentTitle: string
  sttConsentMessage: string
  sttConsentCancel: string
  sttConsentDownload: string
  sttConsentDetail: string
  sttConsentRecoverDetail: string
  chooseProviderCliTitle: string
  chooseCliTitle: string
}

export const DIALOG_STRINGS: Record<SupportedLocale, DialogStrings> = {
  en: {
    sttConsentTitle: 'Download speech model',
    sttConsentMessage: 'Download the {model} speech model?',
    sttConsentCancel: 'Cancel',
    sttConsentDownload: 'Download',
    sttConsentDetail:
      'The model is downloaded over the network and stored locally. Audio stays on this device.',
    sttConsentRecoverDetail:
      'The local model cache at {cacheDir} was corrupt or incomplete and was cleaned.',
    chooseProviderCliTitle: 'Choose {provider} CLI',
    chooseCliTitle: 'Choose CLI executable'
  },
  ko: {
    sttConsentTitle: '음성 모델 다운로드',
    sttConsentMessage: '{model} 음성 모델을 다운로드할까요?',
    sttConsentCancel: '취소',
    sttConsentDownload: '다운로드',
    sttConsentDetail:
      '모델은 네트워크를 통해 다운로드되어 이 기기에 저장됩니다. 오디오는 이 기기에 머무릅니다.',
    sttConsentRecoverDetail:
      '{cacheDir}의 로컬 모델 캐시가 손상되었거나 불완전하여 정리되었습니다.',
    chooseProviderCliTitle: '{provider} CLI 선택',
    chooseCliTitle: 'CLI 실행 파일 선택'
  },
  zh: {
    sttConsentTitle: '下载语音模型',
    sttConsentMessage: '要下载 {model} 语音模型吗？',
    sttConsentCancel: '取消',
    sttConsentDownload: '下载',
    sttConsentDetail: '模型通过网络下载并保存在本机。音频保留在此设备上。',
    sttConsentRecoverDetail: '{cacheDir} 的本地模型缓存已损坏或不完整，已被清理。',
    chooseProviderCliTitle: '选择 {provider} CLI',
    chooseCliTitle: '选择 CLI 可执行文件'
  },
  ja: {
    sttConsentTitle: '音声モデルのダウンロード',
    sttConsentMessage: '音声モデル {model} をダウンロードしますか？',
    sttConsentCancel: 'キャンセル',
    sttConsentDownload: 'ダウンロード',
    sttConsentDetail:
      'モデルはネットワーク経由でダウンロードされ、このデバイスに保存されます。音声はこのデバイスから出ません。',
    sttConsentRecoverDetail:
      '{cacheDir} のローカルモデルキャッシュは破損または不完全だったため、クリーンアップされました。',
    chooseProviderCliTitle: '{provider} CLI を選択',
    chooseCliTitle: 'CLI 実行ファイルを選択'
  },
  hi: {
    sttConsentTitle: 'वाक् मॉडल डाउनलोड करें',
    sttConsentMessage: 'क्या {model} वाक् मॉडल डाउनलोड करना है?',
    sttConsentCancel: 'रद्द करें',
    sttConsentDownload: 'डाउनलोड करें',
    sttConsentDetail:
      'मॉडल नेटवर्क से डाउनलोड होकर इस डिवाइस पर संग्रहीत होता है। ऑडियो इस डिवाइस पर ही रहता है।',
    sttConsentRecoverDetail:
      '{cacheDir} पर स्थानीय मॉडल कैश खराब या अधूरा था और उसे साफ़ कर दिया गया।',
    chooseProviderCliTitle: '{provider} CLI चुनें',
    chooseCliTitle: 'CLI एक्ज़ीक्यूटेबल चुनें'
  }
}

/**
 * Resolve the native-dialog locale: a concrete saved preference wins;
 * otherwise the OS locale (app.getLocale()) is narrowed; else en.
 */
export function resolveDialogLocale(input: {
  saved?: LocalePreference | string | null
  osLocale?: string | null
}): SupportedLocale {
  if (isSupportedLocale(input.saved)) return input.saved
  return matchSupportedLocale(input.osLocale) ?? 'en'
}

export function dialogStrings(locale: SupportedLocale): DialogStrings {
  return DIALOG_STRINGS[locale]
}

/** Interpolate named `{key}` parameters without treating values as replacements. */
export function formatDialogString(
  template: string,
  params: Record<string, string>
): string {
  return template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? params[key]! : match
  )
}
