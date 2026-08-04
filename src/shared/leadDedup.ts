import type { Lead } from './leads'
import type { Platform } from './types'

export function leadUserKey(platform: Platform, userId: string): string {
  return `${platform}:${userId}`
}

/** 评论线索唯一键：同评论不重复入库 */
export function leadCommentSourceKey(platform: Platform, commentId: string): string {
  return `${platform}:comment:${commentId}`
}

/** 笔记正文线索唯一键：同笔记不重复入库 */
export function leadNoteSourceKey(platform: Platform, contentId: string): string {
  return `${platform}:note:${contentId}`
}

export function findLeadBySource(all: Lead[], incoming: Lead): Lead | undefined {
  if (incoming.sourceType === 'comment' && incoming.commentId) {
    const key = leadCommentSourceKey(incoming.platform, incoming.commentId)
    return all.find(
      (item) =>
        item.sourceType === 'comment' &&
        item.commentId &&
        leadCommentSourceKey(item.platform, item.commentId) === key
    )
  }
  if (incoming.sourceType === 'note') {
    const key = leadNoteSourceKey(incoming.platform, incoming.contentId)
    return all.find(
      (item) =>
        item.sourceType === 'note' &&
        leadNoteSourceKey(item.platform, item.contentId) === key
    )
  }
  return undefined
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
