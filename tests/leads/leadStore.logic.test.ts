import { describe, expect, it } from 'vitest'
import { applyUpsertLead } from '../../src/main/leads/applyUpsertLead'
import type { Lead } from '../../src/shared/leads'

const lead = (overrides: Partial<Lead> & Pick<Lead, 'id' | 'userId' | 'intentScore'>): Lead => ({
  sourceType: 'comment',
  platform: 'xiaohongshu',
  contentId: 'n1',
  contentUrl: 'https://x',
  rawText: 'text',
  tags: [],
  reason: 'r',
  status: 'new',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides
})

describe('applyUpsertLead', () => {
  it('同用户高分覆盖并保留原 id/status/createdAt', () => {
    const existing = lead({
      id: 'keep-me',
      userId: 'u1',
      intentScore: 70,
      status: 'following',
      rawText: 'old'
    })
    const incoming = lead({
      id: 'new-id',
      userId: 'u1',
      intentScore: 90,
      status: 'new',
      rawText: 'better',
      updatedAt: '2026-02-01T00:00:00.000Z'
    })

    const next = applyUpsertLead([existing], incoming)

    expect(next).toHaveLength(1)
    expect(next[0].intentScore).toBe(90)
    expect(next[0].rawText).toBe('better')
    expect(next[0].id).toBe('keep-me')
    expect(next[0].status).toBe('following')
    expect(next[0].createdAt).toBe(existing.createdAt)
    expect(next[0].updatedAt).toBe('2026-02-01T00:00:00.000Z')
  })

  it('不同用户追加', () => {
    const a = lead({ id: 'a', userId: 'u1', intentScore: 60 })
    const b = lead({ id: 'b', userId: 'u2', intentScore: 80 })

    const next = applyUpsertLead([a], b)

    expect(next).toHaveLength(2)
    expect(next.map((l) => l.userId)).toEqual(['u1', 'u2'])
  })
})
