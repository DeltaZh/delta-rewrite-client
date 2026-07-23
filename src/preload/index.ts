import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import { IpcChannels } from '../shared/ipcChannels'
import type {
  AppConfig,
  ImageMode,
  ParsedImage,
  Platform,
  TaskRecord,
  TextMode,
  ThemeId,
  UsageTotals
} from '../shared/types'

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
  }): Promise<TaskRecord> => ipcRenderer.invoke(IpcChannels.rewriteStart, payload),
  chatRewrite: (taskId: string, userMessage: string): Promise<TaskRecord> =>
    ipcRenderer.invoke(IpcChannels.rewriteChat, { taskId, userMessage }),
  regenerateImage: (taskId: string, index: number): Promise<TaskRecord> =>
    ipcRenderer.invoke(IpcChannels.rewriteRegenerateImage, { taskId, index }),
  exportTask: (taskId: string): Promise<string | null> =>
    ipcRenderer.invoke(IpcChannels.exportTask, taskId),
  getUsage: (): Promise<UsageTotals> => ipcRenderer.invoke(IpcChannels.usageGet),
  refreshBalance: (): Promise<{ available: boolean; message: string; consoleUrl: string }> =>
    ipcRenderer.invoke(IpcChannels.balanceRefresh),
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
      phase: 'text' | 'images' | 'done'
      message: string
      percent: number
      taskPersisted?: boolean
    }) => void
  ): (() => void) => {
    const listener = (
      _: IpcRendererEvent,
      payload: {
        taskId: string
        phase: 'text' | 'images' | 'done'
        message: string
        percent: number
        taskPersisted?: boolean
      }
    ) => cb(payload)
    ipcRenderer.on(IpcChannels.rewritePhase, listener)
    return () => ipcRenderer.removeListener(IpcChannels.rewritePhase, listener)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type DesktopApi = typeof api
