import fs from 'fs'
import path from 'path'
import { net, session } from 'electron'
import { ParsedImage } from '../../shared/types'
import { randomUUID } from 'crypto'
import { withDataUrl } from './toDataUrl'

async function fetchBuffer(url: string, partition?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const request = net.request({
      url,
      session: partition ? session.fromPartition(partition) : undefined
    })
    const chunks: Buffer[] = []
    request.on('response', (response) => {
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
      response.on('end', () => resolve(Buffer.concat(chunks)))
      response.on('error', reject)
    })
    request.on('error', reject)
    request.end()
  })
}

function extFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname
    const ext = path.extname(pathname).split('?')[0]
    if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext.toLowerCase())) return ext
  } catch {
    // ignore
  }
  return '.jpg'
}

export async function downloadImages(
  images: ParsedImage[],
  dir: string,
  partition?: string
): Promise<ParsedImage[]> {
  fs.mkdirSync(dir, { recursive: true })
  const result: ParsedImage[] = []
  for (const image of images) {
    if (!image.url) {
      result.push(image)
      continue
    }
    try {
      const buf = await fetchBuffer(image.url, partition)
      const id = image.id || randomUUID()
      const file = path.join(dir, `${id}${extFromUrl(image.url)}`)
      fs.writeFileSync(file, buf)
      result.push(withDataUrl({ ...image, id, localPath: file }))
    } catch {
      result.push(image)
    }
  }
  return result
}
