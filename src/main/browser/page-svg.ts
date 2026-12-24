/**
 * A web page as a drawing for a design app (Figma, Sketch, Penpot): "피그마에 네이버 메인페이지 클론해서 프레임 만들어줘".
 * The page itself says where its boxes, words and pictures are, so nothing is redrawn by a model from a screenshot:
 * exact places and colours, words that stay words, in a second or two (TASK-85). Runs in the page, reads only.
 */

export interface PagePart {
  kind: 'box' | 'text' | 'image' | 'icon' | 'group' | 'end'
  x?: number
  y?: number
  w?: number
  h?: number
  fill?: string
  stroke?: string
  strokeWidth?: number
  radius?: number
  text?: string
  size?: number
  weight?: string
  font?: string
  italic?: boolean
  underline?: boolean
  spacing?: number
  /** A picture's address, or an icon's own drawing. */
  from?: string
  /** No picture of its own (a sprite, an advert's frame, a canvas): cut out of a photo of the page. */
  shot?: true
  name?: string
}
export interface PageParts {
  title: string
  width: number
  height: number
  background: string
  parts: PagePart[]
}

/** The most a design app takes in from the clipboard without a long wait. */
const MOST_PARTS = 3000
const MOST_HEIGHT = 6000

/** Evaluated in the page. */
export const PAGE_PARTS = `(() => {
  const parts = [], MOST = ${MOST_PARTS}, width = document.documentElement.clientWidth
  const height = Math.min(${MOST_HEIGHT}, Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0))
  const seen = (color) => { const m = /^rgba?\\(([^)]+)\\)/.exec(color); if (!m) return color && color !== 'transparent'; const a = m[1].split(/[,\\/ ]+/).filter(Boolean); return a.length < 4 || parseFloat(a[3]) > 0.02 }
  const round = (n) => Math.round(n * 10) / 10
  const cut = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), r = Math.min(a.x + a.w, b.x + b.w), d = Math.min(a.y + a.h, b.y + b.h); return { x, y, w: r - x, h: d - y } }
  const at = (r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height })
  const pen = document.createElement('canvas').getContext('2d'), ascents = new Map()
  const ascent = (s) => { const key = s.fontStyle + ' ' + s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; if (!ascents.has(key)) { pen.font = key; const m = pen.measureText('가Hg'); ascents.set(key, [m.fontBoundingBoxAscent, m.fontBoundingBoxDescent]) } return ascents.get(key) }
  const cased = (text, s) => s.textTransform === 'uppercase' ? text.toUpperCase() : s.textTransform === 'lowercase' ? text.toLowerCase() : s.textTransform === 'capitalize' ? text.replace(/(^|\\s)(\\S)/g, (_, a, b) => a + b.toUpperCase()) : text
  const letters = (text, r, s, clip) => {
    const said = cased(text.replace(/\\s+/g, ' '), s).trim(); if (!said) return
    const b = at(r), mid = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    if (b.w < 1 || b.h < 1 || mid.x < clip.x - 1 || mid.x > clip.x + clip.w + 1 || mid.y < clip.y - 1 || mid.y > clip.y + clip.h + 1) return
    const [up, down] = ascent(s), size = parseFloat(s.fontSize)
    if (size < 2 || !seen(s.color)) return
    parts.push({ kind: 'text', x: round(b.x), y: round(b.y + (b.h - up - down) / 2 + up), w: round(b.w), h: round(b.h), text: said, size, weight: s.fontWeight, font: s.fontFamily, fill: s.color, ...(s.fontStyle === 'italic' ? { italic: true } : {}), ...(/underline/.test(s.textDecorationLine) ? { underline: true } : {}), ...(parseFloat(s.letterSpacing) ? { spacing: parseFloat(s.letterSpacing) } : {}) })
  }
  const words = (node, s, clip) => {
    if (!node.data.trim()) return
    const range = document.createRange(); range.selectNodeContents(node)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5)
    if (rects.length === 0) return
    if (rects.length === 1) return letters(node.data, rects[0], s, clip)
    let line = '', box = null
    const flush = () => { if (box) letters(line, box, s, clip); line = ''; box = null }
    for (let i = 0; i < node.data.length && i < 4000; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1)
      const r = range.getBoundingClientRect()
      if (r.width === 0) { line += node.data[i]; continue }
      if (box && Math.abs(r.top - box.top) > r.height / 2) flush()
      box = box ? new DOMRect(Math.min(box.left, r.left), box.top, Math.max(box.right, r.right) - Math.min(box.left, r.left), box.height) : r
      line += node.data[i]
    }
    flush()
  }
  const bare = (el) => !el.innerText?.trim() && !el.querySelector('img,svg,video,canvas,iframe,input')
  const painted = (el, which) => { const p = getComputedStyle(el, which); return p.content !== 'none' && p.content !== 'normal' && p.display !== 'none' && (p.backgroundImage !== 'none' || /[^"'\\s]/.test(p.content.replace(/^"|"$/g, ''))) }
  const LAND = /^(?:HEADER|NAV|MAIN|SECTION|ARTICLE|ASIDE|FOOTER|FORM)$/
  const later = []
  const visit = (el, clip, top) => {
    if (parts.length >= MOST || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|LINK|META)$/.test(el.tagName)) return
    const s = getComputedStyle(el)
    if (s.display === 'none' || parseFloat(s.opacity) < 0.05) return
    if (!top && s.position === 'fixed') { later.push([el, clip]); return }
    const box = at(el.getBoundingClientRect()), shown = cut(box, clip)
    const inView = s.visibility === 'visible' && shown.w > 0.5 && shown.h > 0.5 && box.y < height
    const land = LAND.test(el.tagName) && inView
    if (land) parts.push({ kind: 'group', name: (el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase()).slice(0, 40) })
    if (inView) {
      const place = { x: round(shown.x), y: round(shown.y), w: round(shown.w), h: round(shown.h) }
      const radius = Math.min(parseFloat(s.borderTopLeftRadius) * (/%$/.test(s.borderTopLeftRadius) ? box.w / 100 : 1) || 0, shown.w / 2, shown.h / 2)
      const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => ({ side, w: s['border' + side + 'Style'] === 'none' ? 0 : parseFloat(s['border' + side + 'Width']), c: s['border' + side + 'Color'] })).filter((one) => one.w > 0 && seen(one.c))
      const all = sides.length === 4 && sides.every((one) => one.w === sides[0].w && one.c === sides[0].c)
      const picture = /url\\("?([^")]+)"?\\)/.exec(s.backgroundImage)
      const shade = !picture && /gradient/.test(s.backgroundImage) ? (/rgba?\\([^)]+\\)/.exec(s.backgroundImage) ?? [])[0] : undefined
      const fill = seen(s.backgroundColor) ? s.backgroundColor : shade && seen(shade) ? shade : undefined
      if (el !== document.body && el !== document.documentElement && (fill || all)) parts.push({ kind: 'box', ...place, ...(fill ? { fill } : {}), ...(all ? { stroke: sides[0].c, strokeWidth: sides[0].w } : {}), ...(radius > 0.5 ? { radius: round(radius) } : {}) })
      if (!all) for (const one of sides) parts.push({ kind: 'box', x: one.side === 'Right' ? round(shown.x + shown.w - one.w) : place.x, y: one.side === 'Bottom' ? round(shown.y + shown.h - one.w) : place.y, w: /Top|Bottom/.test(one.side) ? place.w : one.w, h: /Top|Bottom/.test(one.side) ? one.w : place.h, fill: one.c })
      // A sprite sheet shows a small part of a big picture: that part is cut out of the photo. So is what ::before paints.
      const whole = picture && /^(?:cover|contain|100%)/.test(s.backgroundSize) && s.backgroundPosition.split(' ').every((p) => /^(?:0(?:px|%)|50%|center)$/.test(p))
      if (whole) parts.push({ kind: 'image', ...place, from: new URL(picture[1], document.baseURI).href, ...(radius > 0.5 ? { radius: round(radius) } : {}) })
      else if (bare(el) && (picture || (shown.w <= 120 && shown.h <= 120 && (painted(el, '::before') || painted(el, '::after'))))) { parts.push({ kind: 'image', ...place, shot: true }); if (land) parts.push({ kind: 'end' }); return }
      if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'CANVAS' || el.tagName === 'IFRAME') {
        const from = el.tagName === 'IMG' ? el.currentSrc || el.src : el.tagName === 'VIDEO' ? el.poster : ''
        parts.push({ kind: 'image', ...place, ...(from ? { from } : { shot: true }), ...(el.alt ? { name: el.alt.slice(0, 60) } : {}), ...(radius > 0.5 ? { radius: round(radius) } : {}) })
        if (land) parts.push({ kind: 'end' })
        return
      }
      if (el.tagName === 'svg') {
        const copy = el.cloneNode(true)
        for (const use of copy.querySelectorAll('use')) { const id = use.getAttribute('href') ?? use.getAttribute('xlink:href'); const target = id && id[0] === '#' ? document.getElementById(id.slice(1)) : null; if (target) { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = target.innerHTML; if (target.tagName === 'symbol' && !copy.getAttribute('viewBox') && target.getAttribute('viewBox')) copy.setAttribute('viewBox', target.getAttribute('viewBox')); use.replaceWith(g) } }
        for (const bad of copy.querySelectorAll('script,foreignObject,style,title')) bad.remove()
        copy.removeAttribute('class'); copy.removeAttribute('style')
        copy.setAttribute('x', round(box.x)); copy.setAttribute('y', round(box.y)); copy.setAttribute('width', round(box.w)); copy.setAttribute('height', round(box.h))
        if (!copy.getAttribute('fill') && seen(s.fill)) copy.setAttribute('fill', s.fill)
        const drawn = new XMLSerializer().serializeToString(copy).replace(/currentColor/gi, s.color)
        if (drawn.length < 20000) parts.push({ kind: 'icon', ...place, from: drawn })
        if (land) parts.push({ kind: 'end' })
        return
      }
      if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(?:hidden|password|checkbox|radio|range|file|color)$/.test(el.type)) {
        const hint = !el.value && el.placeholder ? getComputedStyle(el, '::placeholder').color : s.color
        const said = el.tagName === 'SELECT' ? el.selectedOptions[0]?.text ?? '' : /^(?:submit|button|reset)$/.test(el.type) ? el.value : el.placeholder ?? ''
        const size = parseFloat(s.fontSize), wide = (pen.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily, pen.measureText(said).width)
        const left = /^(?:submit|button|reset)$/.test(el.type) || s.textAlign === 'center' ? box.x + (box.w - wide) / 2 : box.x + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth)
        const middle = el.tagName === 'TEXTAREA' ? box.y + parseFloat(s.paddingTop) + size * 0.7 : box.y + box.h / 2
        letters(said, new DOMRect(left - scrollX, middle - size * 0.6 - scrollY, wide, size * 1.2), new Proxy(s, { get: (of, key) => (key === 'color' ? hint : of[key]) }), clip)
        if (land) parts.push({ kind: 'end' })
        return
      }
    }
    // What a box hides beyond its edge (the other slides of a carousel) is not on the page.
    const inner = s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.clipPath !== 'none' ? shown : clip
    if (inner.w > 0.5 && inner.h > 0.5) for (const node of (el.shadowRoot ?? el).childNodes) { if (node.nodeType === 3) { if (s.visibility === 'visible') words(node, s, inner) } else if (node.nodeType === 1) visit(node, inner, false) }
    if (land) { const last = parts.at(-1); if (last.kind === 'group') parts.pop(); else parts.push({ kind: 'end' }) }
  }
  const page = { x: 0, y: 0, w: width, h: height }
  if (document.body) visit(document.body, page, true)
  for (const [el, clip] of later.splice(0)) visit(el, page, true)
  const under = [document.body, document.documentElement].map((el) => el && getComputedStyle(el).backgroundColor).find((color) => color && seen(color))
  return { title: document.title, width, height, background: under ?? 'rgb(255, 255, 255)', parts }
})()`

