import {
  hasCleanupCriteria,
  selectLeadsForCleanup,
  type LeadCleanupCriteria
} from '../../shared/leadCleanup'
import { findLeadBySource, leadUserKey } from '../../shared/leadDedup'
import type { Lead, LeadStatus } from '../../shared/leads'
import type { Platform } from '../../shared/types'
import { applyUpsertLead } from './applyUpsertLead'
import { readJsonArray, writeJsonArray } from './jsonArrayFile'
import { leadsFile } from './leadPaths'

export { applyUpsertLead } from './applyUpsertLead'

export interface LeadListFilter {
  platform?: Platform
  minScore?: number
  status?: LeadStatus
  q?: string
}

function matchesFilter(lead: Lead, filter?: LeadListFilter): boolean {
  if (!filter) return true
  if (filter.platform && lead.platform !== filter.platform) return false
  if (filter.status && lead.status !== filter.status) return false
  if (typeof filter.minScore === 'number' && lead.intentScore < filter.minScore) return false
  if (filter.q) {
    const q = filter.q.trim().toLowerCase()
    if (!q) return true
    const hay = [lead.nickname, lead.rawText, lead.reason, lead.userId, ...(lead.tags || [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (!hay.includes(q)) return false
  }
  return true
}

export function listLeads(filter?: LeadListFilter): Lead[] {
  return readJsonArray<Lead>(leadsFile())
    .filter((lead) => matchesFilter(lead, filter))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function getLead(id: string): Lead | null {
  return readJsonArray<Lead>(leadsFile()).find((lead) => lead.id === id) ?? null
}

export function upsertLead(lead: Lead): Lead {
  const all = readJsonArray<Lead>(leadsFile())
  const nextLead: Lead = {
    ...lead,
    updatedAt: new Date().toISOString()
  }
  const existingSource = findLeadBySource(all, nextLead)
  if (existingSource) return existingSource
  const next = applyUpsertLead(all, nextLead)
  writeJsonArray(leadsFile(), next)
  const key = leadUserKey(nextLead.platform, nextLead.userId)
  return next.find((item) => leadUserKey(item.platform, item.userId) === key) ?? nextLead
}

export function updateLeadStatus(id: string, status: LeadStatus): Lead | null {
  const all = readJsonArray<Lead>(leadsFile())
  const index = all.findIndex((lead) => lead.id === id)
  if (index < 0) return null
  const updated: Lead = {
    ...all[index],
    status,
    updatedAt: new Date().toISOString()
  }
  const next = all.slice()
  next[index] = updated
  writeJsonArray(leadsFile(), next)
  return updated
}

export function deleteLeads(ids: string[]): number {
  const idSet = new Set(ids.map((id) => id.trim()).filter(Boolean))
  if (idSet.size === 0) return 0
  const all = readJsonArray<Lead>(leadsFile())
  const next = all.filter((lead) => !idSet.has(lead.id))
  const deleted = all.length - next.length
  if (deleted > 0) writeJsonArray(leadsFile(), next)
  return deleted
}

export function cleanupLeads(criteria: LeadCleanupCriteria): number {
  if (!hasCleanupCriteria(criteria)) {
    throw new Error('请至少选择一项清理条件（意向分、跟进状态或天数）。')
  }
  const all = readJsonArray<Lead>(leadsFile())
  const doomed = new Set(selectLeadsForCleanup(all, criteria).map((lead) => lead.id))
  if (doomed.size === 0) return 0
  writeJsonArray(
    leadsFile(),
    all.filter((lead) => !doomed.has(lead.id))
  )
  return doomed.size
}

export function previewCleanupLeads(criteria: LeadCleanupCriteria): number {
  if (!hasCleanupCriteria(criteria)) return 0
  return selectLeadsForCleanup(readJsonArray<Lead>(leadsFile()), criteria).length
}
