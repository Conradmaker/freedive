// Builds the macOS helpers: control names with Apple's on-device model (native/control-names.swift →
// resources/bin/freedive-names) and on-device speech recognition (native/speech.swift → freedive-speech), both for macOS 26, and the
// controls (native/ax-helper.swift → freedive-ax) and the picture (native/eyes.swift → freedive-eyes) of what is on the screen. Needs
// swiftc; anywhere else it does nothing and Freedive matches control names by exact label only.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'resources', 'bin', 'freedive-names')
// Apple's on-device speech recognition for the mic (native/speech.swift; SpeechAnalyzer, macOS 26).
const speechOut = join(root, 'resources', 'bin', 'freedive-speech')
// Native macOS Accessibility grounding & fast AXPress/app-activation helper (native/ax-helper.swift, with its walk in native/ax-walk.swift).
const axOut = join(root, 'resources', 'bin', 'freedive-ax')
// The screen as a stream of pictures while Freedive works (native/eyes.swift; ScreenCaptureKit).
const eyesOut = join(root, 'resources', 'bin', 'freedive-eyes')

// Without a target a helper only starts on the macOS it was built on, or a later one. 13 is Electron's own minimum; the
// other two use what came with macOS 26.
const arch = process.arch === 'x64' ? 'x86_64' : 'arm64'
const target = (version) => ['-target', `${arch}-apple-macos${version}`]

if (process.platform !== 'darwin') {
  console.log('build-native: skipped (not macOS)')
  process.exit(0)
}
try {
  execFileSync('xcrun', ['--find', 'swiftc'], { stdio: 'ignore' })
} catch {
  console.log('build-native: skipped (no swiftc; install the Xcode Command Line Tools)')
  process.exit(0)
}
mkdirSync(dirname(out), { recursive: true })
try {
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', ...target('13.0'), join(root, 'native', 'ax-walk.swift'), join(root, 'native', 'ax-helper.swift'), '-o', axOut], { stdio: 'inherit' })
  console.log(`build-native: ${axOut}`)
} catch {
  console.log('build-native: ax helper skipped (could not compile ax-helper.swift)')
}
try {
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', ...target('13.0'), join(root, 'native', 'eyes.swift'), '-o', eyesOut], { stdio: 'inherit' })
  console.log(`build-native: ${eyesOut}`)
} catch {
  console.log('build-native: screen helper skipped (could not compile eyes.swift): each look is a capture of its own')
}
try {
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', ...target('26.0'), join(root, 'native', 'control-names.swift'), '-o', out], { stdio: 'inherit' })
  console.log(`build-native: ${out}`)
} catch {
  // An older SDK has no FoundationModels: the app still works without the helper.
  console.log('build-native: skipped (this SDK has no FoundationModels)')
}
try {
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', ...target('26.0'), join(root, 'native', 'speech.swift'), '-o', speechOut], { stdio: 'inherit' })
  console.log(`build-native: ${speechOut}`)
} catch {
  // An older SDK has no SpeechAnalyzer: the mic uses local Whisper only.
  console.log('build-native: speech helper skipped (this SDK has no SpeechAnalyzer)')
}
