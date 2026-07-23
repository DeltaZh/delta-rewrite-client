import { useCallback, useEffect, useState } from 'react'
import { AppConfig, DEFAULT_CONFIG, TaskRecord, ThemeId, UsageTotals } from '@shared/types'
import { useMediaLayout } from './hooks/useMediaLayout'
import { Sidebar, PageId } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { SettingsPage } from './components/SettingsPage'
import { LoginPage } from './components/LoginPage'
import { Workbench } from './components/Workbench'
import { HistoryPage } from './components/HistoryPage'
import './styles/themes.css'
import './styles/layout.css'

const emptyUsage = (): UsageTotals => ({
  promptTokens: 0,
  completionTokens: 0,
  imageCalls: 0,
  estimatedCostYuan: 0
})

export default function App(): JSX.Element {
  const layout = useMediaLayout()
  const [page, setPage] = useState<PageId>('workbench')
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG)
  const [hasKey, setHasKey] = useState(false)
  const [sessionUsage, setSessionUsage] = useState<UsageTotals>(emptyUsage())
  const [balanceMessage, setBalanceMessage] = useState('余额以百炼控制台为准')
  const [activeTask, setActiveTask] = useState<TaskRecord | null>(null)
  const [workbenchKey, setWorkbenchKey] = useState(0)

  const refresh = useCallback(async () => {
    const [cfg, key] = await Promise.all([window.api.getConfig(), window.api.hasApiKey()])
    setConfig(cfg)
    setHasKey(key)
    document.documentElement.setAttribute('data-theme', cfg.theme)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const onThemeChange = async (theme: ThemeId) => {
    const cfg = await window.api.setTheme(theme)
    setConfig(cfg)
    document.documentElement.setAttribute('data-theme', theme)
  }

  const shellClass = [
    'app-shell',
    layout === 'medium' ? 'sidebar-collapsed' : '',
    layout === 'narrow' ? 'narrow' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={shellClass}>
      <Sidebar
        page={page}
        collapsed={layout === 'medium'}
        onNavigate={setPage}
        onNewTask={() => {
          setActiveTask(null)
          setWorkbenchKey((k) => k + 1)
          setSessionUsage(emptyUsage())
          setPage('workbench')
        }}
      />
      <main className="main">
        {/* 工作台保持挂载，切换侧栏时不丢粘贴内容与进行中的任务 */}
        <div hidden={page !== 'workbench'} className="page-keep-alive">
          <Workbench
            key={workbenchKey}
            config={config}
            layoutStack={layout !== 'wide'}
            initialTask={activeTask}
            onSessionUsage={setSessionUsage}
            onTotalsRefresh={() => void refresh()}
            onTaskSaved={(task) => setActiveTask(task)}
          />
        </div>
        {page === 'history' ? (
          <HistoryPage
            onOpen={(task) => {
              setActiveTask(task)
              setWorkbenchKey((k) => k + 1)
              setPage('workbench')
            }}
          />
        ) : null}
        {page === 'login' ? <LoginPage /> : null}
        {page === 'settings' ? (
          <SettingsPage
            config={config}
            hasKey={hasKey}
            onSaveKey={async (key) => {
              await window.api.setApiKey(key)
              await refresh()
            }}
            onClearKey={async () => {
              await window.api.clearApiKey()
              await refresh()
            }}
            onSaveConfig={async (partial) => {
              const cfg = await window.api.setConfig(partial)
              setConfig(cfg)
            }}
            onThemeChange={onThemeChange}
          />
        ) : null}
      </main>
      <StatusBar
        sessionUsage={sessionUsage}
        totals={config.usageTotals}
        theme={config.theme}
        onThemeChange={onThemeChange}
        balanceMessage={balanceMessage}
        onRefreshBalance={async () => {
          const res = await window.api.refreshBalance()
          setBalanceMessage(res.message)
        }}
        onOpenConsole={() => {
          window.open('https://bailian.console.aliyun.com/', '_blank')
        }}
      />
    </div>
  )
}
