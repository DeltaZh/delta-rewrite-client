/** 供主进程登录检测与单测共用的 Cookie 判定（纯函数）。 */

export interface CookieLike {
  name: string
  value: string
  domain?: string
}

export function isDouyinLoginCookies(cookies: CookieLike[]): boolean {
  return cookies.some(
    (cookie) =>
      /^(sessionid|sessionid_ss)$/i.test(cookie.name) && Boolean(cookie.value?.trim())
  )
}

/**
 * 小红书登录态：优先 web_session + a1；
 * 亦接受 web_session + id_token（部分会话 a1 短暂缺失时仍视为已登录）。
 */
export function isXiaohongshuLoginCookies(cookies: CookieLike[]): boolean {
  const byName = new Map<string, string>()
  for (const cookie of cookies) {
    const name = cookie.name?.trim().toLowerCase()
    const value = cookie.value?.trim()
    if (!name || !value) continue
    byName.set(name, value)
  }
  const webSession = byName.get('web_session')
  if (!webSession) return false
  return Boolean(byName.get('a1') || byName.get('id_token'))
}
