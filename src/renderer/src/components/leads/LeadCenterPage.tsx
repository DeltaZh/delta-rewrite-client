import { useCallback, useEffect, useState } from 'react'
import type { Lead, LeadStatus, Platform } from '@shared/types'
import { LeadDetailDrawer } from './LeadDetailDrawer'
import {
  formatLeadTime,
  getIntentDisplay,
  LEAD_STATUS_LABELS,
  PLATFORM_LABELS,
  SOURCE_TYPE_LABELS
} from './leadDisplay'

type PlatformFilter = Platform | ''
type StatusFilter = LeadStatus | ''

type LeadCenterPageProps = {
  onOpenCrawlTasks?: () => void
}

export function LeadCenterPage({ onOpenCrawlTasks }: LeadCenterPageProps): JSX.Element {
  const [leads, setLeads] = useState<Lead[]>([])
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
  const [platform, setPlatform] = useState<PlatformFilter>('')
  const [status, setStatus] = useState<StatusFilter>('')
  const [minScore, setMinScore] = useState('')
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async (): Promise<void> => {
    setError('')
    const parsedMinScore = minScore === '' ? undefined : Number(minScore)
    const nextLeads = await window.api.listLeads({
      platform: platform || undefined,
      status: status || undefined,
      minScore: Number.isFinite(parsedMinScore) ? parsedMinScore : undefined,
      q: keyword.trim() || undefined
    })
    setLeads(nextLeads)
    setSelectedLead((current) =>
      current ? nextLeads.find((lead) => lead.id === current.id) ?? null : null
    )
  }, [keyword, minScore, platform, status])

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true)
      void refresh()
        .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
        .finally(() => setLoading(false))
    }, 180)
    return () => clearTimeout(timer)
  }, [refresh])

  const hasActiveFilters =
    platform !== '' || status !== '' || minScore !== '' || keyword.trim() !== ''

  async function updateSelectedStatus(nextStatus: LeadStatus): Promise<void> {
    if (!selectedLead) return
    const updated = await window.api.updateLeadStatus(selectedLead.id, nextStatus)
    setSelectedLead(updated)
    setLeads((current) => current.map((lead) => (lead.id === updated.id ? updated : lead)))
    await refresh()
  }

  return (
    <div className="lead-page">
      <header className="lead-page__header">
        <div>
          <h2>线索中心</h2>
          <p className="muted">集中查看潜在线索，并记录当前跟进进度。</p>
        </div>
        <span className="lead-count">共 {leads.length} 条</span>
      </header>

      <section aria-label="线索筛选" className="settings-card lead-filters">
        <label className="field">
          <span>来源平台</span>
          <select value={platform} onChange={(event) => setPlatform(event.target.value as PlatformFilter)}>
            <option value="">全部平台</option>
            <option value="douyin">抖音</option>
            <option value="xiaohongshu">小红书</option>
          </select>
        </label>
        <label className="field">
          <span>最低意向分</span>
          <input
            max={100}
            min={0}
            placeholder="不限"
            type="number"
            value={minScore}
            onChange={(event) => setMinScore(event.target.value)}
          />
        </label>
        <label className="field">
          <span>跟进状态</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}>
            <option value="">全部状态</option>
            {Object.entries(LEAD_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field lead-filter-search">
          <span>搜索线索</span>
          <input
            placeholder="搜索昵称、原文、理由或标签"
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </label>
      </section>

      {error ? (
        <section className="settings-card lead-feedback">
          <p className="error">线索读取失败：{error}</p>
          <button
            className="ghost"
            type="button"
            onClick={() => {
              setLoading(true)
              void refresh()
                .catch((reason) =>
                  setError(reason instanceof Error ? reason.message : String(reason))
                )
                .finally(() => setLoading(false))
            }}
          >
            重新读取
          </button>
        </section>
      ) : null}

      <section className="settings-card lead-list" aria-busy={loading}>
        {loading ? <p className="muted lead-empty">正在读取线索…</p> : null}
        {!loading && leads.length === 0 ? (
          <div className="lead-empty">
            <p className="muted">
              {hasActiveFilters
                ? '没有符合条件的线索，试试放宽筛选条件'
                : '还没有线索，去采集任务里开始一次采集'}
            </p>
            {!hasActiveFilters && onOpenCrawlTasks ? (
              <button className="ghost" type="button" onClick={onOpenCrawlTasks}>
                去采集任务
              </button>
            ) : null}
          </div>
        ) : null}
        {!loading
          ? leads.map((lead) => {
              const intent = getIntentDisplay(lead.intentScore)
              return (
                <button
                  className="lead-item"
                  key={lead.id}
                  type="button"
                  onClick={() => setSelectedLead(lead)}
                >
                  <span className="lead-item__head">
                    <span>
                      <strong>{lead.nickname || '未填写昵称'}</strong>
                      <span className="muted">{PLATFORM_LABELS[lead.platform]}</span>
                    </span>
                    <span className={`lead-intent lead-intent--${intent.tone}`}>
                      {intent.label}
                      <small>{lead.intentScore} 分</small>
                    </span>
                  </span>
                  <span className="lead-item__summary">{lead.rawText}</span>
                  <span className="lead-tags">
                    {lead.tags.slice(0, 3).map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                    {lead.tags.length > 3 ? <span>另有 {lead.tags.length - 3} 个</span> : null}
                  </span>
                  <span className="lead-item__meta">
                    <span>{SOURCE_TYPE_LABELS[lead.sourceType]}</span>
                    <span>{formatLeadTime(lead.updatedAt)}</span>
                    <span className={`lead-status lead-status--${lead.status}`}>
                      {LEAD_STATUS_LABELS[lead.status]}
                    </span>
                  </span>
                </button>
              )
            })
          : null}
      </section>

      {selectedLead ? (
        <LeadDetailDrawer
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
          onOpenSource={() => window.api.openExternal(selectedLead.contentUrl)}
          onStatusChange={updateSelectedStatus}
        />
      ) : null}
    </div>
  )
}
