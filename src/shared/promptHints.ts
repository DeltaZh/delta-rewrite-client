import type { PromptKey, RuleScope } from './promptDefaults'

/** 各 Tab 下「添加提示词」参考 */
export const PROMPT_ITEM_HINTS: Record<PromptKey, string[]> = {
  textPolish: [
    '保留事实与卖点，句子更通顺',
    '把书面语改成口语',
    '只输出正文，不要解释'
  ],
  textRewrite: [
    '开头要有钩子，短句为主',
    '避免逐句照抄独特金句',
    '结尾给行动号召，不要解释'
  ],
  imageI2i: [
    '写实照片重拍，禁止只调色',
    '保留同一主体身份特征',
    '必须换机位或姿态或背景'
  ],
  imageT2i: [
    '写实摄影风，自然光',
    '禁止卡通/动漫/插画',
    '画面干净，无文字水印'
  ],
  imageNegative: ['卡通', '六条腿', '文字水印', '模糊', '畸形']
}

/** 各 Tab 下「添加限定词」参考 */
export const RULE_HINTS: Record<RuleScope, string[]> = {
  text_polish: [
    '更口语，像朋友聊天',
    '删掉夸张广告词',
    '控制在 200 字以内',
    '保留价格与规格数字不改'
  ],
  text_rewrite: [
    '开头用疑问句钩子',
    '分段，每段不超过两句',
    '结尾加 3 个话题标签',
    '突出使用场景，少夸产品参数'
  ],
  image_i2i: [
    '保持写实，禁止卡通',
    '换成侧卧姿态',
    '背景换成干净桌面',
    '同一主体，换俯视机位'
  ],
  image_t2i: [
    '自然窗光，浅景深',
    '竖图构图，主体偏上',
    '生活感，不要棚拍灯效',
    '画面留白给文案区'
  ],
  image_negative: [
    '六条腿，多余肢体',
    '卡通，二次元',
    '文字水印，logo',
    '模糊，低分辨率'
  ]
}

export const TEMP_RULE_PLACEHOLDERS = {
  text: RULE_HINTS.text_rewrite.slice(0, 3).join('\n'),
  image: RULE_HINTS.image_i2i.slice(0, 3).join('\n'),
  negative: RULE_HINTS.image_negative.slice(0, 3).join('，')
}
