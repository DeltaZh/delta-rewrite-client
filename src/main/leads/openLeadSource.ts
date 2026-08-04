import { BrowserWindow } from 'electron'
import { buildLeadSourceUrl, type LeadSourceRef } from '../../shared/leadSourceUrl'
import { checkLoginStatus, getPartition } from '../loginWindow'
import { diagnoseAndLocateLeadComment } from './locateLeadComment'
import { leadSourceLogPath, logLeadSource } from './leadSourceLog'

const sourceWindows = new Map<string, BrowserWindow>()

function windowKey(lead: LeadSourceRef): string {
  return [
    lead.platform,
    lead.contentId || '',
    lead.sourceType,
    lead.commentId || '',
    lead.contentUrl || ''
  ].join('|')
}

function sameDocumentUrl(a: string, b: string): boolean {
  try {
    const left = new URL(a)
    const right = new URL(b)
    return left.origin === right.origin && left.pathname === right.pathname
  } catch {
    return a === b
  }
}

function attachSourceWindowLogging(win: BrowserWindow): void {
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (!/delta|lead|comment/i.test(message)) return
    logLeadSource('page-console', { level, message, line, sourceId })
  })
  win.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame) return
    logLeadSource('did-fail-load', { code, desc, url })
  })
}

async function waitForPageSettle(win: BrowserWindow, ms = 2200): Promise<void> {
  if (win.isDestroyed()) return
  await new Promise<void>((resolve) => {
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      resolve()
    }
    const timer = setTimeout(finish, ms + 2500)
    const afterLoad = (): void => {
      clearTimeout(timer)
      setTimeout(finish, ms)
    }
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', afterLoad)
      win.webContents.once('did-navigate-in-page', afterLoad)
    } else {
      setTimeout(finish, ms)
    }
  })
}

async function navigateSourceWindow(win: BrowserWindow, url: string): Promise<void> {
  const current = win.webContents.getURL()
  if (current && sameDocumentUrl(current, url)) {
    logLeadSource('navigate-reload', { current, url })
    await new Promise<void>((resolve, reject) => {
      const onFail = (_e: Electron.Event, code: number, desc: string): void => {
        cleanup()
        reject(new Error(desc || `reload failed: ${code}`))
      }
      const onDone = (): void => {
        cleanup()
        resolve()
      }
      const cleanup = (): void => {
        win.webContents.removeListener('did-finish-load', onDone)
        win.webContents.removeListener('did-fail-load', onFail)
      }
      win.webContents.once('did-finish-load', onDone)
      win.webContents.once('did-fail-load', onFail)
      win.webContents.reload()
      setTimeout(() => {
        cleanup()
        resolve()
      }, 8000)
    })
    return
  }

  logLeadSource('navigate-load', { current, url })
  await win.loadURL(url)
}

/** 用对应平台登录分区打开来源页，复用 Cookie，无需系统浏览器再登。 */
export async function openLeadSourceInApp(
  lead: LeadSourceRef,
  parent?: BrowserWindow | null
): Promise<{ url: string; located: boolean; logPath: string }> {
  const url = buildLeadSourceUrl(lead)
  if (!url) {
    throw new Error('这条线索缺少来源链接，无法打开。')
  }

  logLeadSource('open-start', {
    platform: lead.platform,
    sourceType: lead.sourceType,
    contentId: lead.contentId,
    commentId: lead.commentId,
    url,
    logPath: leadSourceLogPath()
  })

  const loggedIn = await checkLoginStatus(lead.platform)
  logLeadSource('login-status', { platform: lead.platform, loggedIn })
  if (!loggedIn) {
    throw new Error(
      `请先登录${lead.platform === 'douyin' ? '抖音' : '小红书'}，再用登录态打开来源内容。`
    )
  }

  const key = windowKey(lead)
  const existing = sourceWindows.get(key)
  let win: BrowserWindow
  if (existing && !existing.isDestroyed()) {
    existing.focus()
    win = existing
    await navigateSourceWindow(win, url)
  } else {
    win = new BrowserWindow({
      width: 1200,
      height: 860,
      parent: parent ?? undefined,
      title: lead.platform === 'douyin' ? '抖音来源内容' : '小红书来源内容',
      webPreferences: {
        partition: getPartition(lead.platform),
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    sourceWindows.set(key, win)
    attachSourceWindowLogging(win)
    win.on('closed', () => {
      if (sourceWindows.get(key) === win) sourceWindows.delete(key)
    })

    logLeadSource('navigate-load', { current: '', url })
    await win.loadURL(url)
  }

  await waitForPageSettle(win, lead.platform === 'douyin' ? 2600 : 1800)
  logLeadSource('page-settled', {
    url: win.isDestroyed() ? '' : win.webContents.getURL(),
    title: win.isDestroyed() ? '' : win.getTitle()
  })

  let located = false
  if (lead.sourceType === 'comment') {
    const result = await diagnoseAndLocateLeadComment(win, lead)
    located = result.ok
    logLeadSource('open-done', {
      located,
      opened: result.opened,
      reason: result.reason,
      targetCount: result.targetCount,
      structuralCount: result.structuralCount,
      logPath: leadSourceLogPath()
    })
  } else {
    logLeadSource('open-done', { located: false, reason: 'content-only', logPath: leadSourceLogPath() })
  }

  return { url, located, logPath: leadSourceLogPath() }
}
