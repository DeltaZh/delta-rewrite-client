import { useEffect, useMemo, useState } from 'react'
import {
  AppConfig,
  ImageMode,
  ParsedImage,
  Platform,
  TaskRecord,
  TextMode,
  UsageTotals
} from '@shared/types'

const emptyUsage = (): UsageTotals => ({
  promptTokens: 0,
  completionTokens: 0,
  imageCalls: 0,
  estimatedCostYuan: 0
})

export function Workbench(props: {
  config: AppConfig
  layoutStack: boolean
  initialTask?: TaskRecord | null
  onSessionUsage: (usage: UsageTotals) => void
  onTotalsRefresh: () => void
  onTaskSaved: (task: TaskRecord) => void
}): JSX.Element {
  const [link, setLink] = useState('')
  const [platform, setPlatform] = useState<Platform | undefined>()
  const [sourceUrl, setSourceUrl] = useState<string>()
  const [title, setTitle] = useState('')
  const [sourceContent, setSourceContent] = useState('')
  const [refs, setRefs] = useState<ParsedImage[]>([])
  const [textMode, setTextMode] = useState<TextMode>(props.config.textModeDefault)
  const [imageMode, setImageMode] = useState<ImageMode>(props.config.imageModeDefault)
  const [imageCount, setImageCount] = useState(props.config.imageCountDefault)
  const [resultText, setResultText] = useState('')
  const [resultImages, setResultImages] = useState<ParsedImage[]>([])
  const [taskId, setTaskId] = useState<string>()
  const [taskPersisted, setTaskPersisted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<TaskRecord['messages']>([])
  const [progressPercent, setProgressPercent] = useState(0)
  const [progressMessage, setProgressMessage] = useState('')
  const [progressPhase, setProgressPhase] = useState<'idle' | 'text' | 'images' | 'done'>('idle')
  const [mobileTab, setMobileTab] = useState<'edit' | 'result'>('edit')

  useEffect(() => {
    if (!props.initialTask) return
    const t = props.initialTask
    setTaskId(t.id)
    setTaskPersisted(true)
    setPlatform(t.platform)
    setSourceUrl(t.sourceUrl)
    setTitle(t.title || '')
    setSourceContent(t.sourceContent)
    setRefs(t.referenceImages)
    setTextMode(t.textMode)
    setImageMode(t.imageMode)
    setImageCount(t.imageCount)
    setResultText(t.resultText)
    setResultImages(t.resultImages)
    setMessages(t.messages)
    setLink(t.sourceUrl || '')
  }, [props.initialTask])

  useEffect(() => {
    const offChunk = window.api.onStreamChunk(({ chunk }) => {
      setResultText((prev) => prev + chunk)
    })
    const offDone = window.api.onStreamDone(({ text }) => {
      setResultText(text)
    })
    const offPhase = window.api.onRewritePhase((p) => {
      setProgressPhase(p.phase)
      setProgressPercent(p.percent)
      setProgressMessage(p.message)
      if (p.taskPersisted) setTaskPersisted(true)
      if (p.taskId) setTaskId(p.taskId)
      if (p.phase === 'images' || p.phase === 'done') setMobileTab('result')
    })
    const offImg = window.api.onImageProgress((p) => {
      if (p.error) {
        setProgressMessage(p.error)
        setError(p.error)
        return
      }
      if (typeof p.percent === 'number') setProgressPercent(p.percent)
      if (p.message) setProgressMessage(p.message)
      setProgressPhase('images')
      if (p.image && p.status === 'done') {
        setResultImages((prev) => {
          const next = [...prev]
          next[p.done - 1] = p.image!
          return next
        })
      }
    })
    return () => {
      offChunk()
      offDone()
      offPhase()
      offImg()
    }
  }, [])

  const canStart = useMemo(
    () => Boolean(sourceContent.trim()) && !busy,
    [sourceContent, busy]
  )

  const parse = async () => {
    setBusy(true)
    setError('')
    try {
      const parsed = await window.api.parseLink(link)
      setPlatform(parsed.platform)
      setSourceUrl(parsed.sourceUrl)
      setTitle(parsed.title || '')
      setSourceContent(parsed.content)
      setRefs(parsed.images)
      // 解析得到的 tempTaskId 仅用于资源目录，任务尚未落盘，不能导出
      setTaskId(parsed.tempTaskId)
      setTaskPersisted(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const start = async () => {
    setBusy(true)
    setError('')
    setResultText('')
    setResultImages([])
    setTaskPersisted(false)
    setProgressPhase('text')
    setProgressPercent(5)
    setProgressMessage('正在生成文案…')
    props.onSessionUsage(emptyUsage())
    try {
      const task = await window.api.startRewrite({
        taskId,
        platform,
        sourceUrl,
        title,
        sourceContent,
        referenceImages: refs,
        textMode,
        imageMode,
        imageCount
      })
      setTaskId(task.id)
      setTaskPersisted(true)
      setResultText(task.resultText)
      setResultImages(task.resultImages)
      setMessages(task.messages)
      setProgressPhase('done')
      setProgressPercent(100)
      setProgressMessage('仿写完成')
      props.onSessionUsage(task.usage)
      props.onTotalsRefresh()
      props.onTaskSaved(task)
      setMobileTab('result')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setProgressPhase('idle')
      setProgressMessage('')
    } finally {
      setBusy(false)
    }
  }

  const sendChat = async () => {
    if (!taskId || !chatInput.trim()) return
    setBusy(true)
    setError('')
    const draft = resultText
    setResultText('')
    try {
      const task = await window.api.chatRewrite(taskId, chatInput.trim())
      setChatInput('')
      setResultText(task.resultText)
      setMessages(task.messages)
      props.onSessionUsage(task.usage)
      props.onTotalsRefresh()
      props.onTaskSaved(task)
    } catch (err) {
      setResultText(draft)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const left = (
    <section className="panel">
      <h2>素材与仿写</h2>
      <div className="field">
        <span>抖音 / 小红书链接</span>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="粘贴作品链接或短链"
        />
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="ghost" disabled={busy || !link.trim()} onClick={() => void parse()}>
          解析链接
        </button>
        <button
          className="ghost"
          onClick={async () => {
            const files = await window.api.pickImages()
            setRefs((prev) => [...prev, ...files])
          }}
        >
          上传补充图片
        </button>
      </div>

      <div className="field">
        <span>原文案（可编辑；解析失败时可手贴）</span>
        <textarea value={sourceContent} onChange={(e) => setSourceContent(e.target.value)} />
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <label>
          文案模式{' '}
          <select value={textMode} onChange={(e) => setTextMode(e.target.value as TextMode)}>
            <option value="polish">润色</option>
            <option value="rewrite">仿写</option>
          </select>
        </label>
        <label>
          生图模式{' '}
          <select value={imageMode} onChange={(e) => setImageMode(e.target.value as ImageMode)}>
            <option value="mixed">混合</option>
            <option value="i2i">图生图</option>
            <option value="t2i">文生图</option>
          </select>
        </label>
        <label>
          出图数{' '}
          <input
            type="number"
            min={1}
            max={6}
            value={imageCount}
            onChange={(e) => setImageCount(Number(e.target.value))}
            style={{ width: 72 }}
          />
        </label>
      </div>

      <h3>参考图（{refs.length}）</h3>
      <div className="image-grid" style={{ marginBottom: 12 }}>
        {refs.map((img) => (
          <figure key={img.id}>
            <img src={img.dataUrl || (img.localPath ? `file://${img.localPath}` : img.url)} alt="" />
            <figcaption>
              <span>参考</span>
              <button
                className="ghost"
                style={{ padding: '2px 6px' }}
                onClick={() => setRefs((prev) => prev.filter((x) => x.id !== img.id))}
              >
                删
              </button>
            </figcaption>
          </figure>
        ))}
      </div>

      <button className="primary" disabled={!canStart} onClick={() => void start()}>
        {busy
          ? progressPhase === 'text'
            ? '生成文案中…'
            : progressPhase === 'images'
              ? '生图中…'
              : '处理中…'
          : '开始仿写'}
      </button>
      {(busy || progressPhase === 'done') && progressMessage ? (
        <div className="progress-block">
          <div className="progress-label">
            <span>{progressMessage}</span>
            <span>{Math.min(100, Math.max(0, progressPercent))}%</span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${busy && progressPhase === 'text' ? 'indeterminate' : ''}`}
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        </div>
      ) : null}
      {error ? <p className="error">{error}</p> : null}

      <h3 style={{ marginTop: 16 }}>多轮改稿</h3>
      <div className="chat-log">
        {messages
          .filter((m) => m.role !== 'system')
          .map((m, i) => (
            <div key={i} className="msg">
              <div className="role">{m.role === 'user' ? '你' : '助手'}</div>
              {m.content}
            </div>
          ))}
      </div>
      <div className="row">
        <input
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="例如：更口语一点，加三个话题标签"
          disabled={!taskId || busy}
        />
        <button className="primary" disabled={!taskId || busy || !chatInput.trim()} onClick={() => void sendChat()}>
          发送
        </button>
      </div>
    </section>
  )

  const right = (
    <section className="panel result-drawer">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>结果</h2>
        <div className="row">
          <button
            className="ghost"
            disabled={!resultText}
            onClick={() => navigator.clipboard.writeText(resultText)}
          >
            复制文案
          </button>
          <button
            className="ghost"
            disabled={!taskPersisted || !taskId}
            title={
              taskPersisted
                ? '导出文案与已生成图片'
                : '请等文案生成完成（任务保存后）再导出'
            }
            onClick={async () => {
              if (!taskId || !taskPersisted) return
              try {
                const dir = await window.api.exportTask(taskId)
                if (dir) setProgressMessage(`已导出到 ${dir}`)
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err))
              }
            }}
          >
            导出
          </button>
        </div>
      </div>
      {title ? <p className="muted">标题参考：{title}</p> : null}
      <textarea value={resultText} onChange={(e) => setResultText(e.target.value)} style={{ minHeight: 180 }} />
      <h3 style={{ marginTop: 12 }}>生成图片</h3>
      <div className="image-grid">
        {resultImages.map((img, index) => (
          <figure key={img.id || index}>
            <img src={img.dataUrl || (img.localPath ? `file://${img.localPath}` : img.url)} alt="" />
            <figcaption>
              <span>#{index + 1}</span>
              <button
                className="ghost"
                style={{ padding: '2px 6px' }}
                disabled={!taskId || busy}
                onClick={async () => {
                  if (!taskId) return
                  setBusy(true)
                  try {
                    const task = await window.api.regenerateImage(taskId, index)
                    setResultImages(task.resultImages)
                    props.onSessionUsage(task.usage)
                    props.onTotalsRefresh()
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                重生成
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  )

  if (props.layoutStack) {
    return (
      <div className="workbench stack">
        <div className="tabs">
          <button className={`tab ${mobileTab === 'edit' ? 'active' : ''}`} onClick={() => setMobileTab('edit')}>
            编辑
          </button>
          <button
            className={`tab ${mobileTab === 'result' ? 'active' : ''}`}
            onClick={() => setMobileTab('result')}
          >
            结果
          </button>
        </div>
        {mobileTab === 'edit' ? left : right}
      </div>
    )
  }

  return (
    <div className="workbench">
      {left}
      {right}
    </div>
  )
}
