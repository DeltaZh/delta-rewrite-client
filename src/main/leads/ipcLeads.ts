import { BrowserWindow, ipcMain } from 'electron'
import type { LeadCleanupCriteria } from '../../shared/leadCleanup'
import type { LeadSourceRef } from '../../shared/leadSourceUrl'
import { IpcChannels } from '../../shared/ipcChannels'
import type { CrawlTask, LeadStatus } from '../../shared/leads'
import { openLeadSourceInApp } from './openLeadSource'
import {
  deleteCrawlTask,
  listCrawlTasks,
  saveCrawlTask
} from './crawlTaskStore'
import {
  cleanupLeads,
  deleteLeads,
  listLeads,
  previewCleanupLeads,
  updateLeadStatus,
  type LeadListFilter
} from './leadStore'
import {
  beginCrawlTask,
  getPipelineState,
  pauseCrawlTask,
  retryPendingAnalysis,
  stopCrawlTask
} from './pipeline'
import { listPending } from './pendingAnalysisStore'

function sendCrawlLog(
  getMainWindow: () => BrowserWindow | null,
  taskId: string,
  line: { at: string; level: 'info' | 'warn' | 'error'; message: string }
): void {
  const window = getMainWindow()
  if (!window || window.isDestroyed()) return
  window.webContents.send(IpcChannels.leadLog, { ...line, taskId })
}

export function registerLeadIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IpcChannels.leadTaskList, () => listCrawlTasks())

  ipcMain.handle(IpcChannels.leadTaskSave, (_e, task: CrawlTask) => saveCrawlTask(task))

  ipcMain.handle(IpcChannels.leadTaskDelete, (_e, id: string) => {
    deleteCrawlTask(id)
    return true
  })

  ipcMain.handle(IpcChannels.leadCrawlStart, (_e, id: string) => {
    // 同步占用流水线；忙/校验失败立即抛给 invoke 调用方。采集本体异步跑，不阻塞渲染进程。
    const run = beginCrawlTask(id, (line) => sendCrawlLog(getMainWindow, id, line))
    void run.catch(() => {
      // 失败已通过 onLog 推送；此处仅避免未处理的 Promise rejection
    })
  })

  ipcMain.handle(IpcChannels.leadCrawlPause, () => {
    pauseCrawlTask()
  })

  ipcMain.handle(IpcChannels.leadCrawlStop, () => {
    stopCrawlTask()
  })

  ipcMain.handle(IpcChannels.leadCrawlState, () => getPipelineState())

  ipcMain.handle(IpcChannels.leadList, (_e, filter?: LeadListFilter) => listLeads(filter))

  ipcMain.handle(IpcChannels.leadStatus, (_e, id: string, status: LeadStatus) => {
    const lead = updateLeadStatus(id, status)
    if (!lead) throw new Error('线索不存在。')
    return lead
  })

  ipcMain.handle(IpcChannels.leadDelete, (_e, ids: string[]) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new Error('请先勾选要删除的线索。')
    }
    return deleteLeads(ids)
  })

  ipcMain.handle(IpcChannels.leadCleanupPreview, (_e, criteria: LeadCleanupCriteria) =>
    previewCleanupLeads(criteria ?? {})
  )

  ipcMain.handle(IpcChannels.leadCleanup, (_e, criteria: LeadCleanupCriteria) =>
    cleanupLeads(criteria ?? {})
  )

  ipcMain.handle(IpcChannels.leadPendingCount, () => listPending().length)

  ipcMain.handle(IpcChannels.leadPendingRetry, async () => {
    await retryPendingAnalysis((line) => sendCrawlLog(getMainWindow, 'pending', line))
  })

  ipcMain.handle(IpcChannels.leadOpenExternal, async (_e, lead: LeadSourceRef) => {
    if (!lead || typeof lead !== 'object') {
      throw new Error('缺少线索信息，无法打开来源。')
    }
    return openLeadSourceInApp(lead, getMainWindow())
  })
}
