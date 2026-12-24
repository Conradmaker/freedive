// The controls of a real page as Freedive's helper would list them on a Mac: Chromium's own accessibility tree, walked by
// the Swift code of the helper (native/ax-walk.swift). The bench pages before TASK-57 wave 7 listed exactly what is in view,
// so the walk that missed most of a scrolled page never showed.
import type { CDPSession, Page } from '@playwright/test'
import { cleanAxLabel, type ScreenElement } from '../../src/main/core/element-table'
import type { Tree, TreeItem } from '../native/walk'

const ROLES: Record<string, string> = {
  button: 'Button', ToggleButton: 'CheckBox', PopUpButton: 'PopUpButton', link: 'Link', textbox: 'TextField', searchbox: 'TextField', combobox: 'ComboBox',
  checkbox: 'CheckBox', radio: 'RadioButton', tab: 'RadioButton', menuitem: 'MenuItem', menuitemcheckbox: 'MenuItem', menuitemradio: 'MenuItem', switch: 'CheckBox',
  slider: 'Slider', spinbutton: 'Incrementor', DisclosureTriangle: 'DisclosureTriangle', row: 'Row', treeitem: 'Row', RootWebArea: 'WebArea', StaticText: 'StaticText', image: 'Image'
}
interface AxNode {
  nodeId: string
  parentId?: string
  ignored: boolean
  role?: { value: string }
  name?: { value: string }
  value?: { value: string | number }
  properties?: Array<{ name: string; value: { value?: unknown } }>
  childIds?: string[]
  backendDOMNodeId?: number
}

/** The walk before wave 7, for comparison: breadth first, 80 children each, 150 controls, whatever is in view. */
export function walkBefore(tree: Tree): string[] {
  const usable = new Set(Object.entries(ROLES).filter(([role]) => !/^(?:RootWebArea|StaticText|image)$/.test(role)).map(([, name]) => `AX${name}`))
  const queue = [tree.root]
  const listed: string[] = []
  for (let at = 0; at < queue.length && at < 1800 && listed.length < 150; at += 1) {
    const node = tree.nodes[queue[at]!]!
    if (usable.has(node.role) && node.label && node.box && node.box[2] > 4 && node.box[3] > 4) listed.push(queue[at]!)
    queue.push(...node.kids.slice(0, 80).slice(0, Math.max(0, 1800 - queue.length)))
  }
  return listed
}

