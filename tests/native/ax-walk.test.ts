import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canBuildSwift, startWalk, type Tree, type TreeItem } from './walk'

// TASK-57 wave 7: the list of controls in a scrolled web page held 1 of the 48 in view. The Swift walk itself runs here.

type Node = { role?: string; subrole?: string; label?: string; box?: [number, number, number, number]; kids?: Node[] }
const CLIP: Tree['clip'] = [0, 0, 1000, 700]
const tree = (root: Node, controls?: number): Tree => {
  const nodes: Record<string, TreeItem> = {}
  let next = 0
  const add = (node: Node): string => {
    const id = node.label && !nodes[node.label] ? node.label : `n${(next += 1)}`
    nodes[id] = { role: node.role ?? 'AXGroup', kids: [], ...(node.subrole ? { subrole: node.subrole } : {}), ...(node.label ? { label: node.label } : {}), ...(node.box ? { box: node.box } : {}) }
    nodes[id].kids = (node.kids ?? []).map(add)
    return id
  }
  return { root: add(root), clip: CLIP, nodes, ...(controls ? { controls } : {}) }
}
const button = (label: string, y: number, x = 100): Node => ({ role: 'AXButton', label, box: [x, y, 80, 30] })
/** The view of a browser window, 80 points under its toolbar, and a page scrolled down by `scrolled`. */
const page = (kids: Node[], scrolled: number, tall = 60_000): Node => ({
  box: [0, 0, 1000, 700],
  kids: [button('Reload', 20), { box: [0, 80, 1000, 620], kids: [{ role: 'AXWebArea', box: [0, 80 - scrolled, 1000, tall], kids }] }]
})
const cards = (count: number, scrolled: number): Node[] =>
  Array.from({ length: count }, (_, i) => ({ box: [0, 80 + i * 100 - scrolled, 1000, 100] as Tree['clip'], kids: [{ kids: [button(`Buy ${i}`, 100 + i * 100 - scrolled)] }] }))

