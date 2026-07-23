import { THEME_OPTIONS, ThemeId } from '@shared/types'

export function ThemeSwitcher(props: {
  value: ThemeId
  onChange: (theme: ThemeId) => void
}): JSX.Element {
  return (
    <label className="field" style={{ marginBottom: 0, minWidth: 140 }}>
      <span className="muted">主题</span>
      <select
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as ThemeId)}
      >
        {THEME_OPTIONS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  )
}
