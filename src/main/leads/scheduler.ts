import { app, type BrowserWindow } from 'electron'
import { IpcChannels } from '../../shared/ipcChannels'
import type { CrawlRunLogLine } from '../../shared/leads'
import { listCrawlTasks } from './crawlTaskStore'
import { getPipelineState, startCrawlTask } from './pipeline'
import { isCrawlTaskDue } from './schedulerLogic'

const SCHEDULER_SCAN_INTERVAL_MS = 60_000

let schedulerTimer: ReturnType<typeof setInterval> | null = null
let scanRunning = false
let removeQuitListener: (() => void) | null = null

function sendLog(
  getMainWindow: () => BrowserWindow | null,
  taskId: string,
  line: CrawlRunLogLine
): void {
  const window = getMainWindow()
  if (!window || window.isDestroyed()) return
  window.webContents.send(IpcChannels.leadLog, { ...line, taskId })
}

async function scanDueTasks(
  getMainWindow: () => BrowserWindow | null
): Promise<void> {
  if (scanRunning || getPipelineState().busy) return
  scanRunning = true
  try {
    const task = listCrawlTasks().find((item) => isCrawlTaskDue(item))
    if (!task) return
    await startCrawlTask(task.id, (line) => sendLog(getMainWindow, task.id, line))
  } catch (error) {
    console.error('定时复采任务执行失败：', error)
  } finally {
    scanRunning = false
  }
}

export function startLeadScheduler(
  getMainWindow: () => BrowserWindow | null
): void {
  stopLeadScheduler()

  schedulerTimer = setInterval(() => {
    void scanDueTasks(getMainWindow)
  }, SCHEDULER_SCAN_INTERVAL_MS)

  const onBeforeQuit = (): void => stopLeadScheduler()
  app.on('before-quit', onBeforeQuit)
  removeQuitListener = () => app.removeListener('before-quit', onBeforeQuit)
}

export function stopLeadScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer)
    schedulerTimer = null
  }
  removeQuitListener?.()
  removeQuitListener = null
  scanRunning = false
}
