import { ThemeId } from '@shared/types'
import { ThemeSwitcher } from './ThemeSwitcher'

export type CrawlStatusBarInfo = {
  busy: boolean
  latestMessage: string
  level: 'info' | 'warn' | 'error'
}

export function StatusBar(props: {
  theme: ThemeId
  onThemeChange: (theme: ThemeId) => void
  crawlStatus?: CrawlStatusBarInfo | null
  onOpenCrawlTasks?: () => void
}): JSX.Element {
  const crawl = props.crawlStatus
  const showCrawl = Boolean(crawl && (crawl.busy || crawl.latestMessage))

  return (
    <footer className="status-bar">
      <div className="status-bar-main">
        {showCrawl && crawl ? (
          <button
            type="button"
            className={`status-crawl status-crawl--${crawl.level}${crawl.busy ? ' status-crawl--busy' : ''}`}
            title={crawl.latestMessage}
            onClick={() => props.onOpenCrawlTasks?.()}
          >
            <span className="status-crawl__label">{crawl.busy ? '采集中' : '采集'}</span>
            <span className="status-crawl__msg">{crawl.latestMessage || '正在准备…'}</span>
          </button>
        ) : (
          <span className="muted">就绪</span>
        )}
        <div style={{ marginLeft: 'auto' }}>
          <ThemeSwitcher value={props.theme} onChange={props.onThemeChange} />
        </div>
      </div>
      <div className="status-bar-legal">
        <span>
          免责声明：本软件生成内容由 AI
          模型产出，可能不准确或不适用；用户须自行核验，并遵守抖音/小红书等平台规则与相关法律法规。因使用本软件产生的模型调用费用、账号风险及发布后果由用户自行承担。
        </span>
      </div>
    </footer>
  )
}
