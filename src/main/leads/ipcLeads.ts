import { BrowserWindow, ipcMain, shell } from 'electron'
import { IpcChannels } from '../../shared/ipcChannels'
import type { CrawlTask, LeadStatus } from '../../shared/leads'
import {
  deleteCrawlTask,
  listCrawlTasks,
  saveCrawlTask
} from './crawlTaskStore'
import { listLeads, updateLeadStatus, type LeadListFilter } from './leadStore'
import {
  getPipelineState,
  pauseCrawlTask,
  retryPendingAnalysis,
  startCrawlTask,
  stopCrawlTask
} from './pipeline'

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

  ipcMain.handle(IpcChannels.leadCrawlStart, async (_e, id: string) => {
    await startCrawlTask(id, (line) => sendCrawlLog(getMainWindow, id, line))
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

  ipcMain.handle(IpcChannels.leadPendingRetry, async () => {
    await retryPendingAnalysis((line) => sendCrawlLog(getMainWindow, 'pending', line))
  })

  ipcMain.handle(IpcChannels.leadOpenExternal, async (_e, url: string) => {
    const trimmed = typeof url === 'string' ? url.trim() : ''
    if (!/^https?:\/\//i.test(trimmed)) {
      throw new Error('仅支持通过 http(s) 打开外链。')
    }
    await shell.openExternal(trimmed)
  })
}
