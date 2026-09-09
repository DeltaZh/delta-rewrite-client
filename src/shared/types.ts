export type ThemeId = 'ink-teal' | 'paper-edit' | 'midnight-amber' | 'lime-minimal'

export type Platform = 'douyin' | 'xiaohongshu'

export type TextMode = 'polish' | 'rewrite'

export type ImageMode = 'i2i' | 't2i' | 'mixed'

export type {
  RuleScope,
  PromptKey,
  PromptItem,
  PromptRule,
  PromptBase,
  PromptPack,
  TempPromptRules
} from './promptDefaults'

import type { PromptPack } from './promptDefaults'
import { createDefaultPromptPack } from './promptDefaults'
import type { BackupSettings } from './backup'
import { DEFAULT_BACKUP_SETTINGS } from './backup'
import type { LeadSettings } from './leads'
import { DEFAULT_LEAD_SETTINGS } from './leadRulesDefaults'

export type {
  BackupSectionId,
  BackupSettings,
  BackupFile,
  RestoreMode
} from './backup'

export { BACKUP_SECTION_METAS, DEFAULT_BACKUP_SETTINGS } from './backup'

export type {
  CrawlPlatform,
  CrawlTask,
  CrawlTaskStatus,
  CrawlRunLogLine,
  ContentCandidate,
  ContentSource,
  Lead,
  LeadJudgeResult,
  LeadSettings,
  LeadSourceType,
  LeadStatus,
  PendingAnalysisItem,
  RawComment
} from './leads'

export { LEAD_LIMITS } from './leads'
export { DEFAULT_LEAD_BUSINESS_RULES, DEFAULT_LEAD_SETTINGS, mergeLeadSettings } from './leadRulesDefaults'

export interface AppConfig {
  theme: ThemeId
  textModel: string
  imageModel: string
  /** 图文理解（多模态）模型 */
  understandModel: string
  imageCountDefault: number
  imageModeDefault: ImageMode
  textModeDefault: TextMode
  usageTotals: UsageTotals
  promptPack: PromptPack
  backupSettings: BackupSettings
  leadSettings: LeadSettings
}

export interface UsageTotals {
  promptTokens: number
  completionTokens: number
  imageCalls: number
  estimatedCostYuan: number
}

export interface UsageDelta {
  promptTokens?: number
  completionTokens?: number
  imageCalls?: number
  estimatedCostYuan?: number
}

export interface ParsedImage {
  id: string
  url?: string
  localPath?: string
  dataUrl?: string
}

export interface ParsedPost {
  platform: Platform
  sourceUrl: string
  title?: string
  content: string
  images: ParsedImage[]
  author?: string
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface TaskRecord {
  id: string
  createdAt: string
  updatedAt: string
  platform?: Platform
  sourceUrl?: string
  title?: string
  sourceContent: string
  referenceImages: ParsedImage[]
  textMode: TextMode
  imageMode: ImageMode
  imageCount: number
  messages: ChatMessage[]
  resultText: string
  resultImages: ParsedImage[]
  usage: UsageTotals
}

export interface LoginStatus {
  platform: Platform
  loggedIn: boolean
}

export const DEFAULT_CONFIG: AppConfig = {
  theme: 'ink-teal',
  textModel: 'qwen-plus',
  imageModel: 'qwen-image-2.0',
  understandModel: 'qwen-vl-plus',
  imageCountDefault: 3,
  imageModeDefault: 'mixed',
  textModeDefault: 'rewrite',
  usageTotals: {
    promptTokens: 0,
    completionTokens: 0,
    imageCalls: 0,
    estimatedCostYuan: 0
  },
  promptPack: createDefaultPromptPack(),
  backupSettings: {
    ...DEFAULT_BACKUP_SETTINGS,
    sections: { ...DEFAULT_BACKUP_SETTINGS.sections }
  },
  leadSettings: { ...DEFAULT_LEAD_SETTINGS }
}

export const THEME_OPTIONS: { id: ThemeId; label: string }[] = [
  { id: 'ink-teal', label: '墨青工具' },
  { id: 'paper-edit', label: '纸白编辑' },
  { id: 'midnight-amber', label: '午夜琥珀' },
  { id: 'lime-minimal', label: '石灰极简' }
]
