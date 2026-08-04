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

function avatarUrl(user: JsonRecord): string | undefined {
  const urls = asRecord(user.avatar_larger)?.url_list
  return Array.isArray(urls) ? text(urls[0]) : undefined
}

function limitItems<T>(items: T[], limit: number): T[] {
  return items.slice(0, Math.max(1, Math.min(limit, 200)))
}

function toCandidate(record: JsonRecord, source: 'search' | 'link'): ContentCandidate | null {
  const contentId = text(record.aweme_id) ?? text(record.awemeId) ?? text(record.group_id)
  if (!contentId) return null
  const author = asRecord(record.author)
  return {
    platform: 'douyin',
    contentId,
    url: text(record.share_url) ?? text(record.aweme_detail_url) ?? `https://www.douyin.com/video/${contentId}`,
    title: text(record.desc) ?? text(record.title),
    summary: text(record.desc),
    authorId: text(author?.uid) ?? text(author?.sec_uid),
    authorName: text(author?.nickname),
    source
  }
}

function candidateFromUrl(
  url: string,
  source: 'search' | 'link',
  title?: string,
  summary?: string
): ContentCandidate | null {
  const contentId = /\/video\/(\d+)/.exec(url)?.[1]
  if (!contentId) return null
  return { platform: 'douyin', contentId, url, title, summary, source }
}

function toComment(record: JsonRecord, contentId: string): RawComment | null {
  const commentId = text(record.cid) ?? text(record.comment_id)
  const content = text(record.text)
  const user = asRecord(record.user)
  if (!commentId || !content || !user) return null
  return {
    platform: 'douyin',
    contentId,
    commentId,
    userId: text(user.uid) ?? text(user.sec_uid) ?? '',
    nickname: text(user.nickname),
    avatarUrl: avatarUrl(user),
    content,
    commentedAt: number(record.create_time)
      ? new Date(number(record.create_time)! * 1000).toISOString()
      : undefined,
    likeCount: number(record.digg_count)
  }
}

export const douyinAdapter: PlatformLeadAdapter = {
  platform: 'douyin',

  async searchNotes(keyword, limit) {
    return withSessionWindow('douyin', async (webContents) => {
      const url = `https://www.douyin.com/search/${encodeURIComponent(keyword)}?type=general`
      await loadPage(webContents, url)
      const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
      const stateCandidates = sources.flatMap((source) =>
        findRecords(source, (record) => Boolean(text(record.aweme_id) ?? text(record.awemeId)))
          .map((record) => toCandidate(record, 'search'))
          .filter((item): item is ContentCandidate => item !== null)
      )
      const domCandidates = (await readContentLinks(webContents, '/video/'))
        .map((item) => candidateFromUrl(item.url, 'search', item.title, item.summary))
        .filter((item): item is ContentCandidate => item !== null)
      const result = limitItems(
        uniqueBy([...stateCandidates, ...domCandidates], (candidate) => candidate.contentId),
        limit
      )
      if (result.length === 0) {
        throw new Error('暂时无法读取抖音搜索结果，请确认已登录或稍后重试。')
      }
      return result
    })
  },

  async resolveNote(url) {
    return withSessionWindow('douyin', async (webContents) => {
      const finalUrl = await loadPage(webContents, url)
      const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
      const stateCandidate = sources
        .flatMap((source) =>
          findRecords(source, (record) => Boolean(text(record.aweme_id) ?? text(record.awemeId)))
        )
        .map((record) => toCandidate(record, 'link'))
        .find((item): item is ContentCandidate => item !== null)
      const candidate = stateCandidate ?? candidateFromUrl(finalUrl, 'link')
      if (candidate) return { ...candidate, url: finalUrl }
      throw new Error('暂时无法解析抖音内容链接，请确认已登录或稍后重试。')
    })
  },

  async listComments(content, limit) {
    return withSessionWindow('douyin', async (webContents) => {
      await loadPage(webContents, content.url)
      await triggerCommentLoading(webContents)
      const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
      const comments = sources.flatMap((source) =>
        findRecords(source, (record) => Boolean(text(record.cid) ?? text(record.comment_id)))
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
