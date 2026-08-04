import { findLeadBySource, leadUserKey, mergeLeadByUser } from '../../shared/leadDedup'
import type { Lead } from '../../shared/leads'

/**
 * 入库策略：
 * 1) 同评论 / 同笔记正文已存在 → 跳过（避免重复采集入库）
 * 2) 否则按 platform+userId upsert；同用户保留更高意向分
 */
export function applyUpsertLead(all: Lead[], incoming: Lead): Lead[] {
  if (findLeadBySource(all, incoming)) {
    return all
  }
  const key = leadUserKey(incoming.platform, incoming.userId)
  const index = all.findIndex((item) => leadUserKey(item.platform, item.userId) === key)
  if (index < 0) return [...all, incoming]
  const next = all.slice()
  next[index] = mergeLeadByUser(all[index], incoming)
  return next
}
