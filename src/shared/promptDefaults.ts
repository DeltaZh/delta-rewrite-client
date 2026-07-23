export type RuleScope =
  | 'text_polish'
  | 'text_rewrite'
  | 'image_i2i'
  | 'image_t2i'
  | 'image_negative'

export type PromptKey =
  | 'textPolish'
  | 'textRewrite'
  | 'imageI2i'
  | 'imageT2i'
  | 'imageNegative'

/** 提示词 / 限定词列表中的一条 */
export interface PromptItem {
  id: string
  text: string
  enabled: boolean
  builtin?: boolean
}

export interface PromptRule {
  id: string
  scope: RuleScope
  title: string
  content: string
  enabled: boolean
  builtin?: boolean
}

/** @deprecated 仅用于迁移旧配置 */
export interface PromptBase {
  textPolish: string
  textRewrite: string
  imageI2i: string
  imageT2i: string
  imageNegative: string
}

export interface PromptPack {
  /** 各场景主提示词（列表） */
  prompts: Record<PromptKey, PromptItem[]>
  /** 各场景补充限定词 */
  rules: PromptRule[]
  /** 旧版字段，读取时迁移 */
  base?: PromptBase
}

/** 单次任务临时规则（可不保存） */
export interface TempPromptRules {
  text: string
  image: string
  negative: string
}

export const RULE_SCOPE_LABELS: Record<RuleScope, string> = {
  text_polish: '文案润色',
  text_rewrite: '文案仿写',
  image_i2i: '图生图',
  image_t2i: '文生图',
  image_negative: '反向提示'
}

export const PROMPT_KEY_BY_SCOPE: Record<RuleScope, PromptKey> = {
  text_polish: 'textPolish',
  text_rewrite: 'textRewrite',
  image_i2i: 'imageI2i',
  image_t2i: 'imageT2i',
  image_negative: 'imageNegative'
}

export const TAB_DEFS: { scope: RuleScope; key: PromptKey; label: string; desc: string }[] = [
  {
    scope: 'text_polish',
    key: 'textPolish',
    label: '文案润色',
    desc: '不大改结构，优化表达时使用'
  },
  {
    scope: 'text_rewrite',
    key: 'textRewrite',
    label: '文案仿写',
    desc: '换一种说法重写时使用'
  },
  {
    scope: 'image_i2i',
    key: 'imageI2i',
    label: '图生图',
    desc: '有参考图时的生图提示'
  },
  {
    scope: 'image_t2i',
    key: 'imageT2i',
    label: '文生图',
    desc: '无参考图、纯文生图时使用'
  },
  {
    scope: 'image_negative',
    key: 'imageNegative',
    label: '反向提示',
    desc: '不希望出现在画面中的内容'
  }
]

function linesToItems(lines: string[], prefix: string): PromptItem[] {
  return lines
    .map((t) => t.trim())
    .filter(Boolean)
    .map((text, i) => ({
      id: `${prefix}-${i + 1}`,
      text,
      enabled: true,
      builtin: true
    }))
}

function splitToItems(text: string, prefix: string): PromptItem[] {
  const parts = text.includes('，') && !text.includes('\n')
    ? text.split(/[，,]/).map((s) => s.trim())
    : text.split('\n').map((s) => s.trim())
  return linesToItems(parts, prefix)
}

export const DEFAULT_PROMPTS: Record<PromptKey, PromptItem[]> = {
  textPolish: linesToItems(
    [
      '你是中文内容编辑。',
      '请在保留原信息点与事实的前提下润色表达，避免空话。',
      '只输出成稿正文，不要解释。'
    ],
    'def-polish'
  ),
  textRewrite: linesToItems(
    [
      '你是中文社媒文案仿写助手。',
      '请基于原文信息重新组织表达，避免逐句照抄独特金句，形成可发布的新文案。',
      '只输出成稿正文，不要解释。'
    ],
    'def-rewrite'
  ),
  imageI2i: linesToItems(
    [
      '你是在做「写实照片重拍」，不是滤镜调色，也不是卡通化。',
      '必须保留参考图中主体的身份特征（物种、花色、关键斑纹/脸型），看起来仍是同一只动物/同一主体。',
      '必须输出真实摄影风格：自然光线、真实毛发/皮肤纹理、相机景深，禁止卡通、动漫、插画。',
      '必须做出肉眼可辨的新画面：至少改变机位或姿态或背景三者中的两项；禁止只改曝光、对比度、饱和度。',
      '解剖必须正确：猫/狗等四足动物只能有四条腿、一条尾巴，禁止多余肢体。',
      '不要添加字幕、水印、logo、边框。'
    ],
    'def-i2i'
  ),
  imageT2i: linesToItems(
    [
      '生成一张写实摄影风格的社交媒体配图。',
      '真实相机照片质感，自然光，禁止卡通/动漫/插画。',
      '主体解剖正确，动物须四肢齐全且数量正确，禁止畸形。',
      '画面干净，无文字水印。'
    ],
    'def-t2i'
  ),
  imageNegative: linesToItems(
    [
      '卡通',
      '动漫',
      '二次元',
      '插画风',
      '过度美化滤镜',
      '只调色不改构图',
      '低分辨率',
      '模糊',
      '畸形',
      '肢体异常',
      '多余的腿',
      '六条腿',
      '多只脚',
      '多余的尾巴',
      '多余的耳朵',
      '解剖错误',
      '扭曲的身体',
      '重复肢体',
      '文字水印',
      'logo',
      '字幕'
    ],
    'def-neg'
  )
}

