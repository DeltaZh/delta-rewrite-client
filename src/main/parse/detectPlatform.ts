import { Platform } from '../../shared/types'

export function detectPlatform(input: string): Platform | null {
  const url = input.trim()
  if (!url) return null
  const lower = url.toLowerCase()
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

export function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s]+/i)
  return match ? match[0].replace(/[)，。,.]+$/, '') : null
}
