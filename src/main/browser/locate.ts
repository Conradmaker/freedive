/* eslint-disable @typescript-eslint/no-explicit-any */
// The page's globals, for the function below only: it runs inside the browser window, never in Node.
declare const document: any
declare const window: any
declare const top: any
declare const location: any
declare const innerWidth: number
declare const innerHeight: number
declare const getComputedStyle: (el: any) => any
declare const requestAnimationFrame: (fn: () => void) => number
declare const cancelAnimationFrame: (id: number | undefined) => void
declare const MutationObserver: any
declare const NodeFilter: any
declare const HTMLElement: any
declare const HTMLInputElement: any
declare const HTMLTextAreaElement: any
declare const HTMLSelectElement: any
declare const HTMLAnchorElement: any
declare const HTMLButtonElement: any
declare const InputEvent: any
declare const Event: any

/**
 * Finds the one control a browser command names, in a private world of the page (Opensky `browser/control.js`,
 * MIT, see THIRD_PARTY_NOTICES.md). Only the names needed for the search come in before approval; field contents,
 * page data and the element itself stay in the page. Sent as source text (`LOCATE_SOURCE`): it must use nothing
 * from outside its own body.
 *
 * `ready()` waits up to 1.5 s for exactly one visible, enabled, uncovered match that holds still for two frames;
 * `current()` says it is still that same control in the same state; `commit(text, until)` acts once and confirms
 * the new state where the page reports one; `release()` lets go. Any input, scroll, navigation or change to the
 * control in between ends it ("changed").
 */
