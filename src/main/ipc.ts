import { BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { IpcChannels } from '../shared/ipcChannels'
import {
  AppConfig,
  ImageMode,
  ParsedImage,
  Platform,
  TaskRecord,
  TempPromptRules,
  TextMode,
  ThemeId
} from '../shared/types'
import { addUsage, clearUsageTotals, readConfig, setTheme, updateConfig } from './configStore'
import { clearApiKey, hasApiKey, setApiKey } from './keyStore'
import { checkLoginStatus, clearLogin, openLoginWindow } from './loginWindow'
import { detectPlatform, extractFirstUrl } from './parse/detectPlatform'
import { parseDouyin } from './parse/douyin'
import { parseXiaohongshu } from './parse/xiaohongshu'
import { downloadImages } from './parse/downloadImages'
import { withDataUrl, withDataUrls } from './parse/toDataUrl'
import { chatCompletion, rewriteText } from './dashscope/textClient'
import { generateImages } from './dashscope/imageClient'
import { understandContent } from './dashscope/understandClient'
import { deleteTask, getTask, listTasks, saveTask, taskAssetsDir } from './taskStore'
import { exportTask } from './exportTask'
import { getPartition } from './loginWindow'
import {
  exportBackupDialog,
  importBackupDialog,
  listAutoBackups,
  openBackupsFolder,
  restoreBackup,
  runAutoBackupIfNeeded,
  saveImageAs
} from './backupService'
import type { BackupSectionId, BackupSectionsPayload, RestoreMode } from '../shared/backup'
import { registerLeadIpc } from './leads/ipcLeads'

function estimateTextCost(prompt: number, completion: number): number {
  // rough placeholder: ~¥0.004 / 1k tokens blended
  return Math.round(((prompt + completion) / 1000) * 0.004 * 1000) / 1000
}

function estimateImageCost(calls: number): number {
  return Math.round(calls * 0.2 * 1000) / 1000
}

export function registerIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IpcChannels.configGet, () => readConfig())

  ipcMain.handle(IpcChannels.configSet, (_e, partial: Partial<AppConfig>) => updateConfig(partial))

  ipcMain.handle(IpcChannels.configSetTheme, (_e, theme: ThemeId) => setTheme(theme))

  ipcMain.handle(IpcChannels.keyHas, () => hasApiKey())

  ipcMain.handle(IpcChannels.keySet, async (_e, key: string) => {
    await setApiKey(key)
    return true
  })

  ipcMain.handle(IpcChannels.keyClear, async () => {
    await clearApiKey()
    return true
  })

  ipcMain.handle(IpcChannels.loginOpen, (_e, platform: Platform) => {
    openLoginWindow(platform, getMainWindow())
  })

  ipcMain.handle(IpcChannels.loginStatus, async (_e, platform: Platform) => {
    return { platform, loggedIn: await checkLoginStatus(platform) }
  })

  ipcMain.handle(IpcChannels.loginClear, async (_e, platform: Platform) => {
    await clearLogin(platform)
    return true
  })

  ipcMain.handle(IpcChannels.parseLink, async (_e, raw: string) => {
    const url = extractFirstUrl(raw) || raw.trim()
    const platform = detectPlatform(url)
    if (!platform) {
      throw new Error('无法识别链接，请粘贴抖音或小红书作品链接')
    }
    const loggedIn = await checkLoginStatus(platform)
    if (!loggedIn) {
      throw new Error(`请先登录${platform === 'douyin' ? '抖音' : '小红书'}后再解析`)
    }

    const parsed =
      platform === 'douyin' ? await parseDouyin(url) : await parseXiaohongshu(url)

    const taskId = randomUUID()
    const dir = taskAssetsDir(taskId)
    const images = await downloadImages(parsed.images, dir, getPartition(platform))

    return { ...parsed, images: withDataUrls(images), tempTaskId: taskId }
  })

  ipcMain.handle(IpcChannels.taskList, () =>
    listTasks().map((t) => ({
      ...t,
      referenceImages: withDataUrls(t.referenceImages),
      resultImages: withDataUrls(t.resultImages)
    }))
  )
  ipcMain.handle(IpcChannels.taskGet, (_e, id: string) => {
    const task = getTask(id)
    if (!task) return null
    return {
      ...task,
      referenceImages: withDataUrls(task.referenceImages),
      resultImages: withDataUrls(task.resultImages)
    }
  })
  ipcMain.handle(IpcChannels.taskSave, (_e, task: TaskRecord) => saveTask(task))
  ipcMain.handle(IpcChannels.taskDelete, (_e, id: string) => {
    deleteTask(id)
    return true
  })

  ipcMain.handle(IpcChannels.pickImages, async () => {
    const result = await dialog.showOpenDialog({
      title: '选择补充图片',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
    })
    if (result.canceled) return [] as ParsedImage[]
    return withDataUrls(
      result.filePaths.map((p) => ({
        id: randomUUID(),
        localPath: p
      }))
    )
  })

  ipcMain.handle(
    IpcChannels.rewriteStart,
    async (
      event,
      payload: {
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
      }
    ) => {
      const config = readConfig()
      const win = BrowserWindow.fromWebContents(event.sender)
      const taskId = payload.taskId || randomUUID()
      const outDir = path.join(taskAssetsDir(taskId), 'generated')
      fs.mkdirSync(outDir, { recursive: true })
      const createdAt = new Date().toISOString()
      const tempRules = payload.tempRules

      const sendPhase = (
        phase: 'understanding' | 'text' | 'images' | 'done',
        message: string,
        percent: number,
        extra?: { brief?: unknown; taskPersisted?: boolean }
      ): void => {
        win?.webContents.send(IpcChannels.rewritePhase, {
          taskId,
          phase,
          message,
          percent,
          ...extra
        })
      }

      sendPhase('understanding', '正在理解图文…', 2)
      const brief = await understandContent({
        model: config.understandModel || 'qwen-vl-plus',
        sourceContent: payload.sourceContent,
        referenceImages: payload.referenceImages
      })
      sendPhase(
        'understanding',
        brief.degraded ? '理解未完成，已用通用策略' : '图文理解完成',
        8,
        { brief }
      )

      sendPhase('text', '正在生成文案…', 10)

      const textResult = await rewriteText({
        model: config.textModel,
        platform: payload.platform,
        mode: payload.textMode,
        sourceContent: payload.sourceContent,
        promptPack: config.promptPack,
        tempRules,
        brief,
        onChunk: (chunk) => {
          win?.webContents.send(IpcChannels.rewriteStreamChunk, { taskId, chunk })
        }
      })

      win?.webContents.send(IpcChannels.rewriteStreamDone, {
        taskId,
        text: textResult.text
      })

      // 文案完成后立刻落盘，避免「导出时任务不存在」
      let resultImages: ParsedImage[] = []
      let task: TaskRecord = {
        id: taskId,
        createdAt,
        updatedAt: new Date().toISOString(),
        platform: payload.platform,
        sourceUrl: payload.sourceUrl,
        title: payload.title,
        sourceContent: payload.sourceContent,
        referenceImages: payload.referenceImages,
        textMode: payload.textMode,
        imageMode: payload.imageMode,
        imageCount: payload.imageCount,
        messages: [
          { role: 'user', content: payload.sourceContent },
          { role: 'assistant', content: textResult.text }
        ],
        resultText: textResult.text,
        resultImages: [],
        usage: {
          promptTokens: textResult.usage.promptTokens,
          completionTokens: textResult.usage.completionTokens,
          imageCalls: 0,
          estimatedCostYuan: estimateTextCost(
            textResult.usage.promptTokens,
            textResult.usage.completionTokens
          )
        }
      }
      saveTask(task)
      win?.webContents.send(IpcChannels.rewritePhase, {
        taskId,
        phase: 'images',
        message: '文案已完成，开始生图…',
        percent: 15,
        taskPersisted: true,
        brief
      })

      try {
        resultImages = await generateImages({
          model: config.imageModel,
          mode: payload.imageMode,
          count: payload.imageCount,
          prompt: textResult.text || payload.sourceContent,
          referenceImages: payload.referenceImages,
          promptPack: config.promptPack,
          tempRules,
          brief,
          outputDir: outDir,
          onProgress: (info) => {
            const base = 15
            const span = 80
            const percent =
              info.status === 'start'
                ? base + Math.round(((info.current - 1) / info.total) * span)
                : base + Math.round((info.done / info.total) * span)
            win?.webContents.send(IpcChannels.rewriteImageProgress, {
              taskId,
              done: info.done,
              total: info.total,
              current: info.current,
              status: info.status,
              image: info.image ? withDataUrl(info.image) : undefined,
              percent,
              message:
                info.status === 'start'
                  ? `正在生成第 ${info.current}/${info.total} 张图（可能较慢）…`
                  : `已完成 ${info.done}/${info.total} 张图`
            })
            if (info.status === 'done' && info.image) {
              resultImages = [...resultImages, info.image]
              task = {
                ...task,
                resultImages,
                usage: {
                  ...task.usage,
                  imageCalls: resultImages.length,
                  estimatedCostYuan:
                    estimateTextCost(
                      textResult.usage.promptTokens,
                      textResult.usage.completionTokens
                    ) + estimateImageCost(resultImages.length)
                }
              }
              saveTask(task)
            }
          }
        })
      } catch (err) {
        win?.webContents.send(IpcChannels.rewriteImageProgress, {
          taskId,
          done: resultImages.length,
          total: payload.imageCount,
          current: resultImages.length,
          status: 'done',
          error: err instanceof Error ? err.message : String(err),
          percent: 15 + Math.round((resultImages.length / Math.max(payload.imageCount, 1)) * 80),
          message: err instanceof Error ? err.message : String(err)
        })
      }

      const usage = {
        promptTokens: textResult.usage.promptTokens,
        completionTokens: textResult.usage.completionTokens,
        imageCalls: resultImages.length,
        estimatedCostYuan:
          estimateTextCost(textResult.usage.promptTokens, textResult.usage.completionTokens) +
          estimateImageCost(resultImages.length)
      }
      addUsage(usage)

      task = {
        ...task,
        resultImages,
        usage,
        updatedAt: new Date().toISOString()
      }
      saveTask(task)
      sendPhase('done', '仿写完成', 100)
      return {
        ...task,
        referenceImages: withDataUrls(task.referenceImages),
        resultImages: withDataUrls(task.resultImages)
      }
    }
  )

  ipcMain.handle(
    IpcChannels.rewriteChat,
    async (
      event,
      payload: { taskId: string; userMessage: string }
    ) => {
      const task = getTask(payload.taskId)
      if (!task) throw new Error('任务不存在')
      const config = readConfig()
      const win = BrowserWindow.fromWebContents(event.sender)

      const messages = [
        ...task.messages.filter((m) => m.role !== 'system'),
        { role: 'user' as const, content: payload.userMessage }
      ]

      const result = await chatCompletion({
        model: config.textModel,
        messages: [
          {
            role: 'system',
            content: '你是社媒图文改稿助手。根据用户要求修改当前文案，只输出修改后的完整正文。'
          },
          ...messages
        ],
        onChunk: (chunk) => {
          win?.webContents.send(IpcChannels.rewriteStreamChunk, {
            taskId: payload.taskId,
            chunk
          })
        }
      })

      task.messages = [
        ...messages,
        { role: 'assistant', content: result.text }
      ]
      task.resultText = result.text
      const delta = {
        promptTokens: result.usage.promptTokens,
        completionTokens: result.usage.completionTokens,
        estimatedCostYuan: estimateTextCost(
          result.usage.promptTokens,
          result.usage.completionTokens
        )
      }
      task.usage = {
        ...task.usage,
        promptTokens: task.usage.promptTokens + delta.promptTokens,
        completionTokens: task.usage.completionTokens + delta.completionTokens,
        estimatedCostYuan:
          Math.round((task.usage.estimatedCostYuan + (delta.estimatedCostYuan || 0)) * 1000) / 1000
      }
      addUsage(delta)
      saveTask(task)
      win?.webContents.send(IpcChannels.rewriteStreamDone, {
        taskId: payload.taskId,
        text: result.text
      })
      return {
        ...task,
        referenceImages: withDataUrls(task.referenceImages),
        resultImages: withDataUrls(task.resultImages)
      }
    }
  )

  ipcMain.handle(
    IpcChannels.rewriteRegenerateImage,
    async (
      _e,
      payload: { taskId: string; index: number }
    ) => {
      const task = getTask(payload.taskId)
      if (!task) throw new Error('任务不存在')
      const config = readConfig()
      const outDir = path.join(taskAssetsDir(task.id), 'generated')
      const brief = await understandContent({
        model: config.understandModel || 'qwen-vl-plus',
        sourceContent: task.sourceContent,
        referenceImages: task.referenceImages
      })
      const images = await generateImages({
        model: config.imageModel,
        mode: task.imageMode,
        count: 1,
        prompt: task.resultText || task.sourceContent,
        referenceImages: task.referenceImages,
        promptPack: config.promptPack,
        brief,
        outputDir: outDir
      })
      const next = [...task.resultImages]
      next[payload.index] = images[0]
      task.resultImages = next
      task.usage.imageCalls += 1
      task.usage.estimatedCostYuan =
        Math.round((task.usage.estimatedCostYuan + estimateImageCost(1)) * 1000) / 1000
      addUsage({ imageCalls: 1, estimatedCostYuan: estimateImageCost(1) })
      saveTask(task)
      return {
        ...task,
        referenceImages: withDataUrls(task.referenceImages),
        resultImages: withDataUrls(task.resultImages)
      }
    }
  )

  ipcMain.handle(IpcChannels.exportTask, async (_e, taskId: string) => {
    const task = getTask(taskId)
    if (!task) {
      throw new Error('任务尚未保存完成，请等文案生成结束后再导出（生图过程中也可导出已完成内容）')
    }
    return exportTask(task)
  })

  ipcMain.handle(IpcChannels.usageGet, () => readConfig().usageTotals)

  ipcMain.handle('usage:clear', () => clearUsageTotals())

  ipcMain.handle(
    IpcChannels.backupExport,
    (_e, selected: Partial<Record<BackupSectionId, boolean>>) => exportBackupDialog(selected)
  )

  ipcMain.handle(IpcChannels.backupImportPick, () => importBackupDialog())

  ipcMain.handle(
    IpcChannels.backupRestore,
    (
      _e,
      options: {
        sections: BackupSectionsPayload
        selected: Partial<Record<BackupSectionId, boolean>>
        mode: RestoreMode
      }
    ) => restoreBackup(options)
  )

  ipcMain.handle(IpcChannels.backupOpenFolder, () => openBackupsFolder())

  ipcMain.handle(IpcChannels.backupRunAuto, () => runAutoBackupIfNeeded())

  ipcMain.handle(IpcChannels.backupListAuto, () => listAutoBackups())

  ipcMain.handle(
    IpcChannels.saveImageAs,
    (
      _e,
      payload: { localPath?: string; dataUrl?: string; defaultName?: string }
    ) => saveImageAs(payload)
  )

  registerLeadIpc(getMainWindow)
}
