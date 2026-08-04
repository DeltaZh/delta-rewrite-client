import { describe, expect, it } from 'vitest'
import { createNoteLead } from '../../src/main/leads/pipelineRecords'
import type { ContentCandidate, LeadJudgeResult } from '../../src/shared/leads'

const judge: LeadJudgeResult = {
  intentScore: 88,
  tags: ['求购'],
  reason: '明确求购',
  lifeStage: '相关客户',
  childAgeMonthsAtComment: null,
  isStrongNoteIntent: true
}

describe('createNoteLead', () => {
  it('缺少作者时仍可入库，并用笔记 ID 占位', () => {
    const content: ContentCandidate = {
      platform: 'xiaohongshu',
      contentId: '6a3e8e96000000001702b162',
      url: 'https://www.xiaohongshu.com/explore/6a3e8e96000000001702b162',
      title: '宠物用品求助',
      summary: '求推荐猫砂',
      source: 'search'
    }
    const lead = createNoteLead('task-1', content, judge)
    expect(lead.userId).toBe('note:xiaohongshu:6a3e8e96000000001702b162')
    expect(lead.nickname).toBe('未显示作者')
    expect(lead.contentId).toBe(content.contentId)
    expect(lead.contentUrl).toBe(content.url)
    expect(lead.rawText).toContain('求推荐猫砂')
  })
})
