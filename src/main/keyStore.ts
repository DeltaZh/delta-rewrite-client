import keytar from 'keytar'

const SERVICE = 'bailian-rewrite-client'
const ACCOUNT = 'dashscope-api-key'

export async function hasApiKey(): Promise<boolean> {
  const value = await keytar.getPassword(SERVICE, ACCOUNT)
  return Boolean(value && value.trim())
}

export async function getApiKey(): Promise<string | null> {
  return keytar.getPassword(SERVICE, ACCOUNT)
}

export async function setApiKey(key: string): Promise<void> {
  const trimmed = key.trim()
  if (!trimmed) {
    throw new Error('API Key 不能为空')
  }
  await keytar.setPassword(SERVICE, ACCOUNT, trimmed)
}

export async function clearApiKey(): Promise<void> {
  await keytar.deletePassword(SERVICE, ACCOUNT)
}
