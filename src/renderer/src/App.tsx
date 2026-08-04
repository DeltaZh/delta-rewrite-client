import { useCallback, useEffect, useState } from 'react'
import { AppConfig, DEFAULT_CONFIG, TaskRecord, ThemeId, UsageTotals } from '@shared/types'
import { useMediaLayout } from './hooks/useMediaLayout'
import { Sidebar, PageId } from './components/Sidebar'
import { StatusBar, type CrawlStatusBarInfo } from './components/StatusBar'
import { SettingsPage } from './components/SettingsPage'
import { LoginPage } from './components/LoginPage'
import { Workbench } from './components/Workbench'
import { HistoryPage } from './components/HistoryPage'
import { RulesPage } from './components/RulesPage'
import { CrawlTasksPage } from './components/leads/CrawlTasksPage'
import { LeadCenterPage } from './components/leads/LeadCenterPage'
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
  const [activeTask, setActiveTask] = useState<TaskRecord | null>(null)
  const [workbenchKey, setWorkbenchKey] = useState(0)
  const [workbenchDirty, setWorkbenchDirty] = useState(false)
  const [crawlStatus, setCrawlStatus] = useState<CrawlStatusBarInfo | null>(null)

  const refresh = useCallback(async () => {
    const [cfg, key] = await Promise.all([window.api.getConfig(), window.api.hasApiKey()])
    setConfig(cfg)
    setHasKey(key)
    document.documentElement.setAttribute('data-theme', cfg.theme)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    let disposed = false
    const syncPipeline = async (): Promise<void> => {
      try {
        const state = await window.api.getPipelineState()
        if (disposed) return
        setCrawlStatus((prev) => ({
          busy: state.busy,
          latestMessage: prev?.latestMessage ?? (state.busy ? '采集进行中…' : ''),
          level: prev?.level ?? 'info'
        }))
      } catch {
        // 状态栏进度失败不打断主界面
      }
    }
    void syncPipeline()
    const timer = window.setInterval(() => {
      void syncPipeline()
    }, 2000)
    const off = window.api.onCrawlLog((line) => {
      setCrawlStatus({
        busy: true,
        latestMessage: line.message,
        level: line.level
      })
      void syncPipeline()
    })
    return () => {
      disposed = true
      window.clearInterval(timer)
      off()
    }
  }, [])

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
          if (workbenchDirty || activeTask) {
            const ok = window.confirm(
              '确定开始新任务？\n当前工作台中的素材、结果和未保存改动将被清空。'
            )
            if (!ok) return
          }
          setActiveTask(null)
          setWorkbenchDirty(false)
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
            onConfigRefresh={() => void refresh()}
            onTaskSaved={(task) => setActiveTask(task)}
            onDirtyChange={setWorkbenchDirty}
            onOpenRules={() => setPage('rules')}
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
        {/* 采集页保持挂载，切换菜单不丢运行日志；底部状态栏另有全局进度 */}
        <div hidden={page !== 'crawlTasks'} className="page-keep-alive">
          <CrawlTasksPage
            active={page === 'crawlTasks'}
            onOpenLogin={() => setPage('login')}
          />
        </div>
        {page === 'leadCenter' ? (
          <LeadCenterPage onOpenCrawlTasks={() => setPage('crawlTasks')} />
        ) : null}
        {page === 'login' ? <LoginPage /> : null}
        {page === 'rules' ? (
          <RulesPage
            config={config}
            onSave={async (promptPack) => {
              const cfg = await window.api.setConfig({ promptPack })
              setConfig(cfg)
            }}
          />
        ) : null}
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
            onConfigRefresh={() => void refresh()}
            onThemeChange={onThemeChange}
          />
        ) : null}
      </main>
      <StatusBar
        theme={config.theme}
        onThemeChange={onThemeChange}
        crawlStatus={crawlStatus}
        onOpenCrawlTasks={() => setPage('crawlTasks')}
      />
    </div>
  )
}
