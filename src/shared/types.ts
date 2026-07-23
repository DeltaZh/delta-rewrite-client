export type ThemeId = 'ink-teal' | 'paper-edit' | 'midnight-amber' | 'lime-minimal'

export type Platform = 'douyin' | 'xiaohongshu'

export type TextMode = 'polish' | 'rewrite'

export type ImageMode = 'i2i' | 't2i' | 'mixed'

export interface AppConfig {
  theme: ThemeId
  textModel: string
  imageModel: string
  imageCountDefault: number
  imageModeDefault: ImageMode
  textModeDefault: TextMode
  usageTotals: UsageTotals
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
  imageCountDefault: 3,
  imageModeDefault: 'mixed',
  textModeDefault: 'rewrite',
  usageTotals: {
    promptTokens: 0,
    completionTokens: 0,
    imageCalls: 0,
    estimatedCostYuan: 0
  }
}

export const THEME_OPTIONS: { id: ThemeId; label: string }[] = [
  { id: 'ink-teal', label: '墨青工具' },
  { id: 'paper-edit', label: '纸白编辑' },
  { id: 'midnight-amber', label: '午夜琥珀' },
  { id: 'lime-minimal', label: '石灰极简' }
]
