import { appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

function logFilePath(): string {
  return path.join(app.getPath('userData'), 'leads', 'lead-source-locate.log')
}

/** 主进程 + 落盘日志，方便排查「打开来源/定位评论」。 */
export function logLeadSource(event: string, detail: Record<string, unknown> = {}): void {
  const line = JSON.stringify({
    at: new Date().toISOString(),
    event,
    ...detail
  })
  console.log(`[lead-source] ${line}`)
  try {
    mkdirSync(path.dirname(logFilePath()), { recursive: true })
    appendFileSync(logFilePath(), `${line}\n`, 'utf8')
  } catch (error) {
    console.warn('[lead-source] 写日志失败', error)
  }
}

export function leadSourceLogPath(): string {
  return logFilePath()
}
