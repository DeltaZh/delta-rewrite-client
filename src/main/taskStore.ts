import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { TaskRecord } from '../shared/types'

function tasksDir(): string {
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
