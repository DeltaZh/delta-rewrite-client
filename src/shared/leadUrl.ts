import type { Platform } from './types'

/** 与 detectPlatform 相同的 host 规则，获客侧独立维护避免耦合仿写解析 */
function detectLeadPlatform(url: string): Platform | null {
  const trimmed = url.trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()
  if (
    lower.includes('douyin.com') ||
    lower.includes('iesdouyin.com') ||
    lower.includes('v.douyin.com')
  ) {
    return 'douyin'
  }
  if (
    lower.includes('xiaohongshu.com') ||
    lower.includes('xhslink.com') ||
    lower.includes('xhs.cn')
  ) {
    return 'xiaohongshu'
  }
  return null
}

function normalizeLines(input: string | string[]): string[] {
  if (typeof input === 'string') {
    return input.split(/\r?\n/)
  }
  return input
}

export function parseLeadUrls(
  lines: string | string[]
): { ok: { platform: Platform; url: string }[]; bad: string[] } {
  const ok: { platform: Platform; url: string }[] = []
  const bad: string[] = []

  for (const raw of normalizeLines(lines)) {
    const line = raw.trim()
    if (!line) continue

    const platform = detectLeadPlatform(line)
    if (platform) {
      ok.push({ platform, url: line })
    } else {
      bad.push(line)
    }
  }

  return { ok, bad }
}
