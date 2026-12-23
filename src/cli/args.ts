export type CliCommandName = 'help' | 'doctor' | 'self-test' | 'bench' | 'smoke-cli' | 'browser-smoke' | 'mcp' | 'run' | 'version'

export interface ParsedCliArgs {
  command: CliCommandName
  json: boolean
  live: boolean
  iterations: number
  provider: string
  write: boolean
  verbose: boolean
  /** `run`: the request, from the words after the command. */
  text: string
  unknown: string[]
  warnings: string[]
}

const COMMANDS: readonly CliCommandName[] = [
  'help',
  'doctor',
  'self-test',
  'bench',
  'smoke-cli',
  'browser-smoke',
  'mcp',
  'run',
  'version'
]

export const DEFAULT_BENCH_ITERATIONS = 30

/**
 * Parses `freedive --cli <command> [flags]`. Kept free of Electron imports so
 * it is unit-testable in Node.
 */
export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    command: 'help',
    json: false,
    live: false,
    iterations: DEFAULT_BENCH_ITERATIONS,
    provider: 'all',
    write: true,
    verbose: false,
    text: '',
    unknown: [],
    warnings: []
  }
  let commandSet = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!
    // `pnpm cli -- doctor` forwards the bare separator; it is not an argument.
    if (arg === '--') continue
    if (arg === '--json') {
      parsed.json = true
    } else if (arg === '--live') {
      parsed.live = true
    } else if (arg === '--verbose') {
      parsed.verbose = true
    } else if (arg === '--no-write') {
      parsed.write = false
    } else if (arg === '--iterations' || arg.startsWith('--iterations=')) {
      const raw = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[++i]
      const value = Number(raw)
      if (Number.isFinite(value) && value >= 1 && value <= 5000) {
        parsed.iterations = Math.floor(value)
      } else {
        parsed.warnings.push(`Ignoring invalid --iterations value: ${String(raw)}`)
      }
    } else if (arg === '--provider' || arg.startsWith('--provider=')) {
      const raw = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[++i]
      const normalized = raw?.trim().toLowerCase() ?? ''
      if (normalized) parsed.provider = normalized
      else parsed.warnings.push('Missing value for --provider')
    } else if (arg === '--help' || arg === '-h') {
      parsed.command = 'help'
      commandSet = true
    } else if (arg === '--version' || arg === '-v') {
      parsed.command = 'version'
      commandSet = true
    } else if (arg.startsWith('-')) {
      parsed.unknown.push(arg)
    } else if (!commandSet) {
      if ((COMMANDS as readonly string[]).includes(arg)) {
        parsed.command = arg as CliCommandName
      } else {
        parsed.unknown.push(arg)
      }
      commandSet = true
    } else if (parsed.command === 'run') {
      parsed.text = parsed.text ? `${parsed.text} ${arg}` : arg
    } else {
      parsed.unknown.push(arg)
    }
  }
  return parsed
}

export function cliHelpText(): string {
  return `Freedive CLI

Usage:
  freedive --cli <command> [flags]

Commands:
  doctor            Check input driver, screen capture, permissions, storage and providers
  self-test         Run the offline end-to-end engine scenarios (no model calls)
  self-test --live  Open a Freedive-owned test window and verify capture + real input injection (dry-run if unavailable)
  bench             Measure frame, policy, local-command, VAD and orchestrator latency
  smoke-cli         Run one synthetic-image smoke request per installed subscription CLI
  browser-smoke     Check the separate browser window in Chromium on a synthetic page (no site, no model)
  mcp               Start the read-only / policy-audit MCP server over stdio (JSON-RPC 2.0)
  run "<request>"   Ask the running app to do it, wait, print the result (exit 0 done, 1 stopped
                    or failed, 2 app not reachable). Approvals stay in the app; Ctrl+C stops it.
                    Needs Settings › Advanced › Let other apps start tasks.
  version           Print the Freedive version
  help              Show this help

Flags:
  --json                 Machine-readable JSON output
  --provider <id>        smoke-cli target: codex | claude | antigravity | all
  --iterations <n>       bench iterations per metric (default ${DEFAULT_BENCH_ITERATIONS})
  --no-write             bench: do not append to benchmarks.jsonl
  --verbose              Print extra detail

Environment:
  FREEDIVE_HOME          Override the config directory (default ~/.freedive)
  FREEDIVE_FORCE_DRY_RUN Set to 1 to force the dry-run input driver
`
}
