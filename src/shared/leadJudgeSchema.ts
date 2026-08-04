import type { LeadJudgeResult } from './leads'

const KNOWN_LIFE_STAGES = new Set(['不明', '相关客户', '其它'])

export const JUDGE_JSON_SCHEMA_COMMENT = `请严格输出 JSON 数组，数组长度必须与下方条目数一致。每项字段：
- intentScore: 0-100 整数
- tags: 2-5 个中文短标签
- reason: 简短中文理由
- lifeStage: 不明 | 相关客户 | 其它
- childAgeMonthsAtComment: 整数或 null`

export const JUDGE_JSON_SCHEMA_NOTE = `请严格输出单个 JSON 对象。字段：
- intentScore: 0-100 整数
- tags: 2-5 个中文短标签
- reason: 简短中文理由
- lifeStage: 不明 | 相关客户 | 其它
- childAgeMonthsAtComment: 整数或 null
- isStrongNoteIntent: boolean（仅当笔记正文为强求购/强求助时为 true）`

export interface JudgeCommentPromptItem {
  index: number
  text: string
  noteTitle?: string
}

export interface JudgeNotePromptItem {
  title?: string
  text: string
}

export type BuildJudgeUserPromptArgs =
  | {
      mode: 'comment'
      businessRules: string
      keywords?: string[]
      items: JudgeCommentPromptItem[]
    }
  | {
      mode: 'note'
      businessRules: string
      keywords?: string[]
      item: JudgeNotePromptItem
    }

function stripCodeFence(text: string): string {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

function clampScore(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, Math.round(n)))
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5)
}

function normalizeLifeStage(value: unknown): string {
  if (typeof value !== 'string') return '不明'
  const trimmed = value.trim()
  return KNOWN_LIFE_STAGES.has(trimmed) ? trimmed : '不明'
}

function normalizeChildAge(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return null
  return Math.round(n)
}

function normalizeJudgeItem(raw: unknown): LeadJudgeResult {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const result: LeadJudgeResult = {
    intentScore: clampScore(obj.intentScore),
    tags: normalizeTags(obj.tags),
    reason: typeof obj.reason === 'string' ? obj.reason.trim() : '',
    lifeStage: normalizeLifeStage(obj.lifeStage),
    childAgeMonthsAtComment: normalizeChildAge(obj.childAgeMonthsAtComment)
  }
  if (typeof obj.isStrongNoteIntent === 'boolean') {
    result.isStrongNoteIntent = obj.isStrongNoteIntent
  }
  return result
}

export function parseJudgeResponse(text: string, expectedCount: number): LeadJudgeResult[] {
  const jsonText = stripCodeFence(text)
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('判定结果不是合法 JSON')
  }

  const arr = Array.isArray(parsed) ? parsed : [parsed]
  if (arr.length !== expectedCount) {
    throw new Error(`判定结果条数应为 ${expectedCount}，实际为 ${arr.length}`)
  }

  return arr.map(normalizeJudgeItem)
}

function formatKeywords(keywords?: string[]): string {
  if (!keywords?.length) return ''
  return `\n\n本次采集关键词：${keywords.join('、')}`
}

export function buildJudgeUserPrompt(args: BuildJudgeUserPromptArgs): string {
  const keywordBlock = formatKeywords(args.keywords)
  const rulesBlock = args.businessRules.trim()

  if (args.mode === 'comment') {
    const itemsBlock = args.items
      .map((item) => {
        const title = item.noteTitle ? `\n笔记标题：${item.noteTitle}` : ''
        return `[${item.index}]${title}\n评论：${item.text}`
      })
      .join('\n\n')

    return `${rulesBlock}${keywordBlock}

${JUDGE_JSON_SCHEMA_COMMENT}

待判定评论（共 ${args.items.length} 条）：
${itemsBlock}`
  }

  const { title, text } = args.item
  const titleLine = title ? `笔记标题：${title}\n` : ''
  return `${rulesBlock}${keywordBlock}

${JUDGE_JSON_SCHEMA_NOTE}

待判定笔记正文：
${titleLine}正文：${text}`
}
