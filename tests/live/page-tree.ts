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

export async function pageTree(page: Page, cdp: CDPSession, width: number, height: number): Promise<{ tree: Tree; elements: (listed: readonly string[]) => ScreenElement[]; node: (id: string) => number | undefined }> {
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
  const tree: Tree = { root: 'view', clip: [0, 0, width, height], nodes: { view: { role: 'AXGroup', box: [0, 0, width, height], kids: [] } } }
  for (const node of nodes) {
    if (node.ignored && node.parentId) continue
    const role = ROLES[node.role?.value ?? '']
    const box = node.backendDOMNodeId === undefined ? undefined : boxes.get(node.backendDOMNodeId)
    const label = role && !/^(?:WebArea|StaticText|Image)$/.test(role) ? node.name?.value || textIn(node.nodeId) || (/^(?:checkbox|switch|radio)$/.test(node.role?.value ?? '') ? beside(node) : undefined) : undefined
    const item: TreeItem = { role: `AX${role ?? 'Group'}`, kids: kidsOf(node), ...(label ? { label } : {}), ...(box ? { box } : {}) }
    tree.nodes[node.nodeId] = item
    if (!node.parentId) tree.nodes['view']!.kids.push(node.nodeId)
  }
  const elements = (listed: readonly string[]): ScreenElement[] =>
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
      return [{ role: role.slice(2), label: clean, x, y, axHandle: id, pressable: !/^AX(?:TextField|ComboBox|Row)$/.test(role), width: (box[2] / width) * 1000, height: (box[3] / height) * 1000, ...(on === undefined || on === 'mixed' ? {} : { on: String(on) === 'true' }), ...(has('disabled') ? { disabled: true } : {}), ...(value === undefined || value === '' ? {} : { value: String(value).slice(0, 40) }) }]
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
