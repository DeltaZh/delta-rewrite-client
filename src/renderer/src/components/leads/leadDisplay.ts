import type { LeadSourceType, LeadStatus, Platform } from '@shared/types'

export type IntentTone = 'high' | 'medium' | 'low'

export const PLATFORM_LABELS: Record<Platform, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书'
}

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: '待跟进',
  following: '跟进中',
  done: '已完成',
  ignored: '已忽略'
}

export const SOURCE_TYPE_LABELS: Record<LeadSourceType, string> = {
  comment: '评论',
  note: '内容正文'
}

export function getIntentDisplay(score: number): { label: string; tone: IntentTone } {
  if (score >= 80) return { label: '高意向', tone: 'high' }
  if (score >= 60) return { label: '有意向', tone: 'medium' }
  return { label: '弱意向', tone: 'low' }
}

export function formatLeadTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间未知' : date.toLocaleString()
}
