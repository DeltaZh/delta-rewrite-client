import { BrowserWindow } from 'electron'
import type { Platform } from '../../../shared/types'
import { checkLoginStatus, getPartition } from '../../loginWindow'

const PAGE_WAIT_MS = 2800
const SEARCH_EXTRA_WAIT_MS = 2800
const capturedResponses = new WeakMap<Electron.WebContents, unknown[]>()
const pendingCaptures = new WeakMap<Electron.WebContents, Promise<void>[]>()

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function canCaptureResponse(url: string, mimeType: string): boolean {
  return (
    /json/i.test(mimeType) ||
    /(comment|search|aweme|note|feed|homefeed|explore|edith|sns\/web|web\/v2\/comment|web\/v1\/comment|comment\/list|comment\/page)/i.test(
      url
    )
  )
}

/** 已含中文说明的业务错误原样抛出，避免泄漏 Electron/CDP 英文堆栈。 */
export function ensureChineseError(error: unknown, fallback: string): Error {
  if (error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)) {
    return error
  }
  return new Error(fallback)
}

const PAGE_HOOK_SCRIPT = `
(() => {
  if (window.__leadJsonHookInstalled) return;
  window.__leadJsonHookInstalled = true;
  window.__LEAD_JSON_CAPTURE__ = window.__LEAD_JSON_CAPTURE__ || [];
  const pushJson = (url, data) => {
    try {
      if (!data || typeof data !== 'object') return;
      if (!/comment|search|note|feed|aweme|edith|sns\\/web/i.test(String(url || ''))) return;
      window.__LEAD_JSON_CAPTURE__.push(data);
    } catch (_) {}
  };
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const req = args[0];
      const url = typeof req === 'string' ? req : (req && req.url) || '';
      if (/comment|search|note|feed|aweme|edith|sns\\/web/i.test(url)) {
        const clone = res.clone();
        clone.json().then((data) => pushJson(url, data)).catch(() => {});
      }
    } catch (_) {}
    return res;
  };
  const OrigXHR = window.XMLHttpRequest;
  function HookedXHR() {
    const xhr = new OrigXHR();
    let url = '';
    const open = xhr.open;
    xhr.open = function (method, requestUrl) {
      url = String(requestUrl || '');
      return open.apply(xhr, arguments);
    };
    xhr.addEventListener('load', function () {
      try {
        if (!/comment|search|note|feed|aweme|edith|sns\\/web/i.test(url)) return;
        const text = xhr.responseText;
        if (!text) return;
        pushJson(url, JSON.parse(text));
      } catch (_) {}
    });
    return xhr;
  }
  HookedXHR.prototype = OrigXHR.prototype;
  window.XMLHttpRequest = HookedXHR;
})();
`

function beginJsonCapture(webContents: Electron.WebContents): () => void {
  const responses: unknown[] = []
  const pending: Promise<void>[] = []
  const matchedRequestIds = new Set<string>()
  capturedResponses.set(webContents, responses)
  pendingCaptures.set(webContents, pending)

  try {
    webContents.debugger.attach('1.3')
    webContents.debugger.sendCommand('Network.enable')
    webContents.debugger.sendCommand('Page.enable').catch(() => undefined)
    webContents.debugger
      .sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_HOOK_SCRIPT })
      .catch(() => undefined)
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
          if (!body.body) return
          const raw = body.base64Encoded
            ? Buffer.from(body.body, 'base64').toString('utf8')
            : body.body
          try {
            responses.push(JSON.parse(raw))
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

  // 采集窗必须对用户不可见；用 backgroundThrottling:false 避免隐藏窗被节流导致评论 XHR 不发
  const window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 960,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      partition: getPartition(platform),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })
  const stopCapture = beginJsonCapture(window.webContents)
  try {
    window.webContents.setBackgroundThrottling(false)
  } catch {
    // ignore
  }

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
    // SPA 二次跳转后再等一小会
    if (webContents.isLoading()) {
      await new Promise<void>((resolve) => {
        const done = (): void => resolve()
        webContents.once('did-finish-load', done)
        setTimeout(done, 4000)
      })
      await wait(800)
      await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
    }
    return webContents.getURL()
  } catch (error) {
    throw ensureChineseError(error, '页面打开失败，请确认网络正常、已登录且链接可访问。')
  }
}

