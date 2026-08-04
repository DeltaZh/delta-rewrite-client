import { describe, expect, it } from 'vitest'
import { isDouyinLoginCookies, isXiaohongshuLoginCookies } from '../../src/shared/loginCookies'

describe('login cookie detection', () => {
  it('抖音需 sessionid，不因 uid 误判', () => {
    expect(isDouyinLoginCookies([{ name: 'uid', value: '1' }])).toBe(false)
    expect(isDouyinLoginCookies([{ name: 'sessionid', value: 'abc' }])).toBe(true)
    expect(isDouyinLoginCookies([{ name: 'sessionid_ss', value: 'abc' }])).toBe(true)
  })

  it('小红书需 web_session，并配合 a1 或 id_token', () => {
    expect(isXiaohongshuLoginCookies([{ name: 'web_session', value: 's' }])).toBe(false)
    expect(isXiaohongshuLoginCookies([{ name: 'a1', value: 'd' }])).toBe(false)
    expect(
      isXiaohongshuLoginCookies([
        { name: 'web_session', value: 's' },
        { name: 'a1', value: 'd' }
      ])
    ).toBe(true)
    expect(
      isXiaohongshuLoginCookies([
        { name: 'web_session', value: 's' },
        { name: 'id_token', value: 't' }
      ])
    ).toBe(true)
  })
})
