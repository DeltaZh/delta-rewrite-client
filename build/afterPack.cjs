const fs = require('fs')
const path = require('path')

/**
 * 将「干净卸载」入口复制到程序目录：
 * - Windows: 干净卸载.cmd + clean-userdata.ps1
 * - macOS: 干净卸载.command（与 .app 同级，便于 DMG/安装后使用）
 */
exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName
  const outDir = context.appOutDir
  const buildDir = __dirname

  if (platform === 'win32') {
    const files = [
      ['干净卸载.cmd', '干净卸载.cmd'],
      ['clean-userdata.ps1', 'clean-userdata.ps1']
    ]
    for (const [fromName, toName] of files) {
      const from = path.join(buildDir, fromName)
      const to = path.join(outDir, toName)
      fs.copyFileSync(from, to)
    }
    return
  }

  if (platform === 'darwin') {
    const from = path.join(buildDir, '干净卸载.command')
    const to = path.join(outDir, '干净卸载.command')
    fs.copyFileSync(from, to)
    fs.chmodSync(to, 0o755)
  }
}
