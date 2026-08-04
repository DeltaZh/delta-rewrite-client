import fs from 'fs'
import path from 'path'

/** 读取 JSON 数组；文件不存在或损坏时返回空数组 */
export function readJsonArray<T>(filePath: string): T[] {
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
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
