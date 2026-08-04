import type { Platform } from '../../../shared/types'
import type { ContentCandidate, RawComment } from '../../../shared/leads'

export interface PlatformLeadAdapter {
  platform: Platform
  searchNotes(keyword: string, limit: number): Promise<ContentCandidate[]>
  resolveNote(url: string): Promise<ContentCandidate>
  listComments(content: ContentCandidate, limit: number): Promise<RawComment[]>
}

export function uniqueBy<T>(items: T[], keyOf: (item: T) => string): T[] {
  return Array.from(new Map(items.map((item) => [keyOf(item), item])).values())
}