export function locate(action: 'click' | 'type' | 'select', name: string, origin: string, scope: string | null, choice: string | null): any {
  const normalize = (s: string): string => s.trim().replace(/\s+/gu, ' ').normalize().toLowerCase()
  const wanted = normalize(name)
  const inside = scope && normalize(scope)
  const optionName = choice && normalize(choice)
  // A search field and its submit button often share a label: unique among controls for this action.
  const buttons = '[type=button], [type=submit], [type=reset], [type=checkbox], [type=radio]'
  const selector = {
    type: `input:not(${buttons}), textarea`,
    select: 'select',
    click: `button, a[href], input:is(${buttons}), [role=button], [role=link], [role=menuitem]`
  }[action]
  const visible = (el: any): boolean =>
    el instanceof HTMLElement && (el as any).checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const unavailable = '[contenteditable],[inert],[aria-hidden=true i]'
  function kind(el: any): string | undefined {
    if (el.closest(unavailable)) return undefined
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      const type = el.type
      if (action === 'click') {
        if (['button', 'submit', 'reset'].includes(type)) return 'button'
        if (['checkbox', 'radio'].includes(type)) return type
        return undefined
      }
      // Passwords, codes, card numbers and anything the page autofills are never typed or chosen here.
      if (
        !['', 'on', 'off'].includes(el.autocomplete) ||
        /pass(word|code)?|pin\b|card|\bcc-|cvv|cvc|secret|token|one.time|\botp\b|verification/i.test(el.name + ' ' + el.id + ' ' + name)
      ) {
        return undefined
      }
      if (action === 'select') return type === 'select-one' && el.size <= 1 ? 'select' : undefined
      if (!['text', 'search', 'textarea'].includes(type) || el.readOnly || getComputedStyle(el).webkitTextSecurity !== 'none') return undefined
      return 'field'
    }
    if (el instanceof HTMLAnchorElement) {
      if (el.origin !== origin || el.hasAttribute('download') || (el.target && el.target !== '_self')) return undefined
      return 'link'
    }
    if (el instanceof HTMLButtonElement || el.getAttribute('role') === 'button') return 'button'
    if (el.getAttribute('role') === 'link') return 'link'
    if (el.getAttribute('role') === 'menuitem') return 'menuitem'
    return undefined
  }

  // A label can wrap an editable control: never read the field, even inside another control's label.
  function labelText(el: any): string {
    if (!el) return ''
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const parts: string[] = []
    let n = 0
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (++n > 256) throw Error()
      if (node.parentElement.closest('textarea,input,select,[contenteditable],script,style,[hidden],[aria-hidden=true i]')) continue
      parts.push(node.data)
    }
    return parts.join(' ')
  }
  function label(el: any, group = false): string {
    const ref = el.getAttribute('aria-labelledby')?.trim()
    if (ref) {
      return ref
        .split(/\s+/)
        .map((id: string) => labelText(document.getElementById(id)))
        .join(' ')
    }
    const aria = el.getAttribute('aria-label')
    if (aria) return aria
    if (group) {
      // Never search a row's text: only its own heading can name it.
      const headers = el.querySelectorAll(':scope > :is(legend, h1, h2, h3, h4, h5, h6, [role=heading], th[scope=row], [role=rowheader])')
      return headers.length === 1 && visible(headers[0]) ? labelText(headers[0]) : ''
    }
    if (el.labels?.length) return Array.from(el.labels, labelText).join(' ')
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.placeholder
    return labelText(el)
  }

  // Nested modal dialogs restrict input to the innermost one; a second unrelated modal makes it unclear.
  function activeRoot(): any {
    let root = document
    for (const el of document.querySelectorAll('dialog:modal, [aria-modal=true i]:is(dialog, [role=dialog], [role=alertdialog])')) {
      if (!visible(el)) continue
      if (!root.contains(el)) return null
      root = el
    }
    return root
  }
  const root = activeRoot()
  if (!root) return null
  function container(): any {
    if (!scope) return root
    const groups = root.querySelectorAll(
      'section, article, form, fieldset, tr, dialog, [role=region], [role=group], [role=row], [role=dialog], [role=alertdialog]'
    )
    if (groups.length > 500) return null
    let match: any
    for (const el of root === document ? groups : [root, ...groups]) {
      if (!visible(el) || el.closest(unavailable)) continue
      if (normalize(label(el, true)) !== inside) continue
      if (match) return null
      match = el
    }
    return match
  }

  function optionFor(el: any): any {
    if (el.options.length > 500) return null
    let match: any
    for (const option of el.options) {
      if (normalize(option.label) !== optionName) continue
      if (match || option.matches(':disabled') || option.closest('[hidden],[aria-disabled=true i],[aria-hidden=true i]')) return null
      // A closed menu's entries have no box: check the style of the entry and its group instead.
      for (let node = option; node && node !== el; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0') return null
      }
      match = option
    }
    return match
  }

  function stateOf(el: any, role: string): unknown {
    if (role === 'select') return el.selectedIndex
    if (role === 'checkbox' || role === 'radio') return el.checked
    if (role === 'button' || role === 'menuitem') {
      const expanded = el.getAttribute('aria-expanded')
      if (expanded === 'true' || expanded === 'false') return expanded === 'true'
    }
    return undefined
  }

  const focus = document.activeElement
  const address = location.href
  let stale = false
  // undefined: nothing yet. null: unsafe or ambiguous, which ends the search even if a match later goes away.
  function find(): any {
    if (
      stale ||
      location.origin !== origin ||
      location.href !== address ||
      document.activeElement !== focus ||
      window !== top ||
      document.visibilityState !== 'visible' ||
      activeRoot() !== root
    ) {
      return null
    }
    const group = container()
    if (!group) return group
    const nodes = group.querySelectorAll(selector)
    if (nodes.length > 2000) return null
    let result: any
    for (const el of nodes) {
      if (!visible(el) || normalize(label(el)) !== wanted) continue
      const { x, y, width, height } = el.getBoundingClientRect()
      if (width < 3 || height < 3 || x + width <= 0 || y + height <= 0 || x >= innerWidth || y >= innerHeight) continue
      const role = kind(el)
      if (!role || result) return null
      const option = action === 'select' ? optionFor(el) : undefined
      if (option === null) return null
      const hit = document.elementFromPoint(x + width / 2, y + height / 2)
      const ready =
        !el.matches(':disabled') &&
        !el.closest('[aria-disabled=true i], [aria-busy=true i]') &&
        x >= 0 &&
        y >= 0 &&
        x + width <= innerWidth &&
        y + height <= innerHeight &&
        !!hit &&
        el.contains(hit) &&
        hit.closest(selector) === el &&
        (action !== 'select' || !!option)
      result = {
        el,
        group,
        option,
        ready,
        state: stateOf(el, role),
        info: { role, x, y, width, height, viewportWidth: innerWidth, viewportHeight: innerHeight }
      }
    }
    return result
  }

  const invalidate = (): void => {
    stale = true
  }
  const events = ['keydown', 'pointerdown', 'wheel', 'input', 'change', 'scroll', 'paste', 'drop', 'pagehide']
  for (const type of events) window.addEventListener(type, invalidate, true)
  const observer = new MutationObserver(invalidate)
  let target: any
  let cancelWait: (() => void) | undefined
  const timer = setTimeout(release, 30000)
  function release(): void {
    clearTimeout(timer)
    stale = true
    cancelWait?.()
    observer.disconnect()
    for (const type of events) window.removeEventListener(type, invalidate, true)
  }
  function same(a: any, b: any): boolean {
    return (
      a?.ready &&
      b?.ready &&
      a.el === b.el &&
      a.group === b.group &&
      a.option === b.option &&
      a.state === b.state &&
      Object.keys(a.info).every((k) => a.info[k] === b.info[k])
    )
  }

  // Only read-only checks wait. undefined asks for another frame; stop, timeout and errors end it without input.
  function waitFrames(ms: number, probe: () => any): Promise<any> {
    return new Promise((resolve) => {
      let frame: number | undefined
      const timeout = setTimeout(() => finish(null), ms)
      function finish(result: any): void {
        clearTimeout(timeout)
        cancelAnimationFrame(frame)
        cancelWait = undefined
        resolve(result)
      }
      function inspect(): void {
        let result: any
        try {
          result = probe()
        } catch {
          return finish(null)
        }
        if (result !== undefined) return finish(result)
        frame = requestAnimationFrame(inspect)
      }
      cancelWait = () => finish(null)
      frame = requestAnimationFrame(inspect)
    })
  }

  // Once seen, neither the control nor its group may be swapped; two frames in a row must agree.
  function ready(): Promise<any> {
    let last: any
    return waitFrames(1500, () => {
      const now = find()
      if (now === null || (last && (now?.el !== last.el || now.group !== last.group || (last.option && last.option !== now.option)))) {
        return null
      }
      if (same(last, now)) {
        target = now
        observer.observe(target.el, { attributes: true, childList: true, characterData: true, subtree: true })
        for (let a = target.el.parentElement; a; a = a.parentElement) observer.observe(a, { attributes: true, childList: true })
        return target.info
      }
      last = now
      return undefined
    })
  }

  // A page can take the event and put the old state back on the next paint: read the same node, never replay.
  async function confirm(check: () => boolean): Promise<true | 'unconfirmed'> {
    let matched = false
    const confirmed = await waitFrames(450, () => {
      if (!target.el.isConnected) return false
      const now = check()
      if (now && matched) return true
      matched = now
      return undefined
    })
    return confirmed === true ? true : 'unconfirmed'
  }

  return {
    ready,
    release,
    current(): boolean {
      return !!target && same(target, find())
    },
    commit(text: string | null, until: number): any {
      if (!this.current() || Date.now() > until) return false
      release()
      const { el, option, state, info } = target
      if (action === 'click') {
        HTMLElement.prototype.click.call(el)
        if (typeof state === 'boolean') {
          const expected = info.role === 'radio' || !state
          return confirm(() => stateOf(el, info.role) === expected)
        }
      } else if (action === 'select') {
        if (!option || text !== choice) return false
        const selected = (): boolean => el.isConnected && el.options[el.selectedIndex] === option && normalize(option.label) === optionName
        if (selected()) return confirm(selected)
        el.selectedIndex = option.index
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
        if (!selected()) return 'unconfirmed'
        el.dispatchEvent(new Event('change', { bubbles: true }))
        return confirm(selected)
      } else {
        if (text === null) return false
        if (el.maxLength >= 0 && text.length > el.maxLength) return false
        if (el instanceof HTMLInputElement && /[\r\n]/.test(text)) return false
        const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, text)
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }))
      }
      return true
    }
  }
}

/** The finder as source text for `Runtime.callFunctionOn`. */
export const LOCATE_SOURCE = locate.toString()
