import { app, WebContents } from 'electron'

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

/** 拦截 bytedance://、xhsdiscover:// 等自定义协议，避免 macOS 弹出「未设定应用程序」 */
export function attachProtocolGuard(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (!isHttpUrl(url)) return { action: 'deny' }
    return { action: 'allow' }
  })

  contents.on('will-navigate', (event, url) => {
    if (!isHttpUrl(url)) event.preventDefault()
  })

  contents.on('will-redirect', (event, url) => {
    if (!isHttpUrl(url)) event.preventDefault()
  })
}

export function registerGlobalProtocolGuard(): void {
  app.on('web-contents-created', (_event, contents) => {
    attachProtocolGuard(contents)
  })
}
