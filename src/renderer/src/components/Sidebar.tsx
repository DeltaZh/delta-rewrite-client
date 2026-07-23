export type PageId = 'workbench' | 'history' | 'login' | 'rules' | 'settings'

export function Sidebar(props: {
  page: PageId
  collapsed: boolean
  onNavigate: (page: PageId) => void
  onNewTask: () => void
}): JSX.Element {
  const items: { id: PageId | 'new'; label: string; short: string; danger?: boolean }[] = [
    { id: 'workbench', label: '工作台', short: '台' },
    { id: 'new', label: '新任务', short: '新', danger: true },
    { id: 'history', label: '历史任务', short: '史' },
    { id: 'login', label: '平台登录', short: '登' },
    { id: 'rules', label: '提示规则', short: '规' },
    { id: 'settings', label: '设置', short: '设' }
  ]

  return (
    <aside className="sidebar">
      <div className="brand">{props.collapsed ? '仿' : '图文仿写'}</div>
      {items.map((item) => (
        <button
          key={item.id}
          className={`nav-btn ${props.page === item.id ? 'active' : ''} ${item.danger ? 'nav-btn--muted' : ''}`}
          title={item.id === 'new' ? '清空当前工作台并开始新任务' : undefined}
          onClick={() => {
            if (item.id === 'new') props.onNewTask()
            else props.onNavigate(item.id)
          }}
        >
          {props.collapsed ? item.short : item.label}
        </button>
      ))}
    </aside>
  )
}
