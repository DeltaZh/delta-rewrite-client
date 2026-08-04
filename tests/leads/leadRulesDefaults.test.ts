import { describe, expect, it } from 'vitest'
import { DEFAULT_LEAD_BUSINESS_RULES } from '../../src/shared/leadRulesDefaults'

describe('DEFAULT_LEAD_BUSINESS_RULES', () => {
  it('包含评分口径与同行排除', () => {
    expect(DEFAULT_LEAD_BUSINESS_RULES).toContain('80-100')
    expect(DEFAULT_LEAD_BUSINESS_RULES).toContain('同行')
    expect(DEFAULT_LEAD_BUSINESS_RULES.length).toBeGreaterThan(100)
  })
})
