import type { ContentCandidate, RawComment } from '../../../shared/leads'
import {
  getAllCapturedJson,
  getCapturedJson,
  loadPage,
  pageLooksLikeLoginWall,
  readCommentsFromDom,
  readContentLinks,
  readInitialState,
  settleNoteDetailPage,
  settleSearchPage,
  triggerCommentLoading,
  waitForCommentJson,
  withSessionWindow
} from './browserSession'
import {
  commentBelongsToContent,
  extractXiaohongshuCommentArrays,
  extractXsecFromUrl,
  looksLikeXiaohongshuComment,
  parentContentIdFromComment,
  parseCommentTimeIso,
  parseLikeCount,
  resolveXiaohongshuOpenUrl
} from './commentMapping'
import { asRecord, findRecords, limitItems, number, text } from './jsonHelpers'
import {
  applyCommentSortInPage,
  applyContentSortInPage,
  buildXiaohongshuSearchUrl,
  sortContentCandidates
} from './searchSort'
import { type PlatformLeadAdapter, uniqueBy, uniqueContentCandidates } from './types'

/** 互动数可能是数字或「1.2万」字符串。 */
function parseCount(value: unknown): number | undefined {
  const direct = number(value)
  if (direct !== undefined) return direct
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) return Number(trimmed)
  const wan = /^(\d+(?:\.\d+)?)\s*万$/.exec(trimmed)
  if (wan) return Math.round(Number(wan[1]) * 10000)
  return undefined
}

function noteIdFromRecord(record: Record<string, unknown>): string | undefined {
  const noteCard = asRecord(record.noteCard) ?? asRecord(record.note_card)
  return (
    text(record.noteId) ??
    text(record.note_id) ??
    text(record.id) ??
    text(noteCard?.noteId) ??
    text(noteCard?.note_id) ??
    text(noteCard?.id)
  )
}

function looksLikeNoteRecord(record: Record<string, unknown>): boolean {
  if (noteIdFromRecord(record) && (text(record.title) || text(record.desc) || text(record.displayTitle))) {
    return true
  }
  const modelType = text(record.modelType) ?? text(record.type) ?? text(record.model_type)
  return Boolean(noteIdFromRecord(record) && modelType && /note|笔记/i.test(modelType))
}

function toCandidate(record: Record<string, unknown>, source: 'search' | 'link'): ContentCandidate | null {
  const contentId = noteIdFromRecord(record)
  if (!contentId || contentId.length < 8) return null
  const noteCard = asRecord(record.noteCard) ?? asRecord(record.note_card)
  const user =
    asRecord(record.user) ??
    asRecord(record.userInfo) ??
    asRecord(noteCard?.user) ??
    asRecord(noteCard?.userInfo)
  const title =
    text(record.displayTitle) ??
    text(record.title) ??
    text(noteCard?.displayTitle) ??
    text(noteCard?.title)
  const summary =
    text(record.desc) ??
    text(record.description) ??
    text(noteCard?.desc) ??
    text(noteCard?.description)
  const xsecToken =
    text(record.xsecToken) ??
    text(record.xsec_token) ??
    text(noteCard?.xsecToken) ??
    text(noteCard?.xsec_token)
  const xsecSource =
    text(record.xsecSource) ??
    text(record.xsec_source) ??
    text(noteCard?.xsecSource) ??
    text(noteCard?.xsec_source) ??
    'pc_search'
  // 搜索透传 xsec_token：缺则评论页易空/软拦（redbookdesk 硬跳过）
  const url = resolveXiaohongshuOpenUrl({ contentId, xsecToken, xsecSource })
  const interact =
    asRecord(record.interactInfo) ??
    asRecord(record.interact_info) ??
    asRecord(noteCard?.interactInfo) ??
    asRecord(noteCard?.interact_info)
  return {
    platform: 'xiaohongshu',
    contentId,
    url,
    title,
    summary,
    authorId:
      text(user?.userId) ??
      text(user?.user_id) ??
      text(user?.id) ??
      text(user?.redId) ??
      text(user?.red_id),
    authorName: text(user?.nickname) ?? text(user?.nick_name) ?? text(user?.name),
    likeCount:
      parseCount(interact?.likedCount) ??
      parseCount(interact?.liked_count) ??
      parseCount(record.liked_count) ??
      parseCount(record.like_count),
    commentCount:
      parseCount(interact?.commentCount) ??
      parseCount(interact?.comment_count) ??
      parseCount(record.comment_count),
    publishedAt:
      number(record.time)
        ? new Date(number(record.time)!).toISOString()
        : number(noteCard?.time)
          ? new Date(number(noteCard?.time)!).toISOString()
          : text(record.createTime) ?? text(noteCard?.createTime),
    source,
    xsecToken,
    xsecSource
  }
}

