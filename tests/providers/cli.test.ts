import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  buildSpawnInvocation,
  checkCliBinary,
  escapeCmdArgument,
  escapeCmdCommand,
  parseWindowsShim,
  runCli
} from '../../src/main/providers/cli/cli-runner'
import {
  buildClaudeArgs,
  CLAUDE_PLAN_MODEL,
  buildClaudeInput,
  ClaudeCliProvider,
  parseClaudeOutput,
  planDeltas,
  prewarmClaudeCli
} from '../../src/main/providers/cli/claude'
import { drainCliPool } from '../../src/main/providers/cli/cli-pool'
import { ClaudeResidentClient, drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { cliUsage } from '../../src/main/providers/cli/common'
import {
  buildCodexArgs,
  CodexCliProvider,
  parseCodexEvents,
  stripNullValues,
  toCodexStrictSchema
} from '../../src/main/providers/cli/codex'
import { ACTION_PLAN_JSON_SCHEMA } from '../../src/shared/action-schema'
import {
  buildAntigravityArgs,
  buildAntigravityInput,
  AntigravityCliProvider,
  extractAntigravityError,
  parseAntigravityOutput
} from '../../src/main/providers/cli/antigravity'
import { checkProviderStatus } from '../../src/main/providers/registry'

const tmp = mkdtempSync(join(tmpdir(), 'freedive-cli-test-'))
afterAll(() => {
  drainCliPool()
  rmSync(tmp, { recursive: true, force: true })
})

// Spawning node can take seconds when the whole suite runs in parallel.
async function waitFor(condition: () => boolean, timeoutMs = 10_000): Promise<void> {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for condition')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

const onWindows = process.platform === 'win32'

/**
 * POSIX writes an executable node script; Windows writes a `.cjs` plus a `.cmd`
 * shim, the same shape npm uses for global CLI installs on Windows.
 */
function makeScript(name: string, body: string): string {
  if (onWindows) {
    const js = join(tmp, `${name}.cjs`)
    const cmd = join(tmp, `${name}.cmd`)
    writeFileSync(js, `${body}\n`, 'utf8')
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`, 'utf8')
    return cmd
  }
  const path = join(tmp, name)
  writeFileSync(path, `#!${process.execPath}\n${body}\n`, { mode: 0o755 })
  chmodSync(path, 0o755)
  return path
}

const plan = JSON.stringify({ say: 'done', actions: [{ type: 'done', summary: 'ok' }] })

describe('cli usage', () => {
  it('reads token usage from the final codex and claude events', () => {
    const codex = [
      '{"type":"thread.started"}',
      '{"type":"turn.completed","usage":{"input_tokens":1200,"cached_input_tokens":800,"output_tokens":40}}'
    ].join('\n')
    expect(cliUsage(codex)).toEqual({ inputTokens: 1200, outputTokens: 40 })
    const claude = [
      '{"type":"assistant","message":{"usage":{"input_tokens":5,"output_tokens":1}}}',
      '{"type":"result","usage":{"input_tokens":900,"output_tokens":60}}'
    ].join('\n')
    expect(cliUsage(claude)).toEqual({ inputTokens: 900, outputTokens: 60 })
    expect(cliUsage('{"type":"result"}')).toBeUndefined()
  })
})

describe('codex bridge', () => {
  it('builds argv with verified safety flags and image input', () => {
    const args = buildCodexArgs({ schemaPath: '/tmp/schema.json', imagePath: '/tmp/screen.jpg' })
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
      // Same low effort the OpenAI API path asks of reasoning models: one screen step needs speed, not depth.
      '-c',
      'model_reasoning_effort="low"',
      '-i',
      '/tmp/screen.jpg'
    ])
    expect(args).not.toContain('danger-full-access')
  })

  it('passes custom models to codex and ignores legacy placeholders', () => {
    const custom = buildCodexArgs({ schemaPath: '/tmp/s.json', model: 'gpt-5.4-codex' })
    expect(custom).toContain('--model')
    expect(custom[custom.indexOf('--model') + 1]).toBe('gpt-5.4-codex')
    const legacy = buildCodexArgs({ schemaPath: '/tmp/s.json', model: 'codex-cli' })
    expect(legacy).not.toContain('--model')
    const empty = buildCodexArgs({ schemaPath: '/tmp/s.json', model: '  ' })
    expect(empty).not.toContain('--model')
  })

  it('converts the shared schema to the strict response_format dialect', () => {
    const strict = toCodexStrictSchema(ACTION_PLAN_JSON_SCHEMA) as {
      required: string[]
      additionalProperties: boolean
      properties: Record<string, unknown>
      anyOf?: unknown
    }
    expect(strict.required).toEqual(['actions', 'note', 'left', 'say'])
    expect(strict.additionalProperties).toBe(false)
    expect(JSON.stringify(strict)).not.toContain('"oneOf"')
    const actions = strict.properties['actions'] as { items: { anyOf: unknown[] } }
    expect(Array.isArray(actions.items.anyOf)).toBe(true)
    const branches = actions.items.anyOf as Array<{ properties: Record<string, { type?: string }> }>
    expect(branches.length).toBeGreaterThan(5)
    for (const branch of branches) {
      expect(branch.properties['type']?.type).toBe('string')
    }
    // Optional `say` is nullable so it can be listed in required.
    expect(strict.properties['say']).toHaveProperty('anyOf')
  })

  it('strips null values left by nullable strict fields', () => {
    expect(
      stripNullValues({
        say: null,
        actions: [
          { type: 'click', x: 1, y: 2, durationMs: null },
          { type: 'done', summary: null, keep: 'ok' }
        ]
      })
    ).toEqual({ actions: [{ type: 'click', x: 1, y: 2 }, { type: 'done', keep: 'ok' }] })
  })

  it('turns strict schema output with nulls into a valid plan', () => {
    const provider = new CodexCliProvider()
    const stdout = JSON.stringify({
      type: 'item.completed',
      item: { type: 'agent_message', text: '{"say":null,"actions":[{"type":"done","summary":"ok"}]}' }
    })
    const response = provider.finish(
      { code: 0, stdout, stderr: '', aborted: false, timedOut: false } as never,
      Date.now()
    )
    expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
    expect(response.say).toBeUndefined()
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
       let stdin = '';
       process.stdin.on('data', (chunk) => { stdin += chunk; });
       process.stdin.on('end', () => {
         fs.writeFileSync(${JSON.stringify(captureFile)}, JSON.stringify({
           schemaHasActions: schema.includes('actions'),
           imageExists: image ? fs.existsSync(image) : false,
           imageMode,
           dir,
           cwd: process.cwd(),
           positionalArgs: args.filter((arg) => !arg.startsWith('-') && !arg.includes('/') && !arg.includes('read-only') && !arg.includes('exec') && !arg.includes('json') && arg !== 'user-config'),
           prompt: stdin
         }));
         process.stdout.write(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: ${JSON.stringify(plan)} } }) + '\\n');
       });`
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
    if (!onWindows) expect(capture['imageMode']).toBe('600')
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
  it('asks for the plan as plain text: the schema tool made every first action a second later', () => {
    const args = buildClaudeArgs({ effort: 'low' })
    expect(args).not.toContain('--json-schema')
    expect(args[args.indexOf('--system-prompt') + 1]).toMatch(/exactly one JSON object/)
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args[args.indexOf('--effort') + 1]).toBe('low')
  })

  it('builds argv with tools disabled and, when asked for, the JSON schema', () => {
    const args = buildClaudeArgs({ plainPlan: false })
    expect(args.slice(0, 3)).toEqual(['-p', '--verbose', '--setting-sources'])
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('')
    expect(args).toContain('--no-session-persistence')
    expect(args).toContain('--disable-slash-commands')
    expect(args).toContain('--strict-mcp-config')
    // --bare skips keychain reads and breaks subscription login.
    expect(args).not.toContain('--bare')
    expect(args).toContain('--json-schema')
    const toolsIndex = args.indexOf('--tools')
    expect(args[toolsIndex + 1]).toBe('')
    expect(args).toContain('--input-format')
    expect(args[args.indexOf('--input-format') + 1]).toBe('stream-json')
    expect(args[args.indexOf('--output-format') + 1]).toBe('stream-json')
    expect(JSON.parse(args[args.indexOf('--json-schema') + 1] ?? '{}')).toHaveProperty('properties.actions')
  })

  it('plans at low effort unless one is chosen; Haiku is left as it is', () => {
    const effort = (config: { model?: string; effort?: string }): string | undefined => {
      const args = buildClaudeArgs(config)
      return args.includes('--effort') ? args[args.indexOf('--effort') + 1] : undefined
    }
    expect(effort({})).toBe('low')
    expect(effort({ model: 'opus' })).toBe('low')
    expect(effort({ model: 'sonnet', effort: 'high' })).toBe('high')
    expect(effort({ model: 'claude-haiku-5-5' })).toBeUndefined()
  })

  it('passes custom models to claude and ignores legacy placeholders', () => {
    const custom = buildClaudeArgs({ model: 'claude-opus-5-5' })
    expect(custom[custom.indexOf('--model') + 1]).toBe('claude-opus-5-5')
    // No model chosen (or a legacy placeholder): the fast planner, not Claude Code's own default.
    for (const unset of [undefined, 'claude-cli', '  ']) {
      const args = buildClaudeArgs({ model: unset })
      expect(args[args.indexOf('--model') + 1]).toBe(CLAUDE_PLAN_MODEL)
    }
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
    const provider = new ClaudeCliProvider({ cliPath: script, resident: false })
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

  it('surfaces the short result error from stream-json failures', async () => {
    const script = makeScript(
      'fake-claude-limit',
      `process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init' }) + '\\n');
       process.stdout.write(JSON.stringify({ type: 'result', is_error: true, result: 'You have hit your 5-hour limit' }) + '\\n');
       process.exit(1);`
    )
    const provider = new ClaudeCliProvider({ cliPath: script })
    await expect(
      provider.plan({ sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal })
    ).rejects.toThrow(/Claude CLI (failed \(exit 1\)|reported an error): You have hit your 5-hour limit/)
  })

  it('keeps one Claude process for several steps (each message answered on its own result), then moves to a primed one', async () => {
    const log = join(tmp, 'resident-claude.log')
    const script = makeScript(
      'fake-claude-resident',
      `const fs = require('node:fs');
       const log = ${JSON.stringify(log)};
       fs.appendFileSync(log, 'start ' + process.pid + '\\n');
       let buffered = '';
       process.stdin.setEncoding('utf8');
       process.stdin.on('data', (chunk) => {
         buffered += chunk;
         const lines = buffered.split('\\n'); buffered = lines.pop();
         for (const line of lines) {
           const text = JSON.parse(line).message.content.at(-1).text;
           fs.appendFileSync(log, 'msg ' + process.pid + ' ' + (text.includes('warm-up') ? 'primer' : 'step') + '\\n');
           const payload = { say: 'pid-' + process.pid, actions: [{ type: 'done', summary: 'ok' }] };
           process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init' }) + '\\n');
           process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', structured_output: payload }) + '\\n');
         }
       });`
    )
    const request = { sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal }
    const pidOf = (say: string | undefined): number => Number(/pid-(\d+)/.exec(say ?? '')?.[1])
    try {
      const pids: number[] = []
      for (let i = 0; i < 8; i += 1) {
        const response = await new ClaudeCliProvider({ cliPath: script }).plan(request)
        expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
        pids.push(pidOf(response.say))
      }
      // Six steps on the first process, the rest on the next one, which was primed before it was needed.
      expect(new Set(pids.slice(0, 6)).size).toBe(1)
      expect(pids[6]).not.toBe(pids[0])
      expect(pids[7]).toBe(pids[6])
      const lines = readFileSync(log, 'utf8').split('\n')
      expect(lines.filter((line) => line.startsWith('start '))).toHaveLength(2)
      expect(lines).toContain(`msg ${pids[6]} primer`)
      expect(lines.filter((line) => line.startsWith(`msg ${pids[0]} `))).toEqual(Array(6).fill(`msg ${pids[0]} step`))
    } finally {
      drainClaudeResident()
    }
  })

  it('falls back to the one-shot path when the resident Claude cannot start, and never answers a step twice', async () => {
    const script = makeScript(
      'fake-claude-oneshot-only',
      `process.stdin.resume();
       process.stdin.on('data', () => {});
       process.stdin.on('end', () => {
         process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', structured_output: { actions: [{ type: 'done', summary: 'ok' }] } }) + '\\n');
       });`
    )
    const resident = new ClaudeResidentClient({
      primerLine: (text) => text,
      spawn: () => {
        throw new Error('spawn ENOENT')
      }
    })
    const response = await new ClaudeCliProvider({ cliPath: script, resident }).plan({
      sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal
    })
    expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
    resident.close()
  })

  it('reuses a warm spare across provider instances and prewarms on demand', async () => {
    const log = join(tmp, 'warm-claude.log')
    const script = makeScript(
      'fake-claude-warm',
      `const fs = require('node:fs');
       const log = ${JSON.stringify(log)};
       fs.appendFileSync(log, 'start ' + process.pid + '\\n');
       let input = '';
       process.stdin.setEncoding('utf8');
       process.stdin.on('data', (chunk) => { input += chunk; });
       process.stdin.on('end', () => {
         const payload = { say: 'pid-' + process.pid, actions: [{ type: 'done', summary: 'ok' }] };
         process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', structured_output: payload }) + '\\n');
       });`
    )
    const readStarts = (): string[] =>
      existsSync(log)
        ? readFileSync(log, 'utf8').split('\n').filter((line) => line.startsWith('start '))
        : []
    const request = {
      sessionId: 's',
      turnId: 't',
      prompt: 'go',
      signal: new AbortController().signal
    }
    const pidOf = (say: string | undefined): number => Number(/pid-(\d+)/.exec(say ?? '')?.[1])

    try {
      prewarmClaudeCli({ cliPath: script, model: 'claude-opus-5-5', resident: false })
      await waitFor(() => readStarts().length >= 1)

      const first = await new ClaudeCliProvider({ cliPath: script, model: 'claude-opus-5-5', resident: false }).plan(request)
      const firstPid = pidOf(first.say)
      expect(first.actions).toEqual([{ type: 'done', summary: 'ok' }])
      expect(readStarts()[0]).toBe(`start ${firstPid}`)

      await waitFor(() => readStarts().length >= 2)
      const second = await new ClaudeCliProvider({ cliPath: script, model: 'claude-opus-5-5', resident: false }).plan(request)
      const secondPid = pidOf(second.say)
      expect(secondPid).not.toBe(firstPid)
      expect(readStarts()[1]).toBe(`start ${secondPid}`)
    } finally {
      drainCliPool()
    }
  })
})

describe('antigravity bridge', () => {
  it('builds argv in plan mode with sandbox and schema', () => {
    const args = buildAntigravityArgs({ prompt: 'do it' })
    expect(args[0]).toBe('--print=do it')
    expect(args[args.indexOf('--output-format') + 1]).toBe('json')
    expect(args).toContain('--mode')
    expect(args[args.indexOf('--mode') + 1]).toBe('plan')
    expect(args).toContain('--disable-slash-commands')
    expect(args).toContain('--sandbox')
    expect(args).toContain('--json-schema')
    // No bare `-p`/`--print` flag that would swallow the following option.
    expect(args).not.toContain('-p')
    expect(args).not.toContain('--print')
    expect(args).not.toContain('--model')
  })

  it('passes custom models to antigravity and ignores legacy placeholders', () => {
    const custom = buildAntigravityArgs({ prompt: 'go', model: 'gemini-4-neon-high' })
    expect(custom[custom.indexOf('--model') + 1]).toBe('gemini-4-neon-high')
    const frame = buildAntigravityArgs({
      hasFrame: true,
      addDir: '/tmp/dir',
      model: 'gemini-4-neon-high'
    })
    expect(frame[frame.indexOf('--model') + 1]).toBe('gemini-4-neon-high')
    for (const placeholder of ['antigravity-cli', 'agy-cli', '', '   ']) {
      expect(buildAntigravityArgs({ prompt: 'go', model: placeholder })).not.toContain('--model')
    }
  })

  it('uses stream-json when a frame is present', () => {
    const args = buildAntigravityArgs({ hasFrame: true, addDir: '/tmp/freedive-agy-x' })
    expect(args[args.indexOf('--input-format') + 1]).toBe('stream-json')
    expect(args[args.indexOf('--output-format') + 1]).toBe('stream-json')
    expect(args).toContain('--print=')
    expect(args[args.indexOf('--add-dir') + 1]).toBe('/tmp/freedive-agy-x')
    const message = JSON.parse(buildAntigravityInput('look').trim()) as {
      event: string
      message: { content: Array<Record<string, unknown>> }
    }
    expect(message.event).toBe('user')
    expect(message.message.content).toEqual([{ type: 'text', text: 'look' }])
  })

  it('writes a private screenshot for the frame path and points the prompt at it', async () => {
    const captureFile = join(tmp, 'agy-capture.json')
    const script = makeScript(
      'fake-agy-frame',
      `const fs = require('node:fs');
       const args = process.argv.slice(2);
       const addDir = args[args.indexOf('--add-dir') + 1];
       let stdin = '';
       process.stdin.on('data', (chunk) => { stdin += chunk; });
       process.stdin.on('end', () => {
         const message = JSON.parse(stdin.trim());
         const text = message.message.content[0].text;
         const match = text.match(/saved at (\\S+)\\./);
         const image = match ? match[1] : null;
         fs.writeFileSync(${JSON.stringify(captureFile)}, JSON.stringify({
           event: message.event,
           addDir,
           cwd: process.cwd(),
           imageExists: image ? fs.existsSync(image) : false,
           imageMode: image ? (fs.statSync(image).mode & 0o777).toString(8) : null,
           imageDir: image ? require('node:path').dirname(image) : null,
           mentionsViewFile: text.includes('view_file')
         }));
         process.stdout.write(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', structured_output: { actions: [{ type: 'done', summary: 'ok' }] } } }) + '\\n');
       });`
    )
    const provider = new AntigravityCliProvider({ cliPath: script, acp: false })
    const response = await provider.plan({
      sessionId: 's',
      turnId: 't',
      prompt: 'describe the screen',
      frame: { mimeType: 'image/png', dataBase64: Buffer.from('pngbytes').toString('base64'), width: 8, height: 8 },
      signal: new AbortController().signal
    })
    expect(response.actions).toEqual([{ type: 'done', summary: 'ok' }])
    const capture = JSON.parse(readFileSync(captureFile, 'utf8')) as Record<string, unknown>
    expect(capture['event']).toBe('user')
    expect(capture['imageExists']).toBe(true)
    if (!onWindows) expect(capture['imageMode']).toBe('600')
    expect(capture['mentionsViewFile']).toBe(true)
    expect(capture['addDir']).toBe(capture['imageDir'])
    expect(existsSync(String(capture['imageDir']))).toBe(false)
  })

  it('streams the plan as agy writes it, but only after it has opened the screenshot', async () => {
    const step = (fields: Record<string, unknown>) => JSON.stringify({ event: 'step_update', step_update: fields })
    const lines = [
      step({ step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: '{"actions":[{"type":"wait","ms":9}' }),
      step({ step_index: 2, state: 'DONE', step_type: 'tool' }),
      step({ step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: '{"say":"ok","actions":[' }),
      step({ step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: '{"type":"wait","ms":1}]}' }),
      JSON.stringify({ event: 'result', result: { status: 'SUCCESS', structured_output: { say: 'ok', actions: [{ type: 'wait', ms: 1 }] } } })
    ]
    const script = makeScript('fake-agy-stream', `process.stdin.resume(); process.stdin.on('end', () => process.stdout.write(${JSON.stringify(lines.join('\n') + '\n')}));`)
    const seen: string[] = []
    const response = await new AntigravityCliProvider({ cliPath: script, acp: false }).plan({
      sessionId: 's',
      turnId: 't',
      prompt: 'wait',
      frame: { mimeType: 'image/png', dataBase64: Buffer.from('png').toString('base64'), width: 8, height: 8 },
      signal: new AbortController().signal,
      onText: (delta) => seen.push(delta)
    })
    expect(seen).toEqual(['{"say":"ok","actions":[', '{"type":"wait","ms":1}]}'])
    expect(response.actions).toEqual([{ type: 'wait', ms: 1 }])
  })

  it('surfaces the result error message from failed runs', () => {
    const stdout = [
      JSON.stringify({ event: 'init' }),
      JSON.stringify({ event: 'result', result: { status: 'ERROR', error: 'stream input "user" message has no content' } })
    ].join('\n')
    expect(extractAntigravityError(stdout)).toBe('stream input "user" message has no content')
    expect(extractAntigravityError('{"error":"plain"}')).toBe('plain')
    expect(extractAntigravityError('no json')).toBeUndefined()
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
    const provider = new AntigravityCliProvider({ cliPath: script, acp: false })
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

  it('keeps a CLI that streams slowly but steadily (the wait restarts with each output)', async () => {
    // Prints at once (so a slow start under load does not count), then every 400 ms: about 3.2 s in all,
    // against a 2 s timeout that the old whole-run limit enforced.
    const script = makeScript('steady', `let n = 0; const say = () => process.stdout.write('{"n":' + ++n + '}\\n'); say(); const t = setInterval(() => { say(); if (n === 9) clearInterval(t) }, 400)`)
    const result = await runCli({ binary: script, args: [], timeoutMs: 2000 })
    expect(result.timedOut).toBe(false)
    expect(result.stdout.trim().split('\n')).toHaveLength(9)
  }, 15_000)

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
    const result = await checkCliBinary(script, ['--version'], 15_000)
    expect(result).toEqual({
      available: true,
      version: '1.2.3',
      versionRaw: 'fake-cli 1.2.3',
      parsedVersion: [1, 2, 3]
    })
  })

  it('rejects partial stdout on timeout or nonzero exit', async () => {
    const slow = makeScript(
      'slow-version',
      `console.log('fake-cli 9.9.9'); setTimeout(() => {}, 5000)`
    )
    const timedOut = await checkCliBinary(slow, ['--version'], 100)
    expect(timedOut.available).toBe(false)
    expect(timedOut.errorCode).toBe('timeout')

    const failing = makeScript('failing-version', `console.log('fake-cli 9.9.9'); process.exit(1)`)
    const failed = await checkCliBinary(failing, ['--version'], 15_000)
    expect(failed.available).toBe(false)
    expect(failed.errorCode).toBe('probe-failed')
  })

  it('runs binaries directly on POSIX and resolves Windows shims to their target', () => {
    expect(buildSpawnInvocation('codex', ['exec'], { platform: 'linux' })).toEqual({
      command: 'codex',
      args: ['exec'],
      verbatim: false
    })

    const binDir = join(tmp, 'win-bin')
    mkdirSync(binDir, { recursive: true })
    writeFileSync(join(binDir, 'fake-cli.CMD'), '@echo off\r\n', 'utf8')
    writeFileSync(join(binDir, 'native.EXE'), '', 'utf8')
    const scriptPath = join(binDir, 'tool.cjs')
    writeFileSync(scriptPath, 'console.log(1)\n', 'utf8')
    writeFileSync(
      join(binDir, 'tool.CMD'),
      `@echo off\r\n"${process.execPath}" "%~dp0tool.cjs" %*\r\n`,
      'utf8'
    )
    const env = { PATH: binDir, PATHEXT: '.EXE;.CMD', ComSpec: 'C:\\Windows\\system32\\cmd.exe' }

    const native = buildSpawnInvocation('native', ['--version'], { platform: 'win32', env })
    expect(native.verbatim).toBe(false)
    expect(native.command).toBe(join(binDir, 'native.EXE'))
    expect(native.args).toEqual(['--version'])

    const shim = buildSpawnInvocation('tool', ['--version'], { platform: 'win32', env })
    expect(shim.verbatim).toBe(false)
    expect(shim.command).toBe(process.execPath)
    expect(shim.args).toEqual([scriptPath, '--version'])

    // An unrecognized shim falls back to cmd.exe with escaped metacharacters.
    const fallback = buildSpawnInvocation('fake-cli', ['one two', '--flag'], { platform: 'win32', env })
    expect(fallback.verbatim).toBe(true)
    expect(fallback.command).toBe(env.ComSpec)
    expect(fallback.args.slice(0, 3)).toEqual(['/d', '/s', '/c'])
    const line = fallback.args[3] ?? ''
    expect(line).toContain('fake-cli.CMD')
    expect(line).toContain('^"--flag^"')
    expect(line.startsWith('"')).toBe(true)
    expect(line.endsWith('"')).toBe(true)
  })

  it('parses npm-style Windows shims to their script or native target', () => {
    const nodeShim = '@echo off\r\n"C:\\Program Files\\nodejs\\node.exe" "%~dp0fake-cli.cjs" %*\r\n'
    expect(parseWindowsShim(nodeShim, 'C:\\tools\\fake-cli.cmd')).toEqual({
      program: 'C:\\Program Files\\nodejs\\node.exe',
      script: 'C:\\tools\\fake-cli.cjs'
    })

    const npmShim = [
      '@ECHO off',
      'IF EXIST "%dp0%\\node.exe" (',
      '  SET "_prog=%dp0%\\node.exe"',
      ') ELSE (',
      '  SET "_prog=node"',
      ')',
      'endLocal & "%_prog%"  "%dp0%\\node_modules\\pkg\\cli.js" %*'
    ].join('\r\n')
    expect(parseWindowsShim(npmShim, 'C:\\tools\\npm-cli.cmd')).toEqual({
      program: 'C:\\tools\\node.exe',
      script: 'C:\\tools\\node_modules\\pkg\\cli.js'
    })

    const nativeShim = '@echo off\r\n"%dp0%\\bin\\codex.exe" %*\r\n'
    expect(parseWindowsShim(nativeShim, 'C:\\tools\\codex.cmd')).toEqual({
      exe: 'C:\\tools\\bin\\codex.exe'
    })

    expect(parseWindowsShim('@echo off\r\necho nothing\r\n', 'C:\\tools\\empty.cmd')).toBeUndefined()
  })

  it('escapes cmd.exe metacharacters and embedded quotes in arguments', () => {
    expect(escapeCmdCommand('C:\\Program Files\\tool.cmd')).toBe('C:\\Program^ Files\\tool.cmd')
    expect(escapeCmdArgument('plain')).toBe('^"plain^"')
    expect(escapeCmdArgument('two words')).toBe('^"two^ words^"')
    expect(escapeCmdArgument('say "hi"')).toBe('^"say^ \\^"hi\\^"^"')
    expect(escapeCmdArgument('a&b')).toBe('^"a^&b^"')
    expect(escapeCmdArgument('100%')).toBe('^"100^%^"')
  })
})

describe('Claude CLI plan streaming', () => {
  it('passes structured-output JSON pieces through, across chunk boundaries', () => {
    const seen: string[] = []
    const push = planDeltas((delta) => seen.push(delta))
    const line = (partial: string): string =>
      JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: partial } } })
    const text = `${line('{"actions": [')}\n${JSON.stringify({ type: 'assistant' })}\n${line('{"type":"wait","ms":1}')}\n`
    push(text.slice(0, 40))
    push(text.slice(40))
    expect(seen).toEqual(['{"actions": [', '{"type":"wait","ms":1}'])
    expect(buildClaudeArgs()).toContain('--include-partial-messages')
  })
  it('does not stream a second message of the same request on top of the first (retry, TASK-54)', () => {
    const seen: string[] = []
    const push = planDeltas((delta) => seen.push(delta))
    const start = JSON.stringify({ type: 'stream_event', event: { type: 'message_start', message: {} } })
    const line = (partial: string): string =>
      JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: partial } } })
    push(`${start}\n${line('{"actions":[{"type":"click","x":1,')}\n${start}\n${line('{"actions":[{"type":"click","x":1,"y":2}]}')}\n`)
    expect(seen).toEqual(['{"actions":[{"type":"click","x":1,'])
  })
})
