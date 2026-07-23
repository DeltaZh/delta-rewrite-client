import { dialog } from 'electron'
import fs from 'fs'
import path from 'path'
import { TaskRecord } from '../shared/types'

export async function exportTask(task: TaskRecord): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: '选择导出目录',
    properties: ['openDirectory', 'createDirectory']
  })
  if (result.canceled || !result.filePaths[0]) return null

  const base = path.join(result.filePaths[0], `仿写-${task.id.slice(0, 8)}`)
  fs.mkdirSync(base, { recursive: true })
  fs.writeFileSync(path.join(base, 'content.txt'), task.resultText || task.sourceContent || '', 'utf8')

  const meta = {
    platform: task.platform,
    sourceUrl: task.sourceUrl,
    title: task.title,
    exportedAt: new Date().toISOString()
  }
  fs.writeFileSync(path.join(base, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8')

  task.resultImages.forEach((img, index) => {
    if (!img.localPath || !fs.existsSync(img.localPath)) return
    const ext = path.extname(img.localPath) || '.png'
    fs.copyFileSync(img.localPath, path.join(base, `image-${String(index + 1).padStart(2, '0')}${ext}`))
  })

  return base
}
