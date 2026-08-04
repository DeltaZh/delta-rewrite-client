import { describe, expect, it } from 'vitest'
import { createPlatformLeadAdapters } from '../../src/main/leads/adapters'
import { uniqueBy } from '../../src/main/leads/adapters/types'

describe('createPlatformLeadAdapters', () => {
  it('为抖音和小红书提供统一采集接口', () => {
    const adapters = createPlatformLeadAdapters()

    expect(adapters.map((adapter) => adapter.platform).sort()).toEqual(['douyin', 'xiaohongshu'])
    for (const adapter of adapters) {
      expect(typeof adapter.searchNotes).toBe('function')
      expect(typeof adapter.resolveNote).toBe('function')
      expect(typeof adapter.listComments).toBe('function')
    }
  })

  it('按传入标识去重，不会将同一内容的评论合并', () => {
    const comments = uniqueBy(
      [
        { contentId: 'video-1', commentId: 'comment-1' },
        { contentId: 'video-1', commentId: 'comment-2' },
        { contentId: 'video-1', commentId: 'comment-1' }
      ],
      (comment) => comment.commentId
    )

    expect(comments).toHaveLength(2)
    expect(comments.map((comment) => comment.commentId)).toEqual(['comment-1', 'comment-2'])
  })
})
