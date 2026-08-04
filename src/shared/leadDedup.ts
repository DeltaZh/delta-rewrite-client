import type { Lead } from './leads'
import type { Platform } from './types'

export function leadUserKey(platform: Platform, userId: string): string {
  return `${platform}:${userId}`
}

export function mergeLeadByUser(existing: Lead | undefined, incoming: Lead): Lead {
  if (!existing) return incoming

  const winner = incoming.intentScore > existing.intentScore ? incoming : existing
  return {
    ...winner,
    id: existing.id,
    createdAt: existing.createdAt,
    status: existing.status,
    updatedAt: incoming.updatedAt
  }
}
