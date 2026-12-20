// Freedive control names: "마이크 눌러줘" names a control; the screen lists "Microphone". Apple's on-device
// model gives the English label a Mac app would show for the name. Freedive itself matches it against the
// controls on screen and decides it is a click, so a name with no such control never clicks anything.
// Reads one JSON request per line on stdin, writes one JSON answer per line on stdout.
import Foundation
import FoundationModels

// Built at run time: the @Generable macro needs full Xcode, and this builds with the Command Line Tools.
func namesSchema() throws -> GenerationSchema {
  let root = DynamicGenerationSchema(
    name: "Names",
    properties: [
      DynamicGenerationSchema.Property(
        name: "english",
        description: "Up to three English words a Mac app would use as the label of this control, most likely first.",
        schema: DynamicGenerationSchema(arrayOf: DynamicGenerationSchema(type: String.self), maximumElements: 3)
      )
    ]
  )
  return try GenerationSchema(root: root, dependencies: [])
}

struct Request: Decodable {
  let id: Int
  let name: String
}

let instructions = """
The user named a button, tab, link or field on their Mac in some language. Give the English label a Mac app \
would most likely show for it (for example 마이크 → Microphone, 보내기 → Send, 받은편지함 → Inbox).
"""

@main
struct QuickDecide {
  static func main() async {
    let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)
    guard case .available = model.availability else {
      print("{\"ready\":false}")
      fflush(stdout)
      return
    }
    guard let schema = try? namesSchema() else {
      print("{\"ready\":false}")
      fflush(stdout)
      return
    }
    // Reuse the prewarmed session for the incoming request, then immediately prewarm
    // a fresh session for the next request so context never grows while keeping hits warm.
    var warmSession = LanguageModelSession(model: model, instructions: instructions)
    warmSession.prewarm()
    print("{\"ready\":true}")
    fflush(stdout)
    while let line = readLine() {
      guard let data = line.data(using: .utf8), let req = try? JSONDecoder().decode(Request.self, from: data) else { continue }
      let prompt = "Control name: \(req.name)"
      var out: [String: Any] = ["id": req.id]
      let session = warmSession
      warmSession = LanguageModelSession(model: model, instructions: instructions)
      do {
        let answer = try await session.respond(to: prompt, schema: schema, options: GenerationOptions(sampling: .greedy))
        out["english"] = (try? answer.content.value([String].self, forProperty: "english")) ?? []
      } catch {
        out["english"] = [String]()
        out["error"] = String(describing: error).prefix(120)
      }
      if let json = try? JSONSerialization.data(withJSONObject: out), let text = String(data: json, encoding: .utf8) {
        print(text)
        fflush(stdout)
      }
      warmSession.prewarm()
    }
  }
}
