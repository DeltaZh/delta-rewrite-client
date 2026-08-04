import { useEffect, useMemo, useState } from 'react'
import {
  AppConfig,
  BACKUP_SECTION_METAS,
  BackupFile,
  BackupSectionId,
  DEFAULT_LEAD_BUSINESS_RULES,
  RestoreMode
} from '@shared/types'
import { LEAD_LIMITS } from '@shared/leads'
import { ThemeSwitcher } from './ThemeSwitcher'

const BAILIAN_CONSOLE = 'https://bailian.console.aliyun.com/'

const MIN_REQUEST_INTERVAL_SEC = LEAD_LIMITS.minRequestIntervalMs / 1000
const MAX_REQUEST_INTERVAL_SEC = LEAD_LIMITS.maxRequestIntervalMs / 1000
const DEFAULT_REQUEST_INTERVAL_SEC = 10

function clampRequestIntervalSeconds(seconds: number): number {
  return Math.min(
    MAX_REQUEST_INTERVAL_SEC,
    Math.max(MIN_REQUEST_INTERVAL_SEC, seconds || DEFAULT_REQUEST_INTERVAL_SEC)
  )
}

function emptySectionMap(value = false): Record<BackupSectionId, boolean> {
  return {
    promptPack: value,
    tasks: value,
    appPreferences: value,
    usageTotals: value,
    backupSettings: value
  }
}

