// Registers the non-English dictionaries with the i18n runtime. Imported for
// side effects by `main.tsx` (renderer entry for app, panel and studio).
import { setLocaleMessages } from '../index'
import { ko } from './ko'
import { chineseForDevice, zh } from './zh'
import { ja } from './ja'
import { hi } from './hi'

setLocaleMessages('ko', ko)
setLocaleMessages('zh', chineseForDevice(typeof navigator === 'undefined' ? '' : navigator.language))
setLocaleMessages('ja', ja)
setLocaleMessages('hi', hi)

export { ko, zh, ja, hi }
