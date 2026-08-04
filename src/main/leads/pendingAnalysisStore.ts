import type { PendingAnalysisItem } from '../../shared/leads'
import { readJsonArray, writeJsonArray } from './jsonArrayFile'
import { pendingFile } from './leadPaths'

export function listPending(): PendingAnalysisItem[] {
  return readJsonArray<PendingAnalysisItem>(pendingFile()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  )
}

export function enqueuePending(item: PendingAnalysisItem): PendingAnalysisItem {
  const all = readJsonArray<PendingAnalysisItem>(pendingFile())
  const index = all.findIndex((row) => row.id === item.id)
  const next = index < 0 ? [...all, item] : all.map((row, i) => (i === index ? item : row))
  writeJsonArray(pendingFile(), next)
  return item
}

export function removePending(id: string): void {
  const all = readJsonArray<PendingAnalysisItem>(pendingFile())
  writeJsonArray(
    pendingFile(),
    all.filter((item) => item.id !== id)
  )
}

export function clearPending(): void {
  writeJsonArray(pendingFile(), [])
}
