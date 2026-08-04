import { describe, expect, it } from 'vitest'
import type { CrawlTask } from '../../src/shared/leads'
import {
  CONTINUOUS_FAILURE_THRESHOLD,
  isContinuousFailureThresholdReached,
  isPipelineBusy,
  nextConsecutiveFailureCount,
  nextHumanRequestIntervalMs,
  normalizeRequestInterval,
  selectTaskPlatforms,
  shouldPauseTaskOnContinuousNetworkFailure
} from '../../src/main/leads/pipelineLogic'
import { buildNoteText } from '../../src/main/leads/pipelineRecords'
import { isCrawlTaskDue } from '../../src/main/leads/schedulerLogic'

function createTask(overrides: Partial<CrawlTask> = {}): CrawlTask {
  return {
    id: 'task-1',
    platform: 'douyin',
    keywords: ['纸尿裤'],
    urls: [],
    maxNotesPerKeyword: 10,
    maxCommentsPerNote: 50,
    minIntentScore: 60,
    scheduleEnabled: true,
    scheduleIntervalMinutes: 30,
    status: 'idle',
    createdAt: '2026-08-04T00:00:00.000Z',
    updatedAt: '2026-08-04T00:00:00.000Z',
    ...overrides
  }
}

describe('pipelineLogic', () => {
  it('两平台任务按固定顺序执行两个适配器', () => {
    expect(selectTaskPlatforms('both')).toEqual(['douyin', 'xiaohongshu'])
    expect(selectTaskPlatforms('xiaohongshu')).toEqual(['xiaohongshu'])
  })

  it('请求间隔限制在配置允许范围内', () => {
    expect(normalizeRequestInterval(1000)).toBe(3000)
    expect(normalizeRequestInterval(10_000)).toBe(10_000)
    expect(normalizeRequestInterval(90_000)).toBe(60_000)
  })

  it('真人化间隔落在 3～10 秒', () => {
    expect(nextHumanRequestIntervalMs(() => 0)).toBe(3000)
    expect(nextHumanRequestIntervalMs(() => 0.999999)).toBe(10000)
    const mid = nextHumanRequestIntervalMs(() => 0.5)
    expect(mid).toBeGreaterThanOrEqual(3000)
    expect(mid).toBeLessThanOrEqual(10000)
  })

  it('连续失败成功后归零，达到阈值时暂停', () => {
    expect(nextConsecutiveFailureCount(2, true)).toBe(0)
    expect(nextConsecutiveFailureCount(2, false)).toBe(3)
    expect(isContinuousFailureThresholdReached(CONTINUOUS_FAILURE_THRESHOLD - 1)).toBe(false)
    expect(isContinuousFailureThresholdReached(CONTINUOUS_FAILURE_THRESHOLD)).toBe(true)
  })

  it('both 连续网络失败不暂停整任务，单平台才暂停', () => {
    expect(shouldPauseTaskOnContinuousNetworkFailure('both')).toBe(false)
    expect(shouldPauseTaskOnContinuousNetworkFailure('douyin')).toBe(true)
    expect(shouldPauseTaskOnContinuousNetworkFailure('xiaohongshu')).toBe(true)
  })

  it('pending 重试占用时流水线视为忙碌', () => {
    expect(
      isPipelineBusy({ runningTaskId: null, pendingRetryRunning: true })
    ).toBe(true)
    expect(
      isPipelineBusy({ runningTaskId: 'task-1', pendingRetryRunning: false })
    ).toBe(true)
    expect(
      isPipelineBusy({ runningTaskId: null, pendingRetryRunning: false })
    ).toBe(false)
  })

  it('笔记判定文本同时包含标题与摘要', () => {
    expect(
      buildNoteText({
        platform: 'xiaohongshu',
        contentId: 'note-1',
        url: 'https://www.xiaohongshu.com/explore/note-1',
        title: '新手妈妈求助',
        summary: '宝宝红屁屁该怎么护理',
        source: 'search'
      })
    ).toBe('新手妈妈求助\n宝宝红屁屁该怎么护理')
  })
})

describe('isCrawlTaskDue', () => {
  const now = Date.parse('2026-08-04T02:00:00.000Z')

  it('从未运行的定时任务立即到期', () => {
    expect(isCrawlTaskDue(createTask(), now)).toBe(true)
  })

  it('忽略未开启、运行中、暂停或尚未到期的任务', () => {
    expect(isCrawlTaskDue(createTask({ scheduleEnabled: false }), now)).toBe(false)
    expect(isCrawlTaskDue(createTask({ status: 'running' }), now)).toBe(false)
    expect(isCrawlTaskDue(createTask({ status: 'paused' }), now)).toBe(false)
    expect(
      isCrawlTaskDue(
        createTask({ lastRunAt: '2026-08-04T01:45:01.000Z', scheduleIntervalMinutes: 15 }),
        now
      )
    ).toBe(false)
  })

  it('调度间隔至少十五分钟', () => {
    const task = createTask({
      scheduleIntervalMinutes: 1,
      lastRunAt: '2026-08-04T01:46:00.000Z'
    })
    expect(isCrawlTaskDue(task, now)).toBe(false)
    expect(
      isCrawlTaskDue({ ...task, lastRunAt: '2026-08-04T01:45:00.000Z' }, now)
    ).toBe(true)
  })
})
