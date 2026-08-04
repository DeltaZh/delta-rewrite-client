import type { Platform } from '../../../shared/types'
import { douyinAdapter } from './douyinAdapter'
import { xiaohongshuAdapter } from './xiaohongshuAdapter'
import type { PlatformLeadAdapter } from './types'

const adapters: PlatformLeadAdapter[] = [douyinAdapter, xiaohongshuAdapter]

/**
 * 手工验收清单（CI 不运行）：
 * 1. 分别登录抖音、小红书后，以一个关键词采集搜索结果和一级评论。
 * 2. 分别粘贴一条抖音、小红书内容链接，确认可解析内容并读取一级评论。
 * 3. 未登录、页面限流或接口结构变化时，确认界面收到可读的中文错误。
 */
export function createPlatformLeadAdapters(): PlatformLeadAdapter[] {
  return [...adapters]
}

export function getPlatformLeadAdapter(platform: Platform): PlatformLeadAdapter {
  const adapter = adapters.find((item) => item.platform === platform)
  if (!adapter) throw new Error('暂不支持该平台的内容采集。')
  return adapter
}

export type { PlatformLeadAdapter } from './types'
