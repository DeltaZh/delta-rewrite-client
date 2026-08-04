import { chatCompletion } from '../dashscope/textClient'
import { parseJudgeResponse } from '../../shared/leadJudgeSchema'
import type { ContentCandidate, LeadJudgeResult, RawComment } from '../../shared/leads'
import {
  DEFAULT_JUDGE_BATCH_SIZE,
  buildJudgeChatMessages,
  chunkForJudge,
  type JudgeContext
} from './judgePrompt'

export type { JudgeContext }
export { DEFAULT_JUDGE_BATCH_SIZE }

export interface JudgeCommentItem {
  text: string
  noteTitle?: string
}

function toCommentItems(items: JudgeCommentItem[] | RawComment[]): JudgeCommentItem[] {
  return items.map((item) => {
    if ('content' in item && typeof item.content === 'string' && !('text' in item)) {
      return { text: item.content }
    }
    return item as JudgeCommentItem
  })
}

/**
 * 批量判定评论意向。默认每批 8 条，顺序请求百炼后拼接结果。
 */
export async function judgeComments(
  items: JudgeCommentItem[] | RawComment[],
  ctx: JudgeContext,
  options?: { batchSize?: number }
): Promise<LeadJudgeResult[]> {
  const comments = toCommentItems(items)
  if (comments.length === 0) return []

  const batches = chunkForJudge(comments, options?.batchSize ?? DEFAULT_JUDGE_BATCH_SIZE)
  const results: LeadJudgeResult[] = []

  for (const batch of batches) {
    const messages = buildJudgeChatMessages({
      mode: 'comment',
      businessRules: ctx.businessRules,
      keywords: ctx.keywords,
      items: batch.map((item, i) => ({
        index: i + 1,
        text: item.text,
        noteTitle: item.noteTitle
      }))
    })

    const { text } = await chatCompletion({
      model: ctx.model,
      messages,
      onChunk: undefined
    })

    results.push(...parseJudgeResponse(text, batch.length))
  }

  return results
}

/**
 * 单条判定笔记正文；仅强求购/强求助时应返回 isStrongNoteIntent=true 且高分。
 */
export async function judgeNote(
  candidate: ContentCandidate | { title?: string; text: string },
  ctx: JudgeContext
): Promise<LeadJudgeResult> {
  const title = 'title' in candidate ? candidate.title : undefined
  const text =
    'text' in candidate && typeof candidate.text === 'string'
      ? candidate.text
      : (candidate as ContentCandidate).summary ?? ''

  const messages = buildJudgeChatMessages({
    mode: 'note',
    businessRules: ctx.businessRules,
    keywords: ctx.keywords,
    item: { title, text }
  })

  const { text: responseText } = await chatCompletion({
    model: ctx.model,
    messages,
    onChunk: undefined
  })

  const [result] = parseJudgeResponse(responseText, 1)
  return result
}
