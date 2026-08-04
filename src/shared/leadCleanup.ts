import type { Lead, LeadStatus } from './leads'

export interface LeadCleanupCriteria {
  /** 意向分低于该值（不含等于）才清理；不填则不按分数过滤 */
  maxIntentScoreExclusive?: number
  /** 仅清理这些跟进状态；空/不填则不按状态过滤 */
  statuses?: LeadStatus[]
  /** 更新时间早于「现在 − N 天」的线索；不填则不按时间过滤 */
  olderThanDays?: number
  /** 便于单测注入「现在」 */
  nowMs?: number
}

export function hasCleanupCriteria(criteria: LeadCleanupCriteria): boolean {
  return (
    typeof criteria.maxIntentScoreExclusive === 'number' ||
    (Array.isArray(criteria.statuses) && criteria.statuses.length > 0) ||
    (typeof criteria.olderThanDays === 'number' && criteria.olderThanDays > 0)
  )
}

export function matchesCleanupCriteria(lead: Lead, criteria: LeadCleanupCriteria): boolean {
  if (!hasCleanupCriteria(criteria)) return false

  if (typeof criteria.maxIntentScoreExclusive === 'number') {
    if (!(lead.intentScore < criteria.maxIntentScoreExclusive)) return false
  }

  if (Array.isArray(criteria.statuses) && criteria.statuses.length > 0) {
    if (!criteria.statuses.includes(lead.status)) return false
  }

  if (typeof criteria.olderThanDays === 'number' && criteria.olderThanDays > 0) {
    const now = criteria.nowMs ?? Date.now()
    const cutoff = now - criteria.olderThanDays * 24 * 60 * 60 * 1000
    const updated = Date.parse(lead.updatedAt)
    if (!Number.isFinite(updated) || updated >= cutoff) return false
  }

  return true
}

export function selectLeadsForCleanup(leads: Lead[], criteria: LeadCleanupCriteria): Lead[] {
  return leads.filter((lead) => matchesCleanupCriteria(lead, criteria))
}
