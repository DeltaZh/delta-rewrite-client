# 清理应用用户数据，保留 backups 并打开，供用户手动删除备份
$ErrorActionPreference = 'SilentlyContinue'
# 含当前与历史目录名
$names = @('图文仿写', 'delta_rewrite_client', '百炼图文仿写', 'bailian-rewrite-client')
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

foreach ($name in $names) {
  $p = Join-Path $env:LOCALAPPDATA $name
  if (Test-Path -LiteralPath $p) {
    Get-ChildItem -LiteralPath $p -Force -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -in @('Cache', 'Code Cache', 'GPUCache', 'logs') } |
      Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
  }
}

if (-not $opened) {
  Write-Host '未找到用户数据目录（可能已清理）。'
}

exit 0
