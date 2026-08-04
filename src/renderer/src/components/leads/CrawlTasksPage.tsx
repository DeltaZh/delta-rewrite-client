import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  COMMENT_SORT_LABELS,
  COMMENT_SORT_OPTIONS,
  CONTENT_SORT_LABELS,
  CONTENT_SORT_OPTIONS,
  type CommentSortMode,
  type ContentSortMode
} from '@shared/crawlSort'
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
    platform: task?.platform ?? 'xiaohongshu',
    keywordsText: task?.keywords.join('\n') ?? '',
    urlsText: task?.urls.join('\n') ?? '',
    maxNotesPerKeyword: String(
      task?.maxNotesPerKeyword ?? settings.defaultMaxNotesPerKeyword
    ),
    maxCommentsPerNote: String(
      task?.maxCommentsPerNote ?? settings.defaultMaxCommentsPerNote
    ),
    minIntentScore: String(task?.minIntentScore ?? settings.defaultMinIntentScore),
    contentSort: task?.contentSort ?? 'general',
    commentSort: task?.commentSort ?? 'default',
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

function formSnapshot(values: CrawlTaskFormValues): string {
  return JSON.stringify(values)
}

export function CrawlTasksPage(props: {
  active?: boolean
  onOpenLogin?: () => void
}): JSX.Element {
  const [settings, setSettings] = useState<LeadSettings>(DEFAULT_LEAD_SETTINGS)
  const [tasks, setTasks] = useState<CrawlTask[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<CrawlTaskFormValues>(() =>
    createForm(DEFAULT_LEAD_SETTINGS)
  )
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    formSnapshot(createForm(DEFAULT_LEAD_SETTINGS))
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
  const [initialized, setInitialized] = useState(false)

  const refreshLogins = useCallback(async (): Promise<LoginStates> => {
    const [douyin, xiaohongshu] = await Promise.all([
      window.api.loginStatus('douyin'),
      window.api.loginStatus('xiaohongshu')
    ])
    const next = {
      douyin: douyin.loggedIn,
      xiaohongshu: xiaohongshu.loggedIn
    }
    setLogins(next)
    return next
  }, [])

  const refresh = useCallback(async () => {
    const [nextTasks, nextPipeline, config, nextLogins, pendingCount] = await Promise.all([
      window.api.listCrawlTasks(),
      window.api.getPipelineState(),
      window.api.getConfig(),
      refreshLogins(),
      window.api.getPendingAnalysisCount()
    ])
    setTasks(nextTasks)
    setPipeline(nextPipeline)
    setSettings(config.leadSettings)
    setPendingAnalysisCount(pendingCount)
    return { nextTasks, settings: config.leadSettings, logins: nextLogins }
  }, [refreshLogins])

  useEffect(() => {
    void refresh()
      .then(({ nextTasks, settings: nextSettings }) => {
        if (initialized) return
        if (nextTasks.length > 0) {
          setSelectedId(nextTasks[0].id)
          const nextForm = createForm(nextSettings, nextTasks[0])
          setForm(nextForm)
          setSavedSnapshot(formSnapshot(nextForm))
        } else {
          const nextForm = createForm(nextSettings)
          setForm(nextForm)
          setSavedSnapshot(formSnapshot(nextForm))
        }
        setInitialized(true)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setLoading(false))
  }, [initialized, refresh])

  // 采集页 keep-alive：切回本页时刷新登录态，避免「已登录仍提示未登录」
  useEffect(() => {
    if (!props.active) return
    void refreshLogins().catch(() => {
      /* 登录态刷新失败不打断编辑 */
    })
  }, [props.active, refreshLogins])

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
  const isNewTask = selectedId == null
  const isDirty = formSnapshot(form) !== savedSnapshot
  const invalidUrls = useMemo(() => findInvalidCrawlTaskUrls(form.urlsText), [form.urlsText])
  const hasInput = Boolean(form.keywordsText.trim() || form.urlsText.trim())
  const missingLoginPlatforms = requiredPlatforms(form.platform).filter(
    (platform) => !logins[platform]
  )
  // 仅当「正在编辑的任务」本身在采集时禁用保存；新建(selectedId=null)绝不能因 runningTaskId=null 被误禁用
  const editingRunningTask =
    selectedId != null && pipeline.runningTaskId != null && pipeline.runningTaskId === selectedId
  const saveDisabled = loading || saving || editingRunningTask
  const startDisabled =
    loading || saving || pipeline.busy || !hasInput || invalidUrls.length > 0 ||
    missingLoginPlatforms.length > 0
  const startButtonLabel = pipeline.busy
    ? pipeline.runningTaskId === selectedId
      ? '正在采集…'
      : '其他任务正在采集'
    : '开始采集'
  const saveButtonLabel = saving
    ? '保存中…'
    : isNewTask
      ? '保存新任务'
      : '保存修改'

  function updateForm<K extends keyof CrawlTaskFormValues>(
    key: K,
    value: CrawlTaskFormValues[K]
  ): void {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function confirmLeaveDirty(): boolean {
    if (!isDirty) return true
    return window.confirm('当前内容尚未保存，确定离开并丢弃修改吗？')
  }

  function selectTask(task: CrawlTask): void {
    if (task.id === selectedId) return
    if (!confirmLeaveDirty()) return
    setSelectedId(task.id)
    const nextForm = createForm(settings, task)
    setForm(nextForm)
    setSavedSnapshot(formSnapshot(nextForm))
    setError('')
    setMessage('')
  }

  function createNewTask(): void {
    if (isNewTask && !isDirty) {
      setMessage('已在新建模式，填写右侧内容后点「保存新任务」即可。')
      return
    }
    if (!confirmLeaveDirty()) return
    setSelectedId(null)
    const nextForm = createForm(settings)
    setForm(nextForm)
    setSavedSnapshot(formSnapshot(nextForm))
    setError('')
    setMessage('已进入新建模式：保存后会出现在左侧列表，不会改动已有任务。')
  }

  async function saveCurrent(options?: { asNew?: boolean }): Promise<CrawlTask | null> {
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
      const asNew = Boolean(options?.asNew) || isNewTask
      const task = buildCrawlTask(form, {
        id: asNew ? crypto.randomUUID() : (selectedTask?.id ?? crypto.randomUUID()),
        now,
        existing: asNew ? undefined : selectedTask
      })
      const saved = await window.api.saveCrawlTask(task)
      const nextTasks = await window.api.listCrawlTasks()
      setTasks(nextTasks)
      setSelectedId(saved.id)
      const nextForm = createForm(settings, saved)
      setForm(nextForm)
      setSavedSnapshot(formSnapshot(nextForm))
      setMessage(asNew ? '新任务已保存。' : '任务修改已保存。')
      return saved
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      return null
    } finally {
      setSaving(false)
    }
  }

  async function startCurrent(): Promise<void> {
    const latestLogins = await refreshLogins().catch(() => logins)
    const stillMissing = requiredPlatforms(form.platform).filter(
      (platform) => !latestLogins[platform]
    )
    if (stillMissing.length > 0) {
      setError(
        `${stillMissing.map((platform) => PLATFORM_LABELS[platform]).join('、')}尚未登录，请先去平台登录后再采集。`
      )
      return
    }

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
      const nextForm = createForm(settings, next)
      setForm(nextForm)
      setSavedSnapshot(formSnapshot(nextForm))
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
        <button className="primary" type="button" onClick={createNewTask}>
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
          <button
            className={`crawl-task-item crawl-task-item--new ${isNewTask ? 'active' : ''}`}
            type="button"
            onClick={createNewTask}
          >
            <span className="crawl-task-item__head">
              <strong>＋ 新建空白任务</strong>
              {isNewTask ? <span className="crawl-status crawl-status--running">编辑中</span> : null}
            </span>
            <span>不会改动左侧已有任务</span>
          </button>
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
                {isNewTask ? '新建任务' : '编辑任务'}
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

          {isNewTask ? (
            <div className="crawl-mode-banner crawl-mode-banner--new" role="status">
              当前是<strong>新建</strong>：点「保存新任务」后才会加入左侧列表，不会覆盖已有任务。
              {isDirty ? ' · 有未保存内容' : ''}
            </div>
          ) : (
            <div className="crawl-mode-banner" role="status">
              正在修改「{selectedTask ? taskTitle(selectedTask) : '任务'}」。
              若要另起一组，请点左上角「新建任务」或下方「另存为新任务」。
              {isDirty ? ' · 有未保存修改' : ''}
            </div>
          )}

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

          <div className="crawl-number-grid">
            <label className="field">
              <span>内容排序</span>
              <select
                value={form.contentSort}
                onChange={(event) =>
                  updateForm('contentSort', event.target.value as ContentSortMode)
                }
              >
                {CONTENT_SORT_OPTIONS.map((mode) => (
                  <option key={mode} value={mode}>
                    {CONTENT_SORT_LABELS[mode]}
                  </option>
                ))}
              </select>
              <span className="field-hint">搜索笔记/视频时优先按此顺序采集。</span>
            </label>
            <label className="field">
              <span>评论排序</span>
              <select
                value={form.commentSort}
                onChange={(event) =>
                  updateForm('commentSort', event.target.value as CommentSortMode)
                }
              >
                {COMMENT_SORT_OPTIONS.map((mode) => (
                  <option key={mode} value={mode}>
                    {COMMENT_SORT_LABELS[mode]}
                  </option>
                ))}
              </select>
              <span className="field-hint">拉取评论时尽量按此顺序（平台支持时生效）。</span>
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
              <span className="crawl-login-tip__actions">
                <button
                  className="ghost"
                  type="button"
                  onClick={() =>
                    void refreshLogins()
                      .then((next) => {
                        const still = requiredPlatforms(form.platform).filter((p) => !next[p])
                        setMessage(
                          still.length === 0
                            ? '登录状态已更新：可以开始采集。'
                            : '仍显示未登录。若刚扫码完成，请稍等几秒再点刷新。'
                        )
                      })
                      .catch((reason) =>
                        setError(reason instanceof Error ? reason.message : String(reason))
                      )
                  }
                >
                  刷新登录状态
                </button>
                {props.onOpenLogin ? (
                  <button className="ghost" type="button" onClick={props.onOpenLogin}>
                    去平台登录
                  </button>
                ) : null}
              </span>
            </div>
          ) : null}

          <div className="settings-actions crawl-actions crawl-actions--sticky">
            <button
              className={isNewTask || isDirty ? 'primary' : 'ghost'}
              type="button"
              disabled={saveDisabled}
              onClick={() => void saveCurrent()}
            >
              {saveButtonLabel}
            </button>
            {!isNewTask ? (
              <button
                className="ghost"
                type="button"
                disabled={saveDisabled || !hasInput}
                onClick={() => void saveCurrent({ asNew: true })}
              >
                另存为新任务
              </button>
            ) : null}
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
