import { app, dialog, shell } from 'electron'
import fs from 'fs'
import os from 'os'
import path from 'path'
import AdmZip from 'adm-zip'
import {
  BackupFile,
  BackupSectionId,
  BackupSectionsPayload,
  RestoreMode,
  applyBackupSections,
  extractSections,
  hashSections,
  isBackupFile,
  mergeBackupSettings
} from '../shared/backup'
import type { AppConfig } from '../shared/types'
import { onConfigChanged, readConfig, updateConfig } from './configStore'
import {
  collectLeadsBackup,
  leadsChangeFingerprint,
  restoreLeadsBackup
} from './leads/leadsBackup'
import {
  collectTasksBackup,
  restoreTasksBackup,
  tasksChangeFingerprint
} from './taskStore'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

let timer: NodeJS.Timeout | null = null
let started = false

export function backupsDir(): string {
  const dir = path.join(app.getPath('userData'), 'backups')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function stamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function isAutoBackupName(name: string): boolean {
  return name.startsWith('auto-') && (name.endsWith('.zip') || name.endsWith('.json'))
}

function listAutoBackupFiles(): Array<{ name: string; path: string; mtimeMs: number; size: number }> {
  const dir = backupsDir()
  return fs
    .readdirSync(dir)
    .filter(isAutoBackupName)
    .map((name) => {
      const full = path.join(dir, name)
      const stat = fs.statSync(full)
      return { name, path: full, mtimeMs: stat.mtimeMs, size: stat.size }
    })
    .sort((a, b) => a.mtimeMs - b.mtimeMs)
}

/** 仅保留近 1 天，且总大小不超过设置上限（删最旧） */
function pruneOldAutoBackups(maxMb?: number): void {
  const settings = mergeBackupSettings(readConfig().backupSettings)
  const limitMb = Math.max(10, Number(maxMb ?? settings.maxAutoBackupMb) || 100)
  const limitBytes = limitMb * 1024 * 1024
  const cutoff = Date.now() - ONE_DAY_MS

  for (const file of listAutoBackupFiles()) {
    if (file.mtimeMs < cutoff) {
      try {
        fs.unlinkSync(file.path)
      } catch {
        // ignore
      }
    }
  }

  let files = listAutoBackupFiles()
  let total = files.reduce((s, f) => s + f.size, 0)
  while (total > limitBytes && files.length > 0) {
    const oldest = files[0]
    try {
      fs.unlinkSync(oldest.path)
      total -= oldest.size
    } catch {
      // ignore
    }
    files = listAutoBackupFiles()
    total = files.reduce((s, f) => s + f.size, 0)
  }
}

function buildSections(
  selected: Partial<Record<BackupSectionId, boolean>>
): BackupSectionsPayload {
  const config = readConfig()
  const extras = {
    tasks: selected.tasks ? collectTasksBackup() : undefined,
    leads: selected.leads ? collectLeadsBackup() : undefined
  }
  return extractSections(config, selected, extras)
}

function contentFingerprint(
  selected: Partial<Record<BackupSectionId, boolean>>
): string {
  const config = readConfig()
  const sections = extractSections(config, { ...selected, tasks: false, leads: false })
  const base = hashSections(sections)
  const tasksPart = selected.tasks ? tasksChangeFingerprint() : ''
  const leadsPart = selected.leads ? leadsChangeFingerprint() : ''
  return `${base}|tasks:${tasksPart}|leads:${leadsPart}`
}

function writeBackupZip(filePath: string, kind: 'auto' | 'manual', sections: BackupSectionsPayload): void {
  const zip = new AdmZip()
  const tasks = sections.tasks
  const manifestSections: BackupSectionsPayload = { ...sections }
  if (tasks) {
    manifestSections.tasks = {
      records: tasks.records,
      assets: tasks.assets.map((a) => ({
        taskId: a.taskId,
        relativePath: a.relativePath
      }))
    }
    for (const asset of tasks.assets) {
      if (!asset.absPath || !fs.existsSync(asset.absPath)) continue
      const entry = `assets/${asset.taskId}/${asset.relativePath}`.replace(/\\/g, '/')
      zip.addFile(entry, fs.readFileSync(asset.absPath))
    }
  }

  const manifest: BackupFile = {
    format: 'delta-rewrite-backup',
    version: 2,
    createdAt: new Date().toISOString(),
    kind,
    sections: manifestSections
  }
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'))
  zip.writeZip(filePath)
}

function readBackupFromFile(filePath: string): BackupFile {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.zip')) {
    const zip = new AdmZip(filePath)
    const entry = zip.getEntry('manifest.json')
    if (!entry) throw new Error('压缩包内缺少 manifest.json')
    const raw = JSON.parse(entry.getData().toString('utf8')) as unknown
    if (!isBackupFile(raw)) {
      throw new Error('不是有效的备份压缩包')
    }
    if (raw.sections.tasks?.assets?.length) {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'delta-rewrite-backup-'))
      raw.sections.tasks.assets = raw.sections.tasks.assets.map((a) => {
        const zipPath = `assets/${a.taskId}/${a.relativePath}`.replace(/\\/g, '/')
        const zEntry = zip.getEntry(zipPath)
        if (!zEntry) return a
        const dest = path.join(tmpRoot, a.taskId, a.relativePath)
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, zEntry.getData())
        return { ...a, absPath: dest }
      })
      ;(raw as BackupFile & { _tmpRoot?: string })._tmpRoot = tmpRoot
    }
    return raw
  }

  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown
  if (!isBackupFile(raw)) {
    throw new Error('不是有效的备份文件（需要 delta-rewrite-backup）')
  }
  return raw
}

