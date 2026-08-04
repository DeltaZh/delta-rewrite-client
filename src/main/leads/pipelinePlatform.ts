import type {
  ContentCandidate,
  CrawlRunLogLine,
  CrawlTask,
  PendingAnalysisItem,
  RawComment
} from '../../shared/leads'
import { LEAD_LIMITS } from '../../shared/leads'
import { isGarbageComment } from '../../shared/leadFilter'
import type { Platform } from '../../shared/types'
import { readConfig } from '../configStore'
import { getPlatformLeadAdapter } from './adapters'
import { judgeComments, judgeNote } from './judge'
import { upsertLead } from './leadStore'
import {
  isContinuousFailureThresholdReached,
  nextConsecutiveFailureCount
} from './pipelineLogic'
import {
  buildNoteText,
  chunkItems,
  commentKey,
  contentKey,
  createCommentLead,
  createNoteLead
} from './pipelineRecords'
import { enqueuePending } from './pendingAnalysisStore'
import { markCommentProcessed, markNoteProcessed } from './processedKeysStore'

type LogEmitter = (level: CrawlRunLogLine['level'], message: string) => void

export interface PlatformRunOptions {
  task: CrawlTask
  platform: Platform
  urls: { platform: Platform; url: string }[]
  intervalMs: number
  seenCommentKeys: Set<string>
  seenNoteKeys: Set<string>
  emitLog: LogEmitter
  assertCanContinue: () => void
  waitAfterAction: () => Promise<void>
}

interface PlatformRunContext extends PlatformRunOptions {
  consecutiveFailures: number
  errors: string[]
  successfulActions: number
}

type NetworkAttempt<T> =
  | { ok: true; value: T }
  | { ok: false; error: Error; thresholdReached: boolean }

export class ContinuousNetworkFailureError extends Error {}

async function attemptNetworkAction<T>(
  context: PlatformRunContext,
  description: string,
  action: () => Promise<T>
): Promise<NetworkAttempt<T>> {
  context.assertCanContinue()
  try {
    const value = await action()
    context.consecutiveFailures = nextConsecutiveFailureCount(
      context.consecutiveFailures,
      true
    )
    context.successfulActions += 1
    return { ok: true, value }
  } catch (error) {
    const normalized = error instanceof Error ? error : new Error(String(error))
    context.consecutiveFailures = nextConsecutiveFailureCount(
      context.consecutiveFailures,
      false
    )
    context.errors.push(`${description}：${normalized.message}`)
    context.emitLog('warn', `${description}失败：${normalized.message}`)
    return {
      ok: false,
      error: normalized,
      thresholdReached: isContinuousFailureThresholdReached(
        context.consecutiveFailures
      )
    }
  } finally {
    await context.waitAfterAction()
  }
}

function throwWhenFailureThresholdReached<T>(attempt: NetworkAttempt<T>): void {
  if (!attempt.ok && attempt.thresholdReached) {
    throw new ContinuousNetworkFailureError(
      '连续多次请求失败，请检查登录状态或网络后重试。'
    )
  }
}

function savePendingAnalysis(
  kind: PendingAnalysisItem['kind'],
  content: ContentCandidate,
  taskId: string,
  error: Error,
  comment?: RawComment
): void {
  const sourceId = kind === 'comment' ? comment?.commentId : content.contentId
  enqueuePending({
    id: `${content.platform}:${kind}:${sourceId ?? content.contentId}`,
    kind,
    platform: content.platform,
    content,
    comment,
    taskId,
    createdAt: new Date().toISOString(),
    lastError: error.message
  })
}

async function discoverContent(
  context: PlatformRunContext
): Promise<ContentCandidate[]> {
  const adapter = getPlatformLeadAdapter(context.platform)
  const candidates: ContentCandidate[] = []
  const noteLimit = Math.max(
    1,
    Math.min(LEAD_LIMITS.maxNotesPerKeyword, context.task.maxNotesPerKeyword)
  )

  for (const keyword of context.task.keywords) {
    context.assertCanContinue()
    const attempt = await attemptNetworkAction(
      context,
      `搜索关键词“${keyword}”`,
      () =>
        adapter.searchNotes(keyword, noteLimit, {
          contentSort: context.task.contentSort ?? 'general'
        })
    )
    throwWhenFailureThresholdReached(attempt)
    if (!attempt.ok) continue
    candidates.push(...attempt.value)
    context.emitLog(
      'info',
      `${context.platform === 'douyin' ? '抖音' : '小红书'}关键词“${keyword}”找到 ${attempt.value.length} 篇内容。`
    )
  }

  for (const item of context.urls.filter(
    (url) => url.platform === context.platform
  )) {
    context.assertCanContinue()
    const attempt = await attemptNetworkAction(
      context,
      `解析链接 ${item.url}`,
      () => adapter.resolveNote(item.url)
    )
    throwWhenFailureThresholdReached(attempt)
    if (attempt.ok) candidates.push(attempt.value)
  }

  return Array.from(
    new Map(candidates.map((candidate) => [contentKey(candidate), candidate])).values()
  )
}

