// Builds the macOS helpers: control names with Apple's on-device model (native/control-names.swift →
// resources/bin/freedive-names) and on-device speech recognition (native/speech.swift → freedive-speech). Needs macOS 26 and swiftc;
// anywhere else it does nothing and Freedive matches control names by exact label only.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'resources', 'bin', 'freedive-names')
// Apple's on-device speech recognition for the mic (native/speech.swift; SpeechAnalyzer, macOS 26).
const speechOut = join(root, 'resources', 'bin', 'freedive-speech')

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
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', join(root, 'native', 'control-names.swift'), '-o', out], { stdio: 'inherit' })
  console.log(`build-native: ${out}`)
} catch {
  // An older SDK has no FoundationModels: the app still works without the helper.
  console.log('build-native: skipped (this SDK has no FoundationModels)')
}
try {
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', join(root, 'native', 'speech.swift'), '-o', speechOut], { stdio: 'inherit' })
  console.log(`build-native: ${speechOut}`)
} catch {
  // An older SDK has no SpeechAnalyzer: the mic uses local Whisper only.
  console.log('build-native: speech helper skipped (this SDK has no SpeechAnalyzer)')
}
