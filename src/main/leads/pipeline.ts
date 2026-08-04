import type {
  CrawlRunLogLine,
  CrawlTask,
  CrawlTaskStatus,
  PendingAnalysisItem
} from '../../shared/leads'
import { parseLeadUrls } from '../../shared/leadUrl'
import { readConfig } from '../configStore'
import { hasApiKey } from '../keyStore'
import { checkLoginStatus } from '../loginWindow'
import { getCrawlTask, saveCrawlTask } from './crawlTaskStore'
import { judgeComments, judgeNote } from './judge'
import { listLeads, upsertLead } from './leadStore'
import {
  isPipelineBusy,
  normalizeRequestInterval,
  selectTaskPlatforms,
  shouldPauseTaskOnContinuousNetworkFailure
} from './pipelineLogic'
import {
  ContinuousNetworkFailureError,
  runPlatform
} from './pipelinePlatform'
import {
  buildNoteText,
  commentKey,
  contentKey,
  createCommentLead,
  createNoteLead
} from './pipelineRecords'
import {
  enqueuePending,
  listPending,
  removePending
} from './pendingAnalysisStore'
import {
  listProcessedCommentKeys,
  listProcessedNoteKeys,
  markCommentProcessed,
  markNoteProcessed
} from './processedKeysStore'

export type CrawlLogHandler = (line: CrawlRunLogLine) => void

export interface PipelineState {
  runningTaskId: string | null
  status: CrawlTaskStatus
  /** 采集任务或 pending 重试任一占用时为 true，供调度器互斥 */
  busy: boolean
}

type ControlRequest = 'none' | 'pause' | 'stop'

class PipelineInterruptedError extends Error {
  constructor(
    message: string,
    readonly targetStatus: 'idle' | 'paused'
  ) {
    super(message)
  }
}

let runningTaskId: string | null = null
let pipelineStatus: CrawlTaskStatus = 'idle'
let controlRequest: ControlRequest = 'none'
let pendingRetryRunning = false

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function emitLog(
  onLog: CrawlLogHandler | undefined,
  level: CrawlRunLogLine['level'],
  message: string
): void {
  if (!onLog) return
  try {
    onLog({ at: new Date().toISOString(), level, message })
  } catch (error) {
    console.error('采集日志回调执行失败：', error)
  }
}

function assertCanContinue(): void {
  if (controlRequest === 'pause') {
    throw new PipelineInterruptedError('任务已暂停，可稍后继续运行。', 'paused')
  }
  if (controlRequest === 'stop') {
    throw new PipelineInterruptedError('任务已停止。', 'idle')
  }
}

async function sleepWithControl(ms: number): Promise<void> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    assertCanContinue()
    await new Promise((resolve) => setTimeout(resolve, Math.min(250, deadline - Date.now())))
  }
  assertCanContinue()
}

function initialSeenCommentKeys(): Set<string> {
  const keys = listLeads()
    .filter((lead) => lead.sourceType === 'comment' && Boolean(lead.commentId))
    .map((lead) => `${lead.platform}:${lead.commentId}`)
  for (const pending of listPending()) {
    if (pending.kind === 'comment' && pending.comment) {
      keys.push(commentKey(pending.comment))
    }
  }
  for (const key of Array.from(listProcessedCommentKeys())) {
    keys.push(key)
  }
  return new Set(keys)
}

function initialSeenNoteKeys(): Set<string> {
  const keys = listLeads()
    .filter((lead) => lead.sourceType === 'note')
    .map((lead) => `${lead.platform}:${lead.contentId}`)
  for (const pending of listPending()) {
    if (pending.kind === 'note') {
      keys.push(contentKey(pending.content))
    }
  }
  for (const key of Array.from(listProcessedNoteKeys())) {
    keys.push(key)
  }
  return new Set(keys)
}

function saveTaskResult(
  task: CrawlTask,
  status: CrawlTaskStatus,
  lastError?: string
): void {
  saveCrawlTask({
    ...task,
    status,
    lastRunAt: new Date().toISOString(),
    lastError
  })
}

