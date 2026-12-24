import { WHISPER_BASE } from '@shared/stt-models'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalStt, SttConsentRequiredError, modelCachePath } from '../../src/main/audio/stt'

interface PipelineCall {
  task: string
  model: string
  options: Record<string, unknown>
  env: { cacheDir: string | null; useFSCache: boolean; allowRemoteModels: boolean }
}

const mockState = vi.hoisted(() => ({
  calls: [] as PipelineCall[],
  mode: 'ok' as 'ok' | 'throw',
  env: {
    cacheDir: '/transformers/default-cache' as string | null,
    useFSCache: false,
    allowRemoteModels: true,
    allowLocalModels: true
  }
}))

vi.mock('@huggingface/transformers', () => ({
  env: mockState.env,
  pipeline: vi.fn(async (task: string, model: string, options: Record<string, unknown>) => {
    mockState.calls.push({
      task,
      model,
      options,
      env: {
        cacheDir: mockState.env.cacheDir,
        useFSCache: mockState.env.useFSCache,
        allowRemoteModels: mockState.env.allowRemoteModels
      }
    })
    if (mockState.mode === 'throw') throw new Error('invalid onnx graph')
    return async () => ({ text: 'mocked transcript' })
  })
}))

const tempDirs: string[] = []

function makeCacheDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-stt-loader-'))
  tempDirs.push(dir)
  return dir
}

function writeCompleteModelCache(cacheDir: string): string {
  const dir = modelCachePath(WHISPER_BASE, cacheDir)!
  mkdirSync(join(dir, 'onnx'), { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ model_type: 'whisper' }))
  writeFileSync(join(dir, 'tokenizer.json'), JSON.stringify({ version: '1.0' }))
  writeFileSync(join(dir, 'tokenizer_config.json'), JSON.stringify({}))
  writeFileSync(join(dir, 'preprocessor_config.json'), JSON.stringify({}))
  writeFileSync(join(dir, 'onnx', 'encoder_model.onnx'), Buffer.from('encoder'))
  writeFileSync(join(dir, 'onnx', 'decoder_model_merged.onnx'), Buffer.from('decoder'))
  return dir
}

beforeEach(() => {
  mockState.calls.length = 0
  mockState.mode = 'ok'
  mockState.env.cacheDir = '/transformers/default-cache'
  mockState.env.useFSCache = false
  mockState.env.allowRemoteModels = true
  mockState.env.allowLocalModels = true
})

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('default transformers loader', () => {
  it('never calls transformers before consent when no cache exists', async () => {
    const cacheDir = makeCacheDir()
    const stt = new LocalStt({ cacheDir })
    await expect(stt.transcribe(new Int16Array([1, 2, 3]), 16000)).rejects.toBeInstanceOf(
      SttConsentRequiredError
    )
    expect(mockState.calls).toHaveLength(0)
    expect(mockState.env.cacheDir).toBe('/transformers/default-cache')
    expect(mockState.env.useFSCache).toBe(false)
  })

  it('loads a complete cache with localFilesOnly and remote access disabled', async () => {
    const cacheDir = makeCacheDir()
    writeCompleteModelCache(cacheDir)
    const stt = new LocalStt({ cacheDir })
    expect(await stt.transcribe(new Int16Array([1, 2, 3]), 16000)).toBe('mocked transcript')
    expect(mockState.calls).toHaveLength(1)
    const call = mockState.calls[0]!
    expect(call.task).toBe('automatic-speech-recognition')
    expect(call.model).toBe(WHISPER_BASE)
    expect(call.options).toEqual({ cache_dir: cacheDir, local_files_only: true })
    expect(call.env).toEqual({
      cacheDir,
      useFSCache: true,
      allowRemoteModels: false
    })
    // Global env is restored after the load.
    expect(mockState.env.cacheDir).toBe('/transformers/default-cache')
    expect(mockState.env.allowRemoteModels).toBe(true)
  })

  it('allows remote access only after consent and restores env afterwards', async () => {
    const cacheDir = makeCacheDir()
    const stt = new LocalStt({ cacheDir, consent: true })
    expect(await stt.transcribe(new Int16Array([1, 2, 3]), 16000)).toBe('mocked transcript')
    expect(mockState.calls).toHaveLength(1)
    const call = mockState.calls[0]!
    expect(call.options).toEqual({ cache_dir: cacheDir, local_files_only: false, progress_callback: expect.any(Function) })
    expect(call.env).toEqual({
      cacheDir,
      useFSCache: true,
      allowRemoteModels: true
    })
    expect(mockState.env.cacheDir).toBe('/transformers/default-cache')
  })

  it('cleans a cache whose offline load fails and does not download without consent', async () => {
    const cacheDir = makeCacheDir()
    const modelDir = writeCompleteModelCache(cacheDir)
    mockState.mode = 'throw'
    const stt = new LocalStt({ cacheDir })
    await expect(stt.transcribe(new Int16Array([1, 2, 3]), 16000)).rejects.toBeInstanceOf(
      SttConsentRequiredError
    )
    expect(mockState.calls).toHaveLength(1)
    expect(mockState.calls[0]?.options['local_files_only']).toBe(true)
    expect(mockState.calls[0]?.env.allowRemoteModels).toBe(false)
    expect(stt.cacheStatus().cacheState).toBe('missing')
    expect(stt.cacheStatus().corruptCacheCleanups).toBe(1)
    expect(existsSync(modelDir)).toBe(false)
  })
})