export async function pageTree(page: Page, cdp: CDPSession, width: number, height: number): Promise<{ tree: Tree; elements: (listed: readonly string[], dialogs?: Record<string, number>) => ScreenElement[]; node: (id: string) => number | undefined }> {
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as unknown as { nodes: AxNode[] }
  const shot = await cdp.send('DOMSnapshot.captureSnapshot', { computedStyles: [], includeDOMRects: true })
  const doc = shot.documents[0]!
  const scrolled = (await page.evaluate('({ x: scrollX, y: scrollY })')) as { x: number; y: number }
  const boxes = new Map<number, [number, number, number, number]>()
  doc.layout.nodeIndex.forEach((node, i) => {
    const id = doc.nodes.backendNodeId![node]!
    const [x, y, w, h] = doc.layout.bounds[i] as [number, number, number, number]
    if (!boxes.has(id) && w > 0 && h > 0) boxes.set(id, [x - scrolled.x, y - scrolled.y, w, h])
  })
  const pickers = new Set(doc.nodes.backendNodeId!.filter((_, i) => shot.strings[doc.nodes.nodeName![i]!] === 'SELECT'))
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  // What Chromium marks as ignored is not in the tree macOS gets; what is inside it is.
  const kidsOf = (node: AxNode): string[] =>
    (node.childIds ?? []).flatMap((id) => {
      const kid = byId.get(id)
      return !kid || kid.role?.value === 'InlineTextBox' ? [] : kid.ignored ? kidsOf(kid) : [id]
    })
  const textIn = (id: string, left = { looks: 16 }): string | undefined => {
    for (const kid of kidsOf(byId.get(id)!)) {
      if ((left.looks -= 1) < 0) return undefined
      const node = byId.get(kid)!
      const text = node.role?.value === 'StaticText' ? node.name?.value : textIn(kid, left)
      if (text) return text
    }
    return undefined
  }
  // `textBeside` of the helper: a checkbox with no name is called by the text on its line.
  const beside = (node: AxNode): string | undefined => {
    const own = boxes.get(node.backendDOMNodeId ?? -1)
    let holder = node
    for (let up = 0; own && up < 3; up += 1) {
      let parent = byId.get(holder.parentId ?? '')
      while (parent?.ignored) parent = byId.get(parent.parentId ?? '')
      if (!parent || kidsOf(parent).length > 8) return undefined
      const stack = kidsOf(parent)
      let toggles = 0
      let found: string | undefined
      for (let seen = 0; stack.length > 0 && seen < 24; seen += 1) {
        const one = byId.get(stack.shift()!)!
        const role = one.role?.value ?? ''
        if (/^(?:checkbox|switch|radio)$/.test(role)) toggles += 1
        else if (role === 'StaticText') {
          const place = boxes.get(one.backendDOMNodeId ?? -1)
          if (!found && place && place[1] + place[3] > own[1] && place[1] < own[1] + own[3]) found = one.name?.value
        } else stack.unshift(...kidsOf(one))
      }
      if (toggles > 1) return undefined
      if (found) return found
      holder = parent
    }
    return undefined
  }
  // `fieldBeside` of the helper: a text field with no name is called by the words before it.
  const CONTROL = /^(?:textbox|searchbox|combobox|spinbutton|checkbox|switch|radio|button|link|PopUpButton)$/
  const before = (node: AxNode): string | undefined => {
    const own = boxes.get(node.backendDOMNodeId ?? -1)
    let holder = node
    for (let up = 0; own && up < 4; up += 1) {
      let parent = byId.get(holder.parentId ?? '')
      while (parent?.ignored) parent = byId.get(parent.parentId ?? '')
      if (!parent) return undefined
      const around = kidsOf(parent)
      for (const start of around.slice(0, Math.max(0, around.indexOf(holder.nodeId))).reverse().slice(0, 3)) {
        const stack = [start]
        for (let seen = 0; stack.length > 0 && seen < 12; seen += 1) {
          const one = byId.get(stack.pop()!)!
          const role = one.role?.value ?? ''
          if (CONTROL.test(role)) return undefined
          if (role === 'StaticText') {
            const said = one.name?.value ?? ''
            if (!/\p{L}/u.test(said)) continue
            const place = boxes.get(one.backendDOMNodeId ?? -1)
            if (said.length > 40 || !place) return undefined
            const left = place[0] + place[2] <= own[0] + 4 && place[1] + place[3] > own[1] && place[1] < own[1] + own[3]
            const above = place[1] + place[3] <= own[1] + 4 && own[1] - place[1] - place[3] < 30 && place[0] < own[0] + own[2] && place[0] + place[2] > own[0]
            return left || above ? said : undefined
          }
          stack.push(...kidsOf(one))
        }
      }
      holder = parent
    }
    return undefined
  }
  // The parts of a date field are drawn by the browser itself: not in the snapshot, and called "Month Month" here where a Mac says "Month First day".
  const parts = new Map<string, string>()
  for (const field of nodes.filter((node) => /^(?:Date|DateTime|InputTime)$/.test(node.role?.value ?? ''))) {
    const stack = kidsOf(field)
    while (stack.length > 0) {
      const one = byId.get(stack.pop()!)!
      stack.push(...kidsOf(one))
      if (!/^(?:spinbutton|button)$/.test(one.role?.value ?? '') || one.backendDOMNodeId === undefined) continue
      const quad = await cdp.send('DOM.getBoxModel', { backendNodeId: one.backendDOMNodeId }).then((got) => got.model.border, () => undefined)
      if (quad) boxes.set(one.backendDOMNodeId, [quad[0]!, quad[1]!, quad[2]! - quad[0]!, quad[5]! - quad[1]!])
      const words = (one.name?.value ?? '').split(' ') as string[]
      parts.set(one.nodeId, `${words.slice(0, Math.ceil(words.length / 2)).join(' ')} ${field.name?.value ?? ''}`.trim())
    }
  }
  const tree: Tree = { root: 'view', clip: [0, 0, width, height], nodes: { view: { role: 'AXGroup', box: [0, 0, width, height], kids: [] } } }
  for (const node of nodes) {
    if (node.ignored && node.parentId) continue
    // Chrome tells macOS that a <select> is a pop-up button.
    const role = node.role?.value === 'combobox' && pickers.has(node.backendDOMNodeId ?? -1) ? 'PopUpButton' : ROLES[node.role?.value ?? '']
    const box = node.backendDOMNodeId === undefined ? undefined : boxes.get(node.backendDOMNodeId)
    const label = role && !/^(?:WebArea|StaticText|Image)$/.test(role) ? parts.get(node.nodeId) || node.name?.value || textIn(node.nodeId) || (/^(?:checkbox|switch|radio)$/.test(node.role?.value ?? '') ? beside(node) : /^(?:textbox|searchbox)$/.test(node.role?.value ?? '') ? before(node) : undefined) : undefined
    // Chrome gives macOS a page's dialogs this way, and the engine holds what lies beneath one that has just come up.
    const subrole = { dialog: 'AXApplicationDialog', alertdialog: 'AXApplicationAlertDialog' }[node.role?.value as string]
    const item: TreeItem = { role: `AX${role ?? 'Group'}`, ...(subrole ? { subrole } : {}), kids: kidsOf(node), ...(label ? { label } : {}), ...(box ? { box } : {}) }
    tree.nodes[node.nodeId] = item
    if (!node.parentId) tree.nodes['view']!.kids.push(node.nodeId)
  }
  const elements = (listed: readonly string[], dialogs: Record<string, number> = {}): ScreenElement[] =>
    listed.flatMap((id) => {
      const { role, label, box } = tree.nodes[id]!
      if (!box || !label) return []
      const x = ((box[0] + box[2] / 2) / width) * 1000
      const y = ((box[1] + box[3] / 2) / height) * 1000
      const clean = cleanAxLabel(label.slice(0, 64))
      if (!clean || x < 0 || y < 0 || x > 1000 || y > 1000) return []
      const has = (name: string): unknown => byId.get(id)!.properties?.find((p) => p.name === name)?.value.value
      const on = has('checked') ?? has('pressed') ?? (byId.get(id)!.role?.value === 'tab' ? has('selected') : undefined)
      const value = /^AX(?:PopUpButton|Slider|Incrementor)$/.test(role) ? byId.get(id)!.value?.value : undefined
      return [{ role: role.slice(2), label: clean, x, y, axHandle: id, pressable: !/^AX(?:TextField|ComboBox|Row)$/.test(role), width: (box[2] / width) * 1000, height: (box[3] / height) * 1000, ...(on === undefined || on === 'mixed' ? {} : { on: String(on) === 'true' }), ...(has('disabled') ? { disabled: true } : {}), ...(dialogs[id] === undefined ? {} : { dialog: dialogs[id] }), ...(value === undefined || value === '' ? {} : { value: String(value).slice(0, 40) }) }]
    })
  return { tree, elements, node: (id) => byId.get(id)?.backendDOMNodeId }
}

