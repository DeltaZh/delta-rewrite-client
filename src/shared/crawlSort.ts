/** 搜索内容（笔记/视频）排序 */
export type ContentSortMode =
  | 'general'
  | 'latest'
  | 'hot'
  | 'most_liked'
  | 'most_commented'

/** 评论列表排序 */
export type CommentSortMode = 'default' | 'latest' | 'hot'

export const CONTENT_SORT_LABELS: Record<ContentSortMode, string> = {
  general: '综合推荐',
  latest: '最新发布',
  hot: '最热门',
  most_liked: '点赞最多',
  most_commented: '评论最多'
}

export const COMMENT_SORT_LABELS: Record<CommentSortMode, string> = {
  default: '默认排序',
  latest: '最新评论',
  hot: '热门评论'
}

export const CONTENT_SORT_OPTIONS = Object.keys(CONTENT_SORT_LABELS) as ContentSortMode[]
export const COMMENT_SORT_OPTIONS = Object.keys(COMMENT_SORT_LABELS) as CommentSortMode[]

export function isContentSortMode(value: unknown): value is ContentSortMode {
  return typeof value === 'string' && value in CONTENT_SORT_LABELS
}

export function isCommentSortMode(value: unknown): value is CommentSortMode {
  return typeof value === 'string' && value in COMMENT_SORT_LABELS
}
