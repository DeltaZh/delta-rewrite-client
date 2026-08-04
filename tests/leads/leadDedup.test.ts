import { describe, expect, it } from 'vitest'
import { mergeLeadByUser } from '../../src/shared/leadDedup'
import type { Lead } from '../../src/shared/leads'

const base = (score: number): Lead => ({
  id: 'a',
  sourceType: 'comment',
  platform: 'xiaohongshu',
  contentId: 'n1',
  contentUrl: 'https://x',
  userId: 'u1',
  rawText: 'x',
  intentScore: score,
  tags: [],
  reason: 'r',
  status: 'new',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
})

describe('mergeLeadByUser', () => {
  it('保留更高分并更新时间', () => {
    const older = base(70)
    const newer = { ...base(90), id: 'b', rawText: 'new', updatedAt: '2026-02-01T00:00:00.000Z' }
    const merged = mergeLeadByUser(older, newer)
    expect(merged.intentScore).toBe(90)
    expect(merged.rawText).toBe('new')
    expect(merged.id).toBe('a') // 稳定 id
  })
})