/** 同步校验并占用流水线；忙/任务无效时立即抛错（不 await）。 */
function assertAndLockCrawlTask(
  taskId: string,
  onLog?: CrawlLogHandler
): CrawlTask {
  if (isPipelineBusy({ runningTaskId, pendingRetryRunning })) {
    throw new Error('已有采集任务在运行。')
  }

  const task = getCrawlTask(taskId)
  if (!task) throw new Error('采集任务不存在。')
  if (task.keywords.length === 0 && task.urls.length === 0) {
    throw new Error('请至少填写一个关键词或内容链接。')
  }

  runningTaskId = task.id
  pipelineStatus = 'running'
  controlRequest = 'none'
  saveCrawlTask({ ...task, status: 'running', lastError: undefined })
  emitLog(onLog, 'info', '采集任务已开始。')
  return task
}

async function runLockedCrawlTask(
  task: CrawlTask,
  onLog?: CrawlLogHandler
): Promise<void> {
  try {
    if (!(await hasApiKey())) {
      throw new Error('请先在设置中填写百炼 API Key。')
    }

    const config = readConfig()
    const intervalMs = normalizeRequestInterval(config.leadSettings.requestIntervalMs)
    const parsedUrls = parseLeadUrls(task.urls)
    if (parsedUrls.bad.length > 0) {
      emitLog(onLog, 'warn', `有 ${parsedUrls.bad.length} 条链接无法识别，已跳过。`)
    }

    const selectedPlatforms = new Set(selectTaskPlatforms(task.platform))
    const usableUrls = parsedUrls.ok.filter((item) => selectedPlatforms.has(item.platform))
    const skippedUrls = parsedUrls.ok.length - usableUrls.length
    if (skippedUrls > 0) {
      emitLog(onLog, 'warn', `有 ${skippedUrls} 条链接不属于任务所选平台，已跳过。`)
    }
    if (task.keywords.length === 0 && usableUrls.length === 0) {
      throw new Error('任务中没有所选平台可处理的内容链接。')
    }

    const branchErrors: string[] = []
    let completedBranches = 0
    const seenCommentKeys = initialSeenCommentKeys()
    const seenNoteKeys = initialSeenNoteKeys()
    for (const platform of selectTaskPlatforms(task.platform)) {
      assertCanContinue()
      const hasPlatformInput =
        task.keywords.length > 0 ||
        usableUrls.some((item) => item.platform === platform)
      if (!hasPlatformInput) continue
      try {
        if (!(await checkLoginStatus(platform))) {
          throw new Error(
            `请先登录${platform === 'douyin' ? '抖音' : '小红书'}后再采集。`
          )
        }
        const errors = await runPlatform({
          task,
          platform,
          urls: usableUrls,
          intervalMs,
          seenCommentKeys,
          seenNoteKeys,
          emitLog: (level, message) => emitLog(onLog, level, message),
          assertCanContinue,
          waitAfterAction: () => sleepWithControl(intervalMs)
        })
        branchErrors.push(...errors)
        completedBranches += 1
      } catch (error) {
        if (error instanceof PipelineInterruptedError) throw error
        if (error instanceof ContinuousNetworkFailureError) {
          if (shouldPauseTaskOnContinuousNetworkFailure(task.platform)) {
            throw new PipelineInterruptedError(
              '连续多次请求失败，任务已自动暂停，请检查登录状态或网络后重试。',
              'paused'
            )
          }
          const message = `${platform === 'douyin' ? '抖音' : '小红书'}连续请求失败，已跳过该平台，请检查登录状态或网络后重试。`
          branchErrors.push(message)
          emitLog(onLog, 'warn', message)
          continue
        }
        const message = `${platform === 'douyin' ? '抖音' : '小红书'}采集失败：${errorMessage(error)}`
        branchErrors.push(message)
        emitLog(onLog, 'warn', message)
        if (task.platform !== 'both') throw error
      }
    }

    if (completedBranches === 0) {
      throw new Error(branchErrors.join('；') || '采集任务未能完成任何平台。')
    }

    pipelineStatus = 'done'
    const warning = branchErrors.length > 0 ? branchErrors.join('；') : undefined
    saveTaskResult(task, 'done', warning)
    emitLog(onLog, 'info', warning ? '采集任务已完成，但有部分内容处理失败。' : '采集任务已完成。')
  } catch (error) {
    if (error instanceof PipelineInterruptedError) {
      pipelineStatus = error.targetStatus
      saveTaskResult(task, error.targetStatus, error.message)
      emitLog(onLog, 'warn', error.message)
      return
    }

    const message = errorMessage(error)
    pipelineStatus = 'error'
    saveTaskResult(task, 'error', message)
    emitLog(onLog, 'error', `采集任务失败：${message}`)
    throw error
  } finally {
    runningTaskId = null
    controlRequest = 'none'
  }
}

