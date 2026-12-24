// "3월 14일" in a calendar that shows December: the brain pressed "다음 달" once a reply and stopped after the third (Step 5,
// 2026-12-25). Which month shows and which is asked for both stand in the names, so the months between are paged through here.

interface Day {
  month: number
  day: number
  year?: number
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_WORD = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'

/** The day a control or a request names, with its month: "2027년 3월 14일 일요일", "Sunday, March 14, 2027", "2027-03-14". */
export function dayIn(name: string): Day | undefined {
  const text = name.trim().toLowerCase()
  const made = (month: number, day: number, year?: string): Day | undefined =>
    month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { month, day, ...(year ? { year: Number(year) } : {}) } : undefined
  const asian = /(?:(\d{4})\s*[년年]\s*)?(\d{1,2})\s*[월月]\s*(\d{1,2})\s*[일日号]/.exec(text)
  if (asian) return made(Number(asian[2]), Number(asian[3]), asian[1])
  const iso = /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text)
  if (iso) return made(Number(iso[2]), Number(iso[3]), iso[1])
  const first = new RegExp(`\\b(${MONTH_WORD})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4}))?`).exec(text)
  if (first) return made(MONTHS.indexOf(first[1]!.slice(0, 3)) + 1, Number(first[2]), first[3])
  const last = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_WORD})(?:,?\\s+(\\d{4}))?`).exec(text)
  return last ? made(MONTHS.indexOf(last[2]!.slice(0, 3)) + 1, Number(last[1]), last[3]) : undefined
}

const NEXT_MONTH = /^(?:다음\s*(?:달|월)(?:로|\s*보기)?|(?:go to |move forward to (?:switch to )?the )?next month|翌月|次の月|来月|下个月|下一?月|अगला महीना)$/i
const LAST_MONTH = /^(?:(?:이전|지난)\s*(?:달|월)(?:로|\s*보기)?|(?:go to |move backward to (?:switch to )?the )?(?:previous|prev|last) month|前月|前の月|先月|上个月|上一?月|पिछला महीना)$/i

/** "다음 달" pressed three times is no count that has to be checked: which month it is stands in the days themselves. */
export const turnsMonth = (name: string): boolean => NEXT_MONTH.test(name.trim()) || LAST_MONTH.test(name.trim())

/** A month's worth of days, each named with its month, makes a calendar that can be read. */
const ENOUGH = 20
const MOST = 14

export interface Turns {
  /** The button that pages, by its name. */
  button: string
  times: number
}

/** The control for that day among those in view, when this month shows it. */
export function dayShown(wanted: string, names: readonly string[]): string | undefined {
  const day = dayIn(wanted)
  if (!day) return undefined
  const same = [...new Set(names)].filter((name) => {
    const one = dayIn(name)
    return one !== undefined && one.month === day.month && one.day === day.day && (one.year === undefined || day.year === undefined || one.year === day.year)
  })
  return same.length === 1 ? same[0] : undefined
}

/** How to get from the month in view to the one that day is in, or nothing where that cannot be told. */
export function monthsAway(wanted: string, names: readonly string[]): Turns | undefined {
  const day = dayIn(wanted)
  if (!day) return undefined
  const shown = names.flatMap((name) => dayIn(name) ?? [])
  if (shown.length < ENOUGH) return undefined
  const often = new Map<number, number>()
  for (const { month } of shown) often.set(month, (often.get(month) ?? 0) + 1)
  // Two months side by side: the later one is where "next" goes on from, and both are looked through for the day first.
  const [month] = [...often].sort((a, b) => b[1] - a[1])[0]!
  const year = shown.find((one) => one.month === month)?.year
  const away = day.year !== undefined && year !== undefined ? (day.year - year) * 12 + day.month - month : (day.month - month + 12) % 12
  if (away === 0 || Math.abs(away) > MOST) return undefined
  const buttons = [...new Set(names.filter((name) => (away > 0 ? NEXT_MONTH : LAST_MONTH).test(name.trim())))]
  return buttons.length === 1 ? { button: buttons[0]!, times: Math.abs(away) } : undefined
}

const HOURS =
  /(\d{1,2})(?::(\d{2}))?\s*(시(?!간)|時(?!間)|点|[ap]\.?m\.?)?\s*(?:부터|에서|[~〜～–—-]|から|到|至|\bto\b|\buntil\b|\btill\b)\s*(?:오전|오후|午前|午後|上午|下午)?\s*(\d{1,2})(?::(\d{2}))?\s*(시(?!간)|時(?!間)|点|[ap]\.?m\b\.?)?/giu

/** "오후 2시부터 4시까지", "12~15시", "from 2 to 4 pm": the hours, as they are on a clock. */
function hoursIn(text: string): Array<{ from: number; to: number; words: string }> {
  return [...text.matchAll(HOURS)].flatMap(([words, from, fromMinutes, mark, to, toMinutes, after]) =>
    (mark ?? after ?? fromMinutes ?? toMinutes) === undefined || Number(from) > 24 || Number(to) > 24 ? [] : [{ from: (Number(from) % 12) * 60 + Number(fromMinutes ?? 0), to: (Number(to) % 12) * 60 + Number(toMinutes ?? 0), words: words.trim() }]
  )
}

/**
 * Asked for two to four, booked 14 to 15 and wrote just that in its done, which went through as finished (step-5, 12-25: three of
 * seven). Only the first hours it names: "12~15시로 예약했습니다. 요청하신 14~16시가 포함됩니다."
 */
export function otherHours(request: string, says: string): { asked: string; says: string } | undefined {
  const asked = hoursIn(request)
  const [told] = hoursIn(says)
  return asked.length === 1 && told && (told.from !== asked[0]!.from || told.to !== asked[0]!.to) ? { asked: asked[0]!.words, says: told.words } : undefined
}

const SLOT = /(?<!\d)([01]?\d|2[0-4])(?::([0-5]\d)|\s*(?:시|時|点))/g
/**
 * "16시" for two to four, with 14 and 15 picked already: each is the hour that begins then, and that one is too many (step-5, 12-25: booked
 * till five, and booked again to put it right). With only the first of them picked, it may be the end of a range, which is no fault.
 */
export function hourTooMany(request: string, label: string, picked: readonly string[]): string | undefined {
  const [asked, ...more] = hoursIn(request)
  if (!asked || more.length > 0) return undefined
  const slot = (name: string): { rest: string; at: number } | undefined => {
    const [one, ...others] = [...name.matchAll(SLOT)]
    return one && others.length === 0 ? { rest: name.replace(one[0], ''), at: (Number(one[1]) % 12) * 60 + Number(one[2] ?? 0) } : undefined
  }
  const own = slot(label)
  if (!own || own.at !== asked.to) return undefined
  const times = [...new Set(picked.flatMap((name) => { const one = slot(name); return one && one.rest === own.rest ? [one.at] : [] }))].sort((a, b) => a - b)
  const step = times.length >= 2 ? times[1]! - times[0]! : 0
  const whole = step > 0 && times[0] === asked.from && times.every((at, index) => at === asked.from + index * step) && times.at(-1)! + step === asked.to
  return whole ? asked.words : undefined
}

export const CALENDAR_NOTE = 'For a day in a calendar: click the field that opens it, if it is not open, and in the same reply the day by its month and day, {"type":"click","label":"3월 14일"} or {"type":"click","label":"March 14"}, then what comes after it. The months between are paged through by themselves: never press the next-month button.'
/** Days named by their number alone: which month they are of cannot be read here. */
export const plainDays = (names: readonly string[]): boolean => names.filter((name) => /^\d{1,2}$/.test(name.trim())).length >= ENOUGH
/** Told only where the days have their month in their name and a button turns the month. */
export const canPage = (names: readonly string[]): boolean => names.some((name) => NEXT_MONTH.test(name.trim())) && names.filter((name) => dayIn(name) !== undefined).length >= ENOUGH
