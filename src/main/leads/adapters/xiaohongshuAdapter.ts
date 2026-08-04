import type { ContentCandidate, RawComment } from '../../../shared/leads'
import { type PlatformLeadAdapter, uniqueBy } from './types'
import {
  getCapturedJson,
  loadPage,
  readContentLinks,
  readInitialState,
  triggerCommentLoading,
  withSessionWindow
} from './browserSession'

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : null
}

function findRecords(value: unknown, predicate: (record: JsonRecord) => boolean, depth = 0): JsonRecord[] {
  if (depth > 7 || value === null || typeof value !== 'object') return []
  if (Array.isArray(value)) return value.flatMap((item) => findRecords(item, predicate, depth + 1))
  const record = value as JsonRecord
  const matched = predicate(record) ? [record] : []
  return matched.concat(...Object.values(record).flatMap((item) => findRecords(item, predicate, depth + 1)))
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function limitItems<T>(items: T[], limit: number): T[] {
  return items.slice(0, Math.max(1, Math.min(limit, 200)))
}

function toCandidate(record: JsonRecord, source: 'search' | 'link'): ContentCandidate | null {
  const contentId = text(record.noteId) ?? text(record.note_id)
  if (!contentId) return null
  const user = asRecord(record.user) ?? asRecord(record.userInfo)
  return {
    platform: 'xiaohongshu',
    contentId,
    url: text(record.url) ?? `https://www.xiaohongshu.com/explore/${contentId}`,
    title: text(record.title),
    summary: text(record.desc) ?? text(record.description),
    authorId: text(user?.userId) ?? text(user?.user_id),
    authorName: text(user?.nickname),
    source
  }
}

function candidateFromUrl(
  url: string,
  source: 'search' | 'link',
  title?: string,
  summary?: string
): ContentCandidate | null {
  const contentId = /\/explore\/([^/?#]+)/.exec(url)?.[1]
  if (!contentId) return null
  return { platform: 'xiaohongshu', contentId, url, title, summary, source }
}

function toComment(record: JsonRecord, contentId: string): RawComment | null {
  const commentId = text(record.id) ?? text(record.comment_id)
  const content = text(record.content)
  const user = asRecord(record.userInfo) ?? asRecord(record.user_info) ?? asRecord(record.user)
  if (!commentId || !content || !user) return null
  return {
    platform: 'xiaohongshu',
    contentId,
    commentId,
    userId: text(user.userId) ?? text(user.user_id) ?? '',
    nickname: text(user.nickname),
    avatarUrl: text(user.image) ?? text(user.avatar),
    content,
    commentedAt: number(record.createTime)
      ? new Date(number(record.createTime)!).toISOString()
      : undefined,
    likeCount: number(record.likeCount) ?? number(record.like_count)
  }
}

export const xiaohongshuAdapter: PlatformLeadAdapter = {
  platform: 'xiaohongshu',

  async searchNotes(keyword, limit) {
    return withSessionWindow('xiaohongshu', async (webContents) => {
      const url = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_search_result_notes`
      await loadPage(webContents, url)
      const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
      const stateCandidates = sources.flatMap((source) =>
        findRecords(source, (record) => Boolean(text(record.noteId) ?? text(record.note_id)))
          .map((record) => toCandidate(record, 'search'))
          .filter((item): item is ContentCandidate => item !== null)
      )
      const domCandidates = (await readContentLinks(webContents, '/explore/'))
        .map((item) => candidateFromUrl(item.url, 'search', item.title, item.summary))
        .filter((item): item is ContentCandidate => item !== null)
      const result = limitItems(
        uniqueBy([...stateCandidates, ...domCandidates], (candidate) => candidate.contentId),
        limit
      )
      if (result.length === 0) {
        throw new Error('暂时无法读取小红书搜索结果，请确认已登录或稍后重试。')
      }
      return result
    })
  },

  async resolveNote(url) {
    return withSessionWindow('xiaohongshu', async (webContents) => {
      const finalUrl = await loadPage(webContents, url)
      const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
      const stateCandidate = sources
        .flatMap((source) =>
          findRecords(source, (record) => Boolean(text(record.noteId) ?? text(record.note_id)))
        )
        .map((record) => toCandidate(record, 'link'))
        .find((item): item is ContentCandidate => item !== null)
      const candidate = stateCandidate ?? candidateFromUrl(finalUrl, 'link')
      if (candidate) return { ...candidate, url: finalUrl }
      throw new Error('暂时无法解析小红书内容链接，请确认已登录或稍后重试。')
    })
  },

  async listComments(content, limit) {
    return withSessionWindow('xiaohongshu', async (webContents) => {
      await loadPage(webContents, content.url)
      await triggerCommentLoading(webContents)
      const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
      const comments = sources.flatMap((source) =>
        findRecords(
          source,
          (record) =>
            Boolean(text(record.id) ?? text(record.comment_id)) &&
            Boolean(text(record.content)) &&
            Boolean(asRecord(record.userInfo) ?? asRecord(record.user_info) ?? asRecord(record.user))
        )
          .map((record) => toComment(record, content.contentId))
          .filter((item): item is RawComment => item !== null)
      )
      const result = limitItems(uniqueBy(comments, (comment) => comment.commentId), limit)
      if (result.length === 0) {
        throw new Error('暂时无法读取评论，请确认已登录或稍后重试。')
      }
      return result
    })
  }
}
