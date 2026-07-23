# 清理应用用户数据，保留 backups 并打开，供用户手动删除备份
$ErrorActionPreference = 'SilentlyContinue'
$names = @('百炼图文仿写', 'bailian-rewrite-client')
$opened = $false

foreach ($name in $names) {
  $root = Join-Path $env:APPDATA $name
  if (-not (Test-Path -LiteralPath $root)) { continue }

  $backups = Join-Path $root 'backups'
  New-Item -ItemType Directory -Force -Path $backups | Out-Null

  Get-ChildItem -LiteralPath $root -Force | Where-Object { $_.Name -ne 'backups' } | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
  }

  if (-not $opened) {
    Start-Process explorer.exe -ArgumentList "`"$backups`""
    $opened = $true
  }
}

# 清理可能存在的本地缓存目录
foreach ($name in $names) {
  foreach ($base in @($env:LOCALAPPDATA, (Join-Path $env:LOCALAPPDATA 'Programs'))) {
    $p = Join-Path $base $name
    if (Test-Path -LiteralPath $p) {
      # Programs 下是安装目录，不要在这里删安装文件（由 Uninstall.exe 负责）
      if ($base -eq $env:LOCALAPPDATA -and $p -notmatch '\\Programs\\') {
        # 仅删 LOCALAPPDATA\产品名（若 Electron 写过缓存）
        Get-ChildItem -LiteralPath $p -Force -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -in @('Cache', 'Code Cache', 'GPUCache', 'logs') } |
          Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
      }
    }
  }
}

if (-not $opened) {
  Write-Host '未找到用户数据目录（可能已清理）。'
}

exit 0
