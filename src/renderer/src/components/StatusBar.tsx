import { UsageTotals, ThemeId } from '@shared/types'
import { ThemeSwitcher } from './ThemeSwitcher'

export function StatusBar(props: {
  sessionUsage: UsageTotals
  totals: UsageTotals
  theme: ThemeId
  onThemeChange: (theme: ThemeId) => void
}): JSX.Element {
  return (
    <footer className="status-bar">
      <div className="status-bar-main">
        <span>
          本次 {props.sessionUsage.promptTokens + props.sessionUsage.completionTokens} tok · 图{' '}
          {props.sessionUsage.imageCalls} · ≈¥{props.sessionUsage.estimatedCostYuan.toFixed(3)}
        </span>
        <span>
          累计 {props.totals.promptTokens + props.totals.completionTokens} tok · 图{' '}
          {props.totals.imageCalls} · ≈¥{props.totals.estimatedCostYuan.toFixed(3)}
        </span>
        <span className="muted" title="以阿里云账单为准，此处为本地估算">
          费用为本地估算
        </span>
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