/** 等笔记详情壳渲染完成，再去互动评论区。 */
export async function settleNoteDetailPage(webContents: Electron.WebContents): Promise<void> {
  try {
    await webContents.executeJavaScript(`
      (async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 24; i++) {
          const ready = Boolean(document.querySelector(
            '#noteContainer, [class*="note-container"], [class*="note-detail"], [class*="NoteDetail"], [class*="note-content"]'
          ));
          if (ready) {
            await sleep(900);
            return true;
          }
          await sleep(250);
        }
        await sleep(600);
        return false;
      })()
    `)
    await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
  } catch {
    // 详情未就绪时仍交给后续评论互动重试
  }
}

/** 搜索结果页多滚几次，尽量触发列表接口与 DOM 渲染。 */
export async function settleSearchPage(webContents: Electron.WebContents): Promise<void> {
  try {
    await webContents.executeJavaScript(`
      (async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        // 关掉可能挡交互的登录/引导层（点遮罩空白处，不点提交）
        const masks = Array.from(document.querySelectorAll('[class*="login"], [class*="modal"], [class*="mask"]'))
          .filter((el) => {
            const style = window.getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return style.position === 'fixed' && rect.width > 200 && rect.height > 200;
          });
        for (const mask of masks.slice(0, 2)) {
          try { mask.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch (_) {}
        }
        for (const y of [300, 700, 1200, 1800, 2400]) {
          window.scrollTo(0, y);
          await sleep(280 + Math.floor(Math.random() * 220));
        }
        window.scrollTo(0, 0);
        await sleep(400);
      })()
    `)
    await wait(SEARCH_EXTRA_WAIT_MS)
    await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
  } catch (error) {
    // 滚动失败不直接判死，后续仍可用已捕获 JSON / DOM
    void error
  }
}

type CommentEngageResult = {
  noteReady: boolean
  clickedEntry: boolean
  scrollBoxes: number
  commentItems: number
  center?: { x: number; y: number } | null
}

/**
 * 打开详情后必须真正进入评论区并滚动，否则 comment/page 不会发。
 * 小红书：笔记右栏/下方评论列表；抖音：先点评论图标打开抽屉。
 */
