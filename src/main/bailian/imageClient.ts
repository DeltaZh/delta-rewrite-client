import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { getApiKey } from '../keyStore'
import { ImageMode, ParsedImage } from '../../shared/types'
import { withDataUrl } from '../parse/toDataUrl'
import { mapBailianError } from './errors'

const ENDPOINT =
  'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation'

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

export async function generateImages(options: {
  model: string
  mode: ImageMode
  count: number
  prompt: string
  referenceImages: ParsedImage[]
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
    const useRef =
      options.mode === 'i2i'
        ? refs[i % Math.max(refs.length, 1)]
        : options.mode === 'mixed'
          ? i < refs.length
            ? refs[i]
            : undefined
          : undefined

    options.onProgress?.({
      done: i,
      total,
      current: i + 1,
      status: 'start'
    })

    const image = await generateOne({
      model: options.model,
      prompt: options.prompt,
      reference: useRef,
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
  prompt: string
  reference?: ParsedImage
  outputDir: string
}): Promise<ParsedImage> {
  const apiKey = await getApiKey()
  if (!apiKey) throw new Error('请先在设置中填写百炼 API Key')

  const content: Array<Record<string, string>> = []
  if (options.reference?.localPath) {
    content.push({ image: fileToDataUrl(options.reference.localPath) })
    content.push({
      text: `${options.prompt}\n\n请基于参考图进行图生图改写，保持主体可读，风格适合社媒发布。`
    })
  } else if (options.reference?.url) {
    content.push({ image: options.reference.url })
    content.push({
      text: `${options.prompt}\n\n请基于参考图进行图生图改写，保持主体可读，风格适合社媒发布。`
    })
  } else {
    content.push({
      text: `${options.prompt}\n\n请生成一张适合小红书/抖音图文的配图，构图清晰，不要多余水印文字。`
    })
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
        watermark: false,
        prompt_extend: true,
        size: '1328*1328'
      }
    })
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(mapBailianError(res.status, errText, '生图'))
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