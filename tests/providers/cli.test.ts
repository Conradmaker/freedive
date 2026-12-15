import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { checkCliBinary, runCli } from '../../src/main/providers/cli/cli-runner'
import {
  buildClaudeArgs,
  buildClaudeInput,
  ClaudeCliProvider,
  parseClaudeOutput
} from '../../src/main/providers/cli/claude'
import {
  buildCodexArgs,
  CodexCliProvider,
  parseCodexEvents
} from '../../src/main/providers/cli/codex'
import {
  buildAntigravityArgs,
  buildAntigravityInput,
  AntigravityCliProvider,
  parseAntigravityOutput
} from '../../src/main/providers/cli/antigravity'
import { checkProviderStatus } from '../../src/main/providers/registry'

const tmp = mkdtempSync(join(tmpdir(), 'freedive-cli-test-'))
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true })
})

function makeScript(name: string, body: string): string {
  const path = join(tmp, name)
  writeFileSync(path, `#!/usr/bin/env node\n${body}\n`, { mode: 0o755 })
  chmodSync(path, 0o755)
  return path
}

const plan = JSON.stringify({ say: 'done', actions: [{ type: 'done', summary: 'ok' }] })

describe('codex bridge', () => {
  it('builds argv with verified safety flags and image input', () => {
    const args = buildCodexArgs({ schemaPath: '/tmp/schema.json', prompt: 'click', imagePath: '/tmp/screen.jpg' })
    expect(args).toEqual([
      'exec',
      '--json',
      '--output-schema',
      '/tmp/schema.json',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '--ephemeral',
      '--ignore-user-config',
      '-i',
      '/tmp/screen.jpg',
      'click'
    ])
    expect(args).not.toContain('danger-full-access')
  })

  it('parses JSONL agent messages and tolerates noise lines', () => {
    const stdout = [
      'starting',
      JSON.stringify({ type: 'thread.started', thread_id: 't' }),
      JSON.stringify({ type: 'item.completed', item: { type: 'reasoning', text: '...' } }),
      JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: plan } }),
      JSON.stringify({ type: 'turn.completed' })
    ].join('\n')
    const parsed = parseCodexEvents(stdout)
    expect(parsed.text).toBe(plan)
    expect(parsed.messages).toHaveLength(1)
  })

  it('runs a CLI binary, writes 0600 temp files, and cleans up the temp dir', async () => {
    const captureFile = join(tmp, 'codex-capture.json')
    const script = makeScript(
      'fake-codex',
      `const fs = require('node:fs');
       const args = process.argv.slice(2);
       const schemaIdx = args.indexOf('--output-schema');
       const imageIdx = args.indexOf('-i');
       const schema = fs.readFileSync(args[schemaIdx + 1], 'utf8');
       const image = imageIdx >= 0 ? args[imageIdx + 1] : null;
       const imageMode = image ? (fs.statSync(image).mode & 0o777).toString(8) : null;
       const dir = image ? require('node:path').dirname(image) : null;
       fs.writeFileSync(${JSON.stringify(captureFile)}, JSON.stringify({
         schemaHasActions: schema.includes('actions'),
         imageExists: image ? fs.existsSync(image) : false,
         imageMode,
         dir,
         cwd: process.cwd(),
         prompt: args[args.length - 1]
       }));
       process.stdout.write(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: ${JSON.stringify(plan)} } }) + '\\n');`
    )
    const provider = new CodexCliProvider({ cliPath: script })
    const response = await provider.plan({
      sessionId: 's',
      turnId: 't',
      prompt: 'do the thing',
      frame: { mimeType: 'image/jpeg', dataBase64: Buffer.from('jpegbytes').toString('base64'), width: 10, height: 10 },
      signal: new AbortController().signal
    })
    expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
    const capture = JSON.parse(readFileSync(captureFile, 'utf8')) as Record<string, unknown>
    expect(capture['schemaHasActions']).toBe(true)
    expect(capture['imageExists']).toBe(true)
    expect(capture['imageMode']).toBe('600')
    expect(capture['prompt']).toBe('do the thing')
    expect(String(capture['cwd']).endsWith(String(capture['dir']).replace('/private', ''))).toBe(true)
    expect(existsSync(String(capture['dir']))).toBe(false)
  })

  it('reports missing CLI binaries without throwing', async () => {
    const status = await checkProviderStatus('cli-codex', { config: { providerId: 'cli-codex', cliPath: join(tmp, 'does-not-exist') } })
    expect(status.status).toBe('missing-cli')
    expect(status.detail).toContain('codex')
  })
})

