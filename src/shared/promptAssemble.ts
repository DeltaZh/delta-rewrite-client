import type { ImageMode, Platform, TextMode } from './types'
import type { ContentBrief } from './contentBrief'
import { briefToPromptBlock } from './contentBrief'
import type { PromptPack, TempPromptRules } from './promptDefaults'
import {
  enabledRuleTexts,
  joinBlocks,
  joinPromptTexts
} from './promptDefaults'

function platformHint(platform?: Platform): string {
  if (platform === 'douyin') {
    return '目标平台是抖音图文：短句、开头钩子、节奏快，适度口语。'
  }
  if (platform === 'xiaohongshu') {
    return '目标平台是小红书：种草感、分段清晰、可适度 emoji，保留关键卖点。'
  }
  return '按中文社交媒体图文习惯写作。'
}

export function assembleTextSystemPrompt(options: {
  pack: PromptPack
  mode: TextMode
  platform?: Platform
  tempText?: string
  brief?: ContentBrief
}): string {
  const key = options.mode === 'polish' ? 'textPolish' : 'textRewrite'
  const scope = options.mode === 'polish' ? 'text_polish' : 'text_rewrite'
  const base = joinPromptTexts(options.pack, key, '\n')
  const saved = enabledRuleTexts(options.pack, scope)
  const temp = (options.tempText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  return joinBlocks([
    base,
    platformHint(options.platform),
    options.brief
      ? `图文理解（必须遵守其中的文案策略）：\n${briefToPromptBlock(options.brief)}`
      : '',
    saved.length ? `补充限定：\n- ${saved.join('\n- ')}` : '',
    temp.length ? `本次临时限定：\n- ${temp.join('\n- ')}` : ''
  ])
}

export function assembleImagePrompts(options: {
  pack: PromptPack
  mode: ImageMode
  hasReference: boolean
  copyHint: string
  variation: string
  temp?: TempPromptRules
  brief?: ContentBrief
}): { positive: string; negative: string } {
  const useI2i = options.hasReference && options.mode !== 't2i'
  const key = useI2i ? 'imageI2i' : 'imageT2i'
  const scope = useI2i ? 'image_i2i' : 'image_t2i'
  const base = joinPromptTexts(options.pack, key, '\n')
  const saved = enabledRuleTexts(options.pack, scope)
  const tempImage = (options.temp?.image || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const negBase = joinPromptTexts(options.pack, 'imageNegative', '，')
  const negSaved = enabledRuleTexts(options.pack, 'image_negative')
  const negTemp = (options.temp?.negative || '')
    .split(/[,\n，]/)
    .map((l) => l.trim())
    .filter(Boolean)

  const briefBlock = options.brief
    ? `图文理解（必须遵守其中的生图策略）：\n${briefToPromptBlock(options.brief)}`
    : ''

  const positive = joinBlocks([
    base,
    `本次构图变化：${options.variation}`,
    briefBlock,
    options.hasReference
      ? `文案卖点摘要（服从生图策略，勿与参考图主体冲突）：${options.copyHint}`
      : `内容氛围参考（不要把文字画进图里；服从生图策略）：${options.copyHint}`,
    saved.length ? `补充限定：\n- ${saved.join('\n- ')}` : '',
    tempImage.length ? `本次临时限定：\n- ${tempImage.join('\n- ')}` : ''
  ])

  const avoidFromBrief = options.brief?.avoid ?? []
  const negative = [negBase, ...negSaved, ...negTemp, ...avoidFromBrief]
    .filter(Boolean)
    .join('，')

  return { positive, negative }
}