/** Runs a function on a node of the page, as `this`. */
async function onNode<T>(cdp: CDPSession, backendNodeId: number, functionDeclaration: string): Promise<T> {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId })
  const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId!, functionDeclaration, returnByValue: true })
  return result.value as T
}

/** The helper's "press only when covered": what is on top at the middle of the control, asked of the page. */
export const pressCovered = (cdp: CDPSession, node: number): Promise<boolean> =>
  onNode(cdp, node, `function () {
    const el = this.nodeType === 1 ? this : this.parentElement
    const r = el.getBoundingClientRect()
    let top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    while (top && top.shadowRoot) { const inner = top.shadowRoot.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!inner || inner === top) break; top = inner }
    if (!top || el.contains(top) || top.contains(el) || [...(el.labels ?? [])].some((l) => l.contains(top))) return false
    el.click()
    return true
  }`)

/** The helper's "reveal": one control of that name, or the same link more than once. */
export async function revealIn(cdp: CDPSession, nodes: readonly number[]): Promise<boolean> {
  const links = await Promise.all(nodes.map((node) => onNode<string | null>(cdp, node, 'function () { return this.href ?? null }')))
  if (nodes.length === 0 || (nodes.length > 1 && (links.some((link) => !link) || new Set(links).size > 1))) return false
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodes[0]! })
  return true
}

/** The helper's "reveal" with words of the row: the one of them that shares a line or a card with those words and with none of the others. */
export async function revealInRow(cdp: CDPSession, nodes: readonly number[], near: string, show = true): Promise<number | undefined> {
  const objects = await Promise.all(nodes.map(async (backendNodeId) => (await cdp.send('DOM.resolveNode', { backendNodeId })).object.objectId!))
  if (objects.length === 0) return undefined
  const { result } = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects[0]!,
    functionDeclaration: `function (near, ...all) {
      const els = all.map((one) => one.nodeType === 1 ? one : one.parentElement), own = new Set()
      const middle = (el) => { const r = el.getBoundingClientRect(); return r.y + r.height / 2 }
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), all_ = [], said = (node) => node.textContent.replace(/\\s+/g, ' ').trim()
      while (walk.nextNode()) if (said(walk.currentNode).includes(near)) all_.push(walk.currentNode)
      const exact = all_.filter((node) => said(node) === near)
      for (const text of exact.length > 0 ? exact : all_) {
        for (let at = text.parentElement; at; at = at.parentElement) {
          const inside = els.filter((el) => at.contains(el))
          if (inside.length === 1) own.add(els.indexOf(inside[0]))
          if (inside.length > 1) { const level = inside.filter((el) => Math.abs(middle(el) - middle(text.parentElement)) < 14); if (level.length === 1) own.add(els.indexOf(level[0])) }
          if (inside.length > 0) break
        }
      }
      return own.size === 1 ? [...own][0] : -1
    }`,
    arguments: [{ value: near }, ...objects.map((objectId) => ({ objectId }))],
    returnByValue: true
  })
  const node = nodes[Number(result.value)]
  if (node !== undefined && show) await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: node })
  return node
}