describe('claude bridge', () => {
  it('builds argv with tools disabled and the JSON schema', () => {
    const args = buildClaudeArgs()
    expect(args.slice(0, 2)).toEqual(['-p', '--bare'])
    expect(args).toContain('--json-schema')
    const toolsIndex = args.indexOf('--tools')
    expect(args[toolsIndex + 1]).toBe('')
    expect(args).toContain('--input-format')
    expect(args[args.indexOf('--input-format') + 1]).toBe('stream-json')
    expect(JSON.parse(args[args.indexOf('--json-schema') + 1] ?? '{}')).toHaveProperty('properties.actions')
  })

  it('inlines the image as a base64 content block in the stream-json input', () => {
    const line = buildClaudeInput('look', { mimeType: 'image/png', dataBase64: 'BBBB', width: 1, height: 1 })
    const message = JSON.parse(line.trim()) as { type: string; message: { content: Array<Record<string, unknown>> } }
    expect(message.type).toBe('user')
    expect(message.message.content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'BBBB' }
    })
    expect(message.message.content[1]).toEqual({ type: 'text', text: 'look' })
  })

  it('parses result events with structured_output or result text', () => {
    const structured = JSON.stringify({
      type: 'result',
      subtype: 'success',
      structured_output: { say: 'ok', actions: [{ type: 'done' }] }
    })
    expect(parseClaudeOutput(structured).planObject).toEqual({ say: 'ok', actions: [{ type: 'done' }] })
    const textResult = JSON.stringify({ type: 'result', result: plan })
    expect(parseClaudeOutput(textResult).text).toBe(plan)
    const err = parseClaudeOutput(JSON.stringify({ type: 'result', is_error: true, result: 'quota' }))
    expect(err.resultEvent?.['is_error']).toBe(true)
  })

  it('runs the CLI with stdin and validates the plan', async () => {
    const script = makeScript(
      'fake-claude',
      `const plan = ${JSON.stringify(plan)};
       process.stdin.resume();
       process.stdin.on('data', () => {});
       process.stdin.on('end', () => {
         process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', structured_output: JSON.parse(plan) }) + '\\n');
       });`
    )
    const provider = new ClaudeCliProvider({ cliPath: script })
    const response = await provider.plan({ sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal })
    expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
  })

  it('masks secrets in CLI errors', async () => {
    const script = makeScript('fake-claude-fail', `process.stderr.write('bad key sk-ant-abcdefghijklmnop'); process.exit(1);`)
    const provider = new ClaudeCliProvider({ cliPath: script })
    await expect(
      provider.plan({ sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal })
    ).rejects.toThrow(/Claude CLI failed \(exit 1\): bad key \[redacted\]/)
  })
})

describe('antigravity bridge', () => {
  it('builds argv in plan mode with sandbox and schema', () => {
    const args = buildAntigravityArgs({ prompt: 'do it' })
    expect(args[0]).toBe('-p')
    expect(args[1]).toBe('do it')
    expect(args).toContain('--mode')
    expect(args[args.indexOf('--mode') + 1]).toBe('plan')
    expect(args).toContain('--disable-slash-commands')
    expect(args).toContain('--sandbox')
    expect(args).toContain('--json-schema')
  })

  it('uses stream-json when a frame is present', () => {
    const args = buildAntigravityArgs({ hasFrame: true })
    expect(args[args.indexOf('--input-format') + 1]).toBe('stream-json')
    const line = buildAntigravityInput('look', { mimeType: 'image/jpeg', dataBase64: 'CCCC', width: 1, height: 1 })
    expect(JSON.parse(line.trim()).message.content[0].source.data).toBe('CCCC')
  })

  it('parses JSON and JSONL outputs containing a plan', () => {
    const jsonOut = JSON.stringify({ response: plan })
    expect(parseAntigravityOutput(jsonOut).text).toBe(plan)
    const jsonl = `${JSON.stringify({ type: 'log', message: 'starting' })}\n${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: plan }] } })}`
    expect(parseAntigravityOutput(jsonl).text).toContain('"actions"')
    const structured = JSON.stringify({ structured_output: { actions: [{ type: 'done' }] } })
    expect(parseAntigravityOutput(structured).planObject).toEqual({ actions: [{ type: 'done' }] })
  })

  it('runs the CLI and returns validated actions', async () => {
    const script = makeScript('fake-agy', `process.stdout.write(JSON.stringify({ response: ${JSON.stringify(plan)} }));`)
    const provider = new AntigravityCliProvider({ cliPath: script })
    const response = await provider.plan({ sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal })
    expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
  })
})

describe('cli runner robustness', () => {
  it('times out long-running CLIs and reports it', async () => {
    const script = makeScript('hang', `setTimeout(() => {}, 10000)`)
    const result = await runCli({ binary: script, args: [], timeoutMs: 60 })
    expect(result.timedOut).toBe(true)
  })

  it('aborts on signal', async () => {
    const script = makeScript('hang2', `setTimeout(() => {}, 10000)`)
    const controller = new AbortController()
    const promise = runCli({ binary: script, args: [], timeoutMs: 5000, signal: controller.signal })
    setTimeout(() => controller.abort(), 30)
    const result = await promise
    expect(result.aborted).toBe(true)
  })

  it('reports spawn failures instead of throwing', async () => {
    const result = await runCli({ binary: join(tmp, 'missing-binary'), args: [] })
    expect(result.errorMessage).toContain('ENOENT')
  })

  it('checks a CLI binary version without credentials', async () => {
    const script = makeScript('versioned', `console.log('fake-cli 1.2.3')`)
    const result = await checkCliBinary(script)
    expect(result).toEqual({ available: true, version: 'fake-cli 1.2.3' })
  })
})
