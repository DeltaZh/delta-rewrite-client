import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { getApiKey } from '../keyStore'
import { ImageMode, ParsedImage, PromptPack, TempPromptRules } from '../../shared/types'
import { withDataUrl } from '../parse/toDataUrl'
import type { ContentBrief } from '../../shared/contentBrief'
import { assembleImagePrompts } from '../../shared/promptAssemble'
import { mapProviderError } from './errors'

const ENDPOINT =
  'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation'

/** 每张图换一种「明显不同但仍写实」的拍摄变化；保持场景类型，不假定宠物主体 */
const VARIATIONS = [
  '换成略俯视的新机位，主体在画面中的位置与原图明显不同，背景层次重新交代',
  '换成平视中近景，突出主体材质与细节纹理，景深更浅，背景适度虚化',
  '换成侧面三分法构图，主体偏画面一侧，光线改为自然侧光或现场环境光',
  '换成稍远的中景，完整交代主体与周边空间关系，地面/台面/产线结构清晰',
  '换成略仰或略俯的对角线构图，仍保持真实照片质感，主体边缘锐利',
  '换成低角度或高角度之一，主体更有存在感，背景干净无杂乱杂物'
]

function fileToDataUrl(filePath: string): string {
  const buf = fs.readFileSync(filePath)
  const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'jpg'
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return `data:${mime};base64,${buf.toString('base64')}`
}

async function saveImageFromResponse(dataUrlOrUrl: string, dir: string): Promise<ParsedImage> {
  fs.mkdirSync(dir, { recursive: true })
  const id = randomUUID()
  const file = path.join(dir, `${id}.png`)

  if (dataUrlOrUrl.startsWith('data:')) {
    const base64 = dataUrlOrUrl.split(',')[1]
    fs.writeFileSync(file, Buffer.from(base64, 'base64'))
  } else {
    const res = await fetch(dataUrlOrUrl)
    const buf = Buffer.from(await res.arrayBuffer())
    fs.writeFileSync(file, buf)
  }

  return withDataUrl({ id, localPath: file })
}

function extractThemeHint(copy: string): string {
  const compact = copy.replace(/\s+/g, ' ').trim()
  if (!compact) return '适合社交媒体的写实配图'
  // 多取一点卖点信息，但仍避免把长文塞进生图提示
  return compact.slice(0, 120)
}

function pickReference(
  mode: ImageMode,
  refs: ParsedImage[],
  index: number
): ParsedImage | undefined {
  if (refs.length === 0) return undefined
  if (mode === 'i2i' || mode === 'mixed') {
    return refs[index % refs.length]
  }
  return undefined
}

export async function generateImages(options: {
  model: string
  mode: ImageMode
  count: number
  prompt: string
  referenceImages: ParsedImage[]
  promptPack: PromptPack
  tempRules?: TempPromptRules
  brief?: ContentBrief
  outputDir: string
  onProgress?: (info: {
    done: number
    total: number
    current: number
    status: 'start' | 'done'
    image?: ParsedImage
  }) => void
}): Promise<ParsedImage[]> {
  const total = Math.min(6, Math.max(1, options.count))
  const refs = options.referenceImages.filter((i) => i.localPath || i.url)
  const results: ParsedImage[] = []

  for (let i = 0; i < total; i++) {
    const useRef = pickReference(options.mode, refs, i)

    options.onProgress?.({
      done: i,
      total,
      current: i + 1,
      status: 'start'
    })

    const image = await generateOne({
      model: options.model,
      mode: options.mode,
      copyPrompt: options.prompt,
      variationIndex: i,
      reference: useRef,
      promptPack: options.promptPack,
      tempRules: options.tempRules,
      brief: options.brief,
      outputDir: options.outputDir
    })
    results.push(image)
    options.onProgress?.({
      done: i + 1,
      total,
      current: i + 1,
      status: 'done',
      image
    })
  }

  return results
}

async function generateOne(options: {
  model: string
  mode: ImageMode
  copyPrompt: string
  variationIndex: number
  reference?: ParsedImage
  promptPack: PromptPack
  tempRules?: TempPromptRules
  brief?: ContentBrief
  outputDir: string
}): Promise<ParsedImage> {
  const apiKey = await getApiKey()
  if (!apiKey) throw new Error('请先在设置中填写百炼 API Key')

  const hasRef = Boolean(options.reference?.localPath || options.reference?.url)
  const { positive, negative } = assembleImagePrompts({
    pack: options.promptPack,
    mode: options.mode,
    hasReference: hasRef,
    copyHint: extractThemeHint(options.copyPrompt),
    variation: VARIATIONS[options.variationIndex % VARIATIONS.length],
    temp: options.tempRules,
    brief: options.brief
  })

  const content: Array<Record<string, string>> = []
  if (options.reference?.localPath) {
    content.push({ image: fileToDataUrl(options.reference.localPath) })
    content.push({ text: positive })
  } else if (options.reference?.url) {
    content.push({ image: options.reference.url })
    content.push({ text: positive })
  } else {
    content.push({ text: positive })
  }

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: options.model,
      input: {
        messages: [{ role: 'user', content }]
      },
      parameters: {
        n: 1,
        watermark: false,
        prompt_extend: !hasRef,
        negative_prompt: negative,
        size: '1328*1328'
      }
    })
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(mapProviderError(res.status, errText, '生图'))
  }

  const json = (await res.json()) as {
    output?: {
      choices?: Array<{ message?: { content?: Array<{ image?: string }> } }>
    }
  }

  const imageUrl = json.output?.choices?.[0]?.message?.content?.find((c) => c.image)?.image
  if (!imageUrl) {
    throw new Error('生图成功但未返回图片数据')
  }

  return saveImageFromResponse(imageUrl, options.outputDir)
}
