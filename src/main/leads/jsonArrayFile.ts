import fs from 'fs'
import path from 'path'

function isFileNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

function quarantineCorruptFile(filePath: string): string | null {
  const backupPath = `${filePath}.corrupt-${Date.now()}`
  try {
    fs.copyFileSync(filePath, backupPath)
    return backupPath
  } catch {
    return null
  }
}

function throwCorruptFileError(filePath: string): never {
  const backupPath = quarantineCorruptFile(filePath)
  const backupMessage = backupPath ? `已保留副本：${backupPath}` : '未能创建损坏文件副本'
  throw new Error(`线索数据文件损坏，${backupMessage}。请修复后再重试。`)
}

/** 读取 JSON 数组；仅文件不存在时返回空数组，损坏数据会保留副本并报错。 */
export function readJsonArray<T>(filePath: string): T[] {
  let raw: string
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    if (isFileNotFound(error)) return []
    throw new Error(`无法读取线索数据文件：${filePath}。请检查文件权限后重试。`)
  }

  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) throw new Error('JSON 根节点不是数组')
    return parsed as T[]
  } catch {
    return throwCorruptFileError(filePath)
  }
}

/** mkdir + 原子写（tmp → rename；Windows 上先删目标再 rename） */
export function writeJsonArray<T>(filePath: string, items: T[]): void {
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = `${filePath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf8')
  try {
    fs.renameSync(tmp, filePath)
  } catch {
    // Windows：目标已存在时 rename 会失败
    fs.rmSync(filePath, { force: true })
    fs.renameSync(tmp, filePath)
  }
}
