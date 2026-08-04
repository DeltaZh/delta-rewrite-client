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

export function nextConsecutiveFailureCount(current: number, succeeded: boolean): number {
  return succeeded ? 0 : current + 1
}

export function isContinuousFailureThresholdReached(count: number): boolean {
  return count >= CONTINUOUS_FAILURE_THRESHOLD
}
