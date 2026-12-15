import { describe, expect, it } from 'vitest'
import { MASK_SECRETS_MAX_BYTES, maskSecrets } from '../../src/main/core/event-log'

describe('maskSecrets — TASK-26 P1-6', () => {
  it('masks provider env values and *_API_KEY/KEY/TOKEN/SECRET env values (≥8 chars), longest first', () => {
    const env = {
      OPENAI_API_KEY: 'sk-env-openai-123456',
      MY_CUSTOM_TOKEN: 'abcd1234longtoken',
      MY_SHORT_TOKEN: 'abc123',
      FOO_SECRET: 'super-secret-value',
      FOO_SECRET_SHORT: 'tiny',
      UNRELATED: 'not-a-secret-but-long'
    }
    const text =
      'a=sk-env-openai-123456 b=abcd1234longtoken c=abc123 d=super-secret-value e=tiny f=not-a-secret-but-long'
    const masked = maskSecrets(text, env)
    expect(masked).not.toContain('sk-env-openai-123456')
    expect(masked).not.toContain('abcd1234longtoken')
    expect(masked).not.toContain('super-secret-value')
    // Short env values are left alone to avoid redacting ordinary words.
    expect(masked).toContain('abc123')
    expect(masked).toContain('tiny')
    expect(masked).toContain('not-a-secret-but-long')
  })

  it('replaces the longest matching env secret first so a shorter secret cannot leave fragments', () => {
    const masked = maskSecrets('value=abcdefghijklmnop end', {
      LONG_TOKEN: 'abcdefghijklmnop',
      SHORT_TOKEN: 'abcdefgh'
    })
    expect(masked).toBe('value=[redacted] end')
  })

  it('masks proxy URL passwords and generic URL userinfo', () => {
    const proxy = {
      HTTPS_PROXY: 'http://proxyuser:proxyPassw0rd@proxy.local:8080'
    }
    expect(maskSecrets('proxy password proxyPassw0rd leaked', proxy)).not.toContain('proxyPassw0rd')
    expect(maskSecrets('https://alice:hunter2pass@example.com/v1')).toBe(
      'https://[redacted]@example.com/v1'
    )
  })

  it('masks Authorization headers, Bearer/Basic tokens, query credentials and token shapes', () => {
    const cases: Array<[string, string]> = [
      ['Authorization: Bearer abcdef123456', 'abcdef123456'],
      ['authorization=Basic dXNlcjpwYXNz', 'dXNlcjpwYXNz'],
      ['Bearer abcdefgh12345678', 'abcdefgh12345678'],
      ['https://api.test/v1/models?api_key=secretvalue123', 'secretvalue123'],
      ['https://api.test/v1/models?key=othersecret', 'othersecret'],
      ['token=thirdsecret&x=1', 'thirdsecret'],
      ['sk-ant-api03-abcdefghijk', 'sk-ant-api03-abcdefghijk'],
      ['sk-or-v1-abcdefghijk', 'sk-or-v1-abcdefghijk'],
      ['sk-abcdefghijk', 'sk-abcdefghijk'],
      ['vck_abcdefghijklmnop', 'vck_abcdefghijklmnop'],
      ['AIzaSyA-abcdefghijklmnopqrstuvwxyz12345', 'AIzaSyA-abcdefghijklmnopqrstuvwxyz12345'],
      ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature', 'eyJhbGciOiJIUzI1NiJ9']
    ]
    for (const [input, secret] of cases) {
      expect(maskSecrets(input, {})).not.toContain(secret)
    }
    expect(maskSecrets('Authorization: Bearer abcdef123456', {})).toBe('Authorization: [redacted]')
  })

  it('caps processing at 64 KiB', () => {
    const huge = `${'a'.repeat(MASK_SECRETS_MAX_BYTES + 5000)} sk-abcdefghijk`
    const masked = maskSecrets(huge, {})
    expect(masked.length).toBeLessThanOrEqual(MASK_SECRETS_MAX_BYTES)
    expect(MASK_SECRETS_MAX_BYTES).toBe(64 * 1024)
  })
})
