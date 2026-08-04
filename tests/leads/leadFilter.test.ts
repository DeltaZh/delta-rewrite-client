import { describe, expect, it } from 'vitest'
import { isGarbageComment } from '../../src/shared/leadFilter'

describe('isGarbageComment', () => {
  it('过滤纯表情与过短', () => {
    expect(isGarbageComment('😂😂')).toBe(true)
    expect(isGarbageComment('好')).toBe(true)
    expect(isGarbageComment('求推荐纸尿裤有没有刺激')).toBe(false)
  })
})
