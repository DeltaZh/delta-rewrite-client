import { useEffect, useState } from 'react'
import type { Lead, LeadStatus } from '@shared/types'
import {
  formatLeadTime,
  getIntentDisplay,
  LEAD_STATUS_LABELS,
  PLATFORM_LABELS,
  SOURCE_TYPE_LABELS
} from './leadDisplay'

interface LeadDetailDrawerProps {
  lead: Lead
  onClose: () => void
  onStatusChange: (status: LeadStatus) => Promise<void>
  onOpenSource: () => Promise<void>
}

export function LeadDetailDrawer({
  lead,
  onClose,
  onStatusChange,
  onOpenSource
}: LeadDetailDrawerProps): JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const intent = getIntentDisplay(lead.intentScore)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  async function changeStatus(status: LeadStatus): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await onStatusChange(status)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function openSource(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await onOpenSource()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lead-drawer-backdrop" role="presentation" onMouseDown={onClose}>
      <aside
        aria-label="线索详情"
        aria-modal="true"
        className="lead-drawer"
        role="dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="lead-drawer__header">
          <div>
            <span className={`lead-intent lead-intent--${intent.tone}`}>{intent.label}</span>
            <h3>{lead.nickname || '未填写昵称'}</h3>
            <p className="muted">
              {PLATFORM_LABELS[lead.platform]} · {SOURCE_TYPE_LABELS[lead.sourceType]} · 意向分{' '}
              {lead.intentScore}
            </p>
          </div>
          <button aria-label="关闭线索详情" className="ghost" type="button" onClick={onClose}>
            关闭
          </button>
        </header>

        <div className="lead-drawer__content">
          <section>
            <h4>线索原文</h4>
            <p className="lead-detail-text">{lead.rawText}</p>
          </section>
          <section>
            <h4>判断理由</h4>
            <p className="lead-detail-text">{lead.reason || '暂无判断理由'}</p>
          </section>
          <section>
            <h4>线索标签</h4>
            <div className="lead-tags">
              {lead.tags.length > 0 ? (
                lead.tags.map((tag) => <span key={tag}>{tag}</span>)
              ) : (
                <span className="muted">暂无标签</span>
              )}
            </div>
          </section>
          {lead.lifeStage ? (
            <section>
              <h4>当前阶段</h4>
              <p className="lead-detail-text">{lead.lifeStage}</p>
            </section>
          ) : null}
          <section>
            <h4>发现时间</h4>
            <p className="lead-detail-text">{formatLeadTime(lead.createdAt)}</p>
          </section>
          <label className="field">
            <span>跟进状态</span>
            <select
              disabled={busy}
              value={lead.status}
              onChange={(event) => void changeStatus(event.target.value as LeadStatus)}
            >
              {Object.entries(LEAD_STATUS_LABELS).map(([status, label]) => (
                <option key={status} value={status}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <footer className="lead-drawer__footer">
          <button className="primary" disabled={busy} type="button" onClick={() => void openSource()}>
            {busy
              ? '打开中…'
              : lead.sourceType === 'comment'
                ? '打开对应评论'
                : lead.platform === 'douyin'
                  ? '打开这条视频'
                  : '打开这条笔记'}
          </button>
          {error ? <p className="error">{error}</p> : null}
        </footer>
      </aside>
    </div>
  )
}
