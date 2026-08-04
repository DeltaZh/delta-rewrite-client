import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { AppConfig, DEFAULT_CONFIG, ThemeId, UsageDelta } from '../shared/types'
import { mergePromptPack } from '../shared/promptDefaults'
import { mergeBackupSettings } from '../shared/backup'
import { mergeLeadSettings } from '../shared/leadRulesDefaults'

type ConfigListener = (config: AppConfig) => void
const listeners = new Set<ConfigListener>()

export function onConfigChanged(listener: ConfigListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(config: AppConfig): void {
  listeners.forEach((listener) => {
    try {
      listener(config)
    } catch {
      // ignore listener errors
    }
  })
}

function configPath(): string {
  return path.join(app.getPath('userData'), 'config.json')
}

export function readConfig(): AppConfig {
  try {
    const raw = fs.readFileSync(configPath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<AppConfig>
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      usageTotals: {
        ...DEFAULT_CONFIG.usageTotals,
        ...(parsed.usageTotals ?? {})
      },
      promptPack: mergePromptPack(parsed.promptPack),
      backupSettings: mergeBackupSettings(parsed.backupSettings),
      leadSettings: mergeLeadSettings(parsed.leadSettings)
    }
  } catch {
    return {
      ...DEFAULT_CONFIG,
      usageTotals: { ...DEFAULT_CONFIG.usageTotals },
      promptPack: mergePromptPack(),
      backupSettings: mergeBackupSettings(),
      leadSettings: mergeLeadSettings()
    }
  }
}

export function writeConfig(config: AppConfig, options?: { silent?: boolean }): void {
  const dir = path.dirname(configPath())
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf8')
  if (!options?.silent) notify(config)
}

export function updateConfig(
  partial: Partial<AppConfig>,
  options?: { silent?: boolean }
): AppConfig {
  const current = readConfig()
  const next: AppConfig = {
    ...current,
    ...partial,
    usageTotals: partial.usageTotals
      ? { ...current.usageTotals, ...partial.usageTotals }
      : current.usageTotals,
    promptPack: partial.promptPack
      ? mergePromptPack(partial.promptPack)
      : current.promptPack,
    backupSettings: partial.backupSettings
      ? mergeBackupSettings(partial.backupSettings)
      : current.backupSettings,
    leadSettings: partial.leadSettings
      ? mergeLeadSettings(partial.leadSettings)
      : current.leadSettings
  }
  writeConfig(next, options)
  return next
}

export function setTheme(theme: ThemeId): AppConfig {
  return updateConfig({ theme })
}

export function addUsage(delta: UsageDelta): AppConfig {
  const config = readConfig()
  config.usageTotals = {
    promptTokens: config.usageTotals.promptTokens + (delta.promptTokens ?? 0),
    completionTokens: config.usageTotals.completionTokens + (delta.completionTokens ?? 0),
    imageCalls: config.usageTotals.imageCalls + (delta.imageCalls ?? 0),
    estimatedCostYuan:
      Math.round((config.usageTotals.estimatedCostYuan + (delta.estimatedCostYuan ?? 0)) * 1000) /
      1000
  }
  writeConfig(config)
  return config
}

export function clearUsageTotals(): AppConfig {
  return updateConfig({
    usageTotals: { promptTokens: 0, completionTokens: 0, imageCalls: 0, estimatedCostYuan: 0 }
  })
}