export async function triggerCommentLoading(webContents: Electron.WebContents): Promise<void> {
  try {
    const engage = (await webContents.executeJavaScript(`
      (async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const result = {
          noteReady: false,
          clickedEntry: false,
          scrollBoxes: 0,
          commentItems: 0,
          center: null
        };

        for (let i = 0; i < 25; i++) {
          if (document.querySelector(
            '#noteContainer, [class*="note-container"], [class*="note-detail"], [class*="NoteDetail"], [class*="note-content"], [data-e2e="feed-active-video"]'
          )) {
            result.noteReady = true;
            break;
          }
          await sleep(200);
        }

        const dyIcon = document.querySelector(
          '[data-e2e="feed-comment-icon"], [data-e2e="browse-comment-icon"], [data-e2e="video-player-comment"], [class*="feed-comment"]'
        );
        if (dyIcon) {
          try {
            dyIcon.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          } catch (_) {
            try { dyIcon.click(); } catch (_) {}
          }
          result.clickedEntry = true;
          await sleep(800);
        }

        // 小红书互动区「评论 / N评论」，避开筛选里的「评论最多」
        const isBad = (t) => /最多|筛选|排序|综合|热门|最新|发布/.test(t);
        const entries = Array.from(document.querySelectorAll('span, div, button, a, li'))
          .filter((el) => {
            const t = (el.textContent || '').replace(/\\s+/g, ' ').trim();
            if (!t || t.length > 16 || isBad(t)) return false;
            return (
              t === '评论' ||
              t === '查看评论' ||
              /^\\d+(\\.\\d+)?[万wW]?\\s*条?评论$/.test(t) ||
              /^评论\\s*\\d+(\\.\\d+)?[万wW]?$/.test(t)
            );
          });
        entries.sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left);
        for (const el of entries.slice(0, 3)) {
          try {
            el.scrollIntoView({ block: 'center', inline: 'nearest' });
            el.click();
            result.clickedEntry = true;
            await sleep(500);
            break;
          } catch (_) {}
        }

        const findScrollBoxes = () => {
          const seeds = Array.from(document.querySelectorAll(
            '#noteContainer, [class*="comment"], [class*="Comment"], [class*="list-container"], [class*="interaction"], [class*="note-scroller"], [class*="scroll-view"], aside, main, section, [class*="note-detail"]'
          ));
          // 评论节点的可滚动祖先也纳入
          document.querySelectorAll('[class*="comment-item"], [class*="parent-comment"]').forEach((item) => {
            let p = item.parentElement;
            for (let d = 0; d < 6 && p; d++) {
              seeds.push(p);
              p = p.parentElement;
            }
          });
          const scored = [];
          const seen = new Set();
          for (const el of seeds) {
            if (!el || seen.has(el)) continue;
            seen.add(el);
            const st = window.getComputedStyle(el);
            const oy = st.overflowY;
            if (!(oy === 'auto' || oy === 'scroll' || oy === 'overlay')) continue;
            if (el.scrollHeight <= el.clientHeight + 24) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 120 || r.height < 120) continue;
            const cls = String(el.className || '') + ' ' + (el.id || '');
            let score = 0;
            if (/comment|Comment|comments/i.test(cls)) score += 20;
            if (/list-container|interaction|note-scroller|noteContainer/i.test(cls)) score += 10;
            if (r.left > window.innerWidth * 0.35) score += 6;
            if (r.height > 240) score += 3;
            scored.push({ el, score, r });
          }
          scored.sort((a, b) => b.score - a.score);
          return scored.slice(0, 8);
        };

        let boxes = findScrollBoxes();
        result.scrollBoxes = boxes.length;
        if (boxes[0]) {
          const r = boxes[0].r;
          result.center = {
            x: Math.round(r.left + r.width / 2),
            y: Math.round(r.top + Math.min(r.height * 0.45, 280))
          };
        }

        for (let i = 0; i < 16; i++) {
          boxes = findScrollBoxes();
          result.scrollBoxes = Math.max(result.scrollBoxes, boxes.length);
          for (const item of boxes) {
            const box = item.el;
            try {
              const step = Math.max(280, Math.floor(box.clientHeight * 0.75));
              box.scrollTop = Math.min(box.scrollTop + step, box.scrollHeight);
              box.dispatchEvent(new WheelEvent('wheel', { deltaY: step, bubbles: true, cancelable: true }));
              box.dispatchEvent(new Event('scroll', { bubbles: true }));
            } catch (_) {}
          }
          window.scrollBy(0, 320);
          await sleep(280 + Math.floor(Math.random() * 160));
          result.commentItems = document.querySelectorAll(
            '[class*="comment-item"], [class*="CommentItem"], [class*="parent-comment"], [class*="comment-inner"], [data-e2e*="comment-item"]'
          ).length;
          if (result.commentItems >= 8) break;
        }

        for (const want of ['查看全部评论', '展开更多评论', '更多评论', '展开']) {
          const hit = Array.from(document.querySelectorAll('div, span, button, a'))
            .find((el) => (el.textContent || '').trim() === want);
          if (hit) {
            try { hit.click(); await sleep(500); } catch (_) {}
          }
        }

        if (!result.center && boxes[0]) {
          const r = boxes[0].el.getBoundingClientRect();
          result.center = {
            x: Math.round(r.left + r.width / 2),
            y: Math.round(r.top + Math.min(r.height * 0.45, 280))
          };
        }
        return result;
      })()
    `)) as CommentEngageResult

    // CDP 真实滚轮：部分虚拟列表只认原生 wheel
    if (
      engage?.center &&
      webContents.debugger.isAttached() &&
      engage.center.x > 0 &&
      engage.center.y > 0
    ) {
      for (let i = 0; i < 10; i++) {
        try {
          await webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: engage.center.x,
            y: engage.center.y,
            deltaX: 0,
            deltaY: 420
          })
        } catch {
          break
        }
        await wait(320)
      }
    }

    console.warn(
      `[lead-crawl] 评论区互动 noteReady=${engage?.noteReady} clicked=${engage?.clickedEntry} boxes=${engage?.scrollBoxes} items=${engage?.commentItems}`
    )
    await wait(2200)
    await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
  } catch (error) {
    throw ensureChineseError(error, '暂时无法读取评论，请确认已登录或稍后重试。')
  }
}

