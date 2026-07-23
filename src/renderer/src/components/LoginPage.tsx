import { useEffect, useState } from 'react'
import { Platform } from '@shared/types'

export function LoginPage(): JSX.Element {
  const [douyin, setDouyin] = useState(false)
  const [xhs, setXhs] = useState(false)
  const [msg, setMsg] = useState('')

  const refresh = async () => {
    const d = await window.api.loginStatus('douyin')
    const x = await window.api.loginStatus('xiaohongshu')
    setDouyin(d.loggedIn)
    setXhs(x.loggedIn)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const open = async (platform: Platform) => {
    await window.api.openLogin(platform)
    setMsg('请在弹出窗口完成登录，完成后点「刷新状态」')
  }

  return (
    <div className="panel" style={{ maxWidth: 720 }}>
      <h2>平台登录</h2>
      <p className="muted">
        在内嵌浏览器中登录后，客户端才能用你的登录态打开作品链接并解析内容。不会收集账号密码。
      </p>

      <div className="row" style={{ marginBottom: 12 }}>
        <div className="panel" style={{ flex: 1 }}>
          <h3>抖音</h3>
          <p>{douyin ? '已登录' : '未登录'}</p>
          <div className="row">
            <button className="primary" onClick={() => open('douyin')}>
              登录抖音
            </button>
            <button
              className="ghost"
              onClick={async () => {
                await window.api.clearLogin('douyin')
                await refresh()
              }}
            >
              清除会话
            </button>
          </div>
        </div>
        <div className="panel" style={{ flex: 1 }}>
          <h3>小红书</h3>
          <p>{xhs ? '已登录' : '未登录'}</p>
          <div className="row">
            <button className="primary" onClick={() => open('xiaohongshu')}>
              登录小红书
            </button>
            <button
              className="ghost"
              onClick={async () => {
                await window.api.clearLogin('xiaohongshu')
                await refresh()
              }}
            >
              清除会话
            </button>
          </div>
        </div>
      </div>

      <button className="ghost" onClick={() => void refresh()}>
        刷新状态
      </button>
      {msg ? <p className="muted">{msg}</p> : null}
    </div>
  )
}
