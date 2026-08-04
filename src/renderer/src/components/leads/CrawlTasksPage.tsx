import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_LEAD_SETTINGS,
  type CrawlPlatform,
  type CrawlRunLogLine,
  type CrawlTask,
  type CrawlTaskStatus,
  type LeadSettings
} from '@shared/types'
import {
  buildCrawlTask,
  findInvalidCrawlTaskUrls,
  type CrawlTaskFormValues
} from './crawlTaskForm'

interface PipelineState {
  runningTaskId: string | null
  status: string
  busy: boolean
}

interface LoginStates {
  douyin: boolean
  xiaohongshu: boolean
}

const PLATFORM_LABELS: Record<CrawlPlatform, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书',
  both: '抖音和小红书'
}

const STATUS_LABELS: Record<CrawlTaskStatus, string> = {
  idle: '待开始',
  running: '采集中',
  paused: '已暂停',
  done: '已完成',
  error: '需处理'
}

function createForm(settings: LeadSettings, task?: CrawlTask): CrawlTaskFormValues {
  return {
    platform: task?.platform ?? 'douyin',
    keywordsText: task?.keywords.join('\n') ?? '',
    urlsText: task?.urls.join('\n') ?? '',
    maxNotesPerKeyword: String(
      task?.maxNotesPerKeyword ?? settings.defaultMaxNotesPerKeyword
    ),
    maxCommentsPerNote: String(
      task?.maxCommentsPerNote ?? settings.defaultMaxCommentsPerNote
    ),
    minIntentScore: String(task?.minIntentScore ?? settings.defaultMinIntentScore),
    scheduleEnabled: task?.scheduleEnabled ?? false,
    scheduleIntervalMinutes: String(
      task?.scheduleIntervalMinutes ?? settings.defaultScheduleIntervalMinutes
    )
  }
}

function requiredPlatforms(platform: CrawlPlatform): (keyof LoginStates)[] {
  return platform === 'both' ? ['douyin', 'xiaohongshu'] : [platform]
}

function taskTitle(task: CrawlTask): string {
  return task.keywords[0] || task.urls[0] || '未命名任务'
}

function formatTime(value?: string): string {
  if (!value) return '尚未运行'
  return new Date(value).toLocaleString()
}

