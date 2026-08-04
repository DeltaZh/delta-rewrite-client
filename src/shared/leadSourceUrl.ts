import type { Lead, LeadSourceType } from './leads'
import type { Platform } from './types'

export type LeadSourceRef = Pick<
  Lead,
  'platform' | 'sourceType' | 'contentId' | 'contentUrl' | 'commentId' | 'rawText' | 'nickname'
>

function appendQuery(url: string, params: Record<string, string>): string {
  const pairs = Object.keys(params)
    .map((key) => [key, params[key]] as const)
    .filter(([, value]) => Boolean(value))
  try {
    const parsed = new URL(url)
    for (const [key, value] of pairs) {
      parsed.searchParams.set(key, value)
    }
    return parsed.toString()
  } catch {
    const qs = pairs
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&')
    if (!qs) return url
    return `${url}${url.includes('?') ? '&' : '?'}${qs}`
  }
}

function xhsBaseUrl(lead: LeadSourceRef): string {
  const existing = lead.contentUrl?.trim()
  if (existing && /xiaohongshu\.com|xhslink\./i.test(existing)) {
    return existing
  }
  const id = lead.contentId?.trim()
  return id ? `https://www.xiaohongshu.com/explore/${encodeURIComponent(id)}` : ''
}

function douyinBaseUrl(lead: LeadSourceRef): string {
  const existing = lead.contentUrl?.trim()
  if (existing && /douyin\.com/i.test(existing)) {
    return existing
  }
  const id = lead.contentId?.trim()
  if (!id) return ''
  // 图文笔记与视频页都能打开；优先 video 路径（图文会跳转）
  return `https://www.douyin.com/video/${encodeURIComponent(id)}`
}

/** 拼装「打开来源」URL：笔记/视频打开内容页；评论附带评论锚点参数。 */
export function buildLeadSourceUrl(lead: LeadSourceRef): string | null {
  const platform = lead.platform as Platform
  const sourceType = lead.sourceType as LeadSourceType
  const commentId = lead.commentId?.trim()

  if (platform === 'xiaohongshu') {
    const base = xhsBaseUrl(lead)
    if (!base) return null
    if (sourceType === 'comment' && commentId) {
      return appendQuery(base, {
        commentId,
        comment_id: commentId,
        xsec_source: 'pc_search'
      })
    }
    // 笔记：保留已有 xsec_token，补默认 source
    if (!/[?&]xsec_source=/.test(base)) {
      return appendQuery(base, { xsec_source: 'pc_search' })
    }
    return base
  }

  if (platform === 'douyin') {
    const base = douyinBaseUrl(lead)
    if (!base) return null
    if (sourceType === 'comment' && commentId) {
      // insert_ids：评论列表接口可置顶指定 cid；网页端偶发会吃这个参数
      return appendQuery(base, {
        cid: commentId,
        comment_id: commentId,
        insert_ids: commentId,
        modal_id: lead.contentId?.trim() || ''
      })
    }
    return base
  }

  return null
}
