import { describe, expect, it } from 'vitest'
import { createPlatformLeadAdapters } from '../../src/main/leads/adapters'
import { ensureChineseError } from '../../src/main/leads/adapters/browserSession'
import { asRecord, findRecords, limitItems, text } from '../../src/main/leads/adapters/jsonHelpers'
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

  it('将英文异常包装为中文可读错误，并保留已有中文错误', () => {
    const wrapped = ensureChineseError(new Error('Debugger is not attached'), '暂时无法读取评论，请确认已登录或稍后重试。')
    expect(wrapped.message).toBe('暂时无法读取评论，请确认已登录或稍后重试。')

    const preserved = ensureChineseError(new Error('暂未登录抖音，请先完成登录后再采集。'), '暂时无法搜索笔记，请确认已登录或稍后重试。')
    expect(preserved.message).toBe('暂未登录抖音，请先完成登录后再采集。')
  })

  it('共享 JSON 解析辅助可提取记录并限制条数', () => {
    const records = findRecords(
      { data: [{ aweme_id: '1', nested: { aweme_id: '2' } }] },
      (record) => Boolean(text(record.aweme_id))
    )
    expect(records.map((record) => text(record.aweme_id))).toEqual(['1', '2'])
    expect(asRecord(null)).toBeNull()
    expect(limitItems([1, 2, 3, 4], 2)).toEqual([1, 2])
  })
})
