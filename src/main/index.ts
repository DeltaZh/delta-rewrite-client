import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { registerIpc } from './ipc'
import {
  registerSessionProtocolGuards,
  registerWebContentsProtocolGuard
} from './blockExternalProtocols'
import { startBackupScheduler } from './backupService'
import { startLeadScheduler } from './leads/scheduler'

let mainWindow: BrowserWindow | null = null

// ready 前只挂 webContents 拦截；session 相关必须等 app ready
registerWebContentsProtocolGuard()

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 560,
    show: false,
    title: '图文仿写',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  // 主窗口外链：仅 http(s) 用系统浏览器打开，避免自定义协议弹窗
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//i.test(details.url)) {
      void shell.openExternal(details.url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerSessionProtocolGuards()
  registerIpc(() => mainWindow)
  startBackupScheduler()
  startLeadScheduler(() => mainWindow)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