/** 兼容旧代码/提示页引用 */
export const DEFAULT_PROMPT_BASE: PromptBase = {
  textPolish: DEFAULT_PROMPTS.textPolish.map((i) => i.text).join('\n'),
  textRewrite: DEFAULT_PROMPTS.textRewrite.map((i) => i.text).join('\n'),
  imageI2i: DEFAULT_PROMPTS.imageI2i.map((i) => i.text).join('\n'),
  imageT2i: DEFAULT_PROMPTS.imageT2i.map((i) => i.text).join('\n'),
  imageNegative: DEFAULT_PROMPTS.imageNegative.map((i) => i.text).join('，')
}

export const DEFAULT_PROMPT_RULES: PromptRule[] = [
  {
    id: 'builtin-text-no-explain',
    scope: 'text_rewrite',
    title: '不要解释过程',
    content: '只输出最终成稿，不要加标题说明或修改说明。',
    enabled: true,
    builtin: true
  },
  {
    id: 'builtin-i2i-keep-identity',
    scope: 'image_i2i',
    title: '保持主体一致',
    content: '主体身份特征必须与参考图一致，不能换成另一只动物或另一个人。',
    enabled: true,
    builtin: true
  },
  {
    id: 'builtin-i2i-real-photo',
    scope: 'image_i2i',
    title: '保持写实摄影',
    content: '必须是真实照片风格，禁止卡通化、插画化、二次元。',
    enabled: true,
    builtin: true
  }
]

export function createDefaultPromptPack(): PromptPack {
  return {
    prompts: {
      textPolish: DEFAULT_PROMPTS.textPolish.map((i) => ({ ...i })),
      textRewrite: DEFAULT_PROMPTS.textRewrite.map((i) => ({ ...i })),
      imageI2i: DEFAULT_PROMPTS.imageI2i.map((i) => ({ ...i })),
      imageT2i: DEFAULT_PROMPTS.imageT2i.map((i) => ({ ...i })),
      imageNegative: DEFAULT_PROMPTS.imageNegative.map((i) => ({ ...i }))
    },
    rules: DEFAULT_PROMPT_RULES.map((r) => ({ ...r }))
  }
}

function normalizeItems(raw: unknown, fallback: PromptItem[]): PromptItem[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback.map((i) => ({ ...i }))
  return raw
    .map((item, i) => {
      if (typeof item === 'string') {
        return { id: `migrated-${i}`, text: item, enabled: true }
      }
      const obj = item as Partial<PromptItem>
      const text = String(obj.text || '').trim()
      if (!text) return null
      return {
        id: String(obj.id || `item-${i}-${Date.now()}`),
        text,
        enabled: obj.enabled !== false,
        builtin: Boolean(obj.builtin)
      }
    })
    .filter(Boolean) as PromptItem[]
}

export function mergePromptPack(partial?: Partial<PromptPack> | null): PromptPack {
  const defaults = createDefaultPromptPack()
  if (!partial) return defaults

  // 旧版：base 为整段字符串
  const legacy = partial.base
  const prompts: Record<PromptKey, PromptItem[]> = { ...defaults.prompts }

  for (const key of Object.keys(defaults.prompts) as PromptKey[]) {
    if (partial.prompts?.[key]) {
      prompts[key] = normalizeItems(partial.prompts[key], defaults.prompts[key])
    } else if (legacy && typeof legacy[key] === 'string' && legacy[key].trim()) {
      prompts[key] = splitToItems(legacy[key], `legacy-${key}`)
    }
  }

  return {
    prompts,
    rules: Array.isArray(partial.rules) ? partial.rules : defaults.rules
  }
}

export function enabledPromptTexts(pack: PromptPack, key: PromptKey): string[] {
  return (pack.prompts[key] || [])
    .filter((i) => i.enabled && i.text.trim())
    .map((i) => i.text.trim())
}

export function joinPromptTexts(pack: PromptPack, key: PromptKey, sep = '\n'): string {
  return enabledPromptTexts(pack, key).join(sep)
}

export function enabledRuleTexts(pack: PromptPack, scope: RuleScope): string[] {
  return pack.rules
    .filter((r) => r.enabled && r.scope === scope && r.content.trim())
    .map((r) => r.content.trim())
}

export function joinBlocks(parts: Array<string | undefined | null>): string {
  return parts
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join('\n\n')
}
