import fs from 'fs'
import type { LeadsBackupPayload, RestoreMode } from '../../shared/backup'
import type { CrawlTask, Lead, PendingAnalysisItem } from '../../shared/leads'
import { mergeLeadSettings } from '../../shared/leadRulesDefaults'
import { readConfig, updateConfig } from '../configStore'
import { readJsonArray, writeJsonArray } from './jsonArrayFile'
import {
  crawlTasksFile,
  leadsFile,
  pendingFile,
  processedKeysFile
} from './leadPaths'

export type { LeadsBackupPayload }

export function collectLeadsBackup(): LeadsBackupPayload {
  return {
    crawlTasks: readJsonArray<CrawlTask>(crawlTasksFile()),
    leads: readJsonArray<Lead>(leadsFile()),
    pendingAnalysis: readJsonArray<PendingAnalysisItem>(pendingFile()),
    processedKeys: fs.existsSync(processedKeysFile())
      ? readJsonArray(processedKeysFile())
      : [],
    leadSettings: mergeLeadSettings(readConfig().leadSettings)
  }
}

export function leadsChangeFingerprint(): string {
  const payload = collectLeadsBackup()
  return [
    payload.crawlTasks.length,
    payload.leads.length,
    payload.pendingAnalysis.length,
    payload.processedKeys.length,
    payload.crawlTasks[0]?.updatedAt ?? '',
    payload.leads[0]?.updatedAt ?? '',
    payload.leadSettings.businessRules.length
  ].join('|')
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const map = new Map(current.map((item) => [item.id, item]))
  for (const item of incoming) {
    map.set(item.id, item)
  }
  return Array.from(map.values())
}

export function restoreLeadsBackup(payload: LeadsBackupPayload, mode: RestoreMode): void {
  if (mode === 'overwrite') {
    writeJsonArray(crawlTasksFile(), payload.crawlTasks ?? [])
    writeJsonArray(leadsFile(), payload.leads ?? [])
    writeJsonArray(pendingFile(), payload.pendingAnalysis ?? [])
    writeJsonArray(processedKeysFile(), payload.processedKeys ?? [])
  } else {
    writeJsonArray(
      crawlTasksFile(),
      mergeById(readJsonArray<CrawlTask>(crawlTasksFile()), payload.crawlTasks ?? [])
    )
    writeJsonArray(
      leadsFile(),
      mergeById(readJsonArray<Lead>(leadsFile()), payload.leads ?? [])
    )
    writeJsonArray(
      pendingFile(),
      mergeById(
        readJsonArray<PendingAnalysisItem>(pendingFile()),
        payload.pendingAnalysis ?? []
      )
    )
    const processed = new Set(
      [...readJsonArray(processedKeysFile()), ...(payload.processedKeys ?? [])].map((item) =>
        JSON.stringify(item)
      )
    )
    writeJsonArray(
      processedKeysFile(),
      Array.from(processed).map((raw) => JSON.parse(raw) as unknown)
    )
  }

  if (payload.leadSettings) {
    updateConfig({
      leadSettings: mergeLeadSettings(
        mode === 'overwrite'
          ? payload.leadSettings
          : { ...readConfig().leadSettings, ...payload.leadSettings }
      )
    })
  }
}
