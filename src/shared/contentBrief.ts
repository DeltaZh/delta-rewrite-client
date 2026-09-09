/** 图文理解摘要：仿写/生图前由多模态理解产出 */

export type ContentRelation =
  | 'aligned'
  | 'copy_industry_image_scene'
  | 'style_only'
  | 'conflict'

export interface ContentBrief {
  copyTheme: string
  imageSubjects: string[]
  relation: ContentRelation
  relationNote: string
  textStrategy: string
  imageStrategy: string
  avoid: string[]
  /** 解析失败或接口失败时的降级标记 */
  degraded?: boolean
}

const RELATION_SET = new Set<ContentRelation>([
  'aligned',
  'copy_industry_image_scene',
  'style_only',
  'conflict'
])

const RELATION_LABEL: Record<ContentRelation, string> = {
  aligned: '图文主题一致',
  copy_industry_image_scene: '文案偏行业，画面偏场景',
  style_only: '主要参考构图与风格',
  conflict: '图文有冲突，已按策略取舍'
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.map((x) => asString(x)).filter(Boolean)
}

function asRelation(v: unknown): ContentRelation {
  const s = asString(v) as ContentRelation
  return RELATION_SET.has(s) ? s : 'aligned'
}

/** 从模型输出文本中提取 JSON 对象字符串 */
export function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fence ? fence[1].trim() : trimmed
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  return body.slice(start, end + 1)
}

export function parseContentBrief(raw: unknown): ContentBrief | null {
  let obj: unknown = raw
  if (typeof raw === 'string') {
    const json = extractJsonObject(raw)
    if (!json) return null
    try {
      obj = JSON.parse(json)
    } catch {
      return null
    }
  }
  if (!obj || typeof obj !== 'object') return null
  const o = obj as Record<string, unknown>
  const copyTheme = asString(o.copyTheme)
  const textStrategy = asString(o.textStrategy)
  const imageStrategy = asString(o.imageStrategy)
  if (!copyTheme && !textStrategy && !imageStrategy) return null
  return {
    copyTheme: copyTheme || '原文主题待定',
    imageSubjects: asStringArray(o.imageSubjects),
    relation: asRelation(o.relation),
    relationNote: asString(o.relationNote),
    textStrategy: textStrategy || '保留原信息点，重新组织表达',
    imageStrategy: imageStrategy || '按参考图实际内容重拍，文案只定氛围',
    avoid: asStringArray(o.avoid),
    degraded: Boolean(o.degraded)
  }
}

export function createDegradedBrief(options: {
  sourceContent: string
  hasReference: boolean
  reason?: string
}): ContentBrief {
  const theme = options.sourceContent.replace(/\s+/g, ' ').trim().slice(0, 80) || '社交媒体图文'
  return {
    copyTheme: theme,
    imageSubjects: options.hasReference ? ['参考图（未能自动识别细节）'] : [],
    relation: options.hasReference ? 'copy_industry_image_scene' : 'aligned',
    relationNote: options.reason || '理解未完成，已用通用策略',
    textStrategy: '按原文主题与卖点仿写/润色，不编造与原文无关的事实',
    imageStrategy: options.hasReference
      ? '画面严格跟随参考图实际出现的主体与场景；文案主题只作行业/氛围参考，不要把参考图里没有的主体硬加进画面'
      : '按文案主题生成写实配图，主体与文案一致',
    avoid: [],
    degraded: true
  }
}

/** 工作台折叠卡片用的小白可读摘要 */
export function formatBriefForDisplay(brief: ContentBrief): {
  title: string
  lines: string[]
} {
  const lines = [
    `文案在讲：${brief.copyTheme}`,
    brief.imageSubjects.length
      ? `画面里有：${brief.imageSubjects.join('；')}`
      : '暂无参考图，按文案主题配图',
    `图文关系：${RELATION_LABEL[brief.relation]}${brief.relationNote ? `（${brief.relationNote}）` : ''}`,
    `文案怎么写：${brief.textStrategy}`,
    `图怎么拍：${brief.imageStrategy}`
  ]
  if (brief.avoid.length) {
    lines.push(`这次尽量避开：${brief.avoid.join('、')}`)
  }
  if (brief.degraded) {
    lines.push('说明：自动理解未完成，已用通用策略继续')
  }
  return {
    title: brief.degraded ? '图文理解（通用策略）' : '图文理解',
    lines
  }
}

export function briefToPromptBlock(brief: ContentBrief): string {
  const parts = [
    `文案主题：${brief.copyTheme}`,
    brief.imageSubjects.length ? `参考图主体/场景：${brief.imageSubjects.join('；')}` : '',
    `图文关系：${RELATION_LABEL[brief.relation]}${brief.relationNote ? ` — ${brief.relationNote}` : ''}`,
    `文案策略：${brief.textStrategy}`,
    `生图策略：${brief.imageStrategy}`,
    brief.avoid.length ? `本次应避免：${brief.avoid.join('、')}` : ''
  ]
  return parts.filter(Boolean).join('\n')
}
