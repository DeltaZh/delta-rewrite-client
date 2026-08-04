import type { BrowserWindow } from 'electron'
import type { LeadSourceRef } from '../../shared/leadSourceUrl'
import { logLeadSource } from './leadSourceLog'

export type LeadCommentLocateHint = Pick<
  LeadSourceRef,
  'platform' | 'sourceType' | 'commentId' | 'rawText' | 'nickname'
>

export interface LocateLeadCommentResult {
  ok: boolean
  opened: boolean
  reason: string
  pageUrl: string
  pageTitle: string
  targetCount: number
  targetSamples: string[]
  dataE2eSamples: string[]
  structuralCount: number
  bodySnippet: string
  error?: string
}

interface ClickPoint {
  x: number
  y: number
  label: string
}

/** 在已打开的来源页内：滚到目标评论并高亮（抖音需先开抽屉；小红书评论区默认展开）。 */
export async function locateLeadCommentInWindow(
  win: BrowserWindow,
  lead: LeadCommentLocateHint
): Promise<boolean> {
  const result = await diagnoseAndLocateLeadComment(win, lead)
  return result.ok
}

export async function diagnoseAndLocateLeadComment(
  win: BrowserWindow,
  lead: LeadCommentLocateHint
): Promise<LocateLeadCommentResult> {
  const empty: LocateLeadCommentResult = {
    ok: false,
    opened: false,
    reason: 'skipped',
    pageUrl: '',
    pageTitle: '',
    targetCount: 0,
    targetSamples: [],
    dataE2eSamples: [],
    structuralCount: 0,
    bodySnippet: ''
  }

  if (win.isDestroyed()) return { ...empty, reason: 'window-destroyed' }
  if (lead.sourceType !== 'comment') return { ...empty, reason: 'not-comment' }

  const commentId = lead.commentId?.trim() || ''
  const rawText = lead.rawText?.trim() || ''
  const nickname = lead.nickname?.trim() || ''
  if (!commentId && !rawText) return { ...empty, reason: 'missing-comment-hint' }

  const isXhs = lead.platform === 'xiaohongshu'

  try {
    // 小红书详情右栏渲染稍慢，多等一会
    await sleep(isXhs ? 1800 : 1200)

    let opened = Boolean(
      await win.webContents.executeJavaScript(
        `(${isXhs ? isXhsCommentPanelOpenSource : isDouyinCommentDrawerOpenSource})()`
      )
    )
    logLeadSource('drawer-check', {
      platform: lead.platform,
      opened,
      phase: 'before-click',
      mode: isXhs ? 'xhs-panel' : 'douyin-drawer'
    })

    // 抖音：未打开则点右侧评论图标；小红书默认已展开，一般不需要点
    if (!opened && !isXhs) {
      const points = (await win.webContents.executeJavaScript(
        `(${collectDouyinCommentClickPointsSource})()`
      )) as ClickPoint[]
      logLeadSource('click-targets', { count: points.length, points: points.slice(0, 6) })
      for (const point of points.slice(0, 4)) {
        await realClick(win, point.x, point.y)
        logLeadSource('real-click', { ...point })
        await sleep(900)
        opened = Boolean(
          await win.webContents.executeJavaScript(`(${isDouyinCommentDrawerOpenSource})()`)
        )
        if (opened) {
          logLeadSource('drawer-check', { opened: true, phase: 'after-click', via: point.label })
          break
        }
      }
    }

    // 小红书：偶发右栏未就绪，再等一轮探测（不点抖音式图标）
    if (!opened && isXhs) {
      for (let i = 0; i < 8 && !opened; i++) {
        await sleep(400)
        opened = Boolean(
          await win.webContents.executeJavaScript(`(${isXhsCommentPanelOpenSource})()`)
        )
      }
      logLeadSource('drawer-check', { platform: 'xiaohongshu', opened, phase: 'retry-wait' })
    }

    if (!opened) {
      const probe = (await win.webContents.executeJavaScript(
        `(${probePageSource})()`
      )) as Omit<LocateLeadCommentResult, 'ok' | 'opened' | 'reason'>
      await win.webContents.executeJavaScript(
        `(${showToastSource})(${JSON.stringify(
          isXhs
            ? '未识别到小红书评论区，请确认笔记详情已打开后再试'
            : '未能打开右侧评论区，请手动点右侧评论气泡后再试'
        )}, false)`
      )
      const result: LocateLeadCommentResult = {
        ok: false,
        opened: false,
        reason: 'drawer-not-opened',
        ...probe
      }
      logLeadSource('locate-result', {
        platform: lead.platform,
        commentId,
        nickname,
        rawTextPreview: rawText.slice(0, 40),
        ...result
      })
      return result
    }

    const script = isXhs
      ? buildMatchInXhsPanelScript({ commentId, rawText, nickname })
      : buildMatchInDouyinDrawerScript({ commentId, rawText, nickname })
    const result = (await win.webContents.executeJavaScript(script)) as LocateLeadCommentResult
    logLeadSource('locate-result', {
      platform: lead.platform,
      commentId,
      nickname,
      rawTextPreview: rawText.slice(0, 40),
      ...result
    })
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logLeadSource('locate-error', { platform: lead.platform, commentId, error: message })
    return { ...empty, reason: 'execute-failed', error: message }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function realClick(win: BrowserWindow, x: number, y: number): Promise<void> {
  if (win.isDestroyed()) return
  const cx = Math.round(x)
  const cy = Math.round(y)
  win.webContents.sendInputEvent({ type: 'mouseMove', x: cx, y: cy })
  await sleep(40)
  win.webContents.sendInputEvent({
    type: 'mouseDown',
    x: cx,
    y: cy,
    button: 'left',
    clickCount: 1
  })
  await sleep(40)
  win.webContents.sendInputEvent({
    type: 'mouseUp',
    x: cx,
    y: cy,
    button: 'left',
    clickCount: 1
  })
}

/** 小红书：评论区默认在详情右栏展开，看「共 N 条评论」/评论卡片即可。 */
const isXhsCommentPanelOpenSource = `function isXhsCommentPanelOpen() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bodyText = (document.body && document.body.innerText) || '';
  if (/共\\s*[\\d.]+\\s*[万wW]?\\s*条评论/.test(bodyText)) return true;

  const cards = Array.from(document.querySelectorAll(
    '[class*="parent-comment"], [class*="ParentComment"], [class*="comment-item"], [class*="CommentItem"], [class*="comment-inner"]'
  ));
  for (const el of cards) {
    const r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 28) continue;
    if (r.bottom < 0 || r.top > vh) continue;
    // 右栏评论更常见
    if (r.left > vw * 0.28) return true;
    if (r.width > 200 && r.height > 40) return true;
  }

  // 底部输入「评论」+ 笔记容器
  const note = document.querySelector('#noteContainer, [class*="note-container"], [class*="note-detail"]');
  if (note) {
    const fields = note.querySelectorAll('input, textarea, [contenteditable="true"], [class*="input"]');
    for (const el of fields) {
      const ph = ((el.getAttribute('placeholder') || '') + (el.textContent || '')).trim();
      if (ph === '评论' || /说点什么|写评论/.test(ph)) {
        const r = el.getBoundingClientRect();
        if (r.width > 40 && r.bottom > 0 && r.top < vh) return true;
      }
    }
  }
  return false;
}`

/** 抖音：右侧评论抽屉是否真正打开。 */
const isDouyinCommentDrawerOpenSource = `function isCommentDrawerOpen() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  function visibleEnough(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 180 || rect.height < 140) return false;
    const visibleH = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
    const visibleW = Math.min(rect.right, vw) - Math.max(rect.left, 0);
    if (visibleH < 100 || visibleW < 160) return false;
    if (rect.width > vw * 0.9 && rect.height > vh * 0.9) return false;
    return true;
  }
  const lists = Array.from(document.querySelectorAll(
    '[data-e2e="comment-list"], [class*="CommentList"], [class*="comment-list"], [class*="comment-main"]'
  ));
  for (const list of lists) {
    if (!visibleEnough(list)) continue;
    const text = (list.innerText || '');
    if (/留下你的精彩评论|条评论|暂无评论|全部评论/.test(text)) return true;
    const items = list.querySelectorAll('[data-e2e="comment-item"], [class*="CommentItem"], [class*="comment-item"]');
    for (const item of items) {
      const r = item.getBoundingClientRect();
      if (r.width > 40 && r.height > 24 && r.bottom > 0 && r.top < vh) return true;
    }
  }
  const fields = Array.from(document.querySelectorAll('input, textarea, [contenteditable="true"]'));
  for (const el of fields) {
    if (!visibleEnough(el) && el.getBoundingClientRect().height < 24) continue;
    const ph = (el.getAttribute('placeholder') || '') + (el.getAttribute('aria-label') || '');
    if (/留下你的精彩评论|说点什么|发条评论/.test(ph)) {
      const r = el.getBoundingClientRect();
      if (r.width > 80 && r.bottom > 0 && r.top < vh) return true;
    }
  }
  return false;
}`

const collectDouyinCommentClickPointsSource = `function collectCommentClickPoints() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const midY = vh / 2;
  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05) return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 8 && rect.height >= 8;
  }
  function pointOf(el, label) {
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      label,
      right: rect.left > vw * 0.65,
      dist: Math.abs(rect.top + rect.height / 2 - midY)
    };
  }
  const points = [];
  const scopes = [
    document.querySelector('[data-e2e="feed-active-video"]'),
    document.querySelector('[data-e2e="modal-video-container"]'),
    document.querySelector('[data-e2e="video-detail"]'),
    document.querySelector('[data-e2e="player-container"]'),
    document.body
  ].filter(Boolean);

  for (const scope of scopes) {
    const icons = Array.from(scope.querySelectorAll(
      '[data-e2e="feed-comment-icon"], [data-e2e="browse-comment-icon"], [data-e2e="video-player-comment"], [data-e2e="comment-icon"]'
    )).filter(isVisible);
    for (const icon of icons) {
      points.push(pointOf(icon, icon.getAttribute('data-e2e') || 'comment-icon'));
    }
  }

  const uniq = [];
  for (const p of points) {
    if (uniq.some((u) => Math.abs(u.x - p.x) < 8 && Math.abs(u.y - p.y) < 8)) continue;
    uniq.push(p);
  }
  uniq.sort((a, b) => {
    if (a.right !== b.right) return a.right ? -1 : 1;
    return a.dist - b.dist;
  });
  return uniq.map(({ x, y, label }) => ({ x, y, label }));
}`

const probePageSource = `function probePage() {
  const dataE2eSamples = Array.from(document.querySelectorAll('[data-e2e]'))
    .map((el) => String(el.getAttribute('data-e2e') || ''))
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 40);
  const icons = Array.from(document.querySelectorAll('[data-e2e="feed-comment-icon"]'));
  const targetSamples = icons.slice(0, 6).map((el) => {
    const r = el.getBoundingClientRect();
    return [el.getAttribute('data-e2e'), (el.textContent || '').trim(), Math.round(r.left) + ',' + Math.round(r.top), Math.round(r.width) + 'x' + Math.round(r.height)].join('|');
  });
  const bodySnippet = String(document.body ? document.body.innerText || '' : '')
    .replace(/\\s+/g, ' ')
    .trim()
    .slice(0, 180);
  const lists = document.querySelectorAll(
    '[data-e2e="comment-list"], [data-e2e="comment-item"], [class*="parent-comment"], [class*="comment-item"]'
  );
  return {
    pageUrl: location.href,
    pageTitle: document.title || '',
    targetCount: icons.length,
    targetSamples,
    dataE2eSamples,
    structuralCount: lists.length,
    bodySnippet
  };
}`

const showToastSource = `function showToast(message, ok) {
  const id = 'delta-lead-locate-toast';
  document.getElementById(id)?.remove();
  const el = document.createElement('div');
  el.id = id;
  el.textContent = message;
  el.style.cssText = [
    'position:fixed','top:16px','left:50%','transform:translateX(-50%)','z-index:2147483647',
    'max-width:90vw','padding:10px 16px','border-radius:10px',
    'font:14px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif','color:#fff',
    'background:' + (ok ? 'rgba(255,36,66,0.92)' : 'rgba(20,20,20,0.88)'),
    'box-shadow:0 8px 24px rgba(0,0,0,0.28)','pointer-events:none'
  ].join(';');
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), 8000);
}`

const matchHelpersSource = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const normalize = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[\\u200b-\\u200d\\ufeff]/g, '')
      .replace(/\\s+/g, '')
      .replace(/[\\u201c\\u201d"']/g, '')
      .trim();
  const needle = normalize(rawText);
  const nick = normalize(nickname);
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  function clearOverlay() {
    document.getElementById('delta-lead-locate-overlay')?.remove();
    if (window.__deltaLeadOverlayTimer) {
      clearInterval(window.__deltaLeadOverlayTimer);
      window.__deltaLeadOverlayTimer = null;
    }
  }

  function pinOverlay(target) {
    clearOverlay();
    if (!target) return;
    const overlay = document.createElement('div');
    overlay.id = 'delta-lead-locate-overlay';
    overlay.style.cssText = [
      'position:fixed','z-index:2147483646','pointer-events:none',
      'border:3px solid #ff2442','border-radius:10px',
      'box-shadow:0 0 0 4px rgba(255,36,66,0.25)','background:rgba(255,36,66,0.10)'
    ].join(';');
    document.documentElement.appendChild(overlay);
    const sync = () => {
      if (!document.contains(target)) return;
      const rect = target.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      if (rect.width > vw * 0.7 || rect.height > vh * 0.6) return;
      overlay.style.left = Math.max(0, rect.left - 4) + 'px';
      overlay.style.top = Math.max(0, rect.top - 4) + 'px';
      overlay.style.width = rect.width + 8 + 'px';
      overlay.style.height = rect.height + 8 + 'px';
    };
    sync();
    window.__deltaLeadOverlayTimer = setInterval(sync, 200);
    setTimeout(clearOverlay, 15000);
  }

  function scrollBoxes(root) {
    const boxes = [root];
    root.querySelectorAll('div, section, ul, aside').forEach((el) => {
      const style = window.getComputedStyle(el);
      if (
        (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') &&
        el.scrollHeight > el.clientHeight + 40
      ) {
        boxes.push(el);
      }
    });
    return boxes;
  }

  function snippets() {
    if (needle.length < 2) return [];
    const list = [];
    for (const n of [6, 8, 12, 18, 28]) {
      list.push(needle.slice(0, Math.min(needle.length, n)));
    }
    return Array.from(new Set(list.filter((s) => s.length >= 4)));
  }

  function isCompactCommentCard(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 20) return false;
    if (rect.width > vw * 0.7 || rect.height > vh * 0.5) return false;
    return true;
  }

  function score(el) {
    let s = 0;
    const html = el.outerHTML || '';
    const text = normalize(el.textContent);
    if (commentId && (html.includes(commentId) || el.getAttribute('data-id') === commentId || el.id === commentId)) s += 100;
    const parts = snippets();
    if (parts.some((p) => text.includes(p))) s += 50;
    if (nick && text.includes(nick)) s += 15;
    if (!isCompactCommentCard(el)) s -= 80;
    return s;
  }
`

function buildMatchInXhsPanelScript(input: {
  commentId: string
  rawText: string
  nickname: string
}): string {
  return `
    (async () => {
      const commentId = ${JSON.stringify(input.commentId)};
      const rawText = ${JSON.stringify(input.rawText)};
      const nickname = ${JSON.stringify(input.nickname)};
      ${showToastSource}
      ${isXhsCommentPanelOpenSource}
      ${probePageSource}
      ${matchHelpersSource}

      function panelRoots() {
        const roots = [];
        const note = document.querySelector('#noteContainer, [class*="note-container"], [class*="note-detail"], [class*="NoteDetail"]');
        if (note) roots.push(note);
        // 右栏可滚动区域 / 含「共 N 条评论」的容器
        document.querySelectorAll('aside, section, div').forEach((el) => {
          const t = (el.innerText || '').slice(0, 80);
          if (/共\\s*[\\d.]+\\s*[万wW]?\\s*条评论/.test(t)) roots.push(el);
        });
        document.querySelectorAll(
          '[class*="comments-container"], [class*="comment-list"], [class*="CommentList"], [class*="list-container"]'
        ).forEach((el) => roots.push(el));
        if (roots.length === 0) roots.push(document.body);
        return Array.from(new Set(roots));
      }

      function candidates(root) {
        const sels = [
          '[class*="parent-comment"]',
          '[class*="ParentComment"]',
          '[class*="comment-item"]',
          '[class*="CommentItem"]',
          '[class*="comment-inner"]',
          '[data-e2e*="comment-item"]'
        ];
        const nodes = [];
        for (const sel of sels) root.querySelectorAll(sel).forEach((el) => nodes.push(el));
        const parts = snippets();
        if (parts.length && nodes.length < 3) {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            const t = normalize(node.textContent);
            if (!parts.some((p) => t.includes(p))) continue;
            let el = node.parentElement;
            let best = el;
            while (el && el !== root) {
              if (isCompactCommentCard(el)) best = el;
              el = el.parentElement;
            }
            if (best) nodes.push(best);
          }
        }
        return nodes;
      }

      function pickBest(root) {
        let best = null;
        let bestScore = 0;
        for (const el of candidates(root)) {
          const s = score(el);
          if (s > bestScore) {
            bestScore = s;
            best = el;
          }
        }
        return bestScore >= 50 ? best : null;
      }

      for (let attempt = 0; attempt < 50; attempt++) {
        if (!isXhsCommentPanelOpen()) {
          showToast('未识别到评论区，请确认详情页已加载', false);
          return { ok: false, opened: false, reason: 'xhs-panel-missing', ...probePage() };
        }
        const roots = panelRoots();
        for (const root of roots) {
          const best = pickBest(root);
          if (best) {
            try { best.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {}
            // 再滚一次所属滚动容器，确保右栏内可见
            for (const box of scrollBoxes(root)) {
              try {
                const br = best.getBoundingClientRect();
                const boxR = box.getBoundingClientRect();
                if (br.top < boxR.top || br.bottom > boxR.bottom) {
                  box.scrollTop += br.top - boxR.top - box.clientHeight * 0.25;
                }
              } catch (_) {}
            }
            pinOverlay(best);
            showToast('已定位到对应评论', true);
            return { ok: true, opened: true, reason: 'located-in-xhs-panel', ...probePage() };
          }
          for (const box of scrollBoxes(root)) {
            box.scrollTop = Math.min(
              box.scrollTop + Math.max(220, Math.floor(box.clientHeight * 0.75)),
              box.scrollHeight
            );
          }
        }
        await sleep(380);
      }

      showToast('评论区已打开，但未精确找到该条（可能不在已加载列表，请继续下拉）', false);
      return { ok: false, opened: true, reason: 'opened-but-not-matched', ...probePage() };
    })()
  `
}

function buildMatchInDouyinDrawerScript(input: {
  commentId: string
  rawText: string
  nickname: string
}): string {
  return `
    (async () => {
      const commentId = ${JSON.stringify(input.commentId)};
      const rawText = ${JSON.stringify(input.rawText)};
      const nickname = ${JSON.stringify(input.nickname)};
      ${showToastSource}
      ${isDouyinCommentDrawerOpenSource}
      ${probePageSource}
      ${matchHelpersSource}

      function visibleDrawers() {
        return Array.from(document.querySelectorAll(
          '[data-e2e="comment-list"], [class*="CommentList"], [class*="comment-list"], [class*="comment-main"]'
        )).filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = el.getBoundingClientRect();
          if (rect.width < 180 || rect.height < 140) return false;
          if (rect.width > vw * 0.9 && rect.height > vh * 0.9) return false;
          const visibleH = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
          return visibleH > 100;
        });
      }

      function candidates(root) {
        const sels = [
          '[data-e2e="comment-item"]',
          '[class*="CommentItem"]',
          '[class*="comment-item"]'
        ];
        const nodes = [];
        for (const sel of sels) root.querySelectorAll(sel).forEach((el) => nodes.push(el));
        const parts = snippets();
        if (parts.length && nodes.length < 3) {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            const t = normalize(node.textContent);
            if (!parts.some((p) => t.includes(p))) continue;
            let el = node.parentElement;
            let best = el;
            while (el && el !== root) {
              if (isCompactCommentCard(el)) best = el;
              el = el.parentElement;
            }
            if (best) nodes.push(best);
          }
        }
        return nodes;
      }

      function pickBest(root) {
        let best = null;
        let bestScore = 0;
        for (const el of candidates(root)) {
          const s = score(el);
          if (s > bestScore) {
            bestScore = s;
            best = el;
          }
        }
        return bestScore >= 50 ? best : null;
      }

      for (let attempt = 0; attempt < 40; attempt++) {
        if (!isCommentDrawerOpen()) {
          showToast('评论区已关闭，请重新打开后再试', false);
          return { ok: false, opened: false, reason: 'drawer-closed-during-match', ...probePage() };
        }
        const drawers = visibleDrawers();
        for (const drawer of drawers) {
          const best = pickBest(drawer);
          if (best) {
            try { best.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {}
            pinOverlay(best);
            showToast('已定位到对应评论', true);
            return { ok: true, opened: true, reason: 'located-in-drawer', ...probePage() };
          }
          for (const box of scrollBoxes(drawer)) {
            box.scrollTop = Math.min(
              box.scrollTop + Math.max(220, Math.floor(box.clientHeight * 0.8)),
              box.scrollHeight
            );
          }
        }
        await sleep(400);
      }

      showToast('已打开评论区，但未精确找到该条（可能不在已加载列表）', false);
      return { ok: false, opened: true, reason: 'opened-but-not-matched', ...probePage() };
    })()
  `
}
