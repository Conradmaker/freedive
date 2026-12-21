// Freedive speech: Apple's on-device speech recognition (SpeechAnalyzer, macOS 26) for the mic. No key, no
// download Freedive manages, and nothing leaves the Mac. Measured 12-20 on 14 spoken Korean requests: 11/14
// word for word in about 0.09 s each, where local Whisper base got 4/14 in 0.62 s.
// Reads one JSON request per line on stdin: {"id":1,"locale":"ko-KR","pcm":"<base64 16-bit mono 16 kHz>"}
// (or {"id":1,"locale":"ko-KR","warm":true} to load the model), and writes one JSON answer per line:
// {"id":1,"text":"…"} or {"id":1,"error":"…"}. The first line it writes is {"ready":true}.
@preconcurrency import AVFoundation
import Foundation
import Speech

struct Request: Decodable {
  let id: Int
  let locale: String
  let pcm: String?
  let warm: Bool?
}

actor Recognizer {
  private var locales: [String: Locale] = [:]
  private var installed: Set<String> = []
  private var preferredFormats: [String: AVAudioFormat] = [:]

  /// The locale SpeechTranscriber has for this language, its model installed (Apple downloads it once).
  func locale(for identifier: String) async throws -> Locale? {
    if let known = locales[identifier] { return known }
    guard let supported = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: identifier)) else {
      return nil
    }
    locales[identifier] = supported
    return supported
  }

  func transcriber(for locale: Locale) async throws -> SpeechTranscriber {
    let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [], attributeOptions: [])
    if !installed.contains(locale.identifier) {
      // Asking for an install request costs about 2.6 s even when the model is there: ask only when it is not.
      let present = await SpeechTranscriber.installedLocales.contains { $0.identifier(.bcp47) == locale.identifier(.bcp47) }
      if !present, let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
        try await request.downloadAndInstall()
      }
      installed.insert(locale.identifier)
    }
    return transcriber
  }

  func preferredFormat(for locale: Locale, transcriber: SpeechTranscriber) async -> AVAudioFormat? {
    if let cached = preferredFormats[locale.identifier] { return cached }
    if let best = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) {
      preferredFormats[locale.identifier] = best
      return best
    }
    return nil
  }
}

func buffer(from pcm: Data) -> AVAudioPCMBuffer? {
  let samples = pcm.count / 2
  guard samples > 0,
    let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false),
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples))
  else { return nil }
  buffer.frameLength = AVAudioFrameCount(samples)
  pcm.withUnsafeBytes { raw in
    if let source = raw.baseAddress, let target = buffer.int16ChannelData?[0] {
      memcpy(target, source, samples * 2)
    }
  }
  return buffer
}

func reply(_ object: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: object), let line = String(data: data, encoding: .utf8) else { return }
  print(line)
  fflush(stdout)
}

let analyzerOptions = SpeechAnalyzer.Options(priority: .userInitiated, modelRetention: .processLifetime)

func transcribe(_ pcm: Data, locale: Locale, recognizer: Recognizer) async throws -> String {
  let transcriber = try await recognizer.transcriber(for: locale)
  // Keep the model loaded for the life of this helper and run as work a person waits for: with the default
  // options the next request after a few idle seconds (the brain's turn) took 0.6-0.72 s instead of 0.12-0.16 s.
  let analyzer = SpeechAnalyzer(modules: [transcriber], options: analyzerOptions)
  guard let audio = buffer(from: pcm) else { return "" }
  // Cache preferred format per locale to skip repeated format negotiation on every utterance.
  let preferred = await recognizer.preferredFormat(for: locale, transcriber: transcriber)
  var input = audio
  if let preferred, preferred != audio.format, let converter = AVAudioConverter(from: audio.format, to: preferred) {
    let capacity = AVAudioFrameCount(Double(audio.frameLength) * preferred.sampleRate / audio.format.sampleRate) + 1024
    if let converted = AVAudioPCMBuffer(pcmFormat: preferred, frameCapacity: capacity) {
      var fed = false
      var failure: NSError?
      converter.convert(to: converted, error: &failure) { _, status in
        if fed {
          status.pointee = .endOfStream
          return nil
        }
        fed = true
        status.pointee = .haveData
        return audio
      }
      if failure == nil { input = converted }
    }
  }
  let (stream, feed) = AsyncStream<AnalyzerInput>.makeStream()
  async let text: String = transcriber.results.reduce("") { $0 + String($1.text.characters) }
  try await analyzer.start(inputSequence: stream)
  feed.yield(AnalyzerInput(buffer: input))
  feed.finish()
  try await analyzer.finalizeAndFinishThroughEndOfInput()
  return try await text.trimmingCharacters(in: .whitespacesAndNewlines)
}

@main
struct FreediveSpeech {
  static func main() async {
    guard SpeechTranscriber.isAvailable else {
      reply(["ready": false])
      return
    }
    reply(["ready": true])
    let recognizer = Recognizer()
    while let line = readLine() {
      guard let data = line.data(using: .utf8), let req = try? JSONDecoder().decode(Request.self, from: data) else { continue }
      do {
        guard let locale = try await recognizer.locale(for: req.locale) else {
          reply(["id": req.id, "error": "unsupported language"])
          continue
        }
        if req.warm == true {
          // The first transcription loads the model (about 0.85 s): do it now, on a moment of silence.
          _ = try await transcribe(Data(count: 16000), locale: locale, recognizer: recognizer)
          reply(["id": req.id, "text": ""])
          continue
        }
        guard let pcm = req.pcm.flatMap({ Data(base64Encoded: $0) }) else {
          reply(["id": req.id, "error": "no audio"])
          continue
        }
        reply(["id": req.id, "text": try await transcribe(pcm, locale: locale, recognizer: recognizer)])
      } catch {
        reply(["id": req.id, "error": String(String(describing: error).prefix(120))])
      }
    }
  }
}