export function createBackupObject(
  kind: 'auto' | 'manual',
  selected: Partial<Record<BackupSectionId, boolean>>
): BackupFile {
  return {
    format: 'delta-rewrite-backup',
    version: 2,
    createdAt: new Date().toISOString(),
    kind,
    sections: buildSections(selected)
  }
}

/** 自动备份：无变化则跳过；按天数与目录大小上限清理 */
export function runAutoBackupIfNeeded(): {
  skipped: boolean
  reason?: string
  path?: string
} {
  const config = readConfig()
  const settings = mergeBackupSettings(config.backupSettings)
  if (!settings.autoBackupEnabled) {
    return { skipped: true, reason: 'auto_disabled' }
  }

  const selected = settings.sections
  const hasAny = Object.values(selected).some(Boolean)
  if (!hasAny) {
    return { skipped: true, reason: 'no_sections' }
  }

  const contentHash = contentFingerprint(selected)
  if (settings.lastContentHash && settings.lastContentHash === contentHash) {
    pruneOldAutoBackups(settings.maxAutoBackupMb)
    return { skipped: true, reason: 'unchanged' }
  }

  const sections = buildSections(selected)
  if (Object.keys(sections).length === 0) {
    return { skipped: true, reason: 'no_sections' }
  }

  const filePath = path.join(backupsDir(), `auto-${stamp()}.zip`)
  writeBackupZip(filePath, 'auto', sections)
  const createdAt = new Date().toISOString()

  updateConfig(
    {
      backupSettings: {
        ...settings,
        lastContentHash: contentHash,
        lastBackupAt: createdAt
      }
    },
    { silent: true }
  )

  pruneOldAutoBackups(settings.maxAutoBackupMb)
  return { skipped: false, path: filePath }
}

export async function exportBackupDialog(
  selected: Partial<Record<BackupSectionId, boolean>>
): Promise<string | null> {
  const sections = buildSections(selected)
  if (Object.keys(sections).length === 0) {
    throw new Error('请至少选择一项要备份的内容')
  }
  const result = await dialog.showSaveDialog({
    title: '导出备份',
    defaultPath: `delta-rewrite-backup-${stamp()}.zip`,
    filters: [{ name: 'Backup ZIP', extensions: ['zip'] }]
  })
  if (result.canceled || !result.filePath) return null
  writeBackupZip(result.filePath, 'manual', sections)
  return result.filePath
}

