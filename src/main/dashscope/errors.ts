export function mapProviderError(
  status: number,
  body: string,
  kind: '文本' | '生图' | '图文理解' = '文本'
): string {
  if (status === 401) return 'API Key 无效，请检查设置'
  if (status === 429) return '请求过于频繁或额度受限，请稍后重试'

  if (/Free quota exhausted|use free tier only/i.test(body)) {
    return [
      '免费额度已用尽。',
      '请到「设置」打开百炼控制台：关闭「仅使用免费额度」或充值后，再使用付费调用。'
    ].join('')
  }

  if (/Arrearage|Insufficient|balance/i.test(body)) {
    return '账户余额不足，请到「设置」中打开百炼控制台充值后再试'
  }

  return `${kind}接口错误 (${status}): ${body.slice(0, 180)}`
}