/** 从页面 DOM 兜底抽取评论文本（接口未捕获时使用）。 */
export async function readCommentsFromDom(
  webContents: Electron.WebContents
): Promise<Array<{ commentId: string; userId?: string; nickname?: string; content: string }>> {
  try {
    const rows = await webContents.executeJavaScript(`
      (() => {
        const out = [];
        const seen = new Set();
        const push = (commentId, content, nickname, userId) => {
          const text = String(content || '').replace(/\\s+/g, ' ').trim();
          if (!text || text.length < 2) return;
          const id = String(commentId || ('dom-' + seen.size + '-' + text.slice(0, 12)));
          if (seen.has(id) || seen.has(text)) return;
          seen.add(id);
          seen.add(text);
          out.push({
            commentId: id,
            content: text.slice(0, 500),
            nickname: nickname || '',
            userId: userId || ''
          });
        };

        const items = document.querySelectorAll(
          [
            '[class*="comment-item"]',
            '[class*="CommentItem"]',
            '[class*="commentItem"]',
            '[class*="parent-comment"]',
            '[class*="ParentComment"]',
            '[class*="comment-inner"]',
            '[data-e2e*="comment-item"]',
            '[data-e2e="comment-list"] [class*="item"]'
          ].join(', ')
        );
        items.forEach((el, index) => {
          const id =
            el.getAttribute('data-id') ||
            el.getAttribute('id') ||
            el.getAttribute('data-comment-id') ||
            '';
          const nameEl = el.querySelector(
            '[class*="name"], [class*="author"], [class*="nickname"], [class*="user-name"], a[href*="user"], a[href*="profile"]'
          );
          const textEl =
            el.querySelector(
              '[class*="content"], [class*="text"], [class*="desc"], [class*="note-text"], [class*="comment-text"]'
            ) || el;
          let content = (textEl.textContent || '')
            .replace(nameEl?.textContent || '', '')
            .replace(/\\d+\\s*赞|回复|作者|展开|收起/g, '')
            .trim();
          // 去掉尾部互动区噪音
          content = content.replace(/(赞|回复|分享)\\s*$/g, '').trim();
          if (content.length < 2 || content.length > 800) return;
          push(id || ('dom-' + index), content, (nameEl?.textContent || '').trim(), '');
        });

        return out.slice(0, 200);
      })()
    `)
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

export function getCapturedJson(webContents: Electron.WebContents): unknown[] {
  return capturedResponses.get(webContents) ?? []
}

/** 合并 CDP 捕获与页面 fetch/XHR 钩子缓冲。 */
export async function getAllCapturedJson(webContents: Electron.WebContents): Promise<unknown[]> {
  const fromDebugger = getCapturedJson(webContents)
  let fromPage: unknown[] = []
  try {
    const hooked = await webContents.executeJavaScript(`
      (() => {
        const list = Array.isArray(window.__LEAD_JSON_CAPTURE__) ? window.__LEAD_JSON_CAPTURE__.slice() : [];
        return list;
      })()
    `)
    if (Array.isArray(hooked)) fromPage = hooked
  } catch {
    // ignore
  }
  return [...fromDebugger, ...fromPage]
}

/** 等待评论相关 JSON 出现（最多 timeoutMs）。 */
export async function waitForCommentJson(
  webContents: Electron.WebContents,
  timeoutMs = 8000
): Promise<unknown[]> {
  const started = Date.now()
  let latest: unknown[] = []
  while (Date.now() - started < timeoutMs) {
    await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
    latest = await getAllCapturedJson(webContents)
    const hit = latest.some((item) => {
      const raw = JSON.stringify(item).slice(0, 2000)
      return /"comments"\s*:|"cid"\s*:|"comment_id"\s*:|comment\/page/i.test(raw)
    })
    if (hit) return latest
    await wait(400)
  }
  await Promise.allSettled(pendingCaptures.get(webContents) ?? [])
  return getAllCapturedJson(webContents)
}

/**
 * 读取页面状态。失败时返回空对象，避免一次 executeJavaScript 异常拖死整次搜索。
 */
export async function readInitialState(webContents: Electron.WebContents): Promise<unknown> {
  const script = `
    (() => {
      try {
        const state = window.__INITIAL_STATE__ || window.__INITIAL_SSR_STATE__ || window.__NEXT_DATA__ || null;
        if (state) return { kind: 'state', state };
        return {
          kind: 'dom',
          title: document.querySelector('meta[property="og:title"]')?.content || document.title || '',
          description: document.querySelector('meta[property="og:description"], meta[name="description"]')?.content || '',
          href: location.href,
          text: (document.body?.innerText || '').slice(0, 500),
          links: Array.from(document.querySelectorAll('a[href]')).slice(0, 400).map((a) => ({
            href: a.href,
            text: (a.textContent || '').trim()
          }))
        };
      } catch (error) {
        return { kind: 'error', message: String(error && error.message || error) };
      }
    })()
  `

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (webContents.isDestroyed()) return {}
      const result = await webContents.executeJavaScript(script)
      if (result && typeof result === 'object' && (result as { kind?: string }).kind === 'state') {
        return (result as { state: unknown }).state
      }
      return result ?? {}
    } catch {
      await wait(500 + attempt * 400)
    }
  }
  return {}
}

