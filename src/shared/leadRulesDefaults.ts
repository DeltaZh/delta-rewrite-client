import type { LeadSettings } from './leads'

export const DEFAULT_LEAD_BUSINESS_RULES = `你是母婴产品获客分析专家。评论来自抖音/小红书笔记或视频评论区，请判断评论者是否为潜在的母婴产品目标客户。

场景说明：
- 内容可能是图文种草、经验分享或短视频；结合笔记/视频标题与评论原文判断。
- 重点看评论者是否本人有带娃/孕期痛点、求助、求推荐；作者本人或纯围观不算线索。

评分口径：
- 80-100：强痛点或强求助，适合优先跟进。
- 60-79：有相关需求但意图不够强，可作为普通线索。
- 1-59：弱相关或信息不足。
- 0：无关、广告、灌水、无法判断。

通用排除：
- 只是在围观、调侃、无关闲聊、纯表情、广告、同行推广、明显不是目标场景的评论，应给低分。
- 同行/抢客话术（一律 0 分，不要当线索）：
  · 以「姐妹」开头或结尾，并搭配探需式提问：有没有动静、头胎还是二胎、胎盘几级、腰疼吗/腰疼不疼、耻骨疼/痛不痛等
  · 仅「姐妹加油」等鼓励语不算同行
  · 拉群/邀约：邀请差不多月份的宝妈一块聊、进群一起交流
  · 导流私信：互关一下聊一聊、互关一下聊、加了互关再聊、主页看置顶、私信发链接
- 典型坏例：「姐妹你有动静了吗」「你腰疼不疼呀，姐妹？」「姐妹你耻骨会疼吗」「姐妹平常耻骨痛不痛啊」「姐妹，我邀请了咱们差不多月份的宝妈一块聊」「我也是头胎 可以互关一下聊一聊」`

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
  }
  return merged
}
