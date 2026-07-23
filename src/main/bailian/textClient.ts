import { getApiKey } from '../keyStore'
import { ChatMessage, Platform, TextMode } from '../../shared/types'
import { mapBailianError } from './errors'

const BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1'

function systemPrompt(platform: Platform | undefined, mode: TextMode): string {
  const platformHint =
    platform === 'douyin'
      ? '目标平台是抖音图文：短句、开头钩子、节奏快，适度口语。'
      : platform === 'xiaohongshu'
        ? '目标平台是小红书：种草感、分段清晰、可适度 emoji，保留关键卖点。'
        : '按中文社交媒体图文习惯写作。'

  if (mode === 'polish') {
    return `你是中文内容编辑。请在保留原信息点与事实的前提下润色表达，避免空话。${platformHint}只输出成稿正文，不要解释。`
  }
  return `你是中文社媒文案仿写助手。请基于原文信息重新组织表达，避免逐句照抄独特金句，形成可发布的新文案。${platformHint}只输出成稿正文，不要解释。`
}

export interface TextUsage {
  promptTokens: number
  completionTokens: number
}

export async function rewriteText(options: {
  model: string
  platform?: Platform
  mode: TextMode
  sourceContent: string
  onChunk?: (text: string) => void
}): Promise<{ text: string; usage: TextUsage }> {
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(options.platform, options.mode) },
    {
      role: 'user',
      content: `请处理以下原文：\n\n${options.sourceContent}`
    }
  ]
  return chatCompletion({ model: options.model, messages, onChunk: options.onChunk })
}

export async function chatCompletion(options: {
  model: string
  messages: ChatMessage[]
  onChunk?: (text: string) => void
}): Promise<{ text: string; usage: TextUsage }> {
  const apiKey = await getApiKey()
  if (!apiKey) throw new Error('请先在设置中填写百炼 API Key')

  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: true,
      stream_options: { include_usage: true }
    })
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(mapBailianError(res.status, errText, '文本'))
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('无法读取模型流式响应')

  const decoder = new TextDecoder()
  let full = ''
  let usage: TextUsage = { promptTokens: 0, completionTokens: 0 }
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trim()
      if (data === '[DONE]') continue
      try {
        const json = JSON.parse(data)
        const delta = json.choices?.[0]?.delta?.content
        if (delta) {
          full += delta
          options.onChunk?.(delta)
        }
        if (json.usage) {
          usage = {
            promptTokens: json.usage.prompt_tokens ?? usage.promptTokens,
            completionTokens: json.usage.completion_tokens ?? usage.completionTokens
          }
        }
      } catch {
        // ignore partial json
      }
    }
  }

  return { text: full.trim(), usage }
}
