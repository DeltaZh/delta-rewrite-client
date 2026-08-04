import { useCallback, useEffect, useMemo, useState } from 'react'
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
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [platform, setPlatform] = useState<PlatformFilter>('')
  const [status, setStatus] = useState<StatusFilter>('')
  const [minScore, setMinScore] = useState('')
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [cleanupOpen, setCleanupOpen] = useState(false)
  const [cleanupMaxScore, setCleanupMaxScore] = useState('60')
  const [cleanupStatus, setCleanupStatus] = useState<StatusFilter>('ignored')
  const [cleanupDays, setCleanupDays] = useState('30')
  const [cleanupPreview, setCleanupPreview] = useState<number | null>(null)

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
    setSelectedIds((current) => {
      const alive = new Set(nextLeads.map((lead) => lead.id))
      return new Set(Array.from(current).filter((id) => alive.has(id)))
    })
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

  const allSelected = useMemo(
    () => leads.length > 0 && leads.every((lead) => selectedIds.has(lead.id)),
    [leads, selectedIds]
  )

  function toggleSelect(id: string): void {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll(): void {
    if (allSelected) {
      setSelectedIds(new Set())
      return
    }
    setSelectedIds(new Set(leads.map((lead) => lead.id)))
  }

  async function updateSelectedStatus(nextStatus: LeadStatus): Promise<void> {
    if (!selectedLead) return
    const updated = await window.api.updateLeadStatus(selectedLead.id, nextStatus)
    setSelectedLead(updated)
    setLeads((current) => current.map((lead) => (lead.id === updated.id ? updated : lead)))
    await refresh()
  }

  async function deleteSelected(): Promise<void> {
    if (selectedIds.size === 0) return
    const ok = window.confirm(`确定删除已选的 ${selectedIds.size} 条线索？此操作不可恢复。`)
    if (!ok) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const count = await window.api.deleteLeads(Array.from(selectedIds))
      setMessage(`已删除 ${count} 条线索`)
      setSelectedLead(null)
      setSelectedIds(new Set())
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  function buildCleanupCriteria() {
    const maxScore =
      cleanupMaxScore.trim() === '' ? undefined : Number(cleanupMaxScore)
    const days = cleanupDays.trim() === '' ? undefined : Number(cleanupDays)
    return {
      maxIntentScoreExclusive:
        typeof maxScore === 'number' && Number.isFinite(maxScore) ? maxScore : undefined,
      statuses: cleanupStatus ? [cleanupStatus] : undefined,
      olderThanDays: typeof days === 'number' && Number.isFinite(days) && days > 0 ? days : undefined
    }
  }

  async function previewCleanup(): Promise<void> {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const count = await window.api.previewCleanupLeads(buildCleanupCriteria())
      setCleanupPreview(count)
      setMessage(count === 0 ? '没有符合条件的线索' : `预计将清理 ${count} 条线索`)
    } catch (reason) {
      setCleanupPreview(null)
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function runCleanup(): Promise<void> {
    const criteria = buildCleanupCriteria()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const preview = await window.api.previewCleanupLeads(criteria)
      if (preview === 0) {
        setCleanupPreview(0)
        setMessage('没有符合条件的线索')
        return
      }
      const ok = window.confirm(`确定清理 ${preview} 条符合条件的线索？此操作不可恢复。`)
      if (!ok) return
      const count = await window.api.cleanupLeads(criteria)
      setMessage(`已清理 ${count} 条线索`)
      setCleanupPreview(null)
      setCleanupOpen(false)
      setSelectedLead(null)
      setSelectedIds(new Set())
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lead-page">
      <header className="lead-page__header">
        <div>
          <h2>线索中心</h2>
          <p className="muted">集中查看潜在线索，并记录当前跟进进度。</p>
        </div>
        <div className="lead-header-actions">
          <span className="lead-count">共 {leads.length} 条</span>
          {leads.length > 0 ? (
            <button
              className={`ghost lead-select-toggle${allSelected ? ' is-active' : ''}`}
              type="button"
              disabled={busy || loading}
              onClick={toggleSelectAll}
            >
              {allSelected ? '取消全选' : '全选本页'}
              {selectedIds.size > 0 ? ` · 已选 ${selectedIds.size}` : ''}
            </button>
          ) : null}
          <button
            className="ghost"
            type="button"
            disabled={busy || selectedIds.size === 0}
            onClick={() => void deleteSelected()}
          >
            删除所选
          </button>
          <button className="ghost" type="button" disabled={busy} onClick={() => setCleanupOpen((v) => !v)}>
            {cleanupOpen ? '收起清理' : '一键清理'}
          </button>
        </div>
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

      {cleanupOpen ? (
        <section className="settings-card lead-cleanup" aria-label="一键清理">
          <p className="muted">
            按条件清理过期或低价值线索。至少填写一项：意向分低于多少、跟进状态、多少天前。
          </p>
          <div className="lead-cleanup__grid">
            <label className="field">
              <span>意向分低于</span>
              <input
                max={100}
                min={0}
                placeholder="例如 60"
                type="number"
                value={cleanupMaxScore}
                onChange={(event) => {
                  setCleanupMaxScore(event.target.value)
                  setCleanupPreview(null)
                }}
              />
            </label>
            <label className="field">
              <span>跟进状态</span>
              <select
                value={cleanupStatus}
                onChange={(event) => {
                  setCleanupStatus(event.target.value as StatusFilter)
                  setCleanupPreview(null)
                }}
              >
                <option value="">不限状态</option>
                {Object.entries(LEAD_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>更新时间早于（天）</span>
              <input
                min={1}
                placeholder="例如 30"
                type="number"
                value={cleanupDays}
                onChange={(event) => {
                  setCleanupDays(event.target.value)
                  setCleanupPreview(null)
                }}
              />
            </label>
          </div>
          <div className="settings-actions">
            <button className="ghost" type="button" disabled={busy} onClick={() => void previewCleanup()}>
              预览数量{cleanupPreview != null ? `（${cleanupPreview}）` : ''}
            </button>
            <button className="primary" type="button" disabled={busy} onClick={() => void runCleanup()}>
              确认清理
            </button>
          </div>
        </section>
      ) : null}

      {error ? <p className="error lead-feedback-line">{error}</p> : null}
      {message ? <p className="muted lead-feedback-line">{message}</p> : null}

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
              const checked = selectedIds.has(lead.id)
              return (
                <div className={`lead-item${checked ? ' lead-item--selected' : ''}`} key={lead.id}>
                  <label className="lead-item__check" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(lead.id)}
                    />
                  </label>
                  <button className="lead-item__body" type="button" onClick={() => setSelectedLead(lead)}>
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
                </div>
              )
            })
          : null}
      </section>

      {selectedLead ? (
        <LeadDetailDrawer
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
          onOpenSource={async () => {
            await window.api.openLeadSource(selectedLead)
          }}
          onStatusChange={updateSelectedStatus}
        />
      ) : null}
    </div>
  )
}