describe.skipIf(!canBuildSwift())('the walk over a page (native/ax-walk.swift)', () => {
  let swift: ReturnType<typeof startWalk>
  beforeAll(() => { swift = startWalk() }, 120_000)
  afterAll(() => swift?.close())

  it('finds what is in view far down a long page, without reading the rest', async () => {
    const { listed, reads } = await swift.walk(tree(page(cards(500, 30_000), 30_000)))
    expect(listed).toEqual(['Reload', 'Buy 300', 'Buy 301', 'Buy 302', 'Buy 303', 'Buy 304', 'Buy 305'])
    expect(reads).toBeLessThan(120)
  })

  it('says which dialog a control is in: the innermost one, a sheet, or none', async () => {
    const dialog = (label: string, kids: Node[]): Node => ({ subrole: 'AXApplicationDialog', label, box: [300, 200, 400, 300], kids })
    const { listed, dialogs } = await swift.walk(tree(page([
      button('Sign up', 300),
      dialog('Cookies', [button('Only necessary', 320, 320), dialog('Sure', [button('Leave', 400, 320)])]),
      { role: 'AXSheet', box: [300, 520, 400, 100], kids: [button('Discard', 540, 320)] }
    ], 0, 620)))
    expect(listed).toEqual(expect.arrayContaining(['Reload', 'Sign up', 'Only necessary', 'Leave', 'Discard']))
    expect(Object.keys(dialogs).sort()).toEqual(['Discard', 'Leave', 'Only necessary'])
    expect(new Set(Object.values(dialogs)).size).toBe(3)
  })

  it('a page whose own frame moves with it, or stays put, is seen through the view that holds it', async () => {
    for (const box of [[0, 80 - 30_000, 1000, 620], [0, 80, 1000, 620]] as const) {
      const root = page(cards(500, 30_000), 30_000)
      root.kids![1]!.kids![0]!.box = [...box]
      expect((await swift.walk(tree(root))).listed).toHaveLength(7)
    }
  })

  it('what is scrolled under the toolbar is not in view', async () => {
    const { listed } = await swift.walk(tree(page([button('Under the toolbar', 40), button('In the page', 200)], 500)))
    expect(listed).toEqual(['Reload', 'In the page'])
  })

  it('a header that stays in place inside a part scrolled away, and a page taller than its own body', async () => {
    const header: Node = { box: [0, -5000, 1000, 60], kids: [{ box: [0, 80, 1000, 50], kids: [button('Menu', 90)] }] }
    const body: Node = { box: [0, -5000, 1000, 620], kids: [button('Far down', 300)] }
    const { listed } = await swift.walk(tree(page([header, body, ...cards(200, 5000)], 5000)))
    expect(listed).toContain('Menu')
    expect(listed).toContain('Far down')
  })

  it('a wrapper with no size hides nothing, and things in no order are all looked at', async () => {
    const wrapped = await swift.walk(tree(page([{ box: [0, 0, 0, 0], kids: [button('Inside', 300)] }], 0)))
    expect(wrapped.listed).toContain('Inside')
    const places = Array.from({ length: 90 }, (_, i) => button(`Pin ${i}`, i % 2 === 0 ? 200 + i : 5000 - i))
    expect((await swift.walk(tree(page(places, 0)))).listed).toHaveLength(46)
  })

  it('a long text Chrome cut down to lines at the edge is not gone into: the links beside it are all found', async () => {
    // As Chrome gives it: what is below the view has its width, height 0 and the bottom edge of the page as its place.
    const hidden = (depth: number): Node => ({ box: [300, 700, 600, 0], ...(depth > 0 ? { kids: [hidden(depth - 1), hidden(depth - 1), hidden(depth - 1)] } : { role: 'AXLink', label: '' }) })
    const text: Node = { box: [300, 80, 700, 620], kids: [button('Shown', 100, 400), ...Array.from({ length: 40 }, () => hidden(4))] }
    const nested = (depth: number, inside: Node[]): Node => ({ box: [0, 80, 300, 620], kids: depth > 0 ? [nested(depth - 1, inside)] : inside })
    const contents = nested(9, Array.from({ length: 20 }, (_, i) => button(`Part ${i}`, 90 + i * 30, 20)))
    const { listed, reads } = await swift.walk(tree(page([contents, text], 0)))
    expect(listed.filter((label) => label.startsWith('Part'))).toHaveLength(20)
    expect(listed).toContain('Shown')
    expect(reads).toBeLessThan(400)
  })

  it('a menu drawn past the edge of its window is listed whole; a row scrolled out of its list is not', async () => {
    const menu: Node = { role: 'AXMenu', box: [900, 650, 300, 400], kids: [{ role: 'AXMenuItem', label: 'Rename', box: [900, 900, 300, 20] }] }
    const list: Node = { role: 'AXScrollArea', box: [0, 100, 300, 200], kids: [button('Row in', 120), button('Row out', 400)] }
    const { listed } = await swift.walk(tree({ box: [0, 0, 1000, 700], kids: [menu, list] }))
    expect(listed.sort()).toEqual(['Rename', 'Row in'])
  })

  it('stops at the number of controls asked for', async () => {
    const many = Array.from({ length: 300 }, (_, i) => button(`Cell ${i}`, 100 + (i % 30) * 15, (i / 30) * 80))
    expect((await swift.walk(tree(page(many, 0), 50))).listed).toHaveLength(50)
  })

  it('finds every control of one name anywhere on the page: the whole name first, then the name with a count', async () => {
    const find = async (name: string, kids: Node[]): Promise<string[]> => (await swift.walk({ ...tree(page([...cards(300, 0), ...kids], 0)), find: name })).listed
    expect(await find('issues', [button('Issues (5k+)', 20_000), button('Issues and pulls', 20_100)])).toEqual(['Issues (5k+)'])
    expect(await find('More', [button('More', 40_000), button('More 3', 41_000), button('Show more', 42_000)])).toEqual(['More'])
    expect(await find('Reload', [button('reload', 9000)])).toHaveLength(2)
    expect(await find('Delete', [button('Delete draft', 9000), { role: 'AXStaticText', label: 'Delete', box: [0, 9100, 80, 30] }])).toEqual([])
    expect(await find('Next', [{ role: 'AXRow', label: 'Next', box: [0, 9000, 900, 30], kids: [{ role: 'AXLink', label: 'Next', box: [0, 9001, 60, 20] }] }])).toHaveLength(1)
    expect(await find('…', [button('…', 9000)])).toEqual([])
    // What the model was told was cut at 64 characters.
    const long = 'Release history. Focus will be moved to the release history panel below'
    expect(await find(long.slice(0, 64), [button(long, 9000), button('Release history', 9100)])).toEqual([long])
    // Called by the first sentence of a name written for screen readers, unless one has just that name.
    expect(await find('Release history', [button(long, 9000)])).toEqual([long])
    expect(await find('Release history', [button(long, 9000), button('Release history', 9100)])).toEqual(['Release history'])
    expect(await find('Release', [button(long, 9000)])).toEqual([])
  })

  // A shop of plain boxes, as Chrome tells it: name, price, "−", "1", "+", "Add", and the next card right after it.
  describe('cards in one long run', () => {
    const run = (said: string, mark: string, place?: (item: string, at: number) => [number, number]): Promise<string[] | undefined> => {
      const items = said.split(' ')
      const marks = items.flatMap((item, at) => (item === mark ? [at] : []))
      const shapes = items.map((item) => (item === 'add' || /^[-+x]/.test(item) ? 'AXButton' : /^\d/.test(item) ? 'AXStaticText' : /^h/.test(item) ? 'AXHeading' : 'AXGroup(AXStaticText)'))
      return swift.cards({ shapes, marks, ...(place ? { places: items.map((item, at) => [...place(item, at), 40, 20]) } : {}) }).then((cards) => cards && marks.map((at) => (cards[at] ? items.slice(...cards[at]).join(' ') : '-')))
    }
    const shop = 'menu hTitle milk 2850 - 1 + add egg 4200 - 1 + add tofu 1800 - 1 + add'
    const cards = ['milk 2850 - 1 + add', 'egg 4200 - 1 + add', 'tofu 1800 - 1 + add']
    it('are told apart by what repeats, wherever in the card the button is', async () => {
      expect(await run(`${shop} hEnd`, 'add')).toEqual(cards)
      expect(await run(`${shop} hEnd`, '+')).toEqual(cards)
      expect(await run(`${shop} hEnd`, '-')).toEqual(cards)
      expect(await run('hTitle add milk 2850 add egg 4200 add tofu 1800 hEnd', 'add')).toEqual(['add milk 2850', 'add egg 4200', 'add tofu 1800'])
    })
    // Two in a row of a grid, each card three lines high.
    const grid = (names: string[]) => (item: string, at: number): [number, number] => {
      const card = Math.max(0, Math.floor((at - names.indexOf('milk')) / 6))
      const line = item === '-' ? [0, 60] : item === '1' ? [45, 60] : item === '+' ? [90, 60] : item === 'add' ? [300, 60] : /^\d/.test(item) ? [0, 24] : [0, 0]
      return [(card % 2) * 400 + line[0]!, 100 + Math.floor(card / 2) * 160 + line[1]!]
    }
    it('are cut by their places where what follows looks like one more card', async () => {
      const said = `${shop} bean 0 x`
      expect(await run(said, '+')).toBeUndefined()
      expect(await run(said, '+', grid(said.split(' ')))).toEqual(cards)
      expect(await run(said, 'add', grid(said.split(' ')))).toEqual(cards)
    })
    it('take the button at the far end of a line for one with its name', async () => {
      const said = 'menu 5 add milk 2850 add egg 4200 add tofu 1800'
      const line = (at: number): number => 100 + Math.floor((at - 2) / 3) * 40
      expect(await run(said, 'add', (item, at) => [item === 'add' ? 0 : /^\d/.test(item) ? 500 : 60, line(at)])).toEqual(['add milk 2850', 'add egg 4200', 'add tofu 1800'])
      const last = 'milk 2850 add egg 4200 add bean 0 x'
      expect(await run(last, 'add', (item, at) => [item === 'add' || item === 'x' ? 700 : /^\d/.test(item) ? 300 : 0, 100 + Math.floor(at / 3) * 40])).toEqual(['milk 2850 add', 'egg 4200 add'])
    })
    it('leave out what one of them has more', async () => {
      expect(await run('hTitle milk 2850 - 1 + add egg 0 x tofu 1800 - 1 + add leek 2700 - 1 + add', 'add')).toEqual(['milk 2850 - 1 + add', 'tofu 1800 - 1 + add', 'leek 2700 - 1 + add'])
    })
    it('are no run when nothing repeats, or nothing is between', async () => {
      expect(await run('milk add add add', 'add')).toBeUndefined()
      expect(await run('hOne add milk 2850 - add', 'add')).toBeUndefined()
    })
  })
})
