import { en, type Dict } from './en'
import { hi } from './hi'
import { ja } from './ja'
import { ko } from './ko'
import { zh } from './zh'
import type { Locale } from './config'

const DICTS: Record<Locale, Dict> = { en, ko, ja, zh, hi }

export const getDict = (locale: Locale): Dict => DICTS[locale]
export type { Dict }
