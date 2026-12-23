import type { Action } from '../../src/shared/actions'
import type { UiElementGrounding } from '../../src/main/core/prompt'

// Settings › General, normalized to [0, 1000] (docs/screenshots/settings-dark-1440.png).
export const SETTINGS_ELEMENTS: UiElementGrounding[] = [
  { id: 1, role: 'button', label: 'Settings', x: 17, y: 54 },
  { id: 2, role: 'row', label: 'General', x: 48, y: 130 },
  { id: 3, role: 'row', label: 'Language', x: 53, y: 165 },
  { id: 4, role: 'row', label: 'Voice & speech', x: 65, y: 199 },
  { id: 5, role: 'row', label: 'Safety', x: 45, y: 286 },
  { id: 6, role: 'row', label: 'Privacy & capture', x: 69, y: 320 },
  { id: 7, role: 'row', label: 'Shortcuts', x: 52, y: 354 },
  { id: 8, role: 'row', label: 'Advanced', x: 53, y: 389 },
  { id: 9, role: 'radio', label: 'Light', x: 678, y: 182 },
  { id: 10, role: 'radio', label: 'Dark', x: 725, y: 182 },
  { id: 11, role: 'radio', label: 'System', x: 777, y: 182 },
  { id: 12, role: 'radio', label: 'Deliberate', x: 698, y: 256 },
  { id: 13, role: 'radio', label: 'Balanced', x: 750, y: 256 },
  { id: 14, role: 'radio', label: 'Fast', x: 791, y: 256 },
  { id: 15, role: 'switch', label: 'Keep focus in Freedive', x: 796, y: 329 },
  { id: 16, role: 'radio', label: 'System setting', x: 638, y: 403 },
  { id: 17, role: 'radio', label: 'Reduce motion', x: 712, y: 403 },
  { id: 18, role: 'radio', label: 'Full motion', x: 777, y: 403 },
  { id: 19, role: 'text field', label: 'Custom instructions', x: 576, y: 532 },
  { id: 20, role: 'button', label: 'New memory', x: 389, y: 837 },
  { id: 21, role: 'button', label: 'Reset memory', x: 772, y: 887 }
]

export const SETTINGS_REQUESTS: Array<{ text: string; element: number }> = [
  { text: 'switch to the light theme', element: 9 },
  { text: 'open the safety settings', element: 5 },
  { text: 'set action pacing to fast', element: 14 },
  { text: 'turn off keep focus in Freedive', element: 15 },
  { text: '고급 설정 열어줘', element: 8 }
]

/** Did the plan hit the expected control first (by number, or by a point within 30/1000 of it)? */
export function hitsElement(actions: readonly Action[], expected: number): boolean {
  const target = SETTINGS_ELEMENTS.find((el) => el.id === expected)!
  const first = actions.find((a) => a.type === 'click' || a.type === 'double-click')
  if (!first) return false
  const click = first as Action & { element?: number; x?: number; y?: number }
  if (typeof click.element === 'number') return click.element === expected
  if (typeof click.x === 'number' && typeof click.y === 'number') {
    return Math.hypot(click.x - target.x, click.y - target.y) <= 30
  }
  return false
}
