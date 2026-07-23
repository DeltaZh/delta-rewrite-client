import { useState } from 'react'
import { AppConfig } from '@shared/types'
import { ThemeSwitcher } from './ThemeSwitcher'

export function SettingsPage(props: {
  config: AppConfig
  hasKey: boolean
  onSaveKey: (key: string) => Promise<void>
  onClearKey: () => Promise<void>
  onSaveConfig: (partial: Partial<AppConfig>) => Promise<void>
  onThemeChange: (theme: AppConfig['theme']) => void
}): JSX.Element {
  const [key, setKey] = useState('')
  const [message, setMessage] = useState('')
  const [textModel, setTextModel] = useState(props.config.textModel)
  const [imageModel, setImageModel] = useState(props.config.imageModel)

  return (
    <div className="panel" style={{ maxWidth: 640 }}>
      <h2>设置</h2>
      <p className="muted">API Key 仅保存在本机安全存储，不会写入安装包。</p>

      <div className="field">
        <span>百炼 API Key {props.hasKey ? '（已配置）' : '（未配置）'}</span>
        <input
          type="password"
          placeholder={props.hasKey ? '已保存，输入新 Key 可覆盖' : 'sk-...'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </div>
      <div className="row" style={{ marginBottom: 16 }}>
        <button
          className="primary"
          onClick={async () => {
            try {
              await props.onSaveKey(key)
              setKey('')
              setMessage('API Key 已保存')
            } catch (err) {
              setMessage(err instanceof Error ? err.message : String(err))
            }
          }}
        >
          保存 Key
        </button>
        <button
          className="ghost"
          onClick={async () => {
            await props.onClearKey()
            setMessage('已清除 API Key')
          }}
        >
          清除 Key
        </button>
      </div>

      <ThemeSwitcher value={props.config.theme} onChange={props.onThemeChange} />

      <div className="field" style={{ marginTop: 12 }}>
        <span>文本模型</span>
        <input value={textModel} onChange={(e) => setTextModel(e.target.value)} />
      </div>
      <div className="field">
        <span>生图模型</span>
        <input value={imageModel} onChange={(e) => setImageModel(e.target.value)} />
      </div>
      <button
        className="primary"
        onClick={async () => {
          await props.onSaveConfig({ textModel, imageModel })
          setMessage('模型设置已保存')
        }}
      >
        保存模型设置
      </button>
      {message ? <p className="muted">{message}</p> : null}
    </div>
  )
}
