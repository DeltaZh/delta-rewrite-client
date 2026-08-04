import type { Platform } from './types'

export type CrawlPlatform = Platform | 'both'
export type CrawlTaskStatus = 'idle' | 'running' | 'paused' | 'done' | 'error'
export type LeadSourceType = 'comment' | 'note'
export type LeadStatus = 'new' | 'following' | 'done' | 'ignored'
export type ContentSource = 'search' | 'link'

export interface LeadSettings {
  businessRules: string
  requestIntervalMs: number // 默认 10000；最小 3000；最大 60000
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
  source: ContentSource
}

export interface RawComment {
  platform: Platform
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
  maxRequestIntervalMs: 60000
} as const
