// Keys of the keyboard that belong to the computer, not to an app: sound, light, what plays. In a key action they stand
// alone, with how often or how much behind a colon: ["volume-down:2"], ["volume-to:30"].

export const SYSTEM_KEYS = [
  'volume-up',
  'volume-down',
  'volume-to',
  'mute',
  'unmute',
  'brightness-up',
  'brightness-down',
  'play',
  'pause',
  'next-track',
  'previous-track'
] as const
export type SystemKey = (typeof SYSTEM_KEYS)[number]

export const systemKey = (key: SystemKey, amount?: number): string => (amount === undefined ? key : `${key}:${amount}`)

/** The system key these keys are, or null for keys that go to an app. */
export function systemKeyOf(keys: readonly string[]): { key: SystemKey; amount?: number } | null {
  if (keys.length !== 1) return null
  const [name, amount] = keys[0]!.trim().toLowerCase().split(':')
  if (!SYSTEM_KEYS.includes(name as SystemKey)) return null
  return { key: name as SystemKey, ...(amount !== undefined && /^\d{1,3}$/.test(amount) ? { amount: Number(amount) } : {}) }
}

/** What the computer says of its sound. No volume: its speakers have none it can set (a monitor on HDMI or DisplayPort). */
export interface SoundNow {
  /** Another app plays sound now. */
  playing?: boolean
  volume?: number
  muted?: boolean
  /** Freedive paused what played, and nothing has started since. */
  paused?: boolean
}
