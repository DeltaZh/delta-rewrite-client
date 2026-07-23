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

export async function parseXiaohongshu(sourceUrl: string): Promise<ParsedPost> {
  const finalUrl = await resolveUrl(sourceUrl)
  const partition = getPartition('xiaohongshu')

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
        const state = window.__INITIAL_STATE__ || window.__INITIAL_SSR_STATE__ || null;
        let title = '';
        let content = '';
        let images = [];
        let author = '';

        const dig = (obj, depth = 0) => {
          if (!obj || depth > 6) return;
          if (Array.isArray(obj)) {
            obj.forEach((v) => dig(v, depth + 1));
            return;
          }
          if (typeof obj !== 'object') return;
          if (!title && typeof obj.title === 'string' && obj.title.length > 1) title = obj.title;
          if (!content && typeof obj.desc === 'string' && obj.desc.length > 1) content = obj.desc;
          if (!content && typeof obj.description === 'string') content = obj.description;
          if (!author && obj.user && typeof obj.user.nickname === 'string') author = obj.user.nickname;
          if (Array.isArray(obj.imageList)) {
            obj.imageList.forEach((img) => {
              const u = img?.urlDefault || img?.url || img?.infoList?.[0]?.url;
              if (u) images.push(u);
            });
          }
          Object.values(obj).forEach((v) => dig(v, depth + 1));
        };
        if (state) dig(state);

        if (!content) {
          const meta = document.querySelector('meta[name="description"], meta[property="og:description"]');
          content = meta?.content || '';
        }
        if (!title) {
          const t = document.querySelector('meta[property="og:title"]');
          title = t?.content || document.title || '';
        }
        if (images.length === 0) {
          document.querySelectorAll('img').forEach((img) => {
            const src = img.currentSrc || img.src;
            if (!src || src.startsWith('data:')) return;
            if (/avatar|logo|emoji/i.test(src)) return;
            if (images.length < 12) images.push(src);
          });
        }

        return {
          title,
          content: (content || '').trim(),
          images: Array.from(new Set(images)),
          author
        };
      })()
    `)

    const content = String(extracted?.content || '').trim()
    const images = (extracted?.images || []).map((url: string) => ({
      id: randomUUID(),
      url
    }))

    if (!content && images.length === 0) {
      throw new Error('未能从小红书页面解析到文案或图片，请确认已登录且链接可打开，或改为手动填写。')
    }

    return {
      platform: 'xiaohongshu',
      sourceUrl: finalUrl,
      title: extracted?.title,
      content: content || extracted?.title || '',
      images,
      author: extracted?.author
    }
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}
