import type { Platform } from '../../shared/types'
import { readJsonArray, writeJsonArray } from './jsonArrayFile'
import { processedKeysFile } from './leadPaths'

type ProcessedItemKind = 'comment' | 'note'

interface ProcessedKey {
  kind: ProcessedItemKind
  key: string
}

function listProcessedKeys(kind: ProcessedItemKind): Set<string> {
  return new Set(
    readJsonArray<ProcessedKey>(processedKeysFile())
      .filter((item) => item.kind === kind)
      .map((item) => item.key)
  )
}

function markProcessedKey(kind: ProcessedItemKind, key: string): void {
  const all = readJsonArray<ProcessedKey>(processedKeysFile())
  if (all.some((item) => item.kind === kind && item.key === key)) return
  writeJsonArray(processedKeysFile(), [...all, { kind, key }])
}

export function listProcessedCommentKeys(): Set<string> {
  return listProcessedKeys('comment')
}

export function listProcessedNoteKeys(): Set<string> {
  return listProcessedKeys('note')
}

export function markCommentProcessed(platform: Platform, commentId: string): void {
  markProcessedKey('comment', `${platform}:${commentId}`)
}

export function markNoteProcessed(platform: Platform, contentId: string): void {
  markProcessedKey('note', `${platform}:${contentId}`)
}