export function SettingsPage(props: {
  config: AppConfig
  hasKey: boolean
  onSaveKey: (key: string) => Promise<void>
  onClearKey: () => Promise<void>
  onSaveConfig: (partial: Partial<AppConfig>) => Promise<void>
  onConfigRefresh: () => void | Promise<void>
  onThemeChange: (theme: AppConfig['theme']) => void
}): JSX.Element {
  const [key, setKey] = useState('')
  const [message, setMessage] = useState('')
  const [textModel, setTextModel] = useState(props.config.textModel)
  const [imageModel, setImageModel] = useState(props.config.imageModel)

  const leadSettings = props.config.leadSettings
  const [businessRules, setBusinessRules] = useState(leadSettings.businessRules)
  const [requestIntervalSec, setRequestIntervalSec] = useState(
    String(leadSettings.requestIntervalMs / 1000)
  )

  const backup = props.config.backupSettings
  const [autoEnabled, setAutoEnabled] = useState(backup.autoBackupEnabled)
  const [intervalMinutes, setIntervalMinutes] = useState(String(backup.intervalMinutes))
  const [maxAutoMb, setMaxAutoMb] = useState(String(backup.maxAutoBackupMb ?? 100))
  const [exportSections, setExportSections] = useState<Record<BackupSectionId, boolean>>({
    ...backup.sections
  })

  const [pendingBackup, setPendingBackup] = useState<{
    path: string
    backup: BackupFile
    availableSections: BackupSectionId[]
  } | null>(null)
  const [restoreSelected, setRestoreSelected] = useState<Record<BackupSectionId, boolean>>(
    emptySectionMap(true)
  )
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('overwrite')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setAutoEnabled(backup.autoBackupEnabled)
    setIntervalMinutes(String(backup.intervalMinutes))
    setMaxAutoMb(String(backup.maxAutoBackupMb ?? 100))
    setExportSections({ ...backup.sections })
  }, [backup.autoBackupEnabled, backup.intervalMinutes, backup.maxAutoBackupMb, backup.sections])

  useEffect(() => {
    setTextModel(props.config.textModel)
    setImageModel(props.config.imageModel)
  }, [props.config.textModel, props.config.imageModel])

  useEffect(() => {
    setBusinessRules(leadSettings.businessRules)
    setRequestIntervalSec(String(leadSettings.requestIntervalMs / 1000))
  }, [leadSettings.businessRules, leadSettings.requestIntervalMs])

  const lastBackupLabel = useMemo(() => {
    if (!backup.lastBackupAt) return '尚未自动备份'
    try {
      return new Date(backup.lastBackupAt).toLocaleString()
    } catch {
      return backup.lastBackupAt
    }
  }, [backup.lastBackupAt])

  function toggleSection(
    map: Record<BackupSectionId, boolean>,
    id: BackupSectionId,
    setter: (next: Record<BackupSectionId, boolean>) => void
  ): void {
    setter({ ...map, [id]: !map[id] })
  }

  async function saveLeadSettings(): Promise<void> {
    const intervalSec = clampRequestIntervalSeconds(Number(requestIntervalSec))
    await props.onSaveConfig({
      leadSettings: {
        ...leadSettings,
        businessRules: businessRules.trim() || DEFAULT_LEAD_BUSINESS_RULES,
        requestIntervalMs: intervalSec * 1000
      }
    })
    setRequestIntervalSec(String(intervalSec))
    setMessage('线索判断规则已保存')
  }

  function restoreDefaultLeadRules(): void {
    setBusinessRules(DEFAULT_LEAD_BUSINESS_RULES)
    setMessage('已恢复默认规则，记得点保存')
  }

  async function saveBackupSettings(): Promise<void> {
    const minutes = Math.max(5, Number(intervalMinutes) || 60)
    const maxMb = Math.max(10, Number(maxAutoMb) || 100)
    await props.onSaveConfig({
      backupSettings: {
        ...backup,
        autoBackupEnabled: autoEnabled,
        intervalMinutes: minutes,
        maxAutoBackupMb: maxMb,
        sections: { ...exportSections }
      }
    })
    setIntervalMinutes(String(minutes))
    setMaxAutoMb(String(maxMb))
    setMessage('备份设置已保存')
  }

  return (
    <div className="settings-page">
      <header className="settings-page__header">
        <h2>设置</h2>
        <p className="muted">API Key 仅保存在本机安全存储，不会写入安装包。</p>
      </header>

      <section className="settings-card">
        <h3 className="settings-card__title">API Key</h3>
        <div className="field">
          <span>百炼 API Key {props.hasKey ? '（已配置）' : '（未配置）'}</span>
          <input
            type="password"
            placeholder={props.hasKey ? '已保存，输入新 Key 可覆盖' : 'sk-...'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </div>
        <div className="settings-actions">
          <button
            className="primary"
            onClick={async () => {
              try {
                await props.onSaveKey(key)
                setKey('')
                setMessage('API Key 已保存')
              } catch (err) {
                setMessage(err instanceof Error ? err.message : String(err))
              }
            }}
          >
            保存 Key
          </button>
          <button
            className="ghost"
            onClick={async () => {
              await props.onClearKey()
              setMessage('已清除 API Key')
            }}
          >
            清除 Key
          </button>
        </div>
      </section>

      <section className="settings-card">
        <h3 className="settings-card__title">阿里云百炼</h3>
        <p className="muted settings-card__desc">
          客户端无法直接查询账户余额与账单，请到百炼控制台查看额度、用量与充值。
        </p>
        <button className="primary" onClick={() => window.open(BAILIAN_CONSOLE, '_blank')}>
          打开百炼控制台
        </button>
      </section>

      <section className="settings-card">
        <h3 className="settings-card__title">外观与模型</h3>
        <ThemeSwitcher value={props.config.theme} onChange={props.onThemeChange} />
        <div className="settings-grid-2" style={{ marginTop: 12 }}>
          <div className="field">
            <span>文本模型</span>
            <input value={textModel} onChange={(e) => setTextModel(e.target.value)} />
          </div>
          <div className="field">
            <span>生图模型</span>
            <input value={imageModel} onChange={(e) => setImageModel(e.target.value)} />
          </div>
        </div>
        <button
          className="primary"
          onClick={async () => {
            await props.onSaveConfig({ textModel, imageModel })
            setMessage('模型设置已保存')
          }}
        >
          保存模型设置
        </button>
      </section>

      <section className="settings-card">
        <h3 className="settings-card__title">获客 · 线索判断总规则</h3>
        <p className="muted settings-card__desc">
          采集评论后，会按这里的说明让 AI 判断是否为潜在线索。可按你的行业改写评分口径与排除项。
        </p>
        <label className="field">
          <span>判断规则</span>
          <textarea
            value={businessRules}
            onChange={(e) => setBusinessRules(e.target.value)}
            rows={14}
            placeholder="描述如何识别潜在线索、如何打分、哪些评论应排除"
          />
        </label>
        <div className="field" style={{ marginTop: 12, maxWidth: 280 }}>
          <span>采集请求间隔（秒）</span>
          <input
            type="number"
            min={MIN_REQUEST_INTERVAL_SEC}
            max={MAX_REQUEST_INTERVAL_SEC}
            step={1}
            value={requestIntervalSec}
            onChange={(e) => setRequestIntervalSec(e.target.value)}
          />
          <span className="field-hint">
            两次平台请求之间至少等待 {MIN_REQUEST_INTERVAL_SEC} 秒，最多 {MAX_REQUEST_INTERVAL_SEC}{' '}
            秒，默认 {DEFAULT_REQUEST_INTERVAL_SEC} 秒。
          </span>
        </div>
        <div className="settings-actions">
          <button className="primary" onClick={() => void saveLeadSettings()}>
            保存
          </button>
          <button className="ghost" type="button" onClick={restoreDefaultLeadRules}>
            恢复默认
          </button>
        </div>
      </section>

      <section className="settings-card settings-card--backup">
        <div className="settings-card__head">
          <div>
            <h3 className="settings-card__title">备份与恢复</h3>
            <p className="muted settings-card__desc">
              换机时可导出/导入（zip 压缩包）。含历史任务时图片以文件入包，不再用巨大
              JSON。API Key 不在备份中。自动备份保留近 1 天，并受目录大小上限约束；内容无变化时跳过。
            </p>
          </div>
          <div className="backup-status">
            <span className="backup-status__label">上次自动备份</span>
            <span className="backup-status__value">{lastBackupLabel}</span>
          </div>
        </div>

        <div className="backup-block">
          <div className="backup-block__title">自动备份</div>
          <div className="backup-auto-row">
            <label className="backup-check">
              <input
                type="checkbox"
                checked={autoEnabled}
                onChange={(e) => setAutoEnabled(e.target.checked)}
              />
              <span>开启</span>
            </label>
            <label className="backup-interval">
              <span>间隔（分钟）</span>
              <input
                type="number"
                min={5}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(e.target.value)}
                disabled={!autoEnabled}
              />
            </label>
            <label className="backup-interval">
              <span>目录上限（MB）</span>
              <input
                type="number"
                min={10}
                value={maxAutoMb}
                onChange={(e) => setMaxAutoMb(e.target.value)}
                disabled={!autoEnabled}
              />
            </label>
          </div>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
            超出上限时自动删除最旧的自动备份；最少 10MB，默认 100MB。
          </p>
        </div>

        <div className="backup-block">
          <div className="backup-block__title">备份内容</div>
          <div className="backup-section-grid">
            {BACKUP_SECTION_METAS.map((meta) => (
              <label key={meta.id} className="backup-section-item">
                <input
                  type="checkbox"
                  checked={!!exportSections[meta.id]}
                  onChange={() => toggleSection(exportSections, meta.id, setExportSections)}
                />
                <span className="backup-section-item__text">
                  <span className="backup-section-item__name">{meta.label}</span>
                  <span className="backup-section-item__desc">{meta.description}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="backup-actions">
          <button className="primary" disabled={busy} onClick={() => void saveBackupSettings()}>
            保存备份设置
          </button>
          <button
            className="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const file = await window.api.exportBackup(exportSections)
                setMessage(file ? `已导出：${file}` : '已取消导出')
              } catch (err) {
                setMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setBusy(false)
              }
            }}
          >
            导出备份
          </button>
          <button
            className="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const picked = await window.api.importBackupPick()
                if (!picked) {
                  setMessage('已取消导入')
                  return
                }
                const next = emptySectionMap(false)
                for (const id of picked.availableSections) next[id] = true
                setRestoreSelected(next)
                setPendingBackup(picked)
                setMessage(`已读取备份：${picked.path}`)
              } catch (err) {
                setMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setBusy(false)
              }
            }}
          >
            导入备份
          </button>
          <button
            className="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const dir = await window.api.openBackupsFolder()
                setMessage(`已打开：${dir}`)
              } catch (err) {
                setMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setBusy(false)
              }
            }}
          >
            打开备份文件夹
          </button>
          <button
            className="ghost"
            disabled={busy || !autoEnabled}
            onClick={async () => {
              setBusy(true)
              try {
                await saveBackupSettings()
                const result = await window.api.runAutoBackup()
                if (result.skipped) {
                  const map: Record<string, string> = {
                    unchanged: '内容无变化，已跳过',
                    auto_disabled: '自动备份未开启',
                    no_sections: '未选择任何备份内容'
                  }
                  setMessage(map[result.reason || ''] || `已跳过（${result.reason || 'unknown'}）`)
                } else {
                  setMessage(`已写入自动备份：${result.path}`)
                  await props.onConfigRefresh()
                }
              } catch (err) {
                setMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setBusy(false)
              }
            }}
          >
            立即备份一次
          </button>
        </div>

        {pendingBackup ? (
          <div className="backup-restore">
            <div className="backup-block__title">确认恢复</div>
            <p className="muted settings-card__desc">
              {pendingBackup.path}
              <br />
              {new Date(pendingBackup.backup.createdAt).toLocaleString()} ·{' '}
              {pendingBackup.backup.kind === 'auto' ? '自动备份' : '手动导出'}
            </p>

            <div className="backup-section-grid">
              {BACKUP_SECTION_METAS.filter((m) =>
                pendingBackup.availableSections.includes(m.id)
              ).map((meta) => (
                <label key={meta.id} className="backup-section-item">
                  <input
                    type="checkbox"
                    checked={!!restoreSelected[meta.id]}
                    onChange={() =>
                      toggleSection(restoreSelected, meta.id, setRestoreSelected)
                    }
                  />
                  <span className="backup-section-item__text">
                    <span className="backup-section-item__name">{meta.label}</span>
                    <span className="backup-section-item__desc">{meta.description}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className="field" style={{ marginTop: 12, marginBottom: 12 }}>
              <span>恢复方式</span>
              <select
                value={restoreMode}
                onChange={(e) => setRestoreMode(e.target.value as RestoreMode)}
              >
                <option value="overwrite">覆盖（替换所选内容；历史任务将清空后写入）</option>
                <option value="append">
                  追加（提示词去重合并；历史任务按 id 跳过已有；用量累加）
                </option>
              </select>
            </div>

            <div className="settings-actions">
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await window.api.restoreBackup({
                      sections: pendingBackup.backup.sections,
                      selected: restoreSelected,
                      mode: restoreMode
                    })
                    await props.onConfigRefresh()
                    setPendingBackup(null)
                    setMessage('恢复完成')
                  } catch (err) {
                    setMessage(err instanceof Error ? err.message : String(err))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                确认恢复
              </button>
              <button
                className="ghost"
                disabled={busy}
                onClick={() => {
                  setPendingBackup(null)
                  setMessage('已取消恢复')
                }}
              >
                取消
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {message ? <p className="settings-toast muted">{message}</p> : null}
    </div>
  )
}