/** The helper's "rows": the first words of what holds one of these controls and none of the others. */
export async function rowWords(cdp: CDPSession, nodes: readonly number[], label: string): Promise<Array<string[] | null>> {
  const objects = await Promise.all(nodes.map(async (backendNodeId) => (await cdp.send('DOM.resolveNode', { backendNodeId })).object.objectId!))
  const { result } = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects[0]!,
    functionDeclaration: `function (label, ...all) {
      const els = all.map((one) => one.nodeType === 1 ? one : one.parentElement)
      return els.map((el) => {
        let row = el
        while (row.parentElement && !els.some((one) => one !== el && row.parentElement.contains(one))) row = row.parentElement
        if (row === el || row === document.documentElement) return null
        const said = [], stack = [row]
        for (let seen = 0; stack.length > 0 && seen < 60 && said.length < 6; seen += 1) {
          const one = stack.pop()
          if (one.nodeType === 3) { const text = one.textContent.replace(/\\s+/g, ' ').trim(); if (text && text !== label && /[\\p{L}\\p{N}]/u.test(text)) said.push(text.slice(0, 80)); continue }
          if (one.nodeType !== 1 || /^(?:BUTTON|INPUT|SELECT|TEXTAREA|SCRIPT|STYLE)$/.test(one.tagName) || !one.checkVisibility()) continue
          stack.push(...[...one.childNodes].reverse())
        }
        return said.length > 0 ? said : null
      })
    }`,
    arguments: [{ value: label }, ...objects.map((objectId) => ({ objectId }))],
    returnByValue: true
  })
  return (result.value as Array<string[] | null> | undefined) ?? nodes.map(() => null)
}

/** Where a link leads, itself or what it stands in, as the helper's "links" tells it. */
export const leadsTo = (cdp: CDPSession, node: number): Promise<string | null> =>
  onNode(cdp, node, 'function () { const link = (this.nodeType === 1 ? this : this.parentElement).closest("a[href]"); return link && /^http/.test(link.href) && !link.href.endsWith("#") ? link.href : null }')

/** The helper's "press": what the accessibility action of a control does, in view or not. */
export const press = (cdp: CDPSession, node: number): Promise<boolean> =>
  onNode(cdp, node, 'function () { const el = this.nodeType === 1 ? this : this.parentElement; if (el.disabled || el.tagName === "SELECT") return false; el.click(); return true }')

/** The helper's "set": a slider or number box takes the number itself. */
export const setNumber = (cdp: CDPSession, node: number, value: string): Promise<string | undefined> =>
  onNode<string | null>(cdp, node, `function () { const el = this; if (el.tagName !== "INPUT" || !/^(?:range|number)$/.test(el.type) || el.disabled) return null; const low = Number(el.min || 0), high = Number(el.max || 100), text = ${JSON.stringify(value)}.trim(), share = text.endsWith("%"), asked = parseFloat(text); const wanted = share || (high - low <= 1 && asked > high) ? low + (high - low) * asked / 100 : asked; if (!(wanted >= low && wanted <= high)) return null; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(wanted)); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return el.value }`).then((now) => now ?? undefined, () => undefined)

/** The middle of a node, on the bench's grid. */
export const middleOf = async (cdp: CDPSession, node: number, width: number, height: number): Promise<{ x: number; y: number }> => {
  const [left, top] = await onNode<[number, number]>(cdp, node, 'function () { const r = (this.nodeType === 1 ? this : this.parentElement).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }')
  return { x: (left / width) * 1000, y: (top / height) * 1000 }
}

/** The helper's "page": names with the number of places each leads to, the text fields left out. */
export async function placesOf(cdp: CDPSession, controls: ReadonlyArray<{ label: string; role: string; node: number | undefined }>): Promise<Array<{ label: string; role: string; places: number }>> {
  const named = new Map<string, { label: string; role: string; nodes: number[] }>()
  for (const { label, role, node } of controls) {
    if (node === undefined || /^(?:TextField|ComboBox|Row)$/.test(role) || label.length > 80) continue
    const key = label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    const one = named.get(key) ?? { label, role, nodes: [] }
    one.nodes.push(node)
    named.set(key, one)
  }
  return Promise.all(
    [...named.values()].map(async ({ label, role, nodes }) => {
      if (nodes.length === 1) return { label, role, places: 1 }
      const links = await Promise.all(nodes.slice(0, 8).map((node) => onNode<string | null>(cdp, node, 'function () { return this.href ?? null }')))
      return { label, role, places: links.some((link) => !link) ? nodes.length : new Set(links).size }
    })
  )
}
