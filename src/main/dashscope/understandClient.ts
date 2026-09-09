import fs from 'fs'
import path from 'path'
import { getApiKey } from '../keyStore'
import type { ParsedImage } from '../../shared/types'
import {
  createDegradedBrief,
  parseContentBrief,
  type ContentBrief
} from '../../shared/contentBrief'
import { mapProviderError } from './errors'

const BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1'

/** 理解调用最多带入的参考图张数 */
export const MAX_UNDERSTAND_IMAGES = 3

function fileToDataUrl(filePath: string): string {
  const buf = fs.readFileSync(filePath)
  const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'jpg'
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return `data:${mime};base64,${buf.toString('base64')}`
}

function pickImages(images: ParsedImage[]): ParsedImage[] {
  return images
    .filter((i) => i.localPath || i.url || i.dataUrl)
    .slice(0, MAX_UNDERSTAND_IMAGES)
}

const UNDERSTAND_INSTRUCTION = `你是图文理解助手。请阅读用户提供的原文，以及可能附带的参考图，判断文案在讲什么、画面实际是什么、二者关系，并给出后续「文案仿写」与「生图」应遵守的策略。

必须只输出一个 JSON 对象（可包在 \`\`\`json 代码块中），字段如下：
{
  "copyTheme": "文案主题/卖点/行业，短句",
  "imageSubjects": ["各参考图实际主体与场景简述，无图则空数组"],
  "relation": "aligned | copy_industry_image_scene | style_only | conflict",
  "relationNote": "关系说明短句",
  "textStrategy": "给文案仿写/润色的策略一句",
  "imageStrategy": "给生图的策略一句（主体跟谁、文案如何参与）",
  "avoid": ["本任务应避免写进或画进的内容，可空数组"]
}

规则：
- relation 必须从给定枚举中选一个。
- 若文案谈某行业（如宠物保健）但参考图是工厂/产线/产品/人员，应选 copy_industry_image_scene，imageStrategy 强调画面跟参考图，文案只作行业背景。
- 若参考图本身就是文案主体（如宠物写真、产品特写与文案一致），选 aligned，策略允许画面出现该主体。
- 不要使用全局行业黑名单；策略必须针对「这一组」图文。
- 不要输出 JSON 以外的解释。`

type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export async function understandContent(options: {
  model: string
  sourceContent: string
  referenceImages: ParsedImage[]
}): Promise<ContentBrief> {
  const refs = pickImages(options.referenceImages)
  const hasReference = refs.length > 0
  const fallback = (): ContentBrief =>
    createDegradedBrief({
      sourceContent: options.sourceContent,
      hasReference
    })

  try {
    const apiKey = await getApiKey()
    if (!apiKey) return fallback()

    const parts: ChatContentPart[] = []
    for (const img of refs) {
      let url = ''
      if (img.localPath && fs.existsSync(img.localPath)) {
        url = fileToDataUrl(img.localPath)
      } else if (img.dataUrl) {
        url = img.dataUrl
      } else if (img.url) {
        url = img.url
      }
      if (url) {
        parts.push({ type: 'image_url', image_url: { url } })
      }
    }
    parts.push({
      type: 'text',
      text: `原文如下：\n\n${options.sourceContent.trim() || '（无正文）'}`
    })

    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: options.model,
        messages: [
          { role: 'system', content: UNDERSTAND_INSTRUCTION },
          { role: 'user', content: parts }
        ],
        stream: false
      })
    })

    if (!res.ok) {
      const errText = await res.text()
      console.warn('[understand]', mapProviderError(res.status, errText, '图文理解'))
      return fallback()
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | ChatContentPart[] } }>
    }
    const content = json.choices?.[0]?.message?.content
    const text =
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content
              .map((p) => ('text' in p ? p.text : ''))
              .filter(Boolean)
              .join('\n')
          : ''

    const parsed = parseContentBrief(text)
    if (!parsed) {
      console.warn('[understand] 无法解析模型输出', text.slice(0, 200))
      return fallback()
    }
    return parsed
  } catch (err) {
    console.warn('[understand] 失败', err)
    return fallback()
  }
}
