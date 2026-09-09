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
      '若提供了「图文理解」摘要，按其中的文案策略调整语气与侧重点，不要与策略明显冲突。',
      '只输出成稿正文，不要解释。'
    ],
    'def-polish'
  ),
  textRewrite: linesToItems(
    [
      '你是中文社媒文案仿写助手。',
      '请基于原文信息重新组织表达，避免逐句照抄独特金句，形成可发布的新文案。',
      '若提供了「图文理解」摘要，按其中的文案策略与图文关系组织成稿，不要与策略明显冲突。',
      '只输出成稿正文，不要解释。'
    ],
    'def-rewrite'
  ),
  imageI2i: linesToItems(
    [
      '你是在做「写实照片重拍」，不是滤镜调色，也不是卡通化。',
      '画面主体与场景必须以参考图实际出现的内容为准，并遵守本次「图文理解」给出的生图策略。',
      '必须保留参考图中关键主体的可辨识特征，看起来仍是同一拍摄对象/同一类场景。',
      '必须输出真实摄影风格：现场或自然光线、真实材质纹理、相机景深，禁止卡通、动漫、插画。',
      '必须做出肉眼可辨的新画面：至少改变机位、构图重心或前景/背景三者中的两项；禁止只改曝光、对比度、饱和度。',
      '不要添加字幕、水印、logo、边框。'
    ],
    'def-i2i'
  ),
  imageT2i: linesToItems(
    [
      '生成一张写实摄影风格的社交媒体配图。',
      '真实相机照片质感，自然光或合理现场光，禁止卡通/动漫/插画。',
      '主体与场景遵守本次「图文理解」的生图策略与文案主题，不要擅自换成无关主体。',
      '主体结构正确，禁止畸形；画面干净，无文字水印。'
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
      '多余肢体',
      '解剖错误',
      '扭曲的身体',
      '重复肢体',
      '文字水印',
      'logo',
      '字幕',
      '无视参考图与理解策略'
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
    title: '保持主体与场景一致',
    content:
      '严格跟随参考图实际主体与场景，并遵守本次图文理解中的生图策略；不要把参考图里没有的主体硬加进画面。',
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

  // 旧版：宠物写真假设，或「禁猫狗/工厂硬规则」——一律换回原则化默认（跟图文理解走）
  const imageJoined = [
    ...prompts.imageI2i,
    ...prompts.imageT2i,
    ...prompts.imageNegative
  ]
    .map((i) => i.text)
    .join('\n')
  const needsImagePromptUpgrade =
    /同一只动物|毛发\/皮肤|猫\/狗等四足|突出面部与毛发|禁止把工厂或产品图改成宠物写真/.test(
      imageJoined
    ) ||
    /严禁添加任何宠物或动物|严禁在成图中添加猫、狗|禁止无故生成猫狗|宠物趴在设备上/.test(
      imageJoined
    ) ||
    (/写实照片重拍/.test(imageJoined) && !/图文理解/.test(imageJoined))
  if (needsImagePromptUpgrade) {
    prompts.imageI2i = defaults.prompts.imageI2i.map((i) => ({ ...i }))
    prompts.imageT2i = defaults.prompts.imageT2i.map((i) => ({ ...i }))
    prompts.imageNegative = defaults.prompts.imageNegative.map((i) => ({ ...i }))
  }

  const textJoined = [...prompts.textPolish, ...prompts.textRewrite].map((i) => i.text).join('\n')
  if (!/图文理解/.test(textJoined)) {
    prompts.textPolish = defaults.prompts.textPolish.map((i) => ({ ...i }))
    prompts.textRewrite = defaults.prompts.textRewrite.map((i) => ({ ...i }))
  }

  let rules = Array.isArray(partial.rules) ? partial.rules : defaults.rules
  rules = rules.map((rule) => {
    if (
      rule.id === 'builtin-i2i-keep-identity' ||
      /另一只动物|换成另一只动物/.test(rule.content)
    ) {
      const fresh = defaults.rules.find((r) => r.id === 'builtin-i2i-keep-identity')
      return fresh ? { ...fresh, enabled: rule.enabled !== false } : rule
    }
    return rule
  })

  return {
    prompts,
    rules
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
