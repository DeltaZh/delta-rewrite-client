/** 有效字符：英文字母、数字、中文（CJK） */
const MEANINGFUL_CHAR = /[a-zA-Z0-9\u4e00-\u9fff]/g

export function isGarbageComment(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return true

  const meaningful = trimmed.match(MEANINGFUL_CHAR) ?? []
  if (meaningful.length === 0) return true
  if (meaningful.length <= 1) return true
  return false
}
