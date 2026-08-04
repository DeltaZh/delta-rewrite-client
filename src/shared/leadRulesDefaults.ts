import type { LeadSettings } from './leads'

export const DEFAULT_LEAD_BUSINESS_RULES = `你是宠物用品获客分析专家。评论来自抖音/小红书笔记或视频评论区，请判断评论者是否为潜在的宠物用品目标客户。

场景说明：
- 内容可能是养宠日常、用品测评、就医养护、开箱种草或短视频；结合标题/正文摘要与评论原文判断。
- 重点看评论者是否本人养宠（猫狗等），并有选购、替换、对比、求助推荐等真实需求；作者本人或纯围观不算线索。

评分口径：
- 80-100：强需求或强求助，适合优先跟进（如求推荐猫粮/狗粮、猫砂结团差怎么办、狗厕所怎么选、皮肤病用什么药浴）。
- 60-79：有养宠相关需求但意图不够强，可作为普通线索。
- 1-59：弱相关或信息不足。
- 0：无关、广告、灌水、无法判断。

通用排除：
- 只是在围观、调侃、晒宠闲聊、纯表情、广告、同行推广、明显不是购宠用品场景的评论，应给低分。
- 同行/抢客话术（一律 0 分，不要当线索）：
  · 互关引流：互关一下聊、加了互关再聊、主页看置顶、私信发链接
  · 拉群/邀约：进群领优惠、加群一起交流、私我发链接
  · 明显广告口吻：大量型号堆砌却无真实养宠痛点
- 典型坏例：「互关一下我发你同款链接」「主页置顶有优惠」「进群领猫粮试用」`

/** 旧版母婴默认规则特征：用于把已落盘的母婴默认口径迁移到宠物口径。 */
export const LEGACY_MATERNAL_RULES_MARKER = '母婴产品获客分析专家'

export const DEFAULT_LEAD_SETTINGS: LeadSettings = {
  businessRules: DEFAULT_LEAD_BUSINESS_RULES,
  requestIntervalMs: 10000,
  defaultMinIntentScore: 60,
  defaultMaxNotesPerKeyword: 10,
  defaultMaxCommentsPerNote: 50,
  defaultScheduleIntervalMinutes: 60
}

export function mergeLeadSettings(partial?: Partial<LeadSettings> | null): LeadSettings {
  const merged: LeadSettings = {
    ...DEFAULT_LEAD_SETTINGS,
    ...(partial ?? {})
  }
  if (!merged.businessRules.trim()) {
    merged.businessRules = DEFAULT_LEAD_BUSINESS_RULES
  } else if (merged.businessRules.includes(LEGACY_MATERNAL_RULES_MARKER)) {
    // 尚未自定义业务时，把一期母婴默认文案迁到宠物用品口径
    merged.businessRules = DEFAULT_LEAD_BUSINESS_RULES
  }
  return merged
}
