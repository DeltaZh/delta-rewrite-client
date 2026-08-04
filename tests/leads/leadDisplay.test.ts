import { describe, expect, it } from 'vitest'
import { getIntentDisplay } from '../../src/renderer/src/components/leads/leadDisplay'

describe('getIntentDisplay', () => {
  it('80 分及以上展示为高意向', () => {
    expect(getIntentDisplay(80)).toEqual({ label: '高意向', tone: 'high' })
    expect(getIntentDisplay(100)).toEqual({ label: '高意向', tone: 'high' })
  })

  it('60 至 79 分展示为有意向', () => {
    expect(getIntentDisplay(60)).toEqual({ label: '有意向', tone: 'medium' })
    expect(getIntentDisplay(79)).toEqual({ label: '有意向', tone: 'medium' })
  })

  it('60 分以下展示为弱意向', () => {
    expect(getIntentDisplay(0)).toEqual({ label: '弱意向', tone: 'low' })
    expect(getIntentDisplay(59)).toEqual({ label: '弱意向', tone: 'low' })
  })
})
