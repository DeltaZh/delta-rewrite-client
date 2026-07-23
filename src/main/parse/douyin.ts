import { BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import { ParsedPost } from '../../shared/types'
import { getPartition } from '../loginWindow'

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

async function resolveUrl(url: string): Promise<string> {
  try {
    const res = await fetch(url, { redirect: 'follow', method: 'GET' })
    return res.url || url
  } catch {
    return url
  }
}

export async function parseDouyin(sourceUrl: string): Promise<ParsedPost> {
  const finalUrl = await resolveUrl(sourceUrl)
  const partition = getPartition('douyin')

  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  try {
    await win.loadURL(finalUrl)
    await sleep(3500)

    const extracted = await win.webContents.executeJavaScript(`
      (() => {
        const pickText = () => {
          const meta = document.querySelector('meta[property="og:description"], meta[name="description"]');
          if (meta?.content) return meta.content.trim();
          const desc = document.querySelector('[data-e2e="video-desc"], .video-info-detail, .title');
          if (desc?.textContent) return desc.textContent.trim();
          return document.title || '';
        };
        const images = [];
        const ogImage = document.querySelector('meta[property="og:image"]');
        if (ogImage?.content) images.push(ogImage.content);
        document.querySelectorAll('img').forEach((img) => {
          const src = img.currentSrc || img.src;
          if (!src) return;
          if (/avatar|logo|emoji|sprite/i.test(src)) return;
          if (src.startsWith('data:')) return;
          if (images.length < 12) images.push(src);
        });
        const titleMeta = document.querySelector('meta[property="og:title"]');
        return {
          title: titleMeta?.content || document.title || '',
          content: pickText(),
          images: Array.from(new Set(images))
        };
      })()
    `)

    const content = String(extracted?.content || '').trim()
    const images = (extracted?.images || []).map((url: string) => ({
      id: randomUUID(),
      url
    }))

    if (!content && images.length === 0) {
      throw new Error('未能从抖音页面解析到文案或图片，请确认已登录且链接可打开，或改为手动填写。')
    }

    return {
      platform: 'douyin',
      sourceUrl: finalUrl,
      title: extracted?.title,
      content: content || extracted?.title || '',
      images
    }
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}