function candidateFromUrl(
  url: string,
  source: 'search' | 'link',
  title?: string,
  summary?: string
): ContentCandidate | null {
  const contentId =
    /\/explore\/([^/?#]+)/.exec(url)?.[1] ??
    /\/discovery\/item\/([^/?#]+)/.exec(url)?.[1] ??
    /noteId=([^&#]+)/.exec(url)?.[1] ??
    /\/search_result\/([^/?#]+)/.exec(url)?.[1]
  if (!contentId || contentId.length < 8) return null
  const xsec = extractXsecFromUrl(url)
  return {
    platform: 'xiaohongshu',
    contentId,
    url: resolveXiaohongshuOpenUrl({
      contentId,
      url,
      xsecToken: xsec.token,
      xsecSource: xsec.source
    }),
    title,
    summary,
    source,
    xsecToken: xsec.token,
    xsecSource: xsec.source || 'pc_search'
  }
}

function toComment(record: Record<string, unknown>, fallbackContentId: string): RawComment | null {
  const commentId =
    text(record.id) ?? text(record.comment_id) ?? text(record.commentId)
  const content =
    text(record.content) ??
    text(record.comment_content) ??
    text(record.text)
  const user = asRecord(record.userInfo) ?? asRecord(record.user_info) ?? asRecord(record.user)
  if (!commentId || !content) return null
  // 父笔记 ID：优先评论自带 note_id（对齐 redbookdesk XiaohongshuCommentMapper）
  const parentId = parentContentIdFromComment(record, fallbackContentId, 'xiaohongshu')
  if (!commentBelongsToContent(parentId, fallbackContentId)) return null
  return {
    platform: 'xiaohongshu',
    contentId: parentId,
    commentId,
    userId: text(user?.userId) ?? text(user?.user_id) ?? text(user?.id) ?? '',
    nickname: text(user?.nickname) ?? text(user?.nick_name) ?? text(user?.name),
    avatarUrl: text(user?.image) ?? text(user?.avatar) ?? text(user?.images),
    content,
    commentedAt:
      parseCommentTimeIso(record.create_time) ?? parseCommentTimeIso(record.createTime),
    likeCount: parseLikeCount(record.likeCount ?? record.like_count ?? record.liked_count)
  }
}

export const xiaohongshuAdapter: PlatformLeadAdapter = {
  platform: 'xiaohongshu',

  async searchNotes(keyword, limit, options) {
    const contentSort = options?.contentSort ?? 'general'
    return withSessionWindow(
      'xiaohongshu',
      async (webContents) => {
        const url = buildXiaohongshuSearchUrl(keyword, contentSort)
        await loadPage(webContents, url)
        if (await pageLooksLikeLoginWall(webContents)) {
          throw new Error('小红书需要重新登录后才能搜索，请到「平台登录」完成登录再试。')
        }
        await applyContentSortInPage(webContents, contentSort)
        await settleSearchPage(webContents)
        // 再等一轮，给搜索接口与卡片渲染时间；readInitialState 失败不再中断
        const state = await readInitialState(webContents)
        const sources = [await getAllCapturedJson(webContents), state]
        const stateCandidates = sources.flatMap((source) =>
          findRecords(source, looksLikeNoteRecord)
            .map((record) => toCandidate(record, 'search'))
            .filter((item): item is ContentCandidate => item !== null)
        )
        const domCandidates = (
          await readContentLinks(webContents, [
            '/explore/',
            '/discovery/item/',
            '/search_result/'
          ])
        )
          .map((item) => candidateFromUrl(item.url, 'search', item.title, item.summary))
          .filter((item): item is ContentCandidate => item !== null)

        // 若首轮为空，再滚一次并重读（常见于首屏骨架屏）
        let result = limitItems(
          uniqueContentCandidates([...stateCandidates, ...domCandidates]),
          limit
        )
        if (result.length === 0) {
          await settleSearchPage(webContents)
          const retrySources = [
            await getAllCapturedJson(webContents),
            await readInitialState(webContents)
          ]
          const retryState = retrySources.flatMap((source) =>
            findRecords(source, looksLikeNoteRecord)
              .map((record) => toCandidate(record, 'search'))
              .filter((item): item is ContentCandidate => item !== null)
          )
          const retryDom = (
            await readContentLinks(webContents, ['/explore/', '/discovery/item/', '/search_result/'])
          )
            .map((item) => candidateFromUrl(item.url, 'search', item.title, item.summary))
            .filter((item): item is ContentCandidate => item !== null)
          result = limitItems(uniqueContentCandidates([...retryState, ...retryDom]), limit)
        }
        if (result.length === 0) {
          if (await pageLooksLikeLoginWall(webContents)) {
            throw new Error('小红书需要重新登录后才能搜索，请到「平台登录」完成登录再试。')
          }
          throw new Error('暂时无法搜索笔记，请确认已登录或稍后重试。')
        }
        const sorted = sortContentCandidates(result, contentSort)
        // 评论采集强依赖 xsec_token：有凭证的笔记排前，避免「评论最多」仍去打开无凭证笔记
        const withToken = sorted.filter((item) => Boolean(item.xsecToken?.trim()))
        const withoutToken = sorted.filter((item) => !item.xsecToken?.trim())
        if (withToken.length > 0 && withoutToken.length > 0) {
          console.warn(
            `[lead-crawl] 小红书搜索：${withToken.length} 篇带打开凭证，${withoutToken.length} 篇无凭证（评论将跳过）`
          )
        }
        return [...withToken, ...withoutToken].slice(0, limit)
      },
      '暂时无法搜索笔记，请确认已登录或稍后重试。'
    )
  },

  async resolveNote(url) {
    return withSessionWindow(
      'xiaohongshu',
      async (webContents) => {
        const finalUrl = await loadPage(webContents, url)
        const sources = [getCapturedJson(webContents), await readInitialState(webContents)]
        const stateCandidate = sources
          .flatMap((source) => findRecords(source, looksLikeNoteRecord))
          .map((record) => toCandidate(record, 'link'))
          .find((item): item is ContentCandidate => item !== null)
        const candidate = stateCandidate ?? candidateFromUrl(finalUrl, 'link')
        if (candidate) return { ...candidate, url: finalUrl }
        throw new Error('暂时无法解析小红书内容链接，请确认已登录或稍后重试。')
      },
      '暂时无法解析小红书内容链接，请确认已登录或稍后重试。'
    )
  },

  async listComments(content, limit, options) {
    const commentSort = options?.commentSort ?? 'default'
    const openUrl = resolveXiaohongshuOpenUrl({
      contentId: content.contentId,
      url: content.url,
      xsecToken: content.xsecToken,
      xsecSource: content.xsecSource
    })
    const hasToken = Boolean(content.xsecToken?.trim() || extractXsecFromUrl(openUrl).token)

    // 对齐 redbookdesk：无 xsec_token 不硬撞评论（必空/软拦）
    if (!hasToken) {
      console.warn(
        `[lead-crawl] 小红书跳过评论：缺少 xsec_token noteId=${content.contentId}`
      )
      return []
    }

    return withSessionWindow(
      'xiaohongshu',
      async (webContents) => {
        await loadPage(webContents, openUrl)
        if (await pageLooksLikeLoginWall(webContents)) {
          throw new Error('小红书需要重新登录后才能读取评论，请到「平台登录」完成登录再试。')
        }
        // 先等详情出来，再点评论入口并滚动评论列表（否则只会停在封面/正文）
        await settleNoteDetailPage(webContents)
        await triggerCommentLoading(webContents)
        await applyCommentSortInPage(webContents, commentSort)
        await triggerCommentLoading(webContents)

        const collectComments = (sources: unknown[]): RawComment[] => {
          const fromArrays = sources.flatMap((source) =>
            extractXiaohongshuCommentArrays(source).flatMap((rows) =>
              rows
                .map((record) => toComment(record, content.contentId))
                .filter((item): item is RawComment => item !== null)
            )
          )
          if (fromArrays.length > 0) return fromArrays
          return sources.flatMap((source) =>
            findRecords(source, looksLikeXiaohongshuComment)
              .map((record) => toComment(record, content.contentId))
              .filter((item): item is RawComment => item !== null)
          )
        }

        let captured = await waitForCommentJson(webContents, 9000)
        let state = await readInitialState(webContents)
        let comments = collectComments([captured, state])

        if (comments.length === 0) {
          await triggerCommentLoading(webContents)
          captured = await waitForCommentJson(webContents, 5000)
          state = await readInitialState(webContents)
          comments = collectComments([captured, state])
        }

        if (comments.length === 0) {
          const domRows = await readCommentsFromDom(webContents)
          comments = domRows.map((row) => ({
            platform: 'xiaohongshu' as const,
            contentId: content.contentId,
            commentId: row.commentId,
            userId: row.userId || '',
            nickname: row.nickname || undefined,
            content: row.content
          }))
        }

        if (comments.length === 0) {
          console.warn(
            `[lead-crawl] 小红书评论为空 noteId=${content.contentId} captured=${captured.length} url=${openUrl}`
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
