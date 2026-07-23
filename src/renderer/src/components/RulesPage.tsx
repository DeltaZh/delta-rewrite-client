import { useEffect, useMemo, useState } from 'react'
import {
  AppConfig,
  PromptItem,
  PromptKey,
  PromptPack,
  PromptRule,
  RuleScope
} from '@shared/types'
import { TAB_DEFS, createDefaultPromptPack } from '@shared/promptDefaults'
import { PROMPT_ITEM_HINTS, RULE_HINTS } from '@shared/promptHints'

export function RulesPage(props: {
  config: AppConfig
  onSave: (pack: PromptPack) => Promise<void>
}): JSX.Element {
  const [pack, setPack] = useState<PromptPack>(props.config.promptPack)
  const [tab, setTab] = useState<RuleScope>('text_rewrite')
  const [message, setMessage] = useState('')
  const [draftPrompt, setDraftPrompt] = useState('')
  const [draftRuleTitle, setDraftRuleTitle] = useState('')
  const [draftRuleContent, setDraftRuleContent] = useState('')
  const [editingPromptId, setEditingPromptId] = useState<string | null>(null)
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null)

  useEffect(() => {
    setPack(props.config.promptPack)
  }, [props.config.promptPack])

  const tabDef = TAB_DEFS.find((t) => t.scope === tab)!
  const promptKey: PromptKey = tabDef.key
  const prompts = pack.prompts[promptKey] || []
  const constraints = useMemo(
    () => pack.rules.filter((r) => r.scope === tab),
    [pack.rules, tab]
  )

  const persist = async (next: PromptPack, tip = '已保存') => {
    setPack(next)
    await props.onSave(next)
    setMessage(tip)
  }

  const updatePrompts = (items: PromptItem[]) => {
    void persist({
      ...pack,
      prompts: { ...pack.prompts, [promptKey]: items }
    })
  }

  const updateRules = (rules: PromptRule[]) => {
    void persist({ ...pack, rules })
  }

  return (
    <div className="rules-page">
      <div className="panel rules-header">
        <h2>提示规则</h2>
        <p className="muted">
          按场景分 Tab 管理。上方是「提示词」列表，下方是「限定词」列表；启用项会在工作台直接生效。
        </p>
        <div className="row">
          <button
            className="ghost"
            onClick={() => void persist(createDefaultPromptPack(), '已恢复出厂默认')}
          >
            重置全部为出厂默认
          </button>
          {message ? <span className="muted">{message}</span> : null}
        </div>
      </div>

      <div className="tabs rules-tabs">
        {TAB_DEFS.map((t) => (
          <button
            key={t.scope}
            type="button"
            className={`tab ${tab === t.scope ? 'active' : ''}`}
            onClick={() => {
              setTab(t.scope)
              setEditingPromptId(null)
              setEditingRuleId(null)
              setDraftPrompt('')
              setDraftRuleContent('')
              setMessage('')
            }}
          >
            {t.label}
            <span className="tab-count">
              {(pack.prompts[t.key] || []).filter((i) => i.enabled).length}/
              {(pack.prompts[t.key] || []).length}
            </span>
          </button>
        ))}
      </div>

      <div className="panel">
        <div className="rules-section-title">
          <div>
            <h3>{tabDef.label}</h3>
            <p className="muted">{tabDef.desc}</p>
          </div>
        </div>

        <section className="rules-section">
          <div className="rules-section-head">
            <h4>提示词列表</h4>
            <span className="muted">主提示，按顺序拼接；可开关单条</span>
          </div>
          <ul className="rule-list">
            {prompts.map((item, index) => (
              <li key={item.id} className={`rule-list-item ${item.enabled ? '' : 'disabled'}`}>
                <div className="rule-list-index">{index + 1}</div>
                <label className="rule-list-enable" title="启用">
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={(e) => {
                      updatePrompts(
                        prompts.map((p) =>
                          p.id === item.id ? { ...p, enabled: e.target.checked } : p
                        )
                      )
                    }}
                  />
                </label>
                {editingPromptId === item.id ? (
                  <input
                    className="rule-list-input"
                    autoFocus
                    defaultValue={item.text}
                    onBlur={(e) => {
                      const text = e.target.value.trim()
                      setEditingPromptId(null)
                      if (!text || text === item.text) return
                      updatePrompts(
                        prompts.map((p) => (p.id === item.id ? { ...p, text } : p))
                      )
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      if (e.key === 'Escape') setEditingPromptId(null)
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="rule-list-text"
                    onClick={() => setEditingPromptId(item.id)}
                  >
                    {item.text}
                  </button>
                )}
                <button
                  type="button"
                  className="ghost rule-list-del"
                  onClick={() => updatePrompts(prompts.filter((p) => p.id !== item.id))}
                >
                  删除
                </button>
              </li>
            ))}
            {prompts.length === 0 ? (
              <li className="muted">暂无提示词，请在下方添加</li>
            ) : null}
          </ul>

          <div className="hint-chips">
            {PROMPT_ITEM_HINTS[promptKey].map((ex) => (
              <button
                key={ex}
                type="button"
                className="hint-chip"
                onClick={() => setDraftPrompt(ex)}
              >
                {ex}
              </button>
            ))}
          </div>
          <div className="row add-row">
            <input
              value={draftPrompt}
              onChange={(e) => setDraftPrompt(e.target.value)}
              placeholder="输入一条提示词，或点上方参考"
            />
            <button
              className="primary"
              disabled={!draftPrompt.trim()}
              onClick={() => {
                const text = draftPrompt.trim()
                updatePrompts([
                  ...prompts,
                  {
                    id: `p-${Date.now()}`,
                    text,
                    enabled: true,
                    builtin: false
                  }
                ])
                setDraftPrompt('')
              }}
            >
              添加提示词
            </button>
          </div>
        </section>

        <section className="rules-section">
          <div className="rules-section-head">
            <h4>限定词列表</h4>
            <span className="muted">补充约束，启用后追加到主提示之后</span>
          </div>
          <ul className="rule-list">
            {constraints.map((rule, index) => (
              <li key={rule.id} className={`rule-list-item ${rule.enabled ? '' : 'disabled'}`}>
                <div className="rule-list-index">{index + 1}</div>
                <label className="rule-list-enable" title="启用">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => {
                      updateRules(
                        pack.rules.map((r) =>
                          r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                        )
                      )
                    }}
                  />
                </label>
                <div className="rule-list-body">
                  {editingRuleId === rule.id ? (
                    <>
                      <input
                        className="rule-list-input"
                        defaultValue={rule.title}
                        placeholder="标题"
                        onBlur={(e) => {
                          const title = e.target.value.trim() || rule.title
                          updateRules(
                            pack.rules.map((r) => (r.id === rule.id ? { ...r, title } : r))
                          )
                        }}
                      />
                      <textarea
                        className="rule-list-textarea"
                        defaultValue={rule.content}
                        onBlur={(e) => {
                          const content = e.target.value.trim()
                          setEditingRuleId(null)
                          if (!content || content === rule.content) return
                          updateRules(
                            pack.rules.map((r) =>
                              r.id === rule.id ? { ...r, content } : r
                            )
                          )
                        }}
                      />
                    </>
                  ) : (
                    <button
                      type="button"
                      className="rule-list-text block"
                      onClick={() => setEditingRuleId(rule.id)}
                    >
                      <strong>{rule.title}</strong>
                      <span>{rule.content}</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="ghost rule-list-del"
                  onClick={() => updateRules(pack.rules.filter((r) => r.id !== rule.id))}
                >
                  删除
                </button>
              </li>
            ))}
            {constraints.length === 0 ? (
              <li className="muted">暂无限定词，可添加常用约束</li>
            ) : null}
          </ul>

          <div className="hint-chips">
            {RULE_HINTS[tab].map((ex) => (
              <button
                key={ex}
                type="button"
                className="hint-chip"
                onClick={() => {
                  setDraftRuleContent(ex)
                  if (!draftRuleTitle.trim()) setDraftRuleTitle(ex.slice(0, 24))
                }}
              >
                {ex}
              </button>
            ))}
          </div>
          <div className="add-rule-grid">
            <input
              value={draftRuleTitle}
              onChange={(e) => setDraftRuleTitle(e.target.value)}
              placeholder="限定词标题"
            />
            <input
              value={draftRuleContent}
              onChange={(e) => setDraftRuleContent(e.target.value)}
              placeholder="限定内容，或点上方参考"
            />
            <button
              className="primary"
              disabled={!draftRuleContent.trim()}
              onClick={() => {
                const content = draftRuleContent.trim()
                const rule: PromptRule = {
                  id: `c-${Date.now()}`,
                  scope: tab,
                  title: draftRuleTitle.trim() || content.slice(0, 24),
                  content,
                  enabled: true,
                  builtin: false
                }
                updateRules([...pack.rules, rule])
                setDraftRuleTitle('')
                setDraftRuleContent('')
              }}
            >
              添加限定词
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