const escaped = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '')

/** "rgba(0, 0, 0, 0.5)": the colour and how much of it, apart: design apps read `fill-opacity`, not every one an rgba(). */
function ink(name: 'fill' | 'stroke', color: string): string {
  const [r = 0, g = 0, b = 0, a = 1] = (/^rgba?\(([^)]+)\)/.exec(color)?.[1] ?? '').split(/[,/ ]+/).filter(Boolean).map(Number)
  if (!/^rgba?\(/.test(color)) return `${name}="${escaped(color)}"`
  const hex = [r, g, b].map((one) => Math.max(0, Math.min(255, Math.round(one))).toString(16).padStart(2, '0')).join('')
  return `${name}="#${hex}"${a < 1 ? ` ${name}-opacity="${Math.round(a * 100) / 100}"` : ''}`
}

const GENERIC = /^(?:-apple-system|blinkmacsystemfont|system-ui|ui-sans-serif|sans-serif|serif|monospace|ui-monospace|inherit|initial)$/i
const family = (fonts: string): string => fonts.split(',').map((one) => one.trim().replace(/^["']|["']$/g, '')).find((one) => one && !GENERIC.test(one)) ?? 'Inter'

/** Which part of the photo stands for a picture that has no address, or could not be fetched. */
export const shotKey = ({ x = 0, y = 0, w = 0, h = 0 }: PagePart): string => `${x},${y},${w},${h}`

/** `pictures`: the data of each picture, by its address or its place; one without is a grey place. */
export function pageSvg({ title, width, height, background, parts }: PageParts, pictures: ReadonlyMap<string, string> = new Map()): string {
  const body: string[] = []
  let open = 0
  for (const part of parts) {
    const place = `x="${part.x ?? 0}" y="${part.y ?? 0}"`
    const area = `${place} width="${part.w ?? 0}" height="${part.h ?? 0}"${part.radius ? ` rx="${part.radius}"` : ''}`
    if (part.kind === 'group') {
      open += 1
      body.push(`<g id="${escaped(part.name ?? 'group')}">`)
    } else if (part.kind === 'end') {
      if (open > 0) body.push('</g>')
      open = Math.max(0, open - 1)
    } else if (part.kind === 'box') {
      body.push(`<rect ${area} ${part.fill ? ink('fill', part.fill) : 'fill="none"'}${part.stroke ? ` ${ink('stroke', part.stroke)} stroke-width="${part.strokeWidth ?? 1}"` : ''}/>`)
    } else if (part.kind === 'icon') {
      body.push(part.from ?? '')
    } else if (part.kind === 'image') {
      const data = (part.from ? pictures.get(part.from) : undefined) ?? pictures.get(shotKey(part))
      body.push(data ? `<image ${area.replace(/ rx="[^"]*"/, '')} preserveAspectRatio="xMidYMid slice" href="${data}"/>` : `<rect ${area}${part.name ? ` id="${escaped(part.name)}"` : ''} fill="#e5e7eb"/>`)
    } else {
      const style = `${part.italic ? ' font-style="italic"' : ''}${part.underline ? ' text-decoration="underline"' : ''}${part.spacing ? ` letter-spacing="${part.spacing}"` : ''}`
      body.push(`<text ${place} font-family="${escaped(family(part.font ?? ''))}" font-size="${part.size ?? 16}" font-weight="${escaped(part.weight ?? '400')}"${style} ${ink('fill', part.fill ?? 'rgb(0, 0, 0)')} xml:space="preserve">${escaped(part.text ?? '')}</text>`)
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${escaped(title.slice(0, 60) || 'page')}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none"><rect width="${width}" height="${height}" ${ink('fill', background)}/>${body.join('')}${'</g>'.repeat(open)}</svg>`
}
