import { app, session, WebContents } from 'electron'

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

function denyNonHttpOpenExternal(
  _webContents: WebContents,
  permission: string,
  callback: (grant: boolean) => void,
  details?: { externalURL?: string }
): void {
  if (permission === 'openExternal') {
    const external = details?.externalURL || ''
    // 抖音等会请求打开 bytedance://，放行会导致 macOS 连弹「未设定应用程序」
    callback(isHttpUrl(external))
    return
  }
  callback(true)
}

function attachSessionGuards(ses: Electron.Session): void {
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    denyNonHttpOpenExternal(wc, permission, callback, details as { externalURL?: string })
  })
  ses.setPermissionCheckHandler((_wc, permission, _origin, details) => {
    if (permission === 'openExternal') {
      const external = (details as { externalURL?: string } | undefined)?.externalURL || ''
      return isHttpUrl(external)
    }
    return true
  })
}

/** 拦截 bytedance://、xhsdiscover:// 等自定义协议，避免 macOS 弹出「未设定应用程序」 */
export function attachProtocolGuard(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    // 一律 deny，避免隐藏窗/登录窗弹出系统协议处理；外链由业务自行 shell.openExternal
    if (!isHttpUrl(url)) return { action: 'deny' }
    return { action: 'deny' }
  })

  contents.on('will-navigate', (event, url) => {
    if (!isHttpUrl(url)) event.preventDefault()
  })

  contents.on('will-redirect', (event, url) => {
    if (!isHttpUrl(url)) event.preventDefault()
  })

  contents.on('will-frame-navigate', (event) => {
    if (!isHttpUrl(event.url)) event.preventDefault()
  })
}

/** 可在 app ready 前调用：只挂 webContents 拦截，不碰 session */
export function registerWebContentsProtocolGuard(): void {
  app.on('web-contents-created', (_event, contents) => {
    attachProtocolGuard(contents)
    try {
      // contents.session 在 contents 创建后可用
      attachSessionGuards(contents.session)
    } catch {
      // ignore
    }
  })
}

/** 必须在 app.whenReady() 之后调用 */
export function registerSessionProtocolGuards(): void {
  attachSessionGuards(session.defaultSession)
  attachSessionGuards(session.fromPartition('persist:douyin'))
  attachSessionGuards(session.fromPartition('persist:xiaohongshu'))
}
