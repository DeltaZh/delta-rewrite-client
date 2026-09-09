import { describe, expect, it } from 'vitest'
import type { ContentBrief } from '../src/shared/contentBrief'
import { assembleImagePrompts, assembleTextSystemPrompt } from '../src/shared/promptAssemble'
import { createDefaultPromptPack } from '../src/shared/promptDefaults'

const sampleBrief: ContentBrief = {
  copyTheme: '宠物益生菌代工',
  imageSubjects: ['工厂产线', '包材'],
  relation: 'copy_industry_image_scene',
  relationNote: '文案谈宠物，画面是工厂',
  textStrategy: '保留代工卖点',
  imageStrategy: '重拍产线与包材，不要加宠物',
  avoid: ['无故添加猫狗', '宠物特写']
}

describe('promptAssemble with brief', () => {
  it('injects text strategy into system prompt', () => {
    const system = assembleTextSystemPrompt({
      pack: createDefaultPromptPack(),
      mode: 'rewrite',
      brief: sampleBrief
    })
    expect(system).toContain('保留代工卖点')
    expect(system).toContain('图文理解')
  })

  it('injects image strategy and dynamic avoid, without global pet blacklist', () => {
    const { positive, negative } = assembleImagePrompts({
      pack: createDefaultPromptPack(),
      mode: 'mixed',
      hasReference: true,
      copyHint: '益生菌',
      variation: '换机位',
      brief: sampleBrief
    })
    expect(positive).toContain('重拍产线与包材')
    expect(negative).toContain('无故添加猫狗')
    expect(negative).not.toMatch(/柯基，金毛，宠物，毛孩子/)
  })

  it('default negative pack has no fixed cat/dog list', () => {
    const pack = createDefaultPromptPack()
    const joined = pack.prompts.imageNegative.map((i) => i.text).join('，')
    expect(joined).not.toContain('柯基')
    expect(joined).toContain('卡通')
  })
})
