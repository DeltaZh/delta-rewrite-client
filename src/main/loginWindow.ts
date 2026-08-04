import { BrowserWindow, session } from 'electron'
import { isDouyinLoginCookies, isXiaohongshuLoginCookies } from '../shared/loginCookies'
import { Platform } from '../shared/types'

const LOGIN_URLS: Record<Platform, string> = {
  douyin: 'https://www.douyin.com/',
  xiaohongshu: 'https://www.xiaohongshu.com/'
}

const PARTITION: Record<Platform, string> = {
  douyin: 'persist:douyin',
  xiaohongshu: 'persist:xiaohongshu'
}

const loginWindows = new Map<Platform, BrowserWindow>()

export function openLoginWindow(platform: Platform, parent?: BrowserWindow | null): void {
  const existing = loginWindows.get(platform)
  if (existing && !existing.isDestroyed()) {
    existing.focus()
    return
  }

  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    parent: parent ?? undefined,
    title: platform === 'douyin' ? '登录抖音' : '登录小红书',
    webPreferences: {
      partition: PARTITION[platform],
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.loadURL(LOGIN_URLS[platform])
  win.on('closed', () => loginWindows.delete(platform))
  loginWindows.set(platform, win)
}

export async function checkLoginStatus(platform: Platform): Promise<boolean> {
  const ses = session.fromPartition(PARTITION[platform])
  // 取分区内全部 Cookie，避免按 URL 过滤漏掉 .xiaohongshu.com 等域下的登录凭证
  const cookies = await ses.cookies.get({})
  if (platform === 'douyin') {
    return isDouyinLoginCookies(cookies)
  }
  return isXiaohongshuLoginCookies(cookies)
}

export async function clearLogin(platform: Platform): Promise<void> {
  const ses = session.fromPartition(PARTITION[platform])
  await ses.clearStorageData()
  const win = loginWindows.get(platform)
  if (win && !win.isDestroyed()) win.close()
}

export function getPartition(platform: Platform): string {
  return PARTITION[platform]
}

export function getSession(platform: Platform): Electron.Session {
  return session.fromPartition(PARTITION[platform])
}
