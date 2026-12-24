// The walk over an app's accessibility tree that lists what can be used on screen (TASK-57 wave 7). Kept apart from the
// Accessibility API so it can be run on recorded trees: a scrolled web page is 4,000-40,000 nodes, nearly all of them
// off screen, and taking them in order found 1 of the 48 controls in view.
import CoreGraphics
import Foundation

struct WalkNode<Element> {
  var role = ""
  var subrole = ""
  var title: String?
  var about: String?
  var enabled = true
  var frame: CGRect?
  var children: [Element] = []
  /** Part of a web page, not of the app's own window. */
  var inPage = false
  /** The dialog or sheet it is in: its number in this walk, from 1. */
  var dialog: Int?
}

struct WalkRoot<Element> {
  let element: Element
  /** What it is drawn in; nil for a menu or a dialog, which may stand outside the window. */
  let clip: CGRect?
}

struct WalkLimits {
  var controls = 250
  /** Elements asked about: each one is a round trip to the app. */
  var reads = 1500
  /** Of those, how many may go to containers that are off screen themselves. */
  var offScreenReads = 100
  var until: () -> Bool = { false }
}

private struct WalkStep<Element> {
  let element: Element
  let clip: CGRect?
  let inPage: Bool
  var dialog: Int?
  let depth: Int
  /** What it is in, as drawn. */
  let holder: CGRect?
}

/** A menu, a dialog or a popover is drawn over the window it belongs to, and beyond its edges. */
let floatingRoles: Set<String> = ["AXMenu", "AXPopover", "AXSheet", "AXDialog"]

/** Asks for an answer before the rest goes on: a sheet, a dialog of the app, or one drawn by a page. */
func isDialog(role: String, subrole: String) -> Bool {
  role == "AXSheet" || role == "AXDialog" || subrole == "AXApplicationDialog" || subrole == "AXApplicationAlertDialog"
}

/**
 * Goes through the tree breadth first, on screen before off screen. A container out of view waits, the shallowest first:
 * a header that stays in place, or all of a page taller than its own body, can be inside one. In a list or page with
 * more than 60 children the part in view is found by halving.
 *
 * `read` gives a node, `place` only its frame, `take` gets each element whose middle is in view and says whether it was listed.
 */
func walkTree<Element: Hashable>(
  roots: [WalkRoot<Element>],
  limits: WalkLimits = WalkLimits(),
  read: (Element, _ inPage: Bool) -> WalkNode<Element>?,
  place: (Element) -> CGRect?,
  take: (Element, WalkNode<Element>) -> Bool
) {
  var queue = roots.map { WalkStep(element: $0.element, clip: $0.clip, inPage: false, depth: 0, holder: nil) }
  var cursor = 0
  var waiting: [(step: WalkStep<Element>, node: WalkNode<Element>)] = []
  var seen = Set<Element>()
  var places: [Element: CGRect] = [:]
  var reads = 0
  var listed = 0
  var offScreenFrom: Int?
  var dialogs = 0

  func frame(_ element: Element) -> CGRect? {
    if let known = places[element] { return known.isNull ? nil : known }
    reads += 1
    let found = place(element)
    places[element] = found ?? .null
    return found
  }

  /** The first child from `from` on that is at or past the point the test asks about. */
  func edge(_ children: [Element], from: Int, _ past: (CGRect) -> Bool) -> Int {
    var low = from
    var high = children.count
    while low < high {
      let middle = (low + high) / 2
      var probe = middle
      var at: CGRect?
      while probe < high {
        if let found = frame(children[probe]), isPlaced(found) { at = found; break }
        probe += 1
      }
      guard let place = at else { high = middle; continue }
      if past(place) { high = middle } else { low = probe + 1 }
    }
    return low
  }

  func inView(_ children: [Element], _ clip: CGRect?) -> ArraySlice<Element> {
    guard children.count > 60, let clip = clip, !clip.isNull else { return children.prefix(400) }
    // Two neighbours at each of 11 places: rows in no order must not look as if they ran down the page.
    var samples: [CGRect] = []
    for part in 0...10 {
      let at = part * (children.count - 2) / 10
      for child in children[at...(at + 1)] { if let place = frame(child), isPlaced(place) { samples.append(place) } }
    }
    guard samples.count >= 4, zip(samples, samples.dropFirst()).allSatisfy({ $0.minY <= $1.minY + 4 }) else { return children.prefix(400) }
    let first = edge(children, from: 0) { $0.maxY > clip.minY }
    let last = edge(children, from: first) { $0.minY >= clip.maxY }
    // The first and last few always: a header or a footer that stays in place is often one of them.
    let part = max(0, first - 3)..<min(children.count, last + 3)
    let head = children.prefix(min(4, part.lowerBound))
    let tail = children.suffix(min(4, children.count - part.upperBound))
    return ArraySlice(Array(head) + Array(children[part]) + Array(tail))
  }

  func open(_ step: WalkStep<Element>, _ node: WalkNode<Element>) {
    var clip = floatingRoles.contains(node.role) ? nil : step.clip
    if node.role == "AXScrollArea", let frame = node.frame { clip = clip.map { $0.intersection(frame) } ?? frame }
    // A page is seen through the view that holds it: its own frame may move along as it scrolls.
    if node.role == "AXWebArea", !step.inPage, let view = step.holder, view.width > 40, view.height > 40 { clip = clip.map { $0.intersection(view) } ?? view }
    var dialog = step.dialog
    if isDialog(role: node.role, subrole: node.subrole) {
      dialogs += 1
      dialog = dialogs
    }
    var node = node
    node.dialog = dialog
    if let frame = node.frame, frame.width > 4, frame.height > 4,
       clip.map({ $0.contains(CGPoint(x: frame.midX, y: frame.midY)) }) ?? true,
       take(step.element, node) {
      listed += 1
    }
    let inPage = step.inPage || node.role == "AXWebArea"
    for child in inView(node.children, clip) { queue.append(WalkStep(element: child, clip: clip, inPage: inPage, dialog: dialog, depth: step.depth + 1, holder: node.frame)) }
  }

  while listed < limits.controls, reads < limits.reads, !limits.until() {
    if cursor < queue.count {
      let step = queue[cursor]
      cursor += 1
      guard seen.insert(step.element).inserted else { continue }
      reads += 1
      guard let node = read(step.element, step.inPage) else { continue }
      // One with no size of its own ("display: contents") says nothing about what is in it. One cut down to a line at the
      // edge is out of view: gone into, the hidden text of a long page used up every read, and the links beside it were missed.
      if step.depth > 0, node.role != "AXWebArea", !floatingRoles.contains(node.role), let clip = step.clip, let frame = node.frame, isPlaced(frame),
         isLine(frame) ? isAtEdge(frame, of: clip) : !frame.intersects(clip) {
        waiting.append((step, node))
        continue
      }
      open(step, node)
    } else {
      let from = offScreenFrom ?? reads
      offScreenFrom = from
      guard reads - from <= limits.offScreenReads, let next = waiting.indices.min(by: { (waiting[$0].step.depth, $0) < (waiting[$1].step.depth, $1) }) else { break }
      let (step, node) = waiting.remove(at: next)
      open(step, node)
    }
  }
}

