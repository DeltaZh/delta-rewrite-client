import { LEAD_LIMITS, type CrawlPlatform } from '../../shared/leads'
import type { Platform } from '../../shared/types'

export const CONTINUOUS_FAILURE_THRESHOLD = 3

export function selectTaskPlatforms(platform: CrawlPlatform): Platform[] {
  return platform === 'both' ? ['douyin', 'xiaohongshu'] : [platform]
}

export function normalizeRequestInterval(intervalMs: number): number {
  return Math.min(
    LEAD_LIMITS.maxRequestIntervalMs,
    Math.max(LEAD_LIMITS.minRequestIntervalMs, intervalMs)
  )
}

/** 采集动作间隔：在 3～10 秒内均匀随机，降低固定节拍特征。 */
export function nextHumanRequestIntervalMs(
  random: () => number = Math.random
): number {
  const min = LEAD_LIMITS.minRequestIntervalMs
  const max = LEAD_LIMITS.humanRequestIntervalMaxMs
  const span = Math.max(0, max - min)
  return min + Math.floor(random() * (span + 1))
}

export function nextConsecutiveFailureCount(current: number, succeeded: boolean): number {
  return succeeded ? 0 : current + 1
}

export function isContinuousFailureThresholdReached(count: number): boolean {
  return count >= CONTINUOUS_FAILURE_THRESHOLD
}

/**
 * 连续网络失败时是否应暂停整任务。
 * both 任务只隔离失败平台分支，不中断另一平台。
 */
export function shouldPauseTaskOnContinuousNetworkFailure(
  taskPlatform: CrawlPlatform
): boolean {
  return taskPlatform !== 'both'
}

/** 采集流水线或 pending 重试任一占用时，调度器与互斥入口视为忙碌。 */
export function isPipelineBusy(state: {
  runningTaskId: string | null
  pendingRetryRunning: boolean
}): boolean {
  return Boolean(state.runningTaskId) || state.pendingRetryRunning
}
