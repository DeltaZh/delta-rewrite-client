export type PageId =
  | 'workbench'
  | 'history'
  | 'login'
  | 'rules'
  | 'settings'
  | 'crawlTasks'
  | 'leadCenter'

type NavSectionId = 'yanghao' | 'huoke' | 'common'

type NavItem =
  | { kind: 'section'; id: NavSectionId; label: string; short: string }
  | { kind: 'link'; id: PageId; label: string; short: string; section: NavSectionId }
  | { kind: 'action'; id: 'new'; label: string; short: string; section: 'yanghao' }

const NAV_ITEMS: NavItem[] = [
  { kind: 'section', id: 'yanghao', label: '养号', short: '养' },
  { kind: 'link', id: 'workbench', label: '工作台', short: '台', section: 'yanghao' },
  { kind: 'action', id: 'new', label: '新任务', short: '新', section: 'yanghao' },
  { kind: 'link', id: 'history', label: '历史任务', short: '史', section: 'yanghao' },
  { kind: 'link', id: 'rules', label: '提示规则', short: '规', section: 'yanghao' },
  { kind: 'section', id: 'huoke', label: '获客', short: '获' },
  { kind: 'link', id: 'crawlTasks', label: '采集任务', short: '采', section: 'huoke' },
  { kind: 'link', id: 'leadCenter', label: '线索中心', short: '线', section: 'huoke' },
  { kind: 'section', id: 'common', label: '通用', short: '通' },
  { kind: 'link', id: 'login', label: '平台登录', short: '登', section: 'common' },
  { kind: 'link', id: 'settings', label: '设置', short: '设', section: 'common' }
]

export function Sidebar(props: {
  page: PageId
  collapsed: boolean
  onNavigate: (page: PageId) => void
  onNewTask: () => void
}): JSX.Element {
  return (
    <aside className="sidebar">
      <div className="brand">{props.collapsed ? '仿' : '图文仿写'}</div>
      {NAV_ITEMS.map((item) => {
        if (item.kind === 'section') {
          return (
            <div key={`section-${item.id}`} className="nav-section" aria-hidden={false}>
              {props.collapsed ? item.short : item.label}
            </div>
          )
        }

        if (item.kind === 'action') {
          return (
            <button
              key={item.id}
              type="button"
              className="nav-btn nav-btn--muted"
              title="清空当前工作台并开始新任务"
              onClick={() => props.onNewTask()}
            >
              {props.collapsed ? item.short : item.label}
            </button>
          )
        }

        return (
          <button
            key={item.id}
            type="button"
            className={`nav-btn ${props.page === item.id ? 'active' : ''}`}
            onClick={() => props.onNavigate(item.id)}
          >
            {props.collapsed ? item.short : item.label}
          </button>
        )
      })}
    </aside>
  )
}
