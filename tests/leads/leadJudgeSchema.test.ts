import { describe, expect, it } from 'vitest'
import { parseJudgeResponse } from '../../src/shared/leadJudgeSchema'

describe('parseJudgeResponse', () => {
  it('解析数组并校正分数', () => {
    const text = '```json\n[{"intentScore":120,"tags":["高意向"],"reason":"求助","lifeStage":"相关客户","childAgeMonthsAtComment":null}]\n```'
    const [one] = parseJudgeResponse(text, 1)
    expect(one.intentScore).toBe(100)
    expect(one.tags).toContain('高意向')
  })
})
