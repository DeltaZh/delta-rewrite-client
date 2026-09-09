import { useEffect, useMemo, useState } from 'react'
import {
  AppConfig,
  ImageMode,
  ParsedImage,
  Platform,
  RuleScope,
  TaskRecord,
  TempPromptRules,
  TextMode,
  UsageTotals
} from '@shared/types'
import {
  RULE_SCOPE_LABELS,
  enabledPromptTexts,
  enabledRuleTexts
} from '@shared/promptDefaults'
import { RULE_HINTS, TEMP_RULE_PLACEHOLDERS } from '@shared/promptHints'
import type { ContentBrief } from '@shared/contentBrief'
import { formatBriefForDisplay } from '@shared/contentBrief'

const emptyUsage = (): UsageTotals => ({
  promptTokens: 0,
  completionTokens: 0,
  imageCalls: 0,
  estimatedCostYuan: 0
})

type EditTab = 'material' | 'generate' | 'rules'
type TempTab = 'text' | 'image' | 'negative'

function imageSrc(img: ParsedImage): string {
  return img.dataUrl || (img.localPath ? `file://${img.localPath}` : img.url) || ''
}

export function Workbench(props: {
  config: AppConfig
  layoutStack: boolean
  initialTask?: TaskRecord | null
  onSessionUsage: (usage: UsageTotals) => void
  onTotalsRefresh: () => void
  onConfigRefresh: () => void
  onTaskSaved: (task: TaskRecord) => void
  onDirtyChange?: (dirty: boolean) => void
  onOpenRules?: () => void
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
  const [progressPhase, setProgressPhase] = useState<
    'idle' | 'understanding' | 'text' | 'images' | 'done'
  >('idle')
  const [contentBrief, setContentBrief] = useState<ContentBrief | null>(null)
  const [briefOpen, setBriefOpen] = useState(true)
  const [mobileTab, setMobileTab] = useState<'edit' | 'result'>('edit')
  const [editTab, setEditTab] = useState<EditTab>('material')
  const [tempTab, setTempTab] = useState<TempTab>('text')
  const [showActiveRules, setShowActiveRules] = useState(false)
  const [tempTextRules, setTempTextRules] = useState('')
  const [tempImageRules, setTempImageRules] = useState('')
  const [tempNegativeRules, setTempNegativeRules] = useState('')
  const [ruleMsg, setRuleMsg] = useState('')
  const [preview, setPreview] = useState<{
    src: string
    localPath?: string
    dataUrl?: string
    name: string
  } | null>(null)

  const tempRules = (): TempPromptRules => ({
    text: tempTextRules,
    image: tempImageRules,
    negative: tempNegativeRules
  })

  const activeTextKey = textMode === 'polish' ? 'textPolish' : 'textRewrite'
  const activeTextScope = textMode === 'polish' ? 'text_polish' : 'text_rewrite'
  const activeImageKey = imageMode === 't2i' ? 'imageT2i' : 'imageI2i'
  const activeImageScope = imageMode === 't2i' ? 'image_t2i' : 'image_i2i'

  const activeTextPrompts = useMemo(
    () => enabledPromptTexts(props.config.promptPack, activeTextKey),
    [props.config.promptPack, activeTextKey]
  )
  const activeTextConstraints = useMemo(
    () => enabledRuleTexts(props.config.promptPack, activeTextScope),
    [props.config.promptPack, activeTextScope]
  )
  const activeImagePrompts = useMemo(
    () => enabledPromptTexts(props.config.promptPack, activeImageKey),
    [props.config.promptPack, activeImageKey]
  )
  const activeImageConstraints = useMemo(
    () => enabledRuleTexts(props.config.promptPack, activeImageScope),
    [props.config.promptPack, activeImageScope]
  )
  const activeNegatives = useMemo(
    () => [
      ...enabledPromptTexts(props.config.promptPack, 'imageNegative'),
      ...enabledRuleTexts(props.config.promptPack, 'image_negative')
    ],
    [props.config.promptPack]
  )

  const textRuleCount = activeTextPrompts.length + activeTextConstraints.length
  const imageRuleCount = activeImagePrompts.length + activeImageConstraints.length
  const negativeCount = activeNegatives.length

  const resolveSaveScope = (): RuleScope => {
    if (tempTab === 'text') return activeTextScope
    if (tempTab === 'image') return activeImageScope
    return 'image_negative'
  }

  const currentTempContent = (): string => {
    if (tempTab === 'text') return tempTextRules.trim()
    if (tempTab === 'image') return tempImageRules.trim()
    return tempNegativeRules.trim()
  }

  const saveTempAsRule = async () => {
    const content = currentTempContent()
    if (!content) {
      setRuleMsg('请先填写当前页的加料内容')
      return
    }
    const scope = resolveSaveScope()
    const firstLine = content.split('\n').map((l) => l.trim()).find(Boolean) || '未命名规则'
    const cfg = await window.api.getConfig()
    const pack = cfg.promptPack
    const next = {
      ...pack,
      rules: [
        ...pack.rules,
        {
          id: `user-${Date.now()}`,
          scope,
          title: firstLine.slice(0, 24),
          content,
          enabled: true,
          builtin: false
        }
      ]
    }
    await window.api.setConfig({ promptPack: next })
    props.onConfigRefresh()
    setRuleMsg(`已加入「${RULE_SCOPE_LABELS[scope]}」，可在提示规则里管理。`)
  }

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
    const dirty = Boolean(
      sourceContent.trim() ||
        resultText.trim() ||
        refs.length > 0 ||
        resultImages.length > 0 ||
        link.trim() ||
        tempTextRules.trim() ||
        tempImageRules.trim() ||
        tempNegativeRules.trim() ||
        chatInput.trim()
    )
    props.onDirtyChange?.(dirty)
  }, [
    sourceContent,
    resultText,
    refs.length,
    resultImages.length,
    link,
    tempTextRules,
    tempImageRules,
    tempNegativeRules,
    chatInput,
    props.onDirtyChange
  ])

  const openPreview = (img: ParsedImage, name: string) => {
    const src = imageSrc(img)
    if (!src) return
    setPreview({
      src,
      localPath: img.localPath,
      dataUrl: img.dataUrl,
      name
    })
  }

  const savePreview = async () => {
    if (!preview) return
    try {
      const saved = await window.api.saveImageAs({
        localPath: preview.localPath,
        dataUrl: preview.dataUrl || (preview.src.startsWith('data:') ? preview.src : undefined),
        defaultName: preview.name
      })
      if (saved) setProgressMessage(`已保存：${saved}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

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
      if (p.brief) {
        setContentBrief(p.brief)
        setBriefOpen(true)
      }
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
    setContentBrief(null)
    setTaskPersisted(false)
    setProgressPhase('understanding')
    setProgressPercent(2)
    setProgressMessage('正在理解图文…')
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
        imageCount,
        tempRules: tempRules()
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

  const tempHints =
    tempTab === 'text'
      ? RULE_HINTS[activeTextScope]
      : tempTab === 'image'
        ? RULE_HINTS[activeImageScope]
        : RULE_HINTS.image_negative

  const appendTempHint = (ex: string) => {
    if (tempTab === 'text') {
      setTempTextRules((prev) => (prev.trim() ? `${prev.trim()}\n${ex}` : ex))
    } else if (tempTab === 'image') {
      setTempImageRules((prev) => (prev.trim() ? `${prev.trim()}\n${ex}` : ex))
    } else {
      setTempNegativeRules((prev) => (prev.trim() ? `${prev.trim()}，${ex}` : ex))
    }
  }

  const footer = (
    <div className="wb-footer">
      <button className="primary wb-footer__btn" disabled={!canStart} onClick={() => void start()}>
        {busy
          ? progressPhase === 'understanding'
            ? '理解图文中…'
            : progressPhase === 'text'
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
              className={`progress-fill ${
                busy && (progressPhase === 'text' || progressPhase === 'understanding')
                  ? 'indeterminate'
                  : ''
              }`}
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        </div>
      ) : null}
      {error && editTab !== 'rules' ? <p className="error">{error}</p> : null}
    </div>
  )

  const left = (
    <section className="panel wb-panel wb-panel--input">
      <header className="wb-panel__header">
        <h2>工作台</h2>
        <p className="muted">先放素材，再选生成方式，需要时加本次要求，然后开始。</p>
      </header>

      <div className="wb-tabs" role="tablist">
        <button
          type="button"
          className={`wb-tab ${editTab === 'material' ? 'active' : ''}`}
          onClick={() => setEditTab('material')}
        >
          素材
        </button>
        <button
          type="button"
          className={`wb-tab ${editTab === 'generate' ? 'active' : ''}`}
          onClick={() => setEditTab('generate')}
        >
          生成
        </button>
        <button
          type="button"
          className={`wb-tab ${editTab === 'rules' ? 'active' : ''}`}
          onClick={() => setEditTab('rules')}
        >
          规则
        </button>
      </div>

      <div className="wb-panel__body">
        {editTab === 'material' ? (
          <div className="wb-card">
            <div className="field">
              <span>作品链接</span>
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="粘贴抖音 / 小红书链接"
              />
              <span className="field-hint">没有登录或解析失败时，可直接粘贴原文案</span>
            </div>
            <div className="settings-actions" style={{ marginBottom: 12 }}>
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
                上传图片
              </button>
            </div>

            <div className="field">
              <span>原文案</span>
              <textarea
                value={sourceContent}
                onChange={(e) => setSourceContent(e.target.value)}
                placeholder="粘贴或解析后的原文案"
                className="wb-textarea--source"
              />
            </div>

            <div className="wb-subhead">
              <h3>参考图</h3>
              <span className="muted">{refs.length} 张</span>
            </div>
            {refs.length === 0 ? (
              <p className="muted wb-empty">暂无参考图，可解析链接或上传</p>
            ) : (
              <div className="image-grid">
                {refs.map((img, index) => (
                  <figure key={img.id}>
                    <img
                      src={imageSrc(img)}
                      alt=""
                      className="img-clickable"
                      title="点击放大"
                      onClick={() => openPreview(img, `ref-${index + 1}.png`)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        void window.api.saveImageAs({
                          localPath: img.localPath,
                          dataUrl: img.dataUrl,
                          defaultName: `ref-${index + 1}.png`
                        })
                      }}
                    />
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
            )}
          </div>
        ) : null}

        {editTab === 'generate' ? (
          <div className="wb-card">
            <p className="muted wb-card__lead">选择这次怎么改文案、怎么出图。</p>
            <div className="wb-mode-grid">
              <label className="field">
                <span>文案</span>
                <select value={textMode} onChange={(e) => setTextMode(e.target.value as TextMode)}>
                  <option value="polish">润色（更顺，意思不变）</option>
                  <option value="rewrite">仿写（换写法，保留卖点）</option>
                </select>
              </label>
              <label className="field">
                <span>生图</span>
                <select
                  value={imageMode}
                  onChange={(e) => setImageMode(e.target.value as ImageMode)}
                >
                  <option value="mixed">混合（有参考图优先图生图）</option>
                  <option value="i2i">图生图</option>
                  <option value="t2i">文生图</option>
                </select>
              </label>
              <label className="field">
                <span>出图数</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={imageCount}
                  onChange={(e) => setImageCount(Number(e.target.value))}
                />
              </label>
            </div>
          </div>
        ) : null}

        {editTab === 'rules' ? (
          <div className="wb-rules">
            <div className="wb-card">
              <div className="wb-subhead">
                <h3>当前生效</h3>
                {props.onOpenRules ? (
                  <button type="button" className="ghost wb-link-btn" onClick={props.onOpenRules}>
                    去提示规则
                  </button>
                ) : null}
              </div>
              <p className="muted wb-card__lead">来自侧栏「提示规则」，每次仿写都会用到。</p>
              <button
                type="button"
                className="wb-summary-chip"
                onClick={() => setShowActiveRules((v) => !v)}
              >
                文案 {textRuleCount} 条 · 生图 {imageRuleCount} 条 · 反向 {negativeCount} 条
                <span>{showActiveRules ? '收起' : '展开'}</span>
              </button>
              {showActiveRules ? (
                <div className="wb-rule-lists">
                  <div>
                    <strong>文案 · {textMode === 'polish' ? '润色' : '仿写'}</strong>
                    <ol>
                      {activeTextPrompts.map((t) => (
                        <li key={`tp-${t}`}>{t}</li>
                      ))}
                      {activeTextConstraints.map((t) => (
                        <li key={`tc-${t}`}>限定：{t}</li>
                      ))}
                      {textRuleCount === 0 ? <li>暂无，请到提示规则配置</li> : null}
                    </ol>
                  </div>
                  <div>
                    <strong>
                      生图 ·{' '}
                      {imageMode === 't2i'
                        ? '文生图'
                        : imageMode === 'i2i'
                          ? '图生图'
                          : '混合'}
                    </strong>
                    <ol>
                      {activeImagePrompts.map((t) => (
                        <li key={`ip-${t}`}>{t}</li>
                      ))}
                      {activeImageConstraints.map((t) => (
                        <li key={`ic-${t}`}>限定：{t}</li>
                      ))}
                      {negativeCount ? (
                        <li>
                          反向：{activeNegatives.slice(0, 8).join('，')}
                          {negativeCount > 8 ? '…' : ''}
                        </li>
                      ) : null}
                      {imageRuleCount + negativeCount === 0 ? (
                        <li>暂无，请到提示规则配置</li>
                      ) : null}
                    </ol>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="wb-card">
              <h3>本次加料</h3>
              <p className="muted wb-card__lead">
                只对这一次生效，一行一条。点示例可快速填入。
              </p>
              <div className="wb-tabs wb-tabs--sub" role="tablist">
                <button
                  type="button"
                  className={`wb-tab ${tempTab === 'text' ? 'active' : ''}`}
                  onClick={() => setTempTab('text')}
                >
                  文案要求
                </button>
                <button
                  type="button"
                  className={`wb-tab ${tempTab === 'image' ? 'active' : ''}`}
                  onClick={() => setTempTab('image')}
                >
                  生图要求
                </button>
                <button
                  type="button"
                  className={`wb-tab ${tempTab === 'negative' ? 'active' : ''}`}
                  onClick={() => setTempTab('negative')}
                >
                  不要出现
                </button>
              </div>

              <div className="hint-chips">
                {tempHints.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="hint-chip"
                    onClick={() => appendTempHint(ex)}
                  >
                    {ex}
                  </button>
                ))}
              </div>

              {tempTab === 'text' ? (
                <textarea
                  value={tempTextRules}
                  onChange={(e) => setTempTextRules(e.target.value)}
                  placeholder={TEMP_RULE_PLACEHOLDERS.text}
                  className="wb-textarea--temp"
                />
              ) : null}
              {tempTab === 'image' ? (
                <textarea
                  value={tempImageRules}
                  onChange={(e) => setTempImageRules(e.target.value)}
                  placeholder={TEMP_RULE_PLACEHOLDERS.image}
                  className="wb-textarea--temp"
                />
              ) : null}
              {tempTab === 'negative' ? (
                <textarea
                  value={tempNegativeRules}
                  onChange={(e) => setTempNegativeRules(e.target.value)}
                  placeholder={TEMP_RULE_PLACEHOLDERS.negative}
                  className="wb-textarea--temp"
                />
              ) : null}

              <div className="settings-actions" style={{ marginTop: 10 }}>
                <button className="ghost" onClick={() => void saveTempAsRule()}>
                  保存到提示规则
                </button>
              </div>
              {ruleMsg ? <p className="muted">{ruleMsg}</p> : null}
              {error ? <p className="error">{error}</p> : null}
            </div>
          </div>
        ) : null}
      </div>

      {footer}
    </section>
  )

  const right = (
    <section className="panel wb-panel wb-panel--result result-drawer">
      <header className="wb-panel__header wb-panel__header--row">
        <div>
          <h2>结果</h2>
          {title ? <p className="muted">标题参考：{title}</p> : null}
        </div>
        <div className="settings-actions">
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
      </header>

      <div className="wb-panel__body">
        {contentBrief ? (
          <details className="wb-brief" open={briefOpen} onToggle={(e) => setBriefOpen((e.target as HTMLDetailsElement).open)}>
            <summary>{formatBriefForDisplay(contentBrief).title}</summary>
            <ul className="wb-brief__list">
              {formatBriefForDisplay(contentBrief).lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {!resultText && resultImages.length === 0 && !contentBrief ? (
          <div className="wb-result-placeholder">
            <p>还没有结果</p>
            <p className="muted">在左侧填好素材后点「开始仿写」，文案和图片会出现在这里。</p>
          </div>
        ) : (
          <>
            <div className="field">
              <span>文案</span>
              <textarea
                value={resultText}
                onChange={(e) => setResultText(e.target.value)}
                className="wb-textarea--result"
                placeholder="生成的文案"
              />
            </div>
            <div className="wb-subhead">
              <h3>生成图片</h3>
              <span className="muted">{resultImages.length} 张</span>
            </div>
            {resultImages.length === 0 ? (
              <p className="muted wb-empty">生图完成后显示在这里</p>
            ) : (
              <div className="image-grid">
                {resultImages.map((img, index) => (
                  <figure key={img.id || index}>
                    <img
                      src={imageSrc(img)}
                      alt=""
                      className="img-clickable"
                      title="点击放大，右键另存"
                      onClick={() => openPreview(img, `image-${index + 1}.png`)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        void window.api.saveImageAs({
                          localPath: img.localPath,
                          dataUrl: img.dataUrl,
                          defaultName: `image-${index + 1}.png`
                        })
                      }}
                    />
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
            )}
          </>
        )}

        <div className="wb-card wb-chat">
          <h3>继续改稿</h3>
          <p className="muted wb-card__lead">对已生成的文案提修改要求（需先完成一次仿写）。</p>
          <div className="chat-log">
            {messages.filter((m) => m.role !== 'system').length === 0 ? (
              <p className="muted wb-empty">暂无对话</p>
            ) : (
              messages
                .filter((m) => m.role !== 'system')
                .map((m, i) => (
                  <div key={i} className="msg">
                    <div className="role">{m.role === 'user' ? '你' : '助手'}</div>
                    {m.content}
                  </div>
                ))
            )}
          </div>
          <div className="wb-chat__composer">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="例如：更口语一点，加三个话题标签"
              disabled={!taskId || busy}
            />
            <button
              className="primary"
              disabled={!taskId || busy || !chatInput.trim()}
              onClick={() => void sendChat()}
            >
              发送
            </button>
          </div>
        </div>
      </div>
    </section>
  )

  const lightbox = preview ? (
    <div
      className="img-lightbox"
      role="dialog"
      aria-modal="true"
      onClick={() => setPreview(null)}
    >
      <div className="img-lightbox__panel" onClick={(e) => e.stopPropagation()}>
        <img src={preview.src} alt="" />
        <div className="img-lightbox__actions">
          <button className="primary" type="button" onClick={() => void savePreview()}>
            另存为
          </button>
          <button className="ghost" type="button" onClick={() => setPreview(null)}>
            关闭
          </button>
        </div>
        <p className="muted">也可在缩略图上右键直接另存</p>
      </div>
    </div>
  ) : null

  if (props.layoutStack) {
    return (
      <div className="workbench stack">
        <div className="tabs">
          <button
            className={`tab ${mobileTab === 'edit' ? 'active' : ''}`}
            onClick={() => setMobileTab('edit')}
          >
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
        {lightbox}
      </div>
    )
  }

  return (
    <div className="workbench">
      {left}
      {right}
      {lightbox}
    </div>
  )
}
