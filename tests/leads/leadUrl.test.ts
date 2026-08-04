import { describe, expect, it } from 'vitest'
import { parseLeadUrls } from '../../src/shared/leadUrl'

describe('parseLeadUrls', () => {
  it('识别抖音与小红书并收集坏行', () => {
    const r = parseLeadUrls('https://www.douyin.com/video/1\nbad\nhttps://www.xiaohongshu.com/explore/abc')
    expect(r.ok).toHaveLength(2)
    expect(r.bad).toEqual(['bad'])
  })
})
