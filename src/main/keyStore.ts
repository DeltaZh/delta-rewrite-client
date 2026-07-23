import { app, safeStorage } from 'electron'
import fs from 'fs'
import path from 'path'

function keyPath(): string {
  return path.join(app.getPath('userData'), 'dashscope-api-key.bin')
}

function legacyPlainPath(): string {
  return path.join(app.getPath('userData'), 'dashscope-api-key.txt')
}

export async function hasApiKey(): Promise<boolean> {
  const value = await getApiKey()
  return Boolean(value && value.trim())
}

export async function getApiKey(): Promise<string | null> {
  try {
    if (fs.existsSync(keyPath())) {
      const encrypted = fs.readFileSync(keyPath())
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(encrypted)
      }
    }
    // 兼容极端环境：明文回退文件（仅当系统加密不可用时写入）
    if (fs.existsSync(legacyPlainPath())) {
      return fs.readFileSync(legacyPlainPath(), 'utf8').trim() || null
    }
  } catch {
    return null
  }
  return null
}

export async function setApiKey(key: string): Promise<void> {
  const trimmed = key.trim()
  if (!trimmed) {
    throw new Error('API Key 不能为空')
  }
  const dir = path.dirname(keyPath())
  fs.mkdirSync(dir, { recursive: true })

  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(trimmed)
    fs.writeFileSync(keyPath(), encrypted)
    if (fs.existsSync(legacyPlainPath())) fs.unlinkSync(legacyPlainPath())
    return
  }

  // 无系统加密能力时降级（尽量少见）
  fs.writeFileSync(legacyPlainPath(), trimmed, 'utf8')
}

export async function clearApiKey(): Promise<void> {
  for (const p of [keyPath(), legacyPlainPath()]) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p)
    } catch {
      // ignore
    }
  }
}
