import { leadUserKey, mergeLeadByUser } from '../../shared/leadDedup'
import type { Lead } from '../../shared/leads'

/** 按 platform+userId upsert；同用户走 mergeLeadByUser，新用户 append */
export function applyUpsertLead(all: Lead[], incoming: Lead): Lead[] {
  const key = leadUserKey(incoming.platform, incoming.userId)
  const index = all.findIndex((item) => leadUserKey(item.platform, item.userId) === key)
  if (index < 0) return [...all, incoming]
  const next = all.slice()
  next[index] = mergeLeadByUser(all[index], incoming)
  return next
}
