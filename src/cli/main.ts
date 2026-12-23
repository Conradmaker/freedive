import { nativeImage } from 'electron'
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { callControl } from '../main/app/control-server'
import {
  appVersion,
  getPermissions,
  getPlatformInfo
} from '../main/app/platform-info'
import { runDoctor } from '../main/app/doctor'
import { createPlatformDriver } from '../main/platform/factory'
import { checkProviderStatus } from '../main/providers/registry'
import { SettingsStore } from '../main/settings/store'
import { electronSecretStore } from '../main/settings/electron-secret-store'
import { DEFAULT_MAX_STEPS } from '@shared/settings-v2'
import { cliHelpText, parseCliArgs } from './args'
import { formatBenchReport, runBenchmarks, type NativeImageLike } from './bench'
import { runLiveSelfTest } from './live-self-test'
import { defaultProviderSummaryList, runMcpStdioServer } from './mcp-server'
import { runOfflineSelfTest, type SelfTestScenario } from './offline-self-test'
import { runCliSmoke } from './smoke-cli'
import { runRequest } from './run'

function out(text: string): void {
  process.stdout.write(`${text}\n`)
}

function err(text: string): void {
  process.stderr.write(`${text}\n`)
}

function resolveHome(): string {
  return process.env['FREEDIVE_HOME'] ?? join(homedir(), '.freedive')
}

function formatScenario(scenario: SelfTestScenario): string {
  const label = scenario.skipped ? '[skip]' : scenario.passed ? '[pass]' : '[fail]'
  return `${label} ${scenario.name} — ${scenario.detail}`
}

function formatDoctor(report: Awaited<ReturnType<typeof runDoctor>>): string {
  const { platform } = report
  const lines = [
    `Freedive doctor — ${platform.os}/${platform.arch}${platform.os === 'windows' ? ' (alpha)' : ''} · driver ${platform.inputDriver} · v${appVersion()}`,
    ''
  ]
  for (const check of report.checks) {
    const tag = check.status === 'ok' ? '[ok]' : check.status === 'warn' ? '[warn]' : '[error]'
    lines.push(`${tag} ${check.label}: ${check.detail}`)
  }
  lines.push('')
  lines.push(report.ok ? 'Result: no blocking errors.' : 'Result: blocking errors found.')
  return lines.join('\n')
}

async function runDoctorCommand(json: boolean): Promise<number> {
  const store = await SettingsStore.open(resolveHome(), electronSecretStore())
  const driver = createPlatformDriver()
  const settings = store.settings
  const report = await runDoctor({
    driver,
    store,
    permissions: () => getPermissions(),
    secretStorageAvailable: store.secureStorageAvailable,
    platformInfo: getPlatformInfo(driver),
    checkProvider: (providerId) =>
      checkProviderStatus(providerId, {
        config: {
          providerId,
          cliPath: settings.cliPath,
          baseUrl: settings.baseUrl
        },
        apiKey: store.resolveApiKey(providerId)
      })
  })
  out(json ? JSON.stringify(report, null, 2) : formatDoctor(report))
  return report.ok ? 0 : 1
}

async function runSelfTestCommand(json: boolean, live: boolean): Promise<number> {
  if (!live) {
    const report = await runOfflineSelfTest()
    if (json) {
      out(JSON.stringify(report, null, 2))
    } else {
      const passed = report.scenarios.filter((scenario) => scenario.passed).length
      out(`Freedive offline self-test — ${passed}/${report.scenarios.length} passed · ${report.ranAt}`)
      out('')
      for (const scenario of report.scenarios) out(formatScenario(scenario))
      out('')
      out(report.ok ? 'Result: all offline scenarios passed.' : 'Result: failures found.')
    }
    return report.ok ? 0 : 1
  }
  const report = await runLiveSelfTest()
  if (json) {
    out(JSON.stringify(report, null, 2))
  } else {
    const passed = report.checks.filter((check) => check.passed && !check.skipped).length
    const skipped = report.checks.filter((check) => check.skipped).length
    out(
      `Freedive live self-test — ${passed} passed, ${skipped} skipped, ${report.checks.length - passed - skipped} failed · ${report.ranAt}`
    )
    out('')
    for (const check of report.checks) out(formatScenario(check))
    for (const note of report.notes) out(`note: ${note}`)
    out('')
    out(report.ok ? 'Result: live checks passed or were skipped with a stated reason.' : 'Result: failures found.')
  }
  return report.ok ? 0 : 1
}

