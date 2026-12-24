// Runs the walk of native/ax-walk.swift on trees given as JSON lines, for tests: a recorded or a made-up page, no screen
// and no Accessibility permission needed. In: {"root","clip":[x,y,w,h],"nodes":{id:{"role","label"?,"box"?,"kids"}}}.
// With "shapes" and "marks" instead: the cards of a run, as {"cards":{mark:[from,to]}}, {} where it is none; "places" is a box for each.
// Out: {"listed":[id],"dialogs":{id:n},"reads":n}; with "find" in the tree, every control of that name instead; with "all", every control. Not part of the app.
import CoreGraphics
import Foundation

private struct Item: Decodable {
  let role: String
  let subrole: String?
  let label: String?
  let box: [Double]?
  let kids: [String]
}

private struct Tree: Decodable {
  let root: String
  let clip: [Double]
  let nodes: [String: Item]
  let controls: Int?
  let find: String?
  let all: Bool?
}

private struct Run: Decodable {
  let shapes: [String]
  let marks: [Int]
  let places: [[Double]]?
}

private let usable: Set<String> = [
  "AXButton", "AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXLink", "AXMenuItem", "AXMenuButton", "AXCheckBox",
  "AXRadioButton", "AXPopUpButton", "AXSlider", "AXSwitch", "AXIncrementor", "AXDisclosureTriangle", "AXRow"
]

@main
struct WalkJson {
  static func main() {
    while let line = readLine(strippingNewline: true) {
      if let run = try? JSONDecoder().decode(Run.self, from: Data(line.utf8)) {
        let cards = cardsAround(run.marks, shapes: run.shapes, places: { at in run.places.map { CGRect(x: $0[at][0], y: $0[at][1], width: $0[at][2], height: $0[at][3]) } })
        let out: [String: Any] = cards.map { ["cards": Dictionary(uniqueKeysWithValues: $0.map { (String($0.key), [$0.value.lowerBound, $0.value.upperBound]) })] } ?? [:]
        print(String(data: (try? JSONSerialization.data(withJSONObject: out)) ?? Data("{}".utf8), encoding: .utf8)!)
        fflush(stdout)
        continue
      }
      guard let tree = try? JSONDecoder().decode(Tree.self, from: Data(line.utf8)) else { print("{}"); fflush(stdout); continue }
      func rect(_ box: [Double]?) -> CGRect? { box.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) } }
      var listed: [String] = []
      var dialogs: [String: Int] = [:]
      var reads = 0
      if tree.all == true {
        _ = searchTree(
          [tree.root],
          reads: 60_000,
          read: { id in
            reads += 1
            return tree.nodes[id].map { WalkNode(role: $0.role, subrole: $0.subrole ?? "", title: $0.label, frame: rect($0.box), children: $0.kids) }
          },
          take: { id, node in if usable.contains(node.role), node.title != nil, node.frame != nil { listed.append(id) } }
        )
      } else if let said = tree.find {
        listed = findNamed(
          said, roots: [tree.root], reads: 60_000,
          read: { id in
            reads += 1
            return tree.nodes[id].map { WalkNode(role: $0.role, subrole: $0.subrole ?? "", title: $0.label, frame: rect($0.box), children: $0.kids) }
          },
          name: { _, node in usable.contains(node.role) ? node.title : nil }
        )
      } else {
      var limits = WalkLimits()
      if let controls = tree.controls { limits.controls = controls }
      walkTree(
        roots: [WalkRoot(element: tree.root, clip: rect(tree.clip))], limits: limits,
        read: { id, _ in
          reads += 1
          return tree.nodes[id].map { WalkNode(role: $0.role, subrole: $0.subrole ?? "", title: $0.label, frame: rect($0.box), children: $0.kids) }
        },
        place: { id in reads += 1; return rect(tree.nodes[id]?.box) },
        take: { id, node in
          guard usable.contains(node.role), node.title != nil else { return false }
          listed.append(id)
          if let dialog = node.dialog { dialogs[id] = dialog }
          return true
        }
      )
      }
      let out = try! JSONSerialization.data(withJSONObject: ["listed": listed, "dialogs": dialogs, "reads": reads] as [String: Any])
      print(String(decoding: out, as: UTF8.self))
      fflush(stdout)
    }
  }
}
