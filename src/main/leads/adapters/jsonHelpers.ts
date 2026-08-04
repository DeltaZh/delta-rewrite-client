export type JsonRecord = Record<string, unknown>

export function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : null
}

export function findRecords(
  value: unknown,
  predicate: (record: JsonRecord) => boolean,
  depth = 0,
  maxDepth = 12
): JsonRecord[] {
  if (depth > maxDepth || value === null || typeof value !== 'object') return []
  if (Array.isArray(value)) {
    return value.flatMap((item) => findRecords(item, predicate, depth + 1, maxDepth))
  }
  const record = value as JsonRecord
  const matched = predicate(record) ? [record] : []
  return matched.concat(
    ...Object.values(record).flatMap((item) => findRecords(item, predicate, depth + 1, maxDepth))
  )
}

export function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function limitItems<T>(items: T[], limit: number): T[] {
  return items.slice(0, Math.max(1, Math.min(limit, 200)))
}
