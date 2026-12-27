// Freedive speech: Apple's on-device speech recognition (SpeechAnalyzer, macOS 26) for the mic. No key, no
// download Freedive manages, and nothing leaves the Mac. Measured 12-20 on 14 spoken Korean requests: 11/14
// word for word in about 0.09 s each, where local Whisper base got 4/14 in 0.62 s.
// Reads one JSON request per line on stdin: {"id":1,"locale":"ko-KR","pcm":"<base64 16-bit mono 16 kHz>"}
// (or {"id":1,"locale":"ko-KR","warm":true} to load the model), and writes one JSON answer per line:
// {"id":1,"text":"…"} or {"id":1,"error":"…"}. The first line it writes is {"ready":true}.
// "also":"en-US" names a second language the person may be speaking: heard doubtfully in the first one, the audio is
// read in both and the surer reading wins. Measured 12-22 on 12 Korean and 8 English requests: in the language spoken
// 0.70-0.98 sure, in the other 0.00-0.43 (Korean read as English) and 0.51-0.78 (English read as Korean), 20 of 20 told apart.
// "again":true (a finished sentence, not the words on their way): heard with some doubt, the clip is read twice more, cut
// close around the words and a little slower, and the surest reading wins. Measured 12-23 on 200 Korean requests in one Mac
// voice at five speeds: names right 154 -> 163 in quiet and 127 -> 136 in noise, about 0.14 s more for one in five to three.
// "others" in an answer: the same clip as it may be read as well, the likeliest first. They take no longer (53-58 ms against 50-56),
// and of 79 short requests the best reading got wrong they had 16 (TASK-98).
// Not used: contextualStrings with the names on screen. They fixed none of the 20 and broke one. Nor DictationTranscriber (Korean
// and English only, and right where these are not once in fifty), nor a language model of our own (macOS 27.3 refuses to build one).
@preconcurrency import AVFoundation
import Foundation
import Speech

struct Request: Decodable {
  let id: Int
  let locale: String
  let pcm: String?
  let warm: Bool?
  let also: String?
  let again: Bool?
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

  /// Its model is on this Mac already: a second language is never downloaded for a guess.
  func isInstalled(_ locale: Locale) async -> Bool {
    if installed.contains(locale.identifier) { return true }
    return await SpeechTranscriber.installedLocales.contains { $0.identifier(.bcp47) == locale.identifier(.bcp47) }
  }

