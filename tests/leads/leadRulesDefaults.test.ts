import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LEAD_BUSINESS_RULES,
  LEGACY_MATERNAL_RULES_MARKER,
  mergeLeadSettings
} from '../../src/shared/leadRulesDefaults'

describe('DEFAULT_LEAD_BUSINESS_RULES', () => {
  it('面向宠物用品并含评分口径与同行排除', () => {
    expect(DEFAULT_LEAD_BUSINESS_RULES).toContain('宠物用品')
    expect(DEFAULT_LEAD_BUSINESS_RULES).toContain('80-100')
    expect(DEFAULT_LEAD_BUSINESS_RULES).toContain('同行')
    expect(DEFAULT_LEAD_BUSINESS_RULES).not.toContain(LEGACY_MATERNAL_RULES_MARKER)
    expect(DEFAULT_LEAD_BUSINESS_RULES.length).toBeGreaterThan(100)
  })

  it('把落盘的母婴默认规则迁移为宠物口径', () => {
    const merged = mergeLeadSettings({
      businessRules: `${LEGACY_MATERNAL_RULES_MARKER}……旧文案`
    })
    expect(merged.businessRules).toContain('宠物用品')
    expect(merged.businessRules).not.toContain(LEGACY_MATERNAL_RULES_MARKER)
  })
})
