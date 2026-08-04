import { describe, expect, it } from 'vitest'
import {
  buildXiaohongshuExploreUrl,
  commentBelongsToContent,
  looksLikeXiaohongshuComment,
  parentContentIdFromComment,
  parseCommentTimeIso,
  resolveXiaohongshuOpenUrl
} from '../../src/main/leads/adapters/commentMapping'
import { createCommentLead } from '../../src/main/leads/pipelineRecords'
import type { ContentCandidate, LeadJudgeResult, RawComment } from '../../src/shared/leads'

describe('commentMapping / 父笔记 ID', () => {
  it('小红书优先取评论 note_id 作为父笔记 ID', () => {
    const parent = parentContentIdFromComment(
      { id: 'c1', content: '求推荐', note_id: 'noteABC' },
      'fallbackNote',
      'xiaohongshu'
    )
    expect(parent).toBe('noteABC')
  })

  it('缺 note_id 时回落当前笔记 ID', () => {
    const parent = parentContentIdFromComment(
      { id: 'c1', content: '求推荐' },
      'fallbackNote',
      'xiaohongshu'
    )
    expect(parent).toBe('fallbackNote')
  })

  it('评论带 note_id 仍判定为评论（不能当笔记丢掉）', () => {
    expect(
      looksLikeXiaohongshuComment({
        id: 'c1',
        content: '求购猫砂',
        note_id: 'noteABC',
        user_info: { user_id: 'u1', nickname: '猫妈' }
      })
    ).toBe(true)
  })

  it('过滤不属于当前笔记的评论', () => {
    expect(commentBelongsToContent('noteA', 'noteA')).toBe(true)
    expect(commentBelongsToContent('noteB', 'noteA')).toBe(false)
  })

  it('create_time 秒级可解析', () => {
    const iso = parseCommentTimeIso(1710000000)
    expect(iso).toBe(new Date(1710000000 * 1000).toISOString())
  })

  it('打开链透传 xsec_token 与 xsec_source', () => {
    const url = buildXiaohongshuExploreUrl('note1', 'tokABC', 'pc_search')
    expect(url).toContain('xsec_token=tokABC')
    expect(url).toContain('xsec_source=pc_search')
    expect(url).toContain('/explore/note1')
  })

  it('搜索伪链接回落 explore 并保留 token', () => {
    const url = resolveXiaohongshuOpenUrl({
      contentId: 'note1',
      url: 'https://www.xiaohongshu.com/search_result/note1?xsec_token=tokABC&xsec_source=pc_search'
    })
    expect(url).toContain('/explore/note1')
    expect(url).toContain('xsec_token=tokABC')
  })
})

describe('createCommentLead', () => {
  it('线索 contentId 使用评论上的父笔记 ID', () => {
    const content: ContentCandidate = {
      platform: 'xiaohongshu',
      contentId: 'noteFromSearch',
      url: 'https://www.xiaohongshu.com/explore/noteFromSearch?xsec_token=t',
      source: 'search',
      xsecToken: 't'
    }
    const comment: RawComment = {
      platform: 'xiaohongshu',
      contentId: 'noteFromCommentField',
      commentId: 'cid1',
      userId: 'u1',
      content: '求推荐'
    }
    const judge: LeadJudgeResult = {
      intentScore: 90,
      tags: ['求购'],
      reason: '明确求购',
      lifeStage: '相关客户',
      childAgeMonthsAtComment: null
    }
    const lead = createCommentLead('task-1', content, comment, judge)
    expect(lead.contentId).toBe('noteFromCommentField')
    expect(lead.commentId).toBe('cid1')
  })
})
