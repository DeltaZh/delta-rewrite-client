import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import { IpcChannels } from '../shared/ipcChannels'
import type {
  AppConfig,
  BackupFile,
  BackupSectionId,
  CrawlRunLogLine,
  CrawlTask,
  ImageMode,
  Lead,
  LeadStatus,
  ParsedImage,
  Platform,
  RestoreMode,
  TaskRecord,
  TempPromptRules,
  TextMode,
  ThemeId,
  UsageTotals
} from '../shared/types'
import type { BackupSectionsPayload } from '../shared/backup'
import type { LeadCleanupCriteria } from '../shared/leadCleanup'
import type { LeadSourceRef } from '../shared/leadSourceUrl'

const api = {
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IpcChannels.configGet),
  setConfig: (partial: Partial<AppConfig>): Promise<AppConfig> =>
    ipcRenderer.invoke(IpcChannels.configSet, partial),
  setTheme: (theme: ThemeId): Promise<AppConfig> =>
    ipcRenderer.invoke(IpcChannels.configSetTheme, theme),
  hasApiKey: (): Promise<boolean> => ipcRenderer.invoke(IpcChannels.keyHas),
  setApiKey: (key: string): Promise<boolean> => ipcRenderer.invoke(IpcChannels.keySet, key),
  clearApiKey: (): Promise<boolean> => ipcRenderer.invoke(IpcChannels.keyClear),
  openLogin: (platform: Platform): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.loginOpen, platform),
  loginStatus: (platform: Platform): Promise<{ platform: Platform; loggedIn: boolean }> =>
    ipcRenderer.invoke(IpcChannels.loginStatus, platform),
  clearLogin: (platform: Platform): Promise<boolean> =>
    ipcRenderer.invoke(IpcChannels.loginClear, platform),
  parseLink: (url: string): Promise<import('../shared/types').ParsedPost & { tempTaskId: string }> =>
    ipcRenderer.invoke(IpcChannels.parseLink, url),
  listTasks: (): Promise<TaskRecord[]> => ipcRenderer.invoke(IpcChannels.taskList),
  getTask: (id: string): Promise<TaskRecord | null> => ipcRenderer.invoke(IpcChannels.taskGet, id),
  saveTask: (task: TaskRecord): Promise<TaskRecord> =>
    ipcRenderer.invoke(IpcChannels.taskSave, task),
  deleteTask: (id: string): Promise<boolean> => ipcRenderer.invoke(IpcChannels.taskDelete, id),
  pickImages: (): Promise<ParsedImage[]> => ipcRenderer.invoke(IpcChannels.pickImages),
  startRewrite: (payload: {
    taskId?: string
    platform?: Platform
    sourceUrl?: string
    title?: string
    sourceContent: string
    referenceImages: ParsedImage[]
    textMode: TextMode
    imageMode: ImageMode
    imageCount: number
    tempRules?: TempPromptRules
  }): Promise<TaskRecord> => ipcRenderer.invoke(IpcChannels.rewriteStart, payload),
  chatRewrite: (taskId: string, userMessage: string): Promise<TaskRecord> =>
    ipcRenderer.invoke(IpcChannels.rewriteChat, { taskId, userMessage }),
  regenerateImage: (taskId: string, index: number): Promise<TaskRecord> =>
    ipcRenderer.invoke(IpcChannels.rewriteRegenerateImage, { taskId, index }),
  exportTask: (taskId: string): Promise<string | null> =>
    ipcRenderer.invoke(IpcChannels.exportTask, taskId),
  getUsage: (): Promise<UsageTotals> => ipcRenderer.invoke(IpcChannels.usageGet),
  exportBackup: (
    selected: Partial<Record<BackupSectionId, boolean>>
  ): Promise<string | null> => ipcRenderer.invoke(IpcChannels.backupExport, selected),
  importBackupPick: (): Promise<{
    path: string
    backup: BackupFile
    availableSections: BackupSectionId[]
  } | null> => ipcRenderer.invoke(IpcChannels.backupImportPick),
  restoreBackup: (options: {
    sections: BackupSectionsPayload
    selected: Partial<Record<BackupSectionId, boolean>>
    mode: RestoreMode
  }): Promise<AppConfig> => ipcRenderer.invoke(IpcChannels.backupRestore, options),
  openBackupsFolder: (): Promise<string> => ipcRenderer.invoke(IpcChannels.backupOpenFolder),
  runAutoBackup: (): Promise<{ skipped: boolean; reason?: string; path?: string }> =>
    ipcRenderer.invoke(IpcChannels.backupRunAuto),
  listAutoBackups: (): Promise<Array<{ name: string; path: string; mtime: string }>> =>
    ipcRenderer.invoke(IpcChannels.backupListAuto),
  saveImageAs: (payload: {
    localPath?: string
    dataUrl?: string
    defaultName?: string
  }): Promise<string | null> => ipcRenderer.invoke(IpcChannels.saveImageAs, payload),
  onStreamChunk: (cb: (payload: { taskId: string; chunk: string }) => void): (() => void) => {
    const listener = (_: IpcRendererEvent, payload: { taskId: string; chunk: string }) => cb(payload)
    ipcRenderer.on(IpcChannels.rewriteStreamChunk, listener)
    return () => ipcRenderer.removeListener(IpcChannels.rewriteStreamChunk, listener)
  },
  onStreamDone: (cb: (payload: { taskId: string; text: string }) => void): (() => void) => {
    const listener = (_: IpcRendererEvent, payload: { taskId: string; text: string }) => cb(payload)
    ipcRenderer.on(IpcChannels.rewriteStreamDone, listener)
    return () => ipcRenderer.removeListener(IpcChannels.rewriteStreamDone, listener)
  },
  onImageProgress: (
    cb: (payload: {
      taskId: string
      done: number
      total: number
      current?: number
      status?: 'start' | 'done'
      image?: ParsedImage
      error?: string
      percent?: number
      message?: string
    }) => void
  ): (() => void) => {
    const listener = (
      _: IpcRendererEvent,
      payload: {
        taskId: string
        done: number
        total: number
        current?: number
        status?: 'start' | 'done'
        image?: ParsedImage
        error?: string
        percent?: number
        message?: string
      }
    ) => cb(payload)
    ipcRenderer.on(IpcChannels.rewriteImageProgress, listener)
    return () => ipcRenderer.removeListener(IpcChannels.rewriteImageProgress, listener)
  },
  onRewritePhase: (
    cb: (payload: {
      taskId: string
      phase: 'understanding' | 'text' | 'images' | 'done'
      message: string
      percent: number
      taskPersisted?: boolean
      brief?: import('../shared/contentBrief').ContentBrief
    }) => void
  ): (() => void) => {
    const listener = (
      _: IpcRendererEvent,
      payload: {
        taskId: string
        phase: 'understanding' | 'text' | 'images' | 'done'
        message: string
        percent: number
        taskPersisted?: boolean
        brief?: import('../shared/contentBrief').ContentBrief
      }
    ) => cb(payload)
    ipcRenderer.on(IpcChannels.rewritePhase, listener)
    return () => ipcRenderer.removeListener(IpcChannels.rewritePhase, listener)
  },
  listCrawlTasks: (): Promise<CrawlTask[]> => ipcRenderer.invoke(IpcChannels.leadTaskList),
  saveCrawlTask: (task: CrawlTask): Promise<CrawlTask> =>
    ipcRenderer.invoke(IpcChannels.leadTaskSave, task),
  deleteCrawlTask: (id: string): Promise<boolean> =>
    ipcRenderer.invoke(IpcChannels.leadTaskDelete, id),
  startCrawlTask: (id: string): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.leadCrawlStart, id),
  pauseCrawlTask: (): Promise<void> => ipcRenderer.invoke(IpcChannels.leadCrawlPause),
  stopCrawlTask: (): Promise<void> => ipcRenderer.invoke(IpcChannels.leadCrawlStop),
  getPipelineState: (): Promise<{
    runningTaskId: string | null
    status: string
    busy: boolean
  }> => ipcRenderer.invoke(IpcChannels.leadCrawlState),
  listLeads: (filter?: {
    platform?: Platform
    minScore?: number
    status?: LeadStatus
    q?: string
  }): Promise<Lead[]> => ipcRenderer.invoke(IpcChannels.leadList, filter),
  updateLeadStatus: (id: string, status: LeadStatus): Promise<Lead> =>
    ipcRenderer.invoke(IpcChannels.leadStatus, id, status),
  deleteLeads: (ids: string[]): Promise<number> =>
    ipcRenderer.invoke(IpcChannels.leadDelete, ids),
  previewCleanupLeads: (criteria: LeadCleanupCriteria): Promise<number> =>
    ipcRenderer.invoke(IpcChannels.leadCleanupPreview, criteria),
  cleanupLeads: (criteria: LeadCleanupCriteria): Promise<number> =>
    ipcRenderer.invoke(IpcChannels.leadCleanup, criteria),
  openLeadSource: (
    lead: LeadSourceRef
  ): Promise<{ url: string; located: boolean; logPath: string }> =>
    ipcRenderer.invoke(IpcChannels.leadOpenExternal, lead),
  getPendingAnalysisCount: (): Promise<number> =>
    ipcRenderer.invoke(IpcChannels.leadPendingCount),
  retryPendingAnalysis: (): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.leadPendingRetry),
  onCrawlLog: (
    cb: (line: CrawlRunLogLine & { taskId: string }) => void
  ): (() => void) => {
    const listener = (
      _: IpcRendererEvent,
      line: CrawlRunLogLine & { taskId: string }
    ) => cb(line)
    ipcRenderer.on(IpcChannels.leadLog, listener)
    return () => ipcRenderer.removeListener(IpcChannels.leadLog, listener)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type DesktopApi = typeof api
