import { useEffect, useState } from 'react'
import { TaskRecord } from '@shared/types'

export function HistoryPage(props: {
  onOpen: (task: TaskRecord) => void
}): JSX.Element {
  const [tasks, setTasks] = useState<TaskRecord[]>([])

  const refresh = async () => {
    setTasks(await window.api.listTasks())
  }

  useEffect(() => {
    void refresh()
  }, [])

  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>历史任务</h2>
        <button className="ghost" onClick={() => void refresh()}>
          刷新
        </button>
      </div>
      {tasks.length === 0 ? <p className="muted">暂无历史任务</p> : null}
      <div style={{ display: 'grid', gap: 8 }}>
        {tasks.map((t) => (
          <div key={t.id} className="panel" style={{ padding: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{t.title || t.platform || '未命名任务'}</strong>
              <span className="muted">{new Date(t.updatedAt).toLocaleString()}</span>
            </div>
            <p className="muted" style={{ margin: '8px 0' }}>
              {(t.resultText || t.sourceContent).slice(0, 120)}
            </p>
            <div className="row">
              <button className="primary" onClick={() => props.onOpen(t)}>
                打开
              </button>
              <button
                className="ghost"
                onClick={async () => {
                  await window.api.deleteTask(t.id)
                  await refresh()
                }}
              >
                删除
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
