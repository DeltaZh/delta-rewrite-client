import { getApiKey } from '../keyStore'
import { ChatMessage, Platform, PromptPack, TempPromptRules, TextMode } from '../../shared/types'
import type { ContentBrief } from '../../shared/contentBrief'
import { assembleTextSystemPrompt } from '../../shared/promptAssemble'
import { mapProviderError } from './errors'

const BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1'

export interface TextUsage {
  promptTokens: number
  completionTokens: number
}

export async function rewriteText(options: {
  model: string
  platform?: Platform
  mode: TextMode
  sourceContent: string
  promptPack: PromptPack
  tempRules?: TempPromptRules
  brief?: ContentBrief
  onChunk?: (text: string) => void
}): Promise<{ text: string; usage: TextUsage }> {
  const system = assembleTextSystemPrompt({
    pack: options.promptPack,
    mode: options.mode,
    platform: options.platform,
    tempText: options.tempRules?.text,
    brief: options.brief
  })
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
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
    throw new Error(mapProviderError(res.status, errText, '文本'))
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
