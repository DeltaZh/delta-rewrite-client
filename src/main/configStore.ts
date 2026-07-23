import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { AppConfig, DEFAULT_CONFIG, ThemeId, UsageDelta } from '../shared/types'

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
      }
    }
  } catch {
    return { ...DEFAULT_CONFIG, usageTotals: { ...DEFAULT_CONFIG.usageTotals } }
  }
}

export function writeConfig(config: AppConfig): void {
  const dir = path.dirname(configPath())
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf8')
}

export function updateConfig(partial: Partial<AppConfig>): AppConfig {
  const next = { ...readConfig(), ...partial }
  writeConfig(next)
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