export async function importBackupDialog(): Promise<{
  path: string
  backup: BackupFile
  availableSections: BackupSectionId[]
} | null> {
  const result = await dialog.showOpenDialog({
    title: '导入备份',
    properties: ['openFile'],
    filters: [
      { name: 'Backup', extensions: ['zip', 'json'] },
      { name: 'Backup ZIP', extensions: ['zip'] },
      { name: 'Backup JSON', extensions: ['json'] }
    ]
  })
  if (result.canceled || !result.filePaths[0]) return null
  const filePath = result.filePaths[0]
  const backup = readBackupFromFile(filePath)
  const availableSections = (Object.keys(backup.sections) as BackupSectionId[]).filter(
    (k) => backup.sections[k as keyof BackupSectionsPayload] != null
  )
  return { path: filePath, backup, availableSections }
}

export function restoreBackup(options: {
  sections: BackupSectionsPayload
  selected: Partial<Record<BackupSectionId, boolean>>
  mode: RestoreMode
}): AppConfig {
  const current = readConfig()
  const patch = applyBackupSections({
    current,
    sections: options.sections,
    selected: options.selected,
    mode: options.mode
  })
  const restoreTasks = Boolean(options.selected.tasks && options.sections.tasks)
  const restoreLeads = Boolean(options.selected.leads && options.sections.leads)
  if (Object.keys(patch).length === 0 && !restoreTasks && !restoreLeads) {
    throw new Error('未选择任何可恢复的内容')
  }
  if (restoreTasks && options.sections.tasks) {
    restoreTasksBackup(options.sections.tasks, options.mode)
  }
  if (restoreLeads && options.sections.leads) {
    restoreLeadsBackup(options.sections.leads, options.mode)
  }
  if (Object.keys(patch).length > 0) {
    return updateConfig(patch)
  }
  return readConfig()
}

export function openBackupsFolder(): string {
  const dir = backupsDir()
  void shell.openPath(dir)
  return dir
}

export function listAutoBackups(): Array<{ name: string; path: string; mtime: string }> {
  return listAutoBackupFiles()
    .slice()
    .reverse()
    .map((f) => ({
      name: f.name,
      path: f.path,
      mtime: new Date(f.mtimeMs).toISOString()
    }))
}

export async function saveImageAs(payload: {
  localPath?: string
  dataUrl?: string
  defaultName?: string
}): Promise<string | null> {
  let buf: Buffer | null = null
  let ext = '.png'
  if (payload.localPath && fs.existsSync(payload.localPath)) {
    buf = fs.readFileSync(payload.localPath)
    ext = path.extname(payload.localPath) || '.png'
  } else if (payload.dataUrl?.startsWith('data:')) {
    const match = /^data:image\/(\w+);base64,(.+)$/i.exec(payload.dataUrl)
    if (match) {
      ext = `.${match[1] === 'jpeg' ? 'jpg' : match[1]}`
      buf = Buffer.from(match[2], 'base64')
    }
  }
  if (!buf) throw new Error('无法读取图片数据')

  const result = await dialog.showSaveDialog({
    title: '另存图片',
    defaultPath: payload.defaultName || `image${ext}`,
    filters: [{ name: 'Images', extensions: [ext.replace('.', ''), 'png', 'jpg', 'webp'] }]
  })
  if (result.canceled || !result.filePath) return null
  fs.writeFileSync(result.filePath, buf)
  return result.filePath
}

function scheduleNext(): void {
  if (timer) clearInterval(timer)
  const settings = mergeBackupSettings(readConfig().backupSettings)
  const minutes = Math.max(5, Number(settings.intervalMinutes) || 60)
  timer = setInterval(() => {
    try {
      runAutoBackupIfNeeded()
    } catch (err) {
      console.error('auto backup failed', err)
    }
  }, minutes * 60 * 1000)
}

export function startBackupScheduler(): void {
  if (started) return
  started = true
  setTimeout(() => {
    try {
      runAutoBackupIfNeeded()
    } catch (err) {
      console.error('auto backup failed', err)
    }
  }, 8000)
  scheduleNext()
  onConfigChanged(() => {
    scheduleNext()
  })
}
