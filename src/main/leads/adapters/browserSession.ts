import { BrowserWindow } from 'electron'
import type { Platform } from '../../../shared/types'
import { checkLoginStatus, getPartition } from '../../loginWindow'

const PAGE_WAIT_MS = 2500
const capturedResponses = new WeakMap<Electron.WebContents, unknown[]>()
const pendingCaptures = new WeakMap<Electron.WebContents, Promise<void>[]>()

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function canCaptureResponse(url: string, mimeType: string): boolean {
  return /json/i.test(mimeType) || /(comment|search|aweme|note)/i.test(url)
}

/** 已含中文说明的业务错误原样抛出，避免泄漏 Electron/CDP 英文堆栈。 */
export function ensureChineseError(error: unknown, fallback: string): Error {
  if (error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)) {
    return error
  }
  return new Error(fallback)
}

function beginJsonCapture(webContents: Electron.WebContents): () => void {
  const responses: unknown[] = []
  const pending: Promise<void>[] = []
  const matchedRequestIds = new Set<string>()
  capturedResponses.set(webContents, responses)
  pendingCaptures.set(webContents, pending)

  try {
    webContents.debugger.attach('1.3')
    webContents.debugger.sendCommand('Network.enable')
    webContents.debugger.on('message', (_event, method, params) => {
      if (method === 'Network.responseReceived') {
        const response = params.response as { url?: string; mimeType?: string } | undefined
        const requestId = typeof params.requestId === 'string' ? params.requestId : undefined
        if (!requestId || !response || !canCaptureResponse(response.url ?? '', response.mimeType ?? '')) {
          return
        }
        matchedRequestIds.add(requestId)
        return
      }

      if (method !== 'Network.loadingFinished') return
      const requestId = typeof params.requestId === 'string' ? params.requestId : undefined
      if (!requestId || !matchedRequestIds.has(requestId)) return
      matchedRequestIds.delete(requestId)

      const task = webContents.debugger
        .sendCommand('Network.getResponseBody', { requestId })
        .then((body: { body?: string; base64Encoded?: boolean }) => {
          if (!body.body || body.base64Encoded) return
          try {
            responses.push(JSON.parse(body.body))
          } catch {
            // 非 JSON 响应由页面状态和 DOM 兜底，不中断采集。
          }
        })
        .catch(() => {
          // 个别请求体不可读不影响其他响应。
        })
      pending.push(task)
    })
  } catch {
    // 调试协议不可用时保留页面状态和 DOM 兜底。
  }

  return () => {
    if (webContents.debugger.isAttached()) webContents.debugger.detach()
  }
}

export async function withSessionWindow<T>(
  platform: Platform,
  run: (wc: Electron.WebContents) => Promise<T>,
  failureMessage = '采集过程出现异常，请确认已登录或稍后重试。'
): Promise<T> {
  if (!(await checkLoginStatus(platform))) {
    throw new Error(`暂未登录${platform === 'douyin' ? '抖音' : '小红书'}，请先完成登录后再采集。`)
  }

  const window = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: {
      partition: getPartition(platform),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  const stopCapture = beginJsonCapture(window.webContents)

  try {
    return await run(window.webContents)
  } catch (error) {
    throw ensureChineseError(error, failureMessage)
  } finally {
    stopCapture()
    capturedResponses.delete(window.webContents)
    pendingCaptures.delete(window.webContents)
    if (!window.isDestroyed()) window.destroy()
  }
}

export async function loadPage(webContents: Electron.WebContents, url: string): Promise<string> {
  try {
    await webContents.loadURL(url)
    await wait(PAGE_WAIT_MS)
    await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
    return webContents.getURL()
  } catch (error) {
    throw ensureChineseError(error, '页面打开失败，请确认网络正常、已登录且链接可访问。')
  }
}

export async function triggerCommentLoading(webContents: Electron.WebContents): Promise<void> {
  try {
    await webContents.executeJavaScript(`
      (() => {
        const target = document.querySelector('[class*="comment"], #comments, [data-e2e*="comment"]');
        target?.scrollIntoView({ block: 'center' });
        window.scrollTo(0, document.body.scrollHeight * 0.75);
      })()
    `)
    await wait(1800)
    await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
  } catch (error) {
    throw ensureChineseError(error, '暂时无法读取评论，请确认已登录或稍后重试。')
  }
}

export function getCapturedJson(webContents: Electron.WebContents): unknown[] {
  return capturedResponses.get(webContents) ?? []
}

export async function readInitialState(webContents: Electron.WebContents): Promise<unknown> {
  try {
    return await webContents.executeJavaScript(`
      (() => {
        const state = window.__INITIAL_STATE__ || window.__INITIAL_SSR_STATE__ || window.__NEXT_DATA__ || null;
        if (state) return state;
        return {
          title: document.querySelector('meta[property="og:title"]')?.content || document.title || '',
          description: document.querySelector('meta[property="og:description"], meta[name="description"]')?.content || '',
          links: Array.from(document.querySelectorAll('a[href]')).slice(0, 300).map((a) => ({
            href: a.href,
            text: (a.textContent || '').trim()
          }))
        };
      })()
    `)
  } catch (error) {
    throw ensureChineseError(error, '暂时无法读取页面内容，请确认已登录或稍后重试。')
  }
}

export async function readContentLinks(
  webContents: Electron.WebContents,
  pathSegment: string
): Promise<{ url: string; title?: string; summary?: string }[]> {
  try {
    return await webContents.executeJavaScript(`
      (() => Array.from(document.querySelectorAll('a[href]'))
        .map((link) => ({
          url: link.href,
          title: (link.querySelector('img')?.alt || link.textContent || '').trim(),
          summary: (link.parentElement?.textContent || '').trim()
        }))
        .filter((link) => link.url.includes(${JSON.stringify(pathSegment)}))
        .slice(0, 200))()
    `)
  } catch (error) {
    throw ensureChineseError(error, '暂时无法搜索笔记，请确认已登录或稍后重试。')
  }
}
