// Freedive control names: "마이크 눌러줘" names a control; the screen lists "Microphone". Apple's on-device
// model gives the English label a Mac app would show for the name. Freedive itself matches it against the
// controls on screen and decides it is a click, so a name with no such control never clicks anything.
// It also says in a few words what somebody wants the computer to do ("손에 밀가루 묻어서 그러는데 이거 잠깐만 세워줘" →
// "Stop video"), which Freedive only believes when the person's own words name the same thing (TASK-92).
// Reads one JSON request per line on stdin, writes one JSON answer per line on stdout; answers may come out of order.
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
  let name: String?
  let said: String?
  let scene: String?
}

enum Kind: String {
  case names, short
  var instructions: String {
    switch self {
    case .names:
      return """
      The user named a button, tab, link or field on their Mac in some language. Give the English label a Mac app \
      would most likely show for it (for example 마이크 → Microphone, 보내기 → Send, 받은편지함 → Inbox).
      """
    // No examples here: the model copied them as answers.
    case .short:
      return """
      You hear what a person says while using a computer. They may also talk to themselves or say why they want \
      something. Write only what the computer should do now, as one short plain English command. If they ask the \
      computer for nothing, write: nothing
      """
    }
  }
}

/// One prewarmed session per kind, handed out once: a session's context never grows.
actor Sessions {
  let model: SystemLanguageModel
  private var ready: [Kind: LanguageModelSession] = [:]
  init(model: SystemLanguageModel) { self.model = model }
  func take(_ kind: Kind) -> LanguageModelSession {
    let session = ready.removeValue(forKey: kind) ?? LanguageModelSession(model: model, instructions: kind.instructions)
    return session
  }
  func prepare(_ kind: Kind) {
    guard ready[kind] == nil else { return }
    let session = LanguageModelSession(model: model, instructions: kind.instructions)
    session.prewarm()
    ready[kind] = session
  }
}

/// Lines from several tasks, whole.
let output = NSLock()
func write(_ out: [String: Any]) {
  guard let json = try? JSONSerialization.data(withJSONObject: out), let text = String(data: json, encoding: .utf8) else { return }
  output.lock()
  print(text)
  fflush(stdout)
  output.unlock()
}

@main
struct QuickDecide {
  static func main() async {
    let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)
    guard case .available = model.availability, let schema = try? namesSchema() else {
      print("{\"ready\":false}")
      fflush(stdout)
      return
    }
    let sessions = Sessions(model: model)
    await sessions.prepare(.names)
    print("{\"ready\":true}")
    fflush(stdout)
    while let line = readLine() {
      guard let data = line.data(using: .utf8), let req = try? JSONDecoder().decode(Request.self, from: data) else { continue }
      let kind: Kind = req.said != nil ? .short : .names
      let session = await sessions.take(kind)
      // Detached: the main actor sits in readLine.
      Task.detached {
        var out: [String: Any] = ["id": req.id]
        do {
          if kind == .names {
            let answer = try await session.respond(to: "Control name: \(req.name ?? "")", schema: schema, options: GenerationOptions(sampling: .greedy))
            out["english"] = (try? answer.content.value([String].self, forProperty: "english")) ?? []
          } else {
            let prompt = "On screen: \(req.scene ?? "an app").\nThe person says: \(req.said ?? "")"
            let answer = try await session.respond(to: prompt, options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 24))
            out["short"] = answer.content
          }
        } catch {
          if kind == .names { out["english"] = [String]() } else { out["short"] = "" }
          out["error"] = String(describing: error).prefix(120).description
        }
        write(out)
        await sessions.prepare(kind)
      }
    }
  }
}
