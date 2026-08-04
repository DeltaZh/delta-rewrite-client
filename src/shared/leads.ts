import type { CommentSortMode, ContentSortMode } from './crawlSort'
import type { Platform } from './types'

export type CrawlPlatform = Platform | 'both'
export type CrawlTaskStatus = 'idle' | 'running' | 'paused' | 'done' | 'error'
export type LeadSourceType = 'comment' | 'note'
export type LeadStatus = 'new' | 'following' | 'done' | 'ignored'
export type ContentSource = 'search' | 'link'
export type { CommentSortMode, ContentSortMode }

export interface LeadSettings {
  businessRules: string
  /** 保留字段；实际采集间隔改为 3～10 秒随机（见 nextHumanRequestIntervalMs）。 */
  requestIntervalMs: number
  defaultMinIntentScore: number // 60
  defaultMaxNotesPerKeyword: number // 10
  defaultMaxCommentsPerNote: number // 50
  defaultScheduleIntervalMinutes: number // 60
}

export interface CrawlTask {
  id: string
  platform: CrawlPlatform
  keywords: string[]
  urls: string[]
  maxNotesPerKeyword: number
  maxCommentsPerNote: number
  minIntentScore: number
  /** 搜索笔记/视频时的排序；缺省综合推荐 */
  contentSort?: ContentSortMode
  /** 拉取评论时的排序；缺省平台默认 */
  commentSort?: CommentSortMode
  scheduleEnabled: boolean
  scheduleIntervalMinutes: number
  status: CrawlTaskStatus
  lastRunAt?: string
  lastError?: string
  createdAt: string
  updatedAt: string
}

export interface ContentCandidate {
  platform: Platform
  contentId: string
  url: string
  title?: string
  summary?: string
  authorId?: string
  authorName?: string
  likeCount?: number
  commentCount?: number
  publishedAt?: string
  source: ContentSource
  /** 小红书搜索下发，打开笔记/拉评论必带（对齐 redbookdesk） */
  xsecToken?: string
  xsecSource?: string
}

export interface RawComment {
  platform: Platform
  /** 父笔记/视频 ID（小红书取评论 note_id，缺省为当前内容 ID） */
  contentId: string
  commentId: string
  userId: string
  nickname?: string
  avatarUrl?: string
  content: string
  commentedAt?: string
  likeCount?: number
}

export interface LeadJudgeResult {
  intentScore: number
  tags: string[]
  reason: string
  lifeStage: string
  childAgeMonthsAtComment: number | null
  isStrongNoteIntent?: boolean // 仅笔记正文判定使用
}

export interface Lead {
  id: string
  sourceType: LeadSourceType
  platform: Platform
  contentId: string
  contentUrl: string
  commentId?: string
  userId: string
  nickname?: string
  avatarUrl?: string
  rawText: string
  intentScore: number
  tags: string[]
  reason: string
  lifeStage?: string
  status: LeadStatus
  taskId?: string
  createdAt: string
  updatedAt: string
}

export interface PendingAnalysisItem {
  id: string
  kind: LeadSourceType
  platform: Platform
  content: ContentCandidate
  comment?: RawComment
  taskId?: string
  createdAt: string
  lastError?: string
}

export interface CrawlRunLogLine {
  at: string
  level: 'info' | 'warn' | 'error'
  message: string
}

export const LEAD_LIMITS = {
  maxNotesPerKeyword: 50,
  maxCommentsPerNote: 200,
  minScheduleMinutes: 15,
  minRequestIntervalMs: 3000,
  /** 真人化随机间隔上限（秒级采集节拍）。 */
  humanRequestIntervalMaxMs: 10000,
  maxRequestIntervalMs: 60000
} as const
