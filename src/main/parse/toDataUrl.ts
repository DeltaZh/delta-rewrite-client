import fs from 'fs'
import path from 'path'
import { ParsedImage } from '../../shared/types'

export function withDataUrl(image: ParsedImage): ParsedImage {
  if (image.dataUrl) return image
  if (!image.localPath || !fs.existsSync(image.localPath)) return image
  const buf = fs.readFileSync(image.localPath)
  const ext = path.extname(image.localPath).toLowerCase().replace('.', '') || 'jpg'
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return { ...image, dataUrl: `data:${mime};base64,${buf.toString('base64')}` }
}

export function withDataUrls(images: ParsedImage[]): ParsedImage[] {
  return images.map(withDataUrl)
}