export async function readContentLinks(
  webContents: Electron.WebContents,
  pathSegment: string | string[]
): Promise<{ url: string; title?: string; summary?: string }[]> {
  const segments = Array.isArray(pathSegment) ? pathSegment : [pathSegment]
  try {
    const links = await webContents.executeJavaScript(`
      (() => {
        const segments = ${JSON.stringify(segments)};
        const seen = new Set();
        const out = [];
        const push = (url, title, summary) => {
          if (!url || seen.has(url)) return;
          if (!segments.some((seg) => url.includes(seg))) return;
          seen.add(url);
          out.push({
            url,
            title: (title || '').trim(),
            summary: (summary || '').trim().slice(0, 200)
          });
        };

        document.querySelectorAll('a[href]').forEach((link) => {
          push(
            link.href,
            link.querySelector('img')?.alt || link.getAttribute('title') || link.textContent || '',
            link.closest('section, article, div')?.textContent || ''
          );
        });

        // 小红书部分卡片没有标准 a[href]，只有 data 属性或背景跳转
        document.querySelectorAll('[data-note-id], [id*="note"], section, [class*="note-item"], [class*="NoteItem"]').forEach((el) => {
          const noteId = el.getAttribute('data-note-id') || el.getAttribute('data-id') || '';
          const anchor = el.querySelector?.('a[href*="/explore/"], a[href*="/discovery/item/"]');
          if (anchor?.href) {
            push(anchor.href, el.textContent || '', el.textContent || '');
            return;
          }
          if (/^[a-z0-9]{8,}$/i.test(noteId)) {
            push('https://www.xiaohongshu.com/explore/' + noteId, el.textContent || '', el.textContent || '');
          }
        });

        return out.slice(0, 400);
      })()
    `)
    return Array.isArray(links) ? links : []
  } catch {
    return []
  }
}

/** 检测页面是否明显停在登录墙（供适配器给出更准错误）。 */
export async function pageLooksLikeLoginWall(webContents: Electron.WebContents): Promise<boolean> {
  try {
    return Boolean(
      await webContents.executeJavaScript(`
        (() => {
          const href = location.href || '';
          const text = (document.body?.innerText || '').slice(0, 800);
          if (/\\/login|passport|账号登录|扫码登录|手机号登录/.test(href + text)) return true;
          return false;
        })()
      `)
    )
  } catch {
    return false
  }
}
