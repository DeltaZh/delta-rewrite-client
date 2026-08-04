import type { ContentCandidate, RawComment } from '../../../shared/leads'
import {
  getAllCapturedJson,
  getCapturedJson,
  loadPage,
  readCommentsFromDom,
  readContentLinks,
  readInitialState,
  settleSearchPage,
  triggerCommentLoading,
  waitForCommentJson,
  withSessionWindow
} from './browserSession'
import {
  commentBelongsToContent,
  parentContentIdFromComment,
  parseCommentTimeIso,
  parseLikeCount
} from './commentMapping'
import { asRecord, findRecords, limitItems, number, text } from './jsonHelpers'
import {
  applyCommentSortInPage,
  applyContentSortInPage,
  buildDouyinSearchUrl,
  sortContentCandidates
} from './searchSort'
import { type PlatformLeadAdapter, uniqueBy } from './types'

function avatarUrl(user: Record<string, unknown>): string | undefined {
  const urls = asRecord(user.avatar_larger)?.url_list
  return Array.isArray(urls) ? text(urls[0]) : undefined
}

function toCandidate(record: Record<string, unknown>, source: 'search' | 'link'): ContentCandidate | null {
  const contentId = text(record.aweme_id) ?? text(record.awemeId) ?? text(record.group_id)
  if (!contentId) return null
  const author = asRecord(record.author)
  const stats = asRecord(record.statistics) ?? asRecord(record.stats)
  return {
    platform: 'douyin',
    contentId,
    url: text(record.share_url) ?? text(record.aweme_detail_url) ?? `https://www.douyin.com/video/${contentId}`,
    title: text(record.desc) ?? text(record.title),
    summary: text(record.desc),
    authorId: text(author?.uid) ?? text(author?.sec_uid) ?? text(author?.id),
    authorName: text(author?.nickname),
    likeCount: number(stats?.digg_count) ?? number(record.digg_count) ?? number(record.like_count),
    commentCount: number(stats?.comment_count) ?? number(record.comment_count),
    publishedAt: number(record.create_time)
      ? new Date(number(record.create_time)! * 1000).toISOString()
      : undefined,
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

function looksLikeCommentRecord(record: Record<string, unknown>): boolean {
  const commentId = text(record.cid) ?? text(record.comment_id) ?? text(record.commentId)
  const content = text(record.text) ?? text(record.content)
  // 评论可带 aweme_id（父视频）；勿因有 aweme_id 就排除
  return Boolean(commentId && content)
}

function toComment(record: Record<string, unknown>, fallbackContentId: string): RawComment | null {
  const commentId = text(record.cid) ?? text(record.comment_id) ?? text(record.commentId)
  const content = text(record.text) ?? text(record.content)
  const user = asRecord(record.user) ?? asRecord(record.user_info) ?? asRecord(record.userInfo)
  if (!commentId || !content) return null
  const parentId = parentContentIdFromComment(record, fallbackContentId, 'douyin')
  if (!commentBelongsToContent(parentId, fallbackContentId)) return null
  return {
    platform: 'douyin',
    contentId: parentId,
    commentId,
    userId: text(user?.uid) ?? text(user?.sec_uid) ?? text(user?.id) ?? '',
    nickname: text(user?.nickname),
    avatarUrl: user ? avatarUrl(user) : undefined,
    content,
    commentedAt: parseCommentTimeIso(record.create_time) ?? parseCommentTimeIso(record.createTime),
    likeCount: parseLikeCount(record.digg_count ?? record.like_count ?? record.likeCount)
  }
}

export const douyinAdapter: PlatformLeadAdapter = {
  platform: 'douyin',

  async searchNotes(keyword, limit, options) {
    const contentSort = options?.contentSort ?? 'general'
    return withSessionWindow(
      'douyin',
      async (webContents) => {
        const url = buildDouyinSearchUrl(keyword, contentSort)
        await loadPage(webContents, url)
        await applyContentSortInPage(webContents, contentSort)
        await settleSearchPage(webContents)
        const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
        const stateCandidates = sources.flatMap((source) =>
          findRecords(source, (record) => Boolean(text(record.aweme_id) ?? text(record.awemeId)))
            .map((record) => toCandidate(record, 'search'))
            .filter((item): item is ContentCandidate => item !== null)
        )
        const domCandidates = (
          await readContentLinks(webContents, ['/video/', '/note/', '/jingxuan/'])
        )
          .map((item) => candidateFromUrl(item.url, 'search', item.title, item.summary))
          .filter((item): item is ContentCandidate => item !== null)
        const result = limitItems(
          uniqueBy([...stateCandidates, ...domCandidates], (candidate) => candidate.contentId),
          limit
        )
        if (result.length === 0) {
          throw new Error('暂时无法搜索笔记，请确认已登录或稍后重试。')
        }
        return sortContentCandidates(result, contentSort)
      },
      '暂时无法搜索笔记，请确认已登录或稍后重试。'
    )
  },

  async resolveNote(url) {
    return withSessionWindow(
      'douyin',
      async (webContents) => {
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
      },
      '暂时无法解析抖音内容链接，请确认已登录或稍后重试。'
    )
  },

  async listComments(content, limit, options) {
    const commentSort = options?.commentSort ?? 'default'
    return withSessionWindow(
      'douyin',
      async (webContents) => {
        const openUrl =
          content.url?.trim() || `https://www.douyin.com/video/${encodeURIComponent(content.contentId)}`
        await loadPage(webContents, openUrl)
        await triggerCommentLoading(webContents)
        await applyCommentSortInPage(webContents, commentSort)
        await triggerCommentLoading(webContents)

        const collectComments = (sources: unknown[]): RawComment[] =>
          sources.flatMap((source) =>
            findRecords(source, looksLikeCommentRecord)
              .map((record) => toComment(record, content.contentId))
              .filter((item): item is RawComment => item !== null)
          )

        let comments = collectComments([
          await waitForCommentJson(webContents, 8000),
          await readInitialState(webContents)
        ])
        if (comments.length === 0) {
          await triggerCommentLoading(webContents)
          comments = collectComments([
            await getAllCapturedJson(webContents),
            await readInitialState(webContents)
          ])
        }
        if (comments.length === 0) {
          const domRows = await readCommentsFromDom(webContents)
          comments = domRows.map((row) => ({
            platform: 'douyin' as const,
            contentId: content.contentId,
            commentId: row.commentId,
            userId: row.userId || '',
            nickname: row.nickname || undefined,
            content: row.content
          }))
        }
        if (comments.length === 0) {
          console.warn(
            `[lead-crawl] 抖音评论为空 contentId=${content.contentId} captured=${getCapturedJson(webContents).length} url=${openUrl}`
          )
        }

        let result = limitItems(uniqueBy(comments, (comment) => comment.commentId), limit)
        if (commentSort === 'latest') {
          result = result
            .slice()
            .sort((a, b) => (b.commentedAt || '').localeCompare(a.commentedAt || ''))
        } else if (commentSort === 'hot') {
          result = result.slice().sort((a, b) => (b.likeCount ?? 0) - (a.likeCount ?? 0))
        }
        return result
      },
      '暂时无法读取评论，请确认已登录或稍后重试。'
    )
  }
}