/** Names as they are compared: "Issues (5k+)" and "issues 5k" are one. */
func plainName(_ text: String) -> String {
  text.lowercased().split { !$0.isLetter && !$0.isNumber }.joined(separator: " ")
}

/** The control has this name, or this name and a count: "Issues" is also "Issues (5k+)". */
func hasName(_ own: String, _ said: String) -> (exact: Bool, counted: Bool) {
  // "Release history. Focus will be moved to the release history panel." is called by its first sentence.
  let first = own.range(of: ". ").map { plainName(String(own[..<$0.lowerBound])) }
  let own = plainName(own)
  let said = plainName(said)
  guard !said.isEmpty else { return (false, false) }
  let counted = own.hasPrefix(said + " ") && own.dropFirst(said.count + 1).split(separator: " ").allSatisfy { $0.first?.isNumber == true }
  // A long name is told to the model cut short, and comes back so.
  return (own == said || (said.count >= 40 && own.hasPrefix(said)), counted || first == said)
}

/**
 * Goes through everything under `roots`, in view or not; false when it was cut short.
 * `search` lets the app look through a part of its tree itself (a web page); nil when it cannot, and the walk goes in.
 */
func searchTree<Element: Hashable>(
  _ roots: [Element],
  reads limit: Int = 6000,
  until: () -> Bool = { false },
  read: (Element) -> WalkNode<Element>?,
  search: (Element, WalkNode<Element>) -> [Element]? = { _, _ in nil },
  take: (Element, WalkNode<Element>) -> Void
) -> Bool {
  var queue = roots
  var cursor = 0
  var reads = 0
  var seen = Set<Element>()
  while cursor < queue.count, reads < limit, !until() {
    let element = queue[cursor]
    cursor += 1
    guard seen.insert(element).inserted else { continue }
    reads += 1
    guard let node = read(element) else { continue }
    take(element, node)
    if let found = search(element, node) {
      for hit in found where seen.insert(hit).inserted {
        if reads >= limit || until() { return false }
        reads += 1
        if let node = read(hit) { take(hit, node) }
      }
    } else {
      queue.append(contentsOf: node.children.prefix(2000))
    }
  }
  return cursor >= queue.count
}

/** It has a place, if only as a line: 0 × 0 is no place at all. */
func isPlaced(_ frame: CGRect) -> Bool { max(frame.width, frame.height) > 1 }

private func isLine(_ frame: CGRect) -> Bool { min(frame.width, frame.height) <= 1 }

private func isAtEdge(_ frame: CGRect, of clip: CGRect) -> Bool {
  frame.minY >= clip.maxY - 1 || frame.maxY <= clip.minY + 1 || frame.minX >= clip.maxX - 1 || frame.maxX <= clip.minX + 1
}