async function analyzeComments(
  context: PlatformRunContext,
  content: ContentCandidate,
  comments: RawComment[]
): Promise<void> {
  const config = readConfig()
  const eligible = comments.filter((comment) => {
    if (!comment.commentId || isGarbageComment(comment.content)) return false
    const key = commentKey(comment)
    if (context.seenCommentKeys.has(key)) return false
    context.seenCommentKeys.add(key)
    return true
  })

  for (const batch of chunkItems(eligible, 8)) {
    const attempt = await attemptNetworkAction(
      context,
      `分析内容 ${content.contentId} 的评论`,
      () =>
        judgeComments(
          batch.map((comment) => ({
            text: comment.content,
            noteTitle: content.title
          })),
          {
            keywords: context.task.keywords,
            businessRules: config.leadSettings.businessRules,
            model: config.textModel
          }
        )
    )

    if (!attempt.ok) {
      for (const comment of batch) {
        savePendingAnalysis(
          'comment',
          content,
          context.task.id,
          attempt.error,
          comment
        )
      }
      throwWhenFailureThresholdReached(attempt)
      continue
    }

    attempt.value.forEach((result, index) => {
      const comment = batch[index]
      if (!comment) return
      if (result.intentScore < context.task.minIntentScore) return
      upsertLead(
        createCommentLead(context.task.id, content, comment, result)
      )
    })
    for (const comment of batch.slice(0, attempt.value.length)) {
      markCommentProcessed(comment.platform, comment.commentId)
    }
  }
}

async function analyzeNote(
  context: PlatformRunContext,
  content: ContentCandidate
): Promise<void> {
  const key = contentKey(content)
  if (context.seenNoteKeys.has(key)) return

  const text = buildNoteText(content)
  if (!text) {
    context.emitLog(
      'warn',
      `内容 ${content.contentId} 缺少可分析的标题与摘要，已跳过正文判断。`
    )
    return
  }

  const config = readConfig()
  const attempt = await attemptNetworkAction(
    context,
    `分析内容 ${content.contentId} 的正文`,
    () =>
      judgeNote(
        { title: content.title, text },
        {
          keywords: context.task.keywords,
          businessRules: config.leadSettings.businessRules,
          model: config.textModel
        }
      )
  )

  if (!attempt.ok) {
    savePendingAnalysis('note', content, context.task.id, attempt.error)
    throwWhenFailureThresholdReached(attempt)
    return
  }

  const result = attempt.value
  if (result.isStrongNoteIntent && result.intentScore >= context.task.minIntentScore) {
    upsertLead(createNoteLead(context.task.id, content, result))
  }
  markNoteProcessed(content.platform, content.contentId)
  context.seenNoteKeys.add(key)
}

export async function runPlatform(options: PlatformRunOptions): Promise<string[]> {
  const context: PlatformRunContext = {
    ...options,
    consecutiveFailures: 0,
    errors: [],
    successfulActions: 0
  }
  const contents = await discoverContent(context)
  context.emitLog(
    'info',
    `${context.platform === 'douyin' ? '抖音' : '小红书'}共处理 ${contents.length} 篇去重内容。`
  )

  const adapter = getPlatformLeadAdapter(context.platform)
  const commentLimit = Math.max(
    1,
    Math.min(LEAD_LIMITS.maxCommentsPerNote, context.task.maxCommentsPerNote)
  )
  const withOpenCred = contents.filter(
    (item) =>
      item.platform !== 'xiaohongshu' ||
      Boolean(item.xsecToken?.trim()) ||
      /xsec_token=/.test(item.url || '')
  )
  if (context.platform === 'xiaohongshu' && withOpenCred.length < contents.length) {
    context.emitLog(
      'warn',
      `有 ${contents.length - withOpenCred.length} 篇笔记缺少打开凭证（xsec_token），将跳过其评论。`
    )
  }

  for (const content of contents) {
    context.assertCanContinue()
    const canOpenComments =
      content.platform !== 'xiaohongshu' ||
      Boolean(content.xsecToken?.trim()) ||
      /xsec_token=/.test(content.url || '')
    if (!canOpenComments) {
      context.emitLog(
        'warn',
        `内容 ${content.contentId} 缺少打开凭证，已跳过评论（不是「评论最多排序」失效）。`
      )
      await analyzeNote(context, content)
      continue
    }

    const commentAttempt = await attemptNetworkAction(
      context,
      `读取内容 ${content.contentId} 的评论`,
      () =>
        adapter.listComments(content, commentLimit, {
          commentSort: context.task.commentSort ?? 'default'
        })
    )
    throwWhenFailureThresholdReached(commentAttempt)
    if (commentAttempt.ok) {
      if (commentAttempt.value.length === 0) {
        context.emitLog(
          'warn',
          `内容 ${content.contentId} 未读到评论（页面未返回评论数据，将继续下一篇）。`
        )
      } else {
        context.emitLog(
          'info',
          `内容 ${content.contentId} 读取到 ${commentAttempt.value.length} 条评论。`
        )
      }
      await analyzeComments(context, content, commentAttempt.value)
    }
    await analyzeNote(context, content)
  }

  if (context.successfulActions === 0 && context.errors.length > 0) {
    throw new Error(context.errors[0])
  }
  return context.errors
}
