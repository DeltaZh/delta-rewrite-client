import { UsageTotals } from '@shared/types'
import { ThemeSwitcher } from './ThemeSwitcher'
import { ThemeId } from '@shared/types'

export function StatusBar(props: {
  sessionUsage: UsageTotals
  totals: UsageTotals
  theme: ThemeId
  onThemeChange: (theme: ThemeId) => void
  onRefreshBalance: () => void
  onOpenConsole: () => void
  balanceMessage?: string
}): JSX.Element {
  return (
    <footer className="status-bar">
      <span>
        本次 {props.sessionUsage.promptTokens + props.sessionUsage.completionTokens} tok · 图{' '}
        {props.sessionUsage.imageCalls} · ≈¥{props.sessionUsage.estimatedCostYuan.toFixed(3)}
      </span>
      <span>
        累计 {props.totals.promptTokens + props.totals.completionTokens} tok · 图{' '}
        {props.totals.imageCalls} · ≈¥{props.totals.estimatedCostYuan.toFixed(3)}
      </span>
      <button className="ghost" onClick={props.onRefreshBalance}>
        查询余额说明
      </button>
      <button className="ghost" onClick={props.onOpenConsole}>
        打开控制台
      </button>
      {props.balanceMessage ? <span title={props.balanceMessage}>{props.balanceMessage}</span> : null}
      <div style={{ marginLeft: 'auto' }}>
        <ThemeSwitcher value={props.theme} onChange={props.onThemeChange} />
      </div>
    </footer>
  )
}
