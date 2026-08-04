import {
  buildJudgeUserPrompt,
  type BuildJudgeUserPromptArgs
} from '../../shared/leadJudgeSchema'
import type { ChatMessage } from '../../shared/types'

/** 评论批量判定默认每批条数 */
export const DEFAULT_JUDGE_BATCH_SIZE = 8

export const JUDGE_COMMENT_SYSTEM =
  '你是获客评论分析助手。严格按 JSON 数组输出，数组长度必须与输入条数一致，不要解释。'

export const JUDGE_NOTE_SYSTEM =
  '你是获客笔记分析助手。严格按单个 JSON 对象输出，不要解释。仅当笔记正文为强求购或强求助时将 isStrongNoteIntent 设为 true 并给出高分，否则为 false。'

export interface JudgeContext {
  keywords?: string[]
  businessRules: string
  model: string
}

/** 组装判定用 system + user 消息（纯函数，不访问网络） */
export function buildJudgeChatMessages(args: BuildJudgeUserPromptArgs): ChatMessage[] {
  const system = args.mode === 'comment' ? JUDGE_COMMENT_SYSTEM : JUDGE_NOTE_SYSTEM
  return [
    { role: 'system', content: system },
    { role: 'user', content: buildJudgeUserPrompt(args) }
  ]
}

/** 按批次切分；空数组返回 [] */
export function chunkForJudge<T>(items: T[], batchSize = DEFAULT_JUDGE_BATCH_SIZE): T[][] {
  if (items.length === 0) return []
  const size = Math.max(1, batchSize)
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}
