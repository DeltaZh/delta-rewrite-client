import {
  isCommentSortMode,
  isContentSortMode,
  type CommentSortMode,
  type ContentSortMode
} from '@shared/crawlSort'
import { LEAD_LIMITS, type CrawlPlatform, type CrawlTask } from '@shared/leads'
import { parseLeadUrls } from '@shared/leadUrl'

export interface CrawlTaskFormValues {
  platform: CrawlPlatform
  keywordsText: string
  urlsText: string
  maxNotesPerKeyword: string
  maxCommentsPerNote: string
  minIntentScore: string
  contentSort: ContentSortMode
  commentSort: CommentSortMode
  scheduleEnabled: boolean
  scheduleIntervalMinutes: string
}

interface BuildCrawlTaskOptions {
  id: string
  now: string
  existing?: CrawlTask
}

function normalizeUniqueLines(value: string): string[] {
  return Array.from(
    new Set(value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))
  )
}

function clampInteger(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

export function findInvalidCrawlTaskUrls(value: string): string[] {
  return parseLeadUrls(normalizeUniqueLines(value)).bad
}

export function buildCrawlTask(
  form: CrawlTaskFormValues,
  options: BuildCrawlTaskOptions
): CrawlTask {
  const existing = options.existing

  return {
    id: options.id,
    platform: form.platform,
    keywords: normalizeUniqueLines(form.keywordsText),
    urls: normalizeUniqueLines(form.urlsText),
    maxNotesPerKeyword: clampInteger(
      form.maxNotesPerKeyword,
      10,
      1,
      LEAD_LIMITS.maxNotesPerKeyword
    ),
    maxCommentsPerNote: clampInteger(
      form.maxCommentsPerNote,
      50,
      1,
      LEAD_LIMITS.maxCommentsPerNote
    ),
    minIntentScore: clampInteger(form.minIntentScore, 60, 0, 100),
    contentSort: isContentSortMode(form.contentSort) ? form.contentSort : 'general',
    commentSort: isCommentSortMode(form.commentSort) ? form.commentSort : 'default',
    scheduleEnabled: form.scheduleEnabled,
    scheduleIntervalMinutes: clampInteger(
      form.scheduleIntervalMinutes,
      60,
      LEAD_LIMITS.minScheduleMinutes,
      Number.MAX_SAFE_INTEGER
    ),
    status: existing?.status ?? 'idle',
    lastRunAt: existing?.lastRunAt,
    lastError: existing?.lastError,
    createdAt: existing?.createdAt ?? options.now,
    updatedAt: options.now
  }
}
