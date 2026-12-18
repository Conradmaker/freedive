// Builds the macOS helper that names on-screen controls with Apple's on-device model
// (native/control-names.swift → resources/bin/freedive-names). Needs macOS 26 and swiftc;
// anywhere else it does nothing and Freedive matches control names by exact label only.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'resources', 'bin', 'freedive-names')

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
