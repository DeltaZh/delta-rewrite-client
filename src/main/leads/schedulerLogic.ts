import { LEAD_LIMITS, type CrawlTask } from '../../shared/leads'

export function isCrawlTaskDue(task: CrawlTask, nowMs = Date.now()): boolean {
  if (
    !task.scheduleEnabled ||
    !['idle', 'done', 'error'].includes(task.status)
  ) {
    return false
  }
  if (!task.lastRunAt) return true

  const lastRunMs = Date.parse(task.lastRunAt)
  if (!Number.isFinite(lastRunMs)) return true

  const intervalMinutes = Math.max(
    LEAD_LIMITS.minScheduleMinutes,
    task.scheduleIntervalMinutes
  )
  return nowMs - lastRunMs >= intervalMinutes * 60_000
}
