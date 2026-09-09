import type { CrawlTask, Lead, LeadSettings, PendingAnalysisItem } from './leads'
import type { AppConfig, PromptPack, TaskRecord, UsageTotals } from './types'
import { mergePromptPack } from './promptDefaults'

/** 可备份的配置分区（后续新增设置时在此注册即可） */
export type BackupSectionId =
  | 'promptPack'
  | 'tasks'
  | 'leads'
  | 'appPreferences'
  | 'usageTotals'
  | 'backupSettings'

/** 获客：采集任务、线索库、待分析、已处理键、线索判断规则 */
export interface LeadsBackupPayload {
  crawlTasks: CrawlTask[]
  leads: Lead[]
  pendingAnalysis: PendingAnalysisItem[]
  processedKeys: unknown[]
  leadSettings: LeadSettings
}

export interface BackupSectionMeta {
  id: BackupSectionId
  label: string
  description: string
}

export const BACKUP_SECTION_METAS: BackupSectionMeta[] = [
  {
    id: 'promptPack',
    label: '提示词与限定词',
    description: '各场景提示词列表、限定词列表'
  },
  {
    id: 'tasks',
    label: '历史任务',
    description: '历史任务文案、对话与本地图片资源'
  },
  {
    id: 'leads',
    label: '获客数据',
    description: '采集任务、线索中心、待分析队列与线索判断规则'
  },
  {
    id: 'appPreferences',
    label: '应用偏好',
    description: '主题、文本/生图模型、默认仿写与出图模式等'
  },
  {
    id: 'backupSettings',
    label: '备份策略',
    description: '是否自动备份、间隔、备份范围'
  }
]

/** 任务资源：relativePath 相对 tasks/<taskId>/ */
export interface TasksBackupAsset {
  taskId: string
  relativePath: string
  /** 旧版 JSON 备份内嵌 */
  base64?: string
  /** 运行时：本机文件或 zip 解压临时路径（不写入备份清单） */
  absPath?: string
}

export interface TasksBackupPayload {
  records: TaskRecord[]
  assets: TasksBackupAsset[]
}

export interface BackupSettings {
  autoBackupEnabled: boolean
  /** 自动备份间隔（分钟） */
  intervalMinutes: number
  /** 自动备份目录总大小上限（MB），超出则删最旧的自动备份 */
  maxAutoBackupMb: number
  /** 自动/导出时默认勾选的分区 */
  sections: Record<BackupSectionId, boolean>
  lastContentHash?: string
  lastBackupAt?: string
}

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  autoBackupEnabled: true,
  intervalMinutes: 60,
  maxAutoBackupMb: 100,
  sections: {
    promptPack: true,
    tasks: true,
    leads: true,
    appPreferences: true,
    usageTotals: false,
    backupSettings: true
  }
}

export interface AppPreferencesSnapshot {
  theme: AppConfig['theme']
  textModel: string
  imageModel: string
  understandModel?: string
  imageCountDefault: number
  imageModeDefault: AppConfig['imageModeDefault']
  textModeDefault: AppConfig['textModeDefault']
}

export interface BackupSectionsPayload {
  promptPack?: PromptPack
  tasks?: TasksBackupPayload
  leads?: LeadsBackupPayload
  appPreferences?: AppPreferencesSnapshot
  usageTotals?: UsageTotals
  backupSettings?: BackupSettings
}

export interface BackupFile {
  format: 'delta-rewrite-backup' | 'bailian-rewrite-backup'
  /** 1=旧版 JSON+base64；2=zip（资源为文件） */
  version: 1 | 2
  createdAt: string
  kind: 'auto' | 'manual'
  sections: BackupSectionsPayload
}

export type RestoreMode = 'overwrite' | 'append'

export function mergeBackupSettings(
  partial?: Partial<BackupSettings> | null
): BackupSettings {
  const sections = {
    ...DEFAULT_BACKUP_SETTINGS.sections,
    ...(partial?.sections ?? {}),
    // 用量累计已从备份选项移除，始终不导出
    usageTotals: false
  }
  return {
    ...DEFAULT_BACKUP_SETTINGS,
    ...(partial ?? {}),
    sections
  }
}

