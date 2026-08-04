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
  const userId =
    comment.userId?.trim() || `comment:${comment.platform}:${comment.commentId}`
  // 线索上的 contentId 必须是父笔记/视频 ID（优先评论自带 note_id / aweme_id）
  const parentContentId = comment.contentId?.trim() || content.contentId
  return {
    id: randomUUID(),
    sourceType: 'comment',
    platform: comment.platform,
    contentId: parentContentId,
    contentUrl: content.url,
    commentId: comment.commentId,
    userId,
    nickname: comment.nickname?.trim() || '未显示昵称',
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

/** 缺作者信息时仍可入库：用笔记 ID 占位，保证能打开来源定位。 */
export function createNoteLead(
  taskId: string | undefined,
  content: ContentCandidate,
  result: LeadJudgeResult
): Lead {
  const now = new Date().toISOString()
  const userId =
    content.authorId?.trim() || `note:${content.platform}:${content.contentId}`
  return {
    id: randomUUID(),
    sourceType: 'note',
    platform: content.platform,
    contentId: content.contentId,
    contentUrl: content.url,
    userId,
    nickname: content.authorName?.trim() || '未显示作者',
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