/**
 * 同步占用流水线后返回运行 Promise（不等待采集结束）。
 * 忙/校验失败时同步抛错，供 IPC 快速返回给渲染进程。
 */
export function beginCrawlTask(
  taskId: string,
  onLog?: CrawlLogHandler
): Promise<void> {
  const task = assertAndLockCrawlTask(taskId, onLog)
  return runLockedCrawlTask(task, onLog)
}

/** 占用流水线并等待整次采集结束（调度器等需要串行等待的场景）。 */
export async function startCrawlTask(
  taskId: string,
  onLog?: CrawlLogHandler
): Promise<void> {
  await beginCrawlTask(taskId, onLog)
}

export function pauseCrawlTask(): void {
  if (!runningTaskId) return
  controlRequest = 'pause'
  pipelineStatus = 'paused'
  const task = getCrawlTask(runningTaskId)
  if (task) saveCrawlTask({ ...task, status: 'paused' })
}

export function stopCrawlTask(): void {
  if (!runningTaskId) return
  controlRequest = 'stop'
  pipelineStatus = 'idle'
  const task = getCrawlTask(runningTaskId)
  if (task) saveCrawlTask({ ...task, status: 'idle' })
}

export function getPipelineState(): PipelineState {
  return {
    runningTaskId,
    status: pipelineStatus,
    busy: isPipelineBusy({ runningTaskId, pendingRetryRunning })
  }
}

function pendingMinScore(item: PendingAnalysisItem): number {
  if (!item.taskId) return readConfig().leadSettings.defaultMinIntentScore
  return (
    getCrawlTask(item.taskId)?.minIntentScore ??
    readConfig().leadSettings.defaultMinIntentScore
  )
}

export async function retryPendingAnalysis(
  onLog?: CrawlLogHandler
): Promise<void> {
  if (isPipelineBusy({ runningTaskId, pendingRetryRunning })) {
    throw new Error('已有采集任务在运行。')
  }
  if (!(await hasApiKey())) {
    throw new Error('请先在设置中填写百炼 API Key。')
  }

  pendingRetryRunning = true
  const config = readConfig()
  const intervalMs = normalizeRequestInterval(config.leadSettings.requestIntervalMs)
  try {
    for (const item of listPending()) {
      let performedNetworkAction = false
      try {
        const minScore = pendingMinScore(item)
        if (item.kind === 'comment' && item.comment) {
          performedNetworkAction = true
          const [result] = await judgeComments(
            [{ text: item.comment.content, noteTitle: item.content.title }],
            {
              keywords: getCrawlTask(item.taskId ?? '')?.keywords,
              businessRules: config.leadSettings.businessRules,
              model: config.textModel
            }
          )
          if (result.intentScore >= minScore && item.comment.userId) {
            upsertLead(
              createCommentLead(item.taskId, item.content, item.comment, result)
            )
          }
          markCommentProcessed(item.comment.platform, item.comment.commentId)
        } else if (item.kind === 'note') {
          const text = buildNoteText(item.content)
          if (!text) throw new Error('内容缺少可分析的标题与摘要。')
          performedNetworkAction = true
          const result = await judgeNote(
            { title: item.content.title, text },
            {
              keywords: getCrawlTask(item.taskId ?? '')?.keywords,
              businessRules: config.leadSettings.businessRules,
              model: config.textModel
            }
          )
          if (result.isStrongNoteIntent && result.intentScore >= minScore) {
            const lead = createNoteLead(item.taskId, item.content, result)
            if (lead) upsertLead(lead)
          }
          markNoteProcessed(item.content.platform, item.content.contentId)
        } else {
          throw new Error('待分析记录缺少评论内容。')
        }

        removePending(item.id)
        emitLog(onLog, 'info', `待分析记录 ${item.id} 已处理。`)
      } catch (error) {
        const normalized = error instanceof Error ? error : new Error(String(error))
        enqueuePending({ ...item, lastError: normalized.message })
        emitLog(onLog, 'warn', `待分析记录 ${item.id} 重试失败：${normalized.message}`)
      } finally {
        if (performedNetworkAction) {
          await new Promise((resolve) => setTimeout(resolve, intervalMs))
        }
      }
    }
  } finally {
    pendingRetryRunning = false
  }
}