export function CrawlTasksPage(props: { onOpenLogin?: () => void }): JSX.Element {
  const [settings, setSettings] = useState<LeadSettings>(DEFAULT_LEAD_SETTINGS)
  const [tasks, setTasks] = useState<CrawlTask[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<CrawlTaskFormValues>(() =>
    createForm(DEFAULT_LEAD_SETTINGS)
  )
  const [pipeline, setPipeline] = useState<PipelineState>({
    runningTaskId: null,
    status: 'idle',
    busy: false
  })
  const [logins, setLogins] = useState<LoginStates>({
    douyin: false,
    xiaohongshu: false
  })
  const [logs, setLogs] = useState<Array<CrawlRunLogLine & { taskId: string }>>([])
  const [pendingAnalysisCount, setPendingAnalysisCount] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const refresh = useCallback(async () => {
    const [nextTasks, nextPipeline, config, douyin, xiaohongshu, pendingCount] = await Promise.all([
      window.api.listCrawlTasks(),
      window.api.getPipelineState(),
      window.api.getConfig(),
      window.api.loginStatus('douyin'),
      window.api.loginStatus('xiaohongshu'),
      window.api.getPendingAnalysisCount()
    ])
    setTasks(nextTasks)
    setPipeline(nextPipeline)
    setSettings(config.leadSettings)
    setLogins({
      douyin: douyin.loggedIn,
      xiaohongshu: xiaohongshu.loggedIn
    })
    setPendingAnalysisCount(pendingCount)
    return { nextTasks, settings: config.leadSettings }
  }, [])

  useEffect(() => {
    void refresh()
      .then(({ nextTasks, settings: nextSettings }) => {
        if (nextTasks.length > 0) {
          setSelectedId(nextTasks[0].id)
          setForm(createForm(nextSettings, nextTasks[0]))
        } else {
          setForm(createForm(nextSettings))
        }
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setLoading(false))
  }, [refresh])

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    const schedulePipelineRefresh = (): void => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        void window.api
          .getPipelineState()
          .then(setPipeline)
          .catch(() => {
            /* 日志刷新失败不打断采集展示 */
          })
        void window.api
          .listCrawlTasks()
          .then(setTasks)
          .catch(() => {
            /* 任务列表刷新失败不打断采集展示 */
          })
      }, 300)
    }

    const off = window.api.onCrawlLog((line) => {
      setLogs((previous) => [...previous.slice(-299), line])
      schedulePipelineRefresh()
    })
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      off()
    }
  }, [])

  const hasScheduledTask = tasks.some((task) => task.scheduleEnabled)

  useEffect(() => {
    if (!pipeline.busy && !hasScheduledTask) return

    const timer = setInterval(() => {
      void refresh().catch(() => {
        /* 轮询失败下次再试 */
      })
    }, 2000)
    return () => clearInterval(timer)
  }, [hasScheduledTask, pipeline.busy, refresh])

  const selectedTask = useMemo(
    () => tasks.find((task) => task.id === selectedId),
    [selectedId, tasks]
  )
  const invalidUrls = useMemo(() => findInvalidCrawlTaskUrls(form.urlsText), [form.urlsText])
  const hasInput = Boolean(form.keywordsText.trim() || form.urlsText.trim())
  const missingLoginPlatforms = requiredPlatforms(form.platform).filter(
    (platform) => !logins[platform]
  )
  const startDisabled =
    loading || saving || pipeline.busy || !hasInput || invalidUrls.length > 0 ||
    missingLoginPlatforms.length > 0
  const startButtonLabel = pipeline.busy
    ? pipeline.runningTaskId === selectedId
      ? '正在采集…'
      : '其他任务正在采集'
    : '开始采集'

  function updateForm<K extends keyof CrawlTaskFormValues>(
    key: K,
    value: CrawlTaskFormValues[K]
  ): void {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function selectTask(task: CrawlTask): void {
    setSelectedId(task.id)
    setForm(createForm(settings, task))
    setError('')
    setMessage('')
  }

  function createNewTask(): void {
    setSelectedId(null)
    setForm(createForm(settings))
    setError('')
    setMessage('已新建空白配置，填写后保存即可。')
  }

  async function saveCurrent(): Promise<CrawlTask | null> {
    setError('')
    setMessage('')
    if (!hasInput) {
      setError('关键词和内容链接至少填写一项。')
      return null
    }
    if (invalidUrls.length > 0) {
      setError('请先修改无法识别的内容链接。')
      return null
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const task = buildCrawlTask(form, {
        id: selectedTask?.id ?? crypto.randomUUID(),
        now,
        existing: selectedTask
      })
      const saved = await window.api.saveCrawlTask(task)
      const nextTasks = await window.api.listCrawlTasks()
      setTasks(nextTasks)
      setSelectedId(saved.id)
      setForm(createForm(settings, saved))
      setMessage('任务配置已保存。')
      return saved
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      return null
    } finally {
      setSaving(false)
    }
  }

  async function startCurrent(): Promise<void> {
    const task = await saveCurrent()
    if (!task) return
    setError('')
    setMessage('')
    setLogs((previous) => previous.filter((line) => line.taskId !== task.id))
    try {
      await window.api.startCrawlTask(task.id)
      setMessage('采集已开始，可在下方查看进度。')
      setPipeline({ runningTaskId: task.id, status: 'running', busy: true })
    } catch (reason) {
      setMessage('')
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      await refresh()
    }
  }

  async function pauseRunning(): Promise<void> {
    setError('')
    try {
      await window.api.pauseCrawlTask()
      setMessage('已请求暂停，当前步骤结束后会停下。')
    } catch (reason) {
      setMessage('')
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      await refresh()
    }
  }

  async function stopRunning(): Promise<void> {
    setError('')
    try {
      await window.api.stopCrawlTask()
      setMessage('已请求停止，当前步骤结束后会停下。')
    } catch (reason) {
      setMessage('')
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      await refresh()
    }
  }

  async function retryPending(): Promise<void> {
    setError('')
    setMessage('')
    setLogs((previous) => previous.filter((line) => line.taskId !== 'pending'))
    try {
      await window.api.retryPendingAnalysis()
      setMessage('待分析记录已重试，请在下方查看处理结果。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      await refresh()
    }
  }

  async function removeSelected(): Promise<void> {
    if (!selectedTask || pipeline.runningTaskId === selectedTask.id) return
    if (!window.confirm(`确定删除任务「${taskTitle(selectedTask)}」吗？`)) return
    try {
      await window.api.deleteCrawlTask(selectedTask.id)
      const nextTasks = await window.api.listCrawlTasks()
      setTasks(nextTasks)
      const next = nextTasks[0]
      setSelectedId(next?.id ?? null)
      setForm(createForm(settings, next))
      setMessage('任务已删除。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  const visibleLogs = logs.filter(
    (line) => line.taskId === 'pending' || line.taskId === (pipeline.runningTaskId ?? selectedId)
  )

  return (
    <div className="crawl-page">
      <header className="crawl-page__header">
        <div>
          <h2>采集任务</h2>
          <p className="muted">保存多组采集配置，需要时任选一组开始；同一时间只运行一组。</p>
        </div>
        <button className="ghost" type="button" onClick={createNewTask}>
          新建任务
        </button>
      </header>

      <div className="crawl-layout">
        <aside className="settings-card crawl-task-list">
          <h3 className="settings-card__title">已保存任务</h3>
          {loading ? <p className="muted">正在读取任务…</p> : null}
          {!loading && tasks.length === 0 ? (
            <p className="muted crawl-empty">还没有任务，先在右侧填写并保存。</p>
          ) : null}
          {tasks.map((task) => (
            <button
              className={`crawl-task-item ${selectedId === task.id ? 'active' : ''}`}
              type="button"
              key={task.id}
              onClick={() => selectTask(task)}
            >
              <span className="crawl-task-item__head">
                <strong>{taskTitle(task)}</strong>
                <span className={`crawl-status crawl-status--${task.status}`}>
                  {STATUS_LABELS[task.status]}
                </span>
              </span>
              <span>{PLATFORM_LABELS[task.platform]}</span>
              <span>{task.keywords.length} 个关键词 · {task.urls.length} 条链接</span>
              <span>上次运行：{formatTime(task.lastRunAt)}</span>
            </button>
          ))}
        </aside>

        <main className="settings-card crawl-editor">
          <div className="settings-card__head">
            <div>
              <h3 className="settings-card__title">
                {selectedTask ? '编辑任务' : '新任务'}
              </h3>
              <p className="muted settings-card__desc">关键词和内容链接至少填写一项。</p>
            </div>
            {selectedTask ? (
              <button
                className="ghost"
                type="button"
                disabled={pipeline.runningTaskId === selectedTask.id}
                onClick={() => void removeSelected()}
              >
                删除
              </button>
            ) : null}
          </div>

          <label className="field">
            <span>采集平台</span>
            <select
              value={form.platform}
              onChange={(event) => updateForm('platform', event.target.value as CrawlPlatform)}
            >
              <option value="douyin">抖音</option>
              <option value="xiaohongshu">小红书</option>
              <option value="both">抖音和小红书</option>
            </select>
          </label>

          <div className="crawl-input-grid">
            <label className="field">
              <span>搜索关键词</span>
              <textarea
                value={form.keywordsText}
                onChange={(event) => updateForm('keywordsText', event.target.value)}
                placeholder={'一行一个，例如：\n宝宝红屁屁\n纸尿裤推荐'}
              />
              <span className="field-hint">会按关键词查找内容，再从评论中筛选潜在线索。</span>
            </label>
            <label className="field">
              <span>指定内容链接</span>
              <textarea
                value={form.urlsText}
                onChange={(event) => updateForm('urlsText', event.target.value)}
                placeholder={'一行一个，支持抖音和小红书内容链接'}
              />
              {invalidUrls.length > 0 ? (
                <span className="error">
                  无法识别：{invalidUrls.slice(0, 2).join('；')}
                  {invalidUrls.length > 2 ? ` 等 ${invalidUrls.length} 条` : ''}
                </span>
              ) : (
                <span className="field-hint">可只填链接，不填关键词。</span>
              )}
            </label>
          </div>

          <div className="crawl-number-grid">
            <label className="field">
              <span>每个关键词最多内容数</span>
              <input
                type="number"
                min={1}
                max={50}
                value={form.maxNotesPerKeyword}
                onChange={(event) => updateForm('maxNotesPerKeyword', event.target.value)}
              />
            </label>
            <label className="field">
              <span>每条内容最多评论数</span>
              <input
                type="number"
                min={1}
                max={200}
                value={form.maxCommentsPerNote}
                onChange={(event) => updateForm('maxCommentsPerNote', event.target.value)}
              />
            </label>
            <label className="field">
              <span>最低意向分</span>
              <input
                type="number"
                min={0}
                max={100}
                value={form.minIntentScore}
                onChange={(event) => updateForm('minIntentScore', event.target.value)}
              />
              <span className="field-hint">只保留达到该分数的潜在线索，分数越高越严格。</span>
            </label>
          </div>

          <div className="crawl-schedule">
            <label className="backup-check">
              <input
                type="checkbox"
                checked={form.scheduleEnabled}
                onChange={(event) => updateForm('scheduleEnabled', event.target.checked)}
              />
              <span>定时重复采集</span>
            </label>
            <label className="backup-interval">
              <span>间隔（分钟）</span>
              <input
                type="number"
                min={15}
                disabled={!form.scheduleEnabled}
                value={form.scheduleIntervalMinutes}
                onChange={(event) => updateForm('scheduleIntervalMinutes', event.target.value)}
              />
            </label>
          </div>

          {missingLoginPlatforms.length > 0 ? (
            <div className="crawl-login-tip">
              <span>
                {missingLoginPlatforms.map((platform) => PLATFORM_LABELS[platform]).join('、')}
                尚未登录，登录后才能开始采集。
              </span>
              {props.onOpenLogin ? (
                <button className="ghost" type="button" onClick={props.onOpenLogin}>
                  去平台登录
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="settings-actions crawl-actions">
            <button
              className="ghost"
              type="button"
              disabled={loading || saving || pipeline.runningTaskId === selectedId}
              onClick={() => void saveCurrent()}
            >
              {saving ? '保存中…' : '保存配置'}
            </button>
            <button
              className="primary"
              type="button"
              disabled={startDisabled}
              onClick={() => void startCurrent()}
            >
              {startButtonLabel}
            </button>
            <button
              className="ghost"
              type="button"
              disabled={!pipeline.runningTaskId || pipeline.status !== 'running'}
              onClick={() => void pauseRunning()}
            >
              暂停
            </button>
            <button
              className="ghost"
              type="button"
              disabled={!pipeline.runningTaskId}
              onClick={() => void stopRunning()}
            >
              停止
            </button>
            <button
              className="ghost"
              type="button"
              disabled={pipeline.busy || pendingAnalysisCount === 0}
              onClick={() => void retryPending()}
            >
              重试待分析（{pendingAnalysisCount}）
            </button>
          </div>

          {message ? <p className="settings-toast muted">{message}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </main>
      </div>

      <section className="settings-card crawl-log-card">
        <div className="settings-card__head">
          <div>
            <h3 className="settings-card__title">采集进度</h3>
            <p className="muted settings-card__desc">这里会显示当前任务的运行情况。</p>
          </div>
          <button className="ghost" type="button" onClick={() => setLogs([])}>
            清空
          </button>
        </div>
        <div className="crawl-log" role="log" aria-live="polite">
          {visibleLogs.length === 0 ? (
            <p className="muted">开始采集后，进度会显示在这里。</p>
          ) : (
            visibleLogs.map((line, index) => (
              <div className={`crawl-log__line crawl-log__line--${line.level}`} key={`${line.at}-${index}`}>
                <time>{new Date(line.at).toLocaleTimeString()}</time>
                <span>{line.message}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  )
}