export function extractSections(
  config: AppConfig,
  selected: Partial<Record<BackupSectionId, boolean>>,
  extras?: { tasks?: TasksBackupPayload; leads?: LeadsBackupPayload }
): BackupSectionsPayload {
  const out: BackupSectionsPayload = {}
  if (selected.promptPack) {
    out.promptPack = config.promptPack
  }
  if (selected.tasks && extras?.tasks) {
    out.tasks = extras.tasks
  }
  if (selected.leads && extras?.leads) {
    out.leads = extras.leads
  }
  if (selected.appPreferences) {
    out.appPreferences = {
      theme: config.theme,
      textModel: config.textModel,
      imageModel: config.imageModel,
      understandModel: config.understandModel,
      imageCountDefault: config.imageCountDefault,
      imageModeDefault: config.imageModeDefault,
      textModeDefault: config.textModeDefault
    }
  }
  if (selected.usageTotals) {
    out.usageTotals = config.usageTotals
  }
  if (selected.backupSettings) {
    // 不备份瞬时字段，避免「只更新哈希」被误判为有变化
    out.backupSettings = {
      autoBackupEnabled: config.backupSettings.autoBackupEnabled,
      intervalMinutes: config.backupSettings.intervalMinutes,
      maxAutoBackupMb: config.backupSettings.maxAutoBackupMb,
      sections: { ...config.backupSettings.sections }
    }
  }
  return out
}

export function hashSections(sections: BackupSectionsPayload): string {
  // 任务资源用清单指纹，避免每次对整包 base64 做哈希
  const forHash = {
    ...sections,
    tasks: sections.tasks
      ? {
          records: sections.tasks.records.map((t) => ({
            id: t.id,
            updatedAt: t.updatedAt,
            createdAt: t.createdAt
          })),
          assets: sections.tasks.assets.map((a) => ({
            taskId: a.taskId,
            relativePath: a.relativePath,
            bytes: a.base64
              ? Math.floor((a.base64.length * 3) / 4)
              : a.absPath
                ? 1
                : 0
          }))
        }
      : undefined
  }
  const json = JSON.stringify(forHash)
  let hash = 0
  for (let i = 0; i < json.length; i++) {
    hash = (hash * 31 + json.charCodeAt(i)) >>> 0
  }
  return hash.toString(16)
}

function appendPromptPack(current: PromptPack, incoming: PromptPack): PromptPack {
  const next = mergePromptPack(current)
  const keys = Object.keys(next.prompts) as Array<keyof PromptPack['prompts']>
  for (const key of keys) {
    const existingTexts = new Set(next.prompts[key].map((i) => i.text.trim()))
    for (const item of incoming.prompts?.[key] || []) {
      const text = item.text.trim()
      if (!text || existingTexts.has(text)) continue
      next.prompts[key].push({
        ...item,
        id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        builtin: false
      })
      existingTexts.add(text)
    }
  }
  const ruleKeys = new Set(next.rules.map((r) => `${r.scope}::${r.content.trim()}`))
  for (const rule of incoming.rules || []) {
    const key = `${rule.scope}::${rule.content.trim()}`
    if (!rule.content.trim() || ruleKeys.has(key)) continue
    next.rules.push({
      ...rule,
      id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      builtin: false
    })
    ruleKeys.add(key)
  }
  return next
}

export function applyBackupSections(options: {
  current: AppConfig
  sections: BackupSectionsPayload
  selected: Partial<Record<BackupSectionId, boolean>>
  mode: RestoreMode
}): Partial<AppConfig> {
  const patch: Partial<AppConfig> = {}
  const { current, sections, selected, mode } = options

  if (selected.promptPack && sections.promptPack) {
    patch.promptPack =
      mode === 'overwrite'
        ? mergePromptPack(sections.promptPack)
        : appendPromptPack(current.promptPack, mergePromptPack(sections.promptPack))
  }

  if (selected.appPreferences && sections.appPreferences) {
    // 偏好无「追加」语义，一律按覆盖所选字段
    Object.assign(patch, sections.appPreferences)
  }

  if (selected.usageTotals && sections.usageTotals) {
    if (mode === 'overwrite') {
      patch.usageTotals = { ...sections.usageTotals }
    } else {
      patch.usageTotals = {
        promptTokens: current.usageTotals.promptTokens + sections.usageTotals.promptTokens,
        completionTokens:
          current.usageTotals.completionTokens + sections.usageTotals.completionTokens,
        imageCalls: current.usageTotals.imageCalls + sections.usageTotals.imageCalls,
        estimatedCostYuan:
          Math.round(
            (current.usageTotals.estimatedCostYuan + sections.usageTotals.estimatedCostYuan) *
              1000
          ) / 1000
      }
    }
  }

  if (selected.backupSettings && sections.backupSettings) {
    patch.backupSettings = mergeBackupSettings(
      mode === 'overwrite'
        ? sections.backupSettings
        : {
            ...current.backupSettings,
            ...sections.backupSettings,
            sections: {
              ...current.backupSettings.sections,
              ...sections.backupSettings.sections
            }
          }
    )
  }

  return patch
}

export function isBackupFile(data: unknown): data is BackupFile {
  if (!data || typeof data !== 'object') return false
  const obj = data as BackupFile
  return (
    (obj.format === 'delta-rewrite-backup' || obj.format === 'bailian-rewrite-backup') &&
    (obj.version === 1 || obj.version === 2) &&
    !!obj.sections
  )
}
