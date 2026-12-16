import { describe, expect, it } from 'vitest'
import { classifyDemoIntent } from '../../src/shared/demo-intent'

describe('demo intent', () => {
  it('teaching requests point instead of acting', () => {
    expect(classifyDemoIntent('Show me where conditional formatting is')).toBe('annotate')
    expect(classifyDemoIntent('How do I add a layer mask?')).toBe('annotate')
    expect(classifyDemoIntent('저장 버튼 어디 있어?')).toBe('annotate')
    expect(classifyDemoIntent('open Notes')).toBe('open')
  })
})
