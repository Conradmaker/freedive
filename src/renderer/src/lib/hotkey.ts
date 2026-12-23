import { isMac } from './format'

/** What a key press means as an Electron accelerator ("Control+Space"), read off the key's place: letters stay the same in Korean input. */
export interface Pressed {
  /** The modifier keys held, as accelerator names. */
  held: string[]
  /** The whole shortcut, once a key that is no modifier is down. */
  hotkey?: string
  /** Why that one cannot be the shortcut: a bare key types text, and some belong to every app. */
  refused?: 'needs-modifier' | 'reserved'
}

type KeyPress = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>

const NAMED: Record<string, string> = {
  Space: 'Space', Enter: 'Return', NumpadEnter: 'Return', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`'
}

function keyName(code: string): string | undefined {
  return /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1] ?? /^(F(?:[1-9]|1\d|2[0-4]))$/.exec(code)?.[1] ?? NAMED[code]
}

/** Copy, paste, quit and the like: held globally, they would stop working in every app. */
const EVERY_APP = /^(?:[ACVXZSQWNTFPRO,]|Tab|Space|Return|Backspace|Left|Right|Up|Down)$/

export function pressedKeys(event: KeyPress): Pressed {
  const mac = isMac()
  const held = [event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && (mac ? 'Command' : 'Super')].filter((one): one is string => Boolean(one))
  const key = keyName(event.code)
  if (!key) return { held }
  const hotkey = [...held, key].join('+')
  const functionKey = /^F\d/.test(key)
  if (!functionKey && !event.ctrlKey && !event.altKey && !event.metaKey) return { held, refused: 'needs-modifier' }
  const main = mac ? 'Command' : 'Control'
  // Ctrl+Space is free outside macOS too, and is what Freedive starts with.
  if (held.every((one) => one === main || one === 'Shift') && held.includes(main) && EVERY_APP.test(key) && !(key === 'Space' && !mac)) return { held, refused: 'reserved' }
  return { held, hotkey }
}
