export type PageId = 'workbench' | 'history' | 'login' | 'settings'

export function Sidebar(props: {
  page: PageId
  collapsed: boolean
  onNavigate: (page: PageId) => void
  onNewTask: () => void
}): JSX.Element {
  const items: { id: PageId | 'new'; label: string; short: string }[] = [
    { id: 'new', label: '新任务', short: '新' },
    { id: 'workbench', label: '工作台', short: '台' },
    { id: 'history', label: '历史任务', short: '史' },
    { id: 'login', label: '平台登录', short: '登' },
    { id: 'settings', label: '设置', short: '设' }
  ]

  return (
    <aside className="sidebar">
      <div className="brand">{props.collapsed ? '仿' : '图文仿写'}</div>
      {items.map((item) => (
        <button
          key={item.id}
          className={`nav-btn ${props.page === item.id ? 'active' : ''}`}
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