async function runBenchCommand(
  json: boolean,
  iterations: number,
  write: boolean
): Promise<number> {
  const wrap = (image: Electron.NativeImage): NativeImageLike => ({
    resize: (options) =>
      wrap(
        image.resize({
          width: options.width,
          height: options.height,
          quality: options.quality
        })
      ),
    toJPEG: (quality) => image.toJPEG(quality),
    getSize: () => image.getSize()
  })
  const report = await runBenchmarks({
    iterations,
    nativeImage: {
      createFromBuffer: (buffer) => wrap(nativeImage.createFromBuffer(buffer))
    }
  })
  if (write) {
    try {
      const home = resolveHome()
      mkdirSync(home, { recursive: true, mode: 0o700 })
      appendFileSync(join(home, 'benchmarks.jsonl'), `${JSON.stringify(report)}\n`, {
        encoding: 'utf8',
        mode: 0o600
      })
    } catch (error) {
      err(
        `warning: could not append benchmarks.jsonl: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  out(json ? JSON.stringify(report, null, 2) : formatBenchReport(report))
  return 0
}

async function runSmokeCliCommand(
  json: boolean,
  selector: string,
  cliPath?: string
): Promise<number> {
  const results = await runCliSmoke({ selector, cliPath })
  if (json) {
    out(JSON.stringify(results, null, 2))
  } else {
    out(`Freedive CLI smoke test — ${results.filter((result) => result.ok).length}/${results.length} passed`)
    out('')
    for (const result of results) {
      const tag = result.ok ? '[pass]' : '[fail]'
      const detail = result.ok
        ? `${result.durationMs} ms · actions [${result.actions?.join(', ')}]${result.say ? ` · say: ${result.say}` : ''}`
        : result.error ?? 'failed'
      out(`${tag} ${result.provider} (${result.label}) — ${detail}`)
    }
  }
  return results.every((result) => result.ok) ? 0 : 1
}

/**
 * CLI entry point. Runs inside the Electron main process (for nativeImage,
 * safeStorage, desktopCapturer and BrowserWindow) but never opens the UI.
 */
export async function runCliMain(argv: string[]): Promise<number> {
  const parsed = parseCliArgs(argv)
  if (parsed.warnings.length > 0 && !parsed.json) {
    for (const warning of parsed.warnings) err(`warning: ${warning}`)
  }
  if (parsed.unknown.length > 0 && !parsed.json) {
    err(`warning: ignored arguments: ${parsed.unknown.join(' ')}`)
  }
  switch (parsed.command) {
    case 'help':
      out(cliHelpText())
      return 0
    case 'version':
      out(parsed.json ? JSON.stringify({ version: appVersion() }) : `freedive ${appVersion()}`)
      return 0
    case 'doctor':
      return runDoctorCommand(parsed.json)
    case 'self-test':
      return runSelfTestCommand(parsed.json, parsed.live)
    case 'bench':
      return runBenchCommand(parsed.json, parsed.iterations, parsed.write)
    case 'browser-smoke': {
      const { runBrowserSmoke } = await import('./browser-smoke')
      return runBrowserSmoke((line) => out(line))
    }
    case 'smoke-cli': {
      const cliPath = process.env['FREEDIVE_CLI_PATH'] || undefined
      return runSmokeCliCommand(parsed.json, parsed.provider, cliPath)
    }
    case 'run': {
      if (!parsed.text.trim()) {
        err('Usage: freedive --cli run "open the downloads folder"')
        return 2
      }
      const stop = new AbortController()
      process.once('SIGINT', () => stop.abort())
      const outcome = await runRequest((op, text) => callControl(join(resolveHome(), 'control.json'), op, text), parsed.text, {
        signal: stop.signal
      })
      if (parsed.json) out(JSON.stringify(outcome))
      else if (outcome.code === 0) out(outcome.summary)
      else err(outcome.summary)
      return stop.signal.aborted ? 130 : outcome.code
    }
    case 'mcp': {
      const store = await SettingsStore.open(resolveHome(), electronSecretStore())
      const driver = createPlatformDriver()
      return runMcpStdioServer({
        version: appVersion(),
        control: (op, text) => callControl(join(resolveHome(), 'control.json'), op, text),
        getStatus: async () => ({
          version: appVersion(),
          providerId: store.settings.providerId,
          mode: store.settings.mode,
          approvalMode: store.settings.approvalMode,
          excludedApps: store.settings.excludedApps,
          maxStepsPerTurn: store.settings.maxStepsPerTurn ?? DEFAULT_MAX_STEPS,
          platform: getPlatformInfo(driver),
          permissions: getPermissions()
        }),
        listProviders: async () => defaultProviderSummaryList(),
        runDoctor: async () =>
          runDoctor({
            driver,
            store,
            permissions: () => getPermissions(),
            secretStorageAvailable: store.secureStorageAvailable,
            platformInfo: getPlatformInfo(driver),
            checkProvider: (providerId) =>
              checkProviderStatus(providerId, {
                config: {
                  providerId,
                  cliPath: store.settings.cliPath,
                  baseUrl: store.settings.baseUrl
                },
                apiKey: store.resolveApiKey(providerId)
              })
          }),
        getPolicyContext: () => ({
          approvalMode: store.settings.approvalMode,
          executionMode: store.settings.mode,
          approved: new Set<string>(),
          sessionApps: new Set<string>(),
          sessionDomains: new Set<string>(),
          secureFieldFocused: false,
          promptInjectionGuard: store.settings.promptInjectionGuard
        })
      })
    }
    default:
      out(cliHelpText())
      return 1
  }
}
