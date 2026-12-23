// Runs the walk of native/ax-walk.swift on trees given as JSON lines, for tests: a recorded or a made-up page, no screen
// and no Accessibility permission needed. In: {"root","clip":[x,y,w,h],"nodes":{id:{"role","label"?,"box"?,"kids"}}}.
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

private let usable: Set<String> = [
  "AXButton", "AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXLink", "AXMenuItem", "AXMenuButton", "AXCheckBox",
  "AXRadioButton", "AXPopUpButton", "AXSlider", "AXSwitch", "AXIncrementor", "AXDisclosureTriangle", "AXRow"
]

@main
struct WalkJson {
  static func main() {
    while let line = readLine(strippingNewline: true) {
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
