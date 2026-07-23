import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { TaskRecord, ParsedImage } from '../shared/types'
import type { RestoreMode, TasksBackupPayload } from '../shared/backup'

export function tasksDir(): string {
  const dir = path.join(app.getPath('userData'), 'tasks')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function taskFile(id: string): string {
  return path.join(tasksDir(), `${id}.json`)
}

export function listTasks(): TaskRecord[] {
  const files = fs.readdirSync(tasksDir()).filter((f) => f.endsWith('.json'))
  const tasks: TaskRecord[] = []
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(tasksDir(), file), 'utf8')
      tasks.push(JSON.parse(raw) as TaskRecord)
    } catch {
      // skip broken
    }
  }
  return tasks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function getTask(id: string): TaskRecord | null {
  try {
    return JSON.parse(fs.readFileSync(taskFile(id), 'utf8')) as TaskRecord
  } catch {
    return null
  }
}

function stripDataUrls(task: TaskRecord): TaskRecord {
  return {
    ...task,
    referenceImages: task.referenceImages.map(({ dataUrl: _d, ...rest }) => rest),
    resultImages: task.resultImages.map(({ dataUrl: _d, ...rest }) => rest)
  }
}

export function saveTask(task: TaskRecord): TaskRecord {
  const next = stripDataUrls({ ...task, updatedAt: new Date().toISOString() })
  fs.writeFileSync(taskFile(task.id), JSON.stringify(next, null, 2), 'utf8')
  return next
}

export function deleteTask(id: string): void {
  try {
    fs.unlinkSync(taskFile(id))
  } catch {
    // ignore
  }
  const assets = path.join(tasksDir(), id)
  if (fs.existsSync(assets)) {
    fs.rmSync(assets, { recursive: true, force: true })
  }
}

export function taskAssetsDir(id: string): string {
  const dir = path.join(tasksDir(), id)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function walkFiles(root: string): string[] {
  if (!fs.existsSync(root)) return []
  const out: string[] = []
  const stack = [root]
  while (stack.length) {
    const current = stack.pop()!
    const entries = fs.readdirSync(current, { withFileTypes: true })
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  return out
}

function portablePath(taskId: string, relativePath: string): string {
  return `__TASK__/${taskId}/${relativePath.replace(/\\/g, '/')}`
}

function remapImagePaths(task: TaskRecord, root: string): TaskRecord {
  const remap = (img: ParsedImage): ParsedImage => {
    if (!img.localPath) return img
    const normalized = img.localPath.replace(/\\/g, '/')
    const prefix = `__TASK__/${task.id}/`
    if (normalized.startsWith(prefix)) {
      return {
        ...img,
        localPath: path.join(root, task.id, normalized.slice(prefix.length))
      }
    }
    return img
  }
  return {
    ...task,
    referenceImages: task.referenceImages.map(remap),
    resultImages: task.resultImages.map(remap)
  }
}

/** 收集历史任务及本地图片，路径改写为可跨机器恢复的 portable 形式 */
export function collectTasksBackup(): TasksBackupPayload {
  const root = tasksDir()
  const records = listTasks()
  const assets: TasksBackupPayload['assets'] = []
  const assetKeys = new Set<string>()

  const pushAsset = (taskId: string, relativePath: string, fullPath: string): void => {
    const rel = relativePath.replace(/\\/g, '/')
    const key = `${taskId}::${rel}`
    if (assetKeys.has(key) || !fs.existsSync(fullPath)) return
    assetKeys.add(key)
    assets.push({
      taskId,
      relativePath: rel,
      absPath: fullPath
    })
  }

  const nextRecords = records.map((task) => {
    const assetRoot = path.join(root, task.id)
    for (const full of walkFiles(assetRoot)) {
      pushAsset(task.id, path.relative(assetRoot, full), full)
    }

    const packImage = (img: ParsedImage): ParsedImage => {
      if (!img.localPath || !fs.existsSync(img.localPath)) {
        const { dataUrl: _d, ...rest } = img
        return rest
      }
      const abs = path.resolve(img.localPath)
      if (abs.startsWith(path.resolve(assetRoot) + path.sep) || abs === path.resolve(assetRoot)) {
        const rel = path.relative(assetRoot, abs).replace(/\\/g, '/')
        pushAsset(task.id, rel, abs)
        const { dataUrl: _d, ...rest } = img
        return { ...rest, localPath: portablePath(task.id, rel) }
      }
      const ext = path.extname(abs) || '.jpg'
      const rel = `sidecar/${img.id || path.basename(abs, ext)}${ext}`
      pushAsset(task.id, rel, abs)
      const { dataUrl: _d, ...rest } = img
      return { ...rest, localPath: portablePath(task.id, rel) }
    }

    return {
      ...task,
      referenceImages: task.referenceImages.map(packImage),
      resultImages: task.resultImages.map(packImage)
    }
  })

  return { records: nextRecords, assets }
}

/** 轻量指纹：任务更新时间 + 资源文件体积/修改时间（不读文件内容） */
export function tasksChangeFingerprint(): string {
  const root = tasksDir()
  const tasks = listTasks()
  const parts = tasks.map((t) => {
    const assetRoot = path.join(root, t.id)
    const files = walkFiles(assetRoot)
      .map((full) => {
        const st = fs.statSync(full)
        return `${path.relative(assetRoot, full)}:${st.size}:${Math.floor(st.mtimeMs)}`
      })
      .sort()
    return `${t.id}:${t.updatedAt}:${files.join('|')}`
  })
  return parts.join(';;')
}

export function restoreTasksBackup(payload: TasksBackupPayload, mode: RestoreMode): void {
  const root = tasksDir()
  if (mode === 'overwrite') {
    for (const task of listTasks()) {
      deleteTask(task.id)
    }
  }

  const existingIds = new Set(listTasks().map((t) => t.id))
  const writtenIds = new Set<string>()

  for (const raw of payload.records || []) {
    if (mode === 'append' && existingIds.has(raw.id)) continue
    const task = remapImagePaths(raw, root)
    const next = stripDataUrls({
      ...task,
      updatedAt: task.updatedAt || new Date().toISOString()
    })
    fs.writeFileSync(taskFile(task.id), JSON.stringify(next, null, 2), 'utf8')
    writtenIds.add(task.id)
  }

  for (const asset of payload.assets || []) {
    if (!writtenIds.has(asset.taskId)) continue
    const target = path.join(root, asset.taskId, asset.relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    if (mode === 'append' && fs.existsSync(target)) continue
    let buf: Buffer | null = null
    if (asset.absPath && fs.existsSync(asset.absPath)) {
      buf = fs.readFileSync(asset.absPath)
    } else if (asset.base64) {
      buf = Buffer.from(asset.base64, 'base64')
    }
    if (!buf) continue
    fs.writeFileSync(target, buf)
  }
}
