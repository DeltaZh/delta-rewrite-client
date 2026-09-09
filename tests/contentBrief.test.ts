import { describe, expect, it } from 'vitest'
import {
  createDegradedBrief,
  extractJsonObject,
  formatBriefForDisplay,
  parseContentBrief
} from '../src/shared/contentBrief'

describe('contentBrief', () => {
  it('extracts json from fenced markdown', () => {
    const raw = '说明如下：\n```json\n{"copyTheme":"宠物保健","textStrategy":"保留卖点","imageStrategy":"跟工厂图"}\n```'
    expect(extractJsonObject(raw)).toContain('"copyTheme"')
    const brief = parseContentBrief(raw)
    expect(brief?.copyTheme).toBe('宠物保健')
    expect(brief?.imageStrategy).toContain('工厂')
  })

  it('fills defaults for missing optional fields', () => {
    const brief = parseContentBrief({
      copyTheme: '代工',
      textStrategy: '重写卖点',
      imageStrategy: '跟参考图'
    })
    expect(brief).toMatchObject({
      copyTheme: '代工',
      relation: 'aligned',
      imageSubjects: [],
      avoid: []
    })
  })

  it('returns null for empty garbage', () => {
    expect(parseContentBrief('不是 json')).toBeNull()
    expect(parseContentBrief({})).toBeNull()
  })

  it('creates degraded brief with reference-follow strategy', () => {
    const brief = createDegradedBrief({
      sourceContent: '宠物益生菌代工',
      hasReference: true
    })
    expect(brief.degraded).toBe(true)
    expect(brief.imageStrategy).toMatch(/参考图/)
    expect(brief.relation).toBe('copy_industry_image_scene')
  })

  it('formats display lines for UI', () => {
    const brief = parseContentBrief({
      copyTheme: '益生菌',
      imageSubjects: ['产线'],
      relation: 'copy_industry_image_scene',
      relationNote: '文案行业画面工厂',
      textStrategy: '保留功效卖点',
      imageStrategy: '重拍产线',
      avoid: ['无故加猫狗']
    })!
    const view = formatBriefForDisplay(brief)
    expect(view.title).toBe('图文理解')
    expect(view.lines.some((l) => l.includes('益生菌'))).toBe(true)
    expect(view.lines.some((l) => l.includes('产线'))).toBe(true)
  })
})
