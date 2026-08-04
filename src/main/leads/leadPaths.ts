import { app } from 'electron'
import path from 'path'

export function leadsDir(): string {
  return path.join(app.getPath('userData'), 'leads')
}

export function crawlTasksFile(): string {
  return path.join(leadsDir(), 'crawl-tasks.json')
}

export function leadsFile(): string {
  return path.join(leadsDir(), 'leads.json')
}

export function pendingFile(): string {
  return path.join(leadsDir(), 'pending-analysis.json')
}

export function processedKeysFile(): string {
  return path.join(leadsDir(), 'processed-keys.json')
}