  func transcriber(for locale: Locale) async throws -> SpeechTranscriber {
    let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [.alternativeTranscriptions], attributeOptions: [.transcriptionConfidence])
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

/// Below this the other language is tried; the other one must be at least this sure to be taken.
let doubtful = 0.85
let sureEnough = 0.6

/// A finished sentence less sure than this is read again.
let unsure = 0.88

/// The clip cut to 0.1 s around its words; the same clip where the room is too loud to tell them apart.
func closeCut(_ samples: [Int16]) -> [Int16] {
  let window = 320
  let loud = stride(from: 0, to: samples.count, by: window).map { start -> Double in
    let part = samples[start..<min(samples.count, start + window)]
    return (part.reduce(0.0) { $0 + Double($1) * Double($1) } / Double(part.count)).squareRoot()
  }
  let sorted = loud.sorted()
  guard let top = sorted.isEmpty ? nil : sorted[sorted.count * 9 / 10], let floor = sorted.first else { return samples }
  let voiced = max(floor * 2, top * 0.06)
  guard let first = loud.firstIndex(where: { $0 > voiced }), let last = loud.lastIndex(where: { $0 > voiced }) else { return samples }
  let from = max(0, first * window - 1600)
  let to = min(samples.count, (last + 1) * window + 1600)
  return Array(samples[from..<to])
}

/// The same words about an eighth slower (and lower).
func slower(_ samples: [Int16]) -> [Int16] {
  let step = 0.88
  return (0..<Int(Double(samples.count) / step)).map { index in
    let at = Double(index) * step
    let low = min(samples.count - 1, Int(at))
    let high = min(samples.count - 1, low + 1)
    return Int16(Double(samples[low]) + (Double(samples[high]) - Double(samples[low])) * (at - Double(low)))
  }
}

func bytes(_ samples: [Int16]) -> Data { samples.withUnsafeBytes { Data($0) } }

struct Reading {
  var text = ""
  var sure = 0.0
  /// The same clip read otherwise, the likeliest first.
  var others: [String] = []
}

/// No more other readings than this are worth a look.
let mostOthers = 5

func trimmed(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

/// Whole sentences with one part of them read otherwise.
func otherReadings(_ results: [SpeechTranscriber.Result]) -> [String] {
  let best = results.map { String($0.text.characters) }
  var ranked: [(rank: Int, at: Int, text: String)] = []
  for (at, result) in results.enumerated() {
    for (rank, other) in result.alternatives.enumerated() {
      var whole = best
      whole[at] = String(other.characters)
      ranked.append((rank, at, trimmed(whole.joined())))
    }
  }
  var seen: Set<String> = [trimmed(best.joined()), ""]
  return Array(ranked.sorted { ($0.rank, $0.at) < ($1.rank, $1.at) }.map(\.text).filter { seen.insert($0).inserted }.prefix(mostOthers))
}

func transcribe(_ pcm: Data, locale: Locale, recognizer: Recognizer) async throws -> Reading {
  let transcriber = try await recognizer.transcriber(for: locale)
  // Keep the model loaded for the life of this helper and run as work a person waits for: with the default
  // options the next request after a few idle seconds (the brain's turn) took 0.6-0.72 s instead of 0.12-0.16 s.
  let analyzer = SpeechAnalyzer(modules: [transcriber], options: analyzerOptions)
  guard let audio = buffer(from: pcm) else { return Reading() }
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
  async let heard: [SpeechTranscriber.Result] = transcriber.results.reduce(into: []) { $0.append($1) }
  try await analyzer.start(inputSequence: stream)
  feed.yield(AnalyzerInput(buffer: input))
  feed.finish()
  try await analyzer.finalizeAndFinishThroughEndOfInput()
  let results = try await heard
  let text = results.reduce(AttributedString()) { $0 + $1.text }
  var sum = 0.0
  var letters = 0.0
  for run in text.runs {
    guard let sure = run.transcriptionConfidence else { continue }
    let count = Double(text[run.range].characters.count)
    sum += sure * count
    letters += count
  }
  return Reading(text: trimmed(String(text.characters)), sure: letters > 0 ? sum / letters : 0, others: otherReadings(results))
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
        var first = try await transcribe(pcm, locale: locale, recognizer: recognizer)
        if req.again == true, first.sure < unsure, !first.text.isEmpty {
          var samples = [Int16](repeating: 0, count: pcm.count / 2)
          _ = samples.withUnsafeMutableBytes { pcm.copyBytes(to: $0) }
          for reading in [closeCut(samples), slower(samples)] where reading.count != samples.count {
            guard let next = try? await transcribe(bytes(reading), locale: locale, recognizer: recognizer), !next.text.isEmpty else { continue }
            let (best, less) = next.sure > first.sure ? (next, first) : (first, next)
            // What the other reading heard comes first among the others: it was some reading's best.
            first = Reading(text: best.text, sure: best.sure, others: ([less.text] + best.others + less.others).filter { $0 != best.text })
          }
        }
        if first.sure < doubtful, let also = req.also, let other = try await recognizer.locale(for: also), await recognizer.isInstalled(other),
          let second = try? await transcribe(pcm, locale: other, recognizer: recognizer),
          !second.text.isEmpty, second.sure >= sureEnough, second.sure + 0.02 >= first.sure
        {
          reply(["id": req.id, "text": second.text, "sure": second.sure, "others": second.others])
          continue
        }
        reply(["id": req.id, "text": first.text, "sure": first.sure, "others": Array(first.others.prefix(mostOthers))])
      } catch {
        reply(["id": req.id, "error": String(String(describing: error).prefix(120))])
      }
    }
  }
}
