// Runs a live bench with the plan keys saved in Freedive (Providers → Plan keys), without showing them:
//   npx electron tests/live/with-saved-keys.cjs --check
//   npx electron tests/live/with-saved-keys.cjs zsh -c 'FREEDIVE_LIVE_GOALS=plan-step npx vitest run tests/live/goal-bench-live.test.ts'
// Only the plans whose terms allow it; the Alibaba plans are for use with a person in front of them.
const { app, safeStorage } = require('electron')
const { spawn } = require('node:child_process')
const { existsSync, readFileSync } = require('node:fs')
const { homedir } = require('node:os')
const { join } = require('node:path')

const PLANS = { 'plan-step': 'STEPFUN_API_KEY', 'plan-minimax': 'MINIMAX_API_KEY', 'plan-ollama': 'OLLAMA_API_KEY' }
// The name the keychain entry was made under: the app's own.
app.setName(require('../../package.json').name)
app.dock?.hide()

const read = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {})

app.whenReady().then(async () => {
  const home = process.env.FREEDIVE_HOME ?? join(homedir(), '.freedive')
  const saved = read(join(home, 'secrets.json'))
  const settings = read(join(home, 'settings.json'))
  const env = { ...process.env }
  for (const [id, name] of Object.entries(PLANS)) {
    const key = saved[id] ? await safeStorage.decryptStringAsync(Buffer.from(saved[id], 'base64')).then((out) => out.result, () => undefined) : undefined
    console.log(`${id}: ${key ? 'key saved' : saved[id] ? 'saved, but this app name cannot open it' : 'no key saved'}`)
    if (!key) continue
    env[name] = key
    const baseUrl = settings.providers?.[id]?.baseUrl
    if (baseUrl) env[`${name}_BASE_URL`] = baseUrl
  }
  const [command, ...args] = process.argv.slice(2)
  if (!command || command === '--check') return app.exit(0)
  const child = spawn(command, args, { env, stdio: 'inherit' })
  child.on('error', () => app.exit(1))
  child.on('exit', (code) => app.exit(code ?? 1))
})
