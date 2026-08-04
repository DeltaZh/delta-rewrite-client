import { describe, expect, it } from 'vitest'
import type { Lead } from '../../src/shared/leads'
import {
  hasCleanupCriteria,
  selectLeadsForCleanup
} from '../../src/shared/leadCleanup'

function lead(partial: Partial<Lead> & Pick<Lead, 'id' | 'intentScore' | 'status' | 'updatedAt'>): Lead {
  return {
    sourceType: 'comment',
    platform: 'xiaohongshu',
    contentId: 'c1',
    contentUrl: 'https://x',
    userId: partial.id,
    rawText: 'x',
    tags: [],
    reason: 'r',
    createdAt: partial.updatedAt,
    ...partial
  }
}

describe('leadCleanup', () => {
  it('无条件时不匹配', () => {
    expect(hasCleanupCriteria({})).toBe(false)
    expect(
      selectLeadsForCleanup(
        [lead({ id: '1', intentScore: 10, status: 'ignored', updatedAt: '2020-01-01T00:00:00.000Z' })],
        {}
      )
    ).toHaveLength(0)
  })

  it('按意向分、状态、天数组合筛选', () => {
    const now = Date.parse('2026-08-04T00:00:00.000Z')
    const items = [
      lead({ id: 'low-old', intentScore: 40, status: 'ignored', updatedAt: '2026-07-01T00:00:00.000Z' }),
      lead({ id: 'low-new', intentScore: 40, status: 'ignored', updatedAt: '2026-08-03T00:00:00.000Z' }),
      lead({ id: 'high-old', intentScore: 90, status: 'ignored', updatedAt: '2026-07-01T00:00:00.000Z' }),
      lead({ id: 'low-old-new', intentScore: 40, status: 'new', updatedAt: '2026-07-01T00:00:00.000Z' })
    ]
    const selected = selectLeadsForCleanup(items, {
      maxIntentScoreExclusive: 60,
      statuses: ['ignored'],
      olderThanDays: 7,
      nowMs: now
    })
    expect(selected.map((item) => item.id)).toEqual(['low-old'])
  })
})
