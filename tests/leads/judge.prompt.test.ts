import { describe, expect, it } from 'vitest'
import {
  DEFAULT_JUDGE_BATCH_SIZE,
  JUDGE_COMMENT_SYSTEM,
  JUDGE_NOTE_SYSTEM,
  buildJudgeChatMessages,
  chunkForJudge
} from '../../src/main/leads/judgePrompt'

describe('judgePrompt', () => {
  it('comment 模式消息含业务规则、条数约束与数组 schema', () => {
    const messages = buildJudgeChatMessages({
      mode: 'comment',
      businessRules: '规则A：优先求助评论',
      keywords: ['辅食'],
      items: [
        { index: 1, text: '求推荐奶粉', noteTitle: '育儿笔记' },
        { index: 2, text: '多少钱' }
      ]
    })

    expect(messages).toHaveLength(2)
    expect(messages[0]).toEqual({ role: 'system', content: JUDGE_COMMENT_SYSTEM })
    expect(JUDGE_COMMENT_SYSTEM).toContain('JSON 数组')
    expect(JUDGE_COMMENT_SYSTEM).toContain('数组长度必须与输入条数一致')

    const user = messages[1].content
    expect(user).toContain('规则A：优先求助评论')
    expect(user).toContain('辅食')
    expect(user).toContain('共 2 条')
    expect(user).toContain('数组长度必须与下方条目数一致')
    expect(user).toContain('求推荐奶粉')
    expect(user).toContain('育儿笔记')
    expect(user).not.toContain('isStrongNoteIntent')
  })

  it('note 模式消息含 isStrongNoteIntent 与强求购/强求助约束', () => {
    const messages = buildJudgeChatMessages({
      mode: 'note',
      businessRules: '规则B：笔记强意向',
      item: { title: '急求渠道', text: '哪里能买到这款辅食' }
    })

    expect(messages[0]).toEqual({ role: 'system', content: JUDGE_NOTE_SYSTEM })
    expect(JUDGE_NOTE_SYSTEM).toContain('isStrongNoteIntent')
    expect(JUDGE_NOTE_SYSTEM).toMatch(/强求购|强求助/)

    const user = messages[1].content
    expect(user).toContain('规则B：笔记强意向')
    expect(user).toContain('isStrongNoteIntent')
    expect(user).toContain('强求购')
    expect(user).toContain('强求助')
    expect(user).toContain('哪里能买到这款辅食')
    expect(user).toContain('急求渠道')
    expect(user).not.toContain('待判定评论')
  })

  it('默认批次大小为 8 且可按批切分', () => {
    expect(DEFAULT_JUDGE_BATCH_SIZE).toBe(8)
    const items = Array.from({ length: 17 }, (_, i) => i)
    expect(chunkForJudge(items).map((c) => c.length)).toEqual([8, 8, 1])
    expect(chunkForJudge([])).toEqual([])
  })
})
