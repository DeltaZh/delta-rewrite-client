import type { Platform } from '../../../shared/types'
import { asRecord, number, text, type JsonRecord } from './jsonHelpers'

/**
 * 对齐 redbookdesk 评论映射约定：
 * - 小红书评论的 note_id 即父笔记 ID（槽位 → contentId）
 * - 缺省时回落到当前打开的笔记/视频 ID
 * - 勿因评论带 note_id 就当成笔记卡片丢掉
 */
export function parentContentIdFromComment(
  record: JsonRecord,
  fallbackContentId: string,
  platform: Platform
): string {
  if (platform === 'xiaohongshu') {
    return text(record.note_id) ?? text(record.noteId) ?? fallbackContentId
  }
  return (
    text(record.aweme_id) ??
    text(record.awemeId) ??
    text(record.item_id) ??
    text(record.group_id) ??
    fallbackContentId
  )
}

/** CDP 可能混入其他笔记的评论：有明确父 ID 且不一致则丢弃。 */
export function commentBelongsToContent(
  parentContentId: string,
  expectedContentId: string
): boolean {
  const parent = parentContentId.trim()
  const expected = expectedContentId.trim()
  if (!parent || !expected) return false
  return parent === expected
}

/** create_time 可能是秒或毫秒（redbookdesk ReadCreateTime）。 */
export function parseCommentTimeIso(value: unknown): string | undefined {
  let ms = number(value)
  if (ms === undefined && typeof value === 'string' && /^\d+$/.test(value.trim())) {
    ms = Number(value.trim())
  }
  if (ms === undefined || ms <= 0) return undefined
  if (ms < 10_000_000_000) ms *= 1000
  try {
    return new Date(ms).toISOString()
  } catch {
    return undefined
  }
}

export function parseLikeCount(value: unknown): number | undefined {
  const direct = number(value)
  if (direct !== undefined) return direct
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())
  return undefined
}

export function extractXsecFromUrl(url: string): { token?: string; source?: string } {
  try {
    const parsed = new URL(url.trim())
    return {
      token: parsed.searchParams.get('xsec_token') || undefined,
      source: parsed.searchParams.get('xsec_source') || undefined
    }
  } catch {
    return {}
  }
}

/**
 * 笔记打开链：explore + xsec_token + xsec_source（网页打开用）。
 * 注意：redbookdesk 评论 API 的 query 不应带 xsec_source；本客户端走浏览器会话打开页，Referer/地址可带 source。
 */
export function buildXiaohongshuExploreUrl(
  noteId: string,
  xsecToken?: string,
  xsecSource?: string
): string {
  const id = noteId.trim()
  const base = `https://www.xiaohongshu.com/explore/${id}`
  if (!xsecToken?.trim()) return base
  const source = (xsecSource || 'pc_search').trim() || 'pc_search'
  const qs = new URLSearchParams()
  qs.set('xsec_token', xsecToken.trim())
  qs.set('xsec_source', source)
  return `${base}?${qs.toString()}`
}

export function resolveXiaohongshuOpenUrl(options: {
  contentId: string
  url?: string
  xsecToken?: string
  xsecSource?: string
}): string {
  const fromUrl = extractXsecFromUrl(options.url || '')
  const token = options.xsecToken?.trim() || fromUrl.token
  const source = options.xsecSource?.trim() || fromUrl.source || 'pc_search'
  const trimmed = options.url?.trim() || ''
  if (token && /xiaohongshu\.com\/(explore|discovery\/item)\//i.test(trimmed)) {
    // 已是详情链：确保带 token
    try {
      const parsed = new URL(trimmed)
      if (!parsed.searchParams.get('xsec_token')) {
        parsed.searchParams.set('xsec_token', token)
        parsed.searchParams.set('xsec_source', source)
        return parsed.toString()
      }
      return trimmed
    } catch {
      // fallthrough
    }
  }
  return buildXiaohongshuExploreUrl(options.contentId, token, source)
}

/** 专吃 comment/page 形态：data.comments[]（对齐 redbookdesk ParsePage）。 */
export function extractXiaohongshuCommentArrays(root: unknown): JsonRecord[][] {
  const arrays: JsonRecord[][] = []
  const visit = (value: unknown, depth: number): void => {
    if (depth > 10 || value === null || typeof value !== 'object') return
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1))
      return
    }
    const record = value as JsonRecord
    const comments = record.comments
    if (Array.isArray(comments) && comments.length > 0) {
      const rows = comments.filter((item): item is JsonRecord => asRecord(item) !== null)
      if (rows.some((row) => looksLikeXiaohongshuComment(row))) {
        arrays.push(rows)
      }
    }
    Object.values(record).forEach((item) => visit(item, depth + 1))
  }
  visit(root, 0)
  return arrays
}

export function looksLikeXiaohongshuComment(record: JsonRecord): boolean {
  const commentId = text(record.id) ?? text(record.comment_id) ?? text(record.commentId)
  const content = text(record.content) ?? text(record.comment_content) ?? text(record.text)
  if (!commentId || !content) return false
  // 笔记卡片：有标题 / noteCard；评论本身常带 note_id，不能排除
  if (text(record.displayTitle) || asRecord(record.noteCard) || asRecord(record.note_card)) {
    return false
  }
  if (
    text(record.title) &&
    !asRecord(record.userInfo) &&
    !asRecord(record.user_info) &&
    !asRecord(record.user)
  ) {
    return false
  }
  return true
}