/** Chrome cuts what is out of view down to the edge of the window, so one side of it is 0. What is only for screen readers is 1 × 1. */
func hasSize(_ frame: CGRect) -> Bool { max(frame.width, frame.height) > 4 }

/** Every control of this name in the tree, in view or not: a name with a count only when none has just the name. */
func findNamed<Element: Hashable>(
  _ said: String,
  roots: [Element],
  reads limit: Int = 6000,
  until: () -> Bool = { false },
  read: (Element) -> WalkNode<Element>?,
  name: (Element, WalkNode<Element>) -> String?,
  search: (Element, WalkNode<Element>) -> [Element]? = { _, _ in nil }
) -> [Element] {
  var exact: [Element] = []
  var counted: [Element] = []
  var rows = Set<Element>()
  let whole = searchTree(roots, reads: limit, until: until, read: read, search: search) { element, node in
    guard node.enabled, let frame = node.frame, hasSize(frame), let own = name(element, node) else { return }
    let same = hasName(own, said)
    if node.role == "AXRow" { rows.insert(element) }
    if same.exact { exact.append(element) } else if same.counted { counted.append(element) }
  }
  // Cut short, one match may not be the only one.
  guard whole else { return [] }
  let found = exact.isEmpty ? counted : exact
  // A row is called by the text in it: next to the link of that name in it, it is not a second one.
  let inside = found.filter { !rows.contains($0) }
  return inside.isEmpty ? found : inside
}

/**
 * How much of a break there is between two things that follow each other on a page: a new card of a grid goes up again, one of a list
 * begins some way below. On one line things belong together, however far apart (the name on the left, its button on the right).
 */
func breakBetween(_ one: CGRect, _ next: CGRect) -> CGFloat {
  if next.maxY <= one.minY + 4, next.minX > one.minX { return 1000 }
  if next.minY >= one.maxY - 4 { return max(0, next.minY - one.maxY) + 1 }
  return max(0, next.minX - one.maxX) * 0.02
}

/**
 * A browser leaves out boxes that say nothing by themselves, so the cards of a shop come as one long run: name, price, "−", "1", "+",
 * "Add", name, price, … Which of these belong to each `mark`, the control all cards have ("+"): `shapes` is what kind of thing each
 * one is. What stands between two marks most often is the end of one card and the beginning of the next; where it is cut is told by
 * the first card, which has nothing like it before, and the last one, with nothing like it after. When that leaves a choice, by the
 * places on the page (`places`). A card with something missing or added (sold out, a badge) is cut where a usual one would begin.
 * Nil when it is no such run: then nothing is guessed.
 */
func cardsAround(_ marks: [Int], shapes: [String], places: (Int) -> CGRect? = { _ in nil }) -> [Int: Range<Int>]? {
  guard marks.count > 1, let first = marks.first, let last = marks.last else { return nil }
  var often: [[String]: [Int]] = [:]
  for (one, next) in zip(marks, marks.dropFirst()) where next - one > 1 { often[Array(shapes[(one + 1)..<next]), default: []].append(one) }
  guard let (usual, regular) = often.min(by: { ($1.value.count, $0.key.count) < ($0.value.count, $1.key.count) }), usual.count <= 40 else { return nil }
  let size = usual.count
  var before = 0
  while before < size, first - before > 0, shapes[first - before - 1] == usual[size - before - 1] { before += 1 }
  var after = 0
  while after < size, last + after + 1 < shapes.count, shapes[last + after + 1] == usual[after] { after += 1 }
  guard before + after >= size else { return nil }
  // So many of a card stand before its mark.
  var ahead = before
  if before + after > size {
    var best: (ahead: Int, gap: CGFloat)?
    for count in (size - after)...before {
      let cut = regular.compactMap { mark -> CGFloat? in
        guard let one = places(mark + size - count), let next = places(mark + size - count + 1) else { return nil }
        return breakBetween(one, next)
      }
      guard !cut.isEmpty else { continue }
      let gap = cut.reduce(0, +) / CGFloat(cut.count)
      if best.map({ gap > $0.gap }) ?? true { best = (count, gap) }
    }
    guard let found = best, found.gap > 1 else { return nil }
    ahead = found.ahead
  }
  let (start, rest) = (Array(usual.suffix(ahead)), Array(usual.prefix(size - ahead)))
  var cards: [Int: Range<Int>] = [:]
  for (index, mark) in marks.enumerated() {
    let from = index == 0 ? 0 : marks[index - 1] + 1
    let end = index == marks.count - 1 ? shapes.count : marks[index + 1]
    var to = mark + 1
    while to < end, to - mark - 1 < rest.count, shapes[to] == rest[to - mark - 1] { to += 1 }
    if ahead == 0 { cards[mark] = mark..<to; continue }
    if mark - from >= ahead, Array(shapes[(mark - ahead)..<mark]) == start { cards[mark] = (mark - ahead)..<to; continue }
    if let at = (from..<mark).last(where: { shapes[$0] == start[0] && (ahead == 1 || ($0 + 1 < mark && shapes[$0 + 1] == start[1])) }) { cards[mark] = at..<to }
  }
  return cards
}
