import { randomUUID } from 'crypto'
import type {
  ContentCandidate,
  Lead,
  LeadJudgeResult,
  RawComment
} from '../../shared/leads'

export function contentKey(content: ContentCandidate): string {
  return `${content.platform}:${content.contentId}`
}

export function commentKey(comment: RawComment): string {
  return `${comment.platform}:${comment.commentId}`
}

export function buildNoteText(content: ContentCandidate): string {
  return [content.title, content.summary]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join('\n')
}

export function createCommentLead(
  taskId: string | undefined,
  content: ContentCandidate,
  comment: RawComment,
  result: LeadJudgeResult
): Lead {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    sourceType: 'comment',
    platform: comment.platform,
    contentId: content.contentId,
    contentUrl: content.url,
    commentId: comment.commentId,
    userId: comment.userId,
    nickname: comment.nickname,
    avatarUrl: comment.avatarUrl,
    rawText: comment.content,
    intentScore: result.intentScore,
    tags: result.tags,
    reason: result.reason,
    lifeStage: result.lifeStage,
    status: 'new',
    taskId,
    createdAt: now,
    updatedAt: now
  }
}

export function createNoteLead(
  taskId: string | undefined,
  content: ContentCandidate,
  result: LeadJudgeResult
): Lead | null {
  if (!content.authorId) return null
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    sourceType: 'note',
    platform: content.platform,
    contentId: content.contentId,
    contentUrl: content.url,
    userId: content.authorId,
    nickname: content.authorName,
    rawText: buildNoteText(content),
    intentScore: result.intentScore,
    tags: result.tags,
    reason: result.reason,
    lifeStage: result.lifeStage,
    status: 'new',
    taskId,
    createdAt: now,
    updatedAt: now
  }
}

export function chunkItems<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}
