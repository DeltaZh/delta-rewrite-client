import { describe, expect, it } from 'vitest'
import {
  buildCrawlTask,
  findInvalidCrawlTaskUrls,
  type CrawlTaskFormValues
} from '../../src/renderer/src/components/leads/crawlTaskForm'

const baseForm: CrawlTaskFormValues = {
  platform: 'douyin',
  keywordsText: '',
  urlsText: '',
  maxNotesPerKeyword: '10',
  maxCommentsPerNote: '50',
  minIntentScore: '60',
  scheduleEnabled: false,
  scheduleIntervalMinutes: '60'
}

describe('buildCrawlTask', () => {
  it('按行清理关键词与链接并去除重复项', () => {
    const task = buildCrawlTask(
      {
        ...baseForm,
        keywordsText: '  纸尿裤  \n\n辅食\n纸尿裤',
        urlsText:
          ' https://www.douyin.com/video/1 \nhttps://www.douyin.com/video/1\nhttps://www.xiaohongshu.com/explore/2 '
      },
      { id: 'task-1', now: '2026-08-04T00:00:00.000Z' }
    )

    expect(task.keywords).toEqual(['纸尿裤', '辅食'])
    expect(task.urls).toEqual([
      'https://www.douyin.com/video/1',
      'https://www.xiaohongshu.com/explore/2'
    ])
  })

  it('将数量、最低分和定时间隔限制在允许范围', () => {
    const task = buildCrawlTask(
      {
        ...baseForm,
        keywordsText: '纸尿裤',
        maxNotesPerKeyword: '999',
        maxCommentsPerNote: '-2',
        minIntentScore: '120',
        scheduleEnabled: true,
        scheduleIntervalMinutes: '1'
      },
      { id: 'task-2', now: '2026-08-04T00:00:00.000Z' }
    )

    expect(task.maxNotesPerKeyword).toBe(50)
    expect(task.maxCommentsPerNote).toBe(1)
    expect(task.minIntentScore).toBe(100)
    expect(task.scheduleIntervalMinutes).toBe(15)
  })

  it('无法识别的链接作为行内校验结果返回', () => {
    expect(
      findInvalidCrawlTaskUrls(
        'https://www.douyin.com/video/1\nhttps://example.com/post/2\n不是链接'
      )
    ).toEqual(['https://example.com/post/2', '不是链接'])
  })
})
