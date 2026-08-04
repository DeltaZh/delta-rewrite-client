import type { Platform } from '../../../shared/types'
import type {
  CommentSortMode,
  ContentCandidate,
  ContentSortMode,
  RawComment
} from '../../../shared/leads'

export interface SearchNotesOptions {
  contentSort?: ContentSortMode
}

export interface ListCommentsOptions {
  commentSort?: CommentSortMode
}

export interface PlatformLeadAdapter {
  platform: Platform
  searchNotes(
    keyword: string,
    limit: number,
    options?: SearchNotesOptions
  ): Promise<ContentCandidate[]>
  resolveNote(url: string): Promise<ContentCandidate>
  listComments(
    content: ContentCandidate,
    limit: number,
    options?: ListCommentsOptions
  ): Promise<RawComment[]>
}

/** 按 key 去重，保留首次出现（避免 DOM 无凭证项覆盖搜索态里的 xsec_token）。 */
export function uniqueBy<T>(items: T[], keyOf: (item: T) => string): T[] {
  const map = new Map<string, T>()
  for (const item of items) {
    const key = keyOf(item)
    if (!map.has(key)) map.set(key, item)
  }
  return Array.from(map.values())
}

/** 同笔记合并：优先保留 xsec / 互动数 / 标题更完整的一侧。 */
export function mergeContentCandidates(
  primary: ContentCandidate,
  secondary: ContentCandidate
): ContentCandidate {
  const preferPrimaryUrl = Boolean(primary.xsecToken?.trim() || /xsec_token=/.test(primary.url))
  return {
    ...secondary,
    ...primary,
    title: primary.title || secondary.title,
    summary: primary.summary || secondary.summary,
    authorId: primary.authorId || secondary.authorId,
    authorName: primary.authorName || secondary.authorName,
    likeCount: primary.likeCount ?? secondary.likeCount,
    commentCount: primary.commentCount ?? secondary.commentCount,
    publishedAt: primary.publishedAt || secondary.publishedAt,
    xsecToken: primary.xsecToken || secondary.xsecToken,
    xsecSource: primary.xsecSource || secondary.xsecSource,
    url: preferPrimaryUrl ? primary.url : secondary.url || primary.url
  }
}

export function uniqueContentCandidates(items: ContentCandidate[]): ContentCandidate[] {
  const map = new Map<string, ContentCandidate>()
  for (const item of items) {
    const key = `${item.platform}:${item.contentId}`
    const prev = map.get(key)
    map.set(key, prev ? mergeContentCandidates(prev, item) : item)
  }
  return Array.from(map.values())
}
