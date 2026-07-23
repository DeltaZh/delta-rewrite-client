#!/bin/bash
# 图文仿写 - macOS 干净卸载（放在 .app 同级目录）
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="图文仿写"
APP_PATH="$DIR/${APP_NAME}.app"

echo ""
echo "========================================"
echo " ${APP_NAME} - 干净卸载"
echo "========================================"
echo ""
echo "将清除本机配置/任务/登录等数据（保留备份并打开），"
echo "并尝试将应用程序移到废纸篓。"
echo ""
read -r -p "输入 YES 后回车继续：" CONFIRM
if [[ "$CONFIRM" != "YES" ]]; then
  echo "已取消。"
  read -r -p "按回车关闭…"
  exit 1
fi

open_backups() {
  local root="$1"
  local backups="$root/backups"
  mkdir -p "$backups"
  if [[ "$OPENED" != "1" ]]; then
    open "$backups" || true
    OPENED=1
  fi
}

wipe_support() {
  local root="$1"
  [[ -d "$root" ]] || return 0
  open_backups "$root"
  shopt -s dotglob nullglob
  for item in "$root"/*; do
    base="$(basename "$item")"
    if [[ "$base" == "backups" ]]; then
      continue
    fi
    rm -rf "$item"
  done
  shopt -u dotglob nullglob
}

OPENED=0
# 当前与历史目录名一并清理
wipe_support "$HOME/Library/Application Support/${APP_NAME}"
wipe_support "$HOME/Library/Application Support/delta_rewrite_client"
wipe_support "$HOME/Library/Application Support/bailian-rewrite-client"
wipe_support "$HOME/Library/Application Support/百炼图文仿写"

rm -rf "$HOME/Library/Caches/${APP_NAME}" \
  "$HOME/Library/Caches/delta_rewrite_client" \
  "$HOME/Library/Caches/bailian-rewrite-client" \
  "$HOME/Library/Logs/${APP_NAME}" \
  "$HOME/Library/Logs/delta_rewrite_client" \
  "$HOME/Library/Logs/bailian-rewrite-client" 2>/dev/null || true

if [[ -d "$APP_PATH" ]]; then
  echo "正在将 ${APP_NAME}.app 移到废纸篓…"
  if command -v osascript >/dev/null 2>&1; then
    osascript -e "tell application \"Finder\" to delete POSIX file \"$APP_PATH\"" || rm -rf "$APP_PATH"
  else
    rm -rf "$APP_PATH"
  fi
elif [[ -d "/Applications/${APP_NAME}.app" ]]; then
  echo "正在将 /Applications 中的应用移到废纸篓…"
  APP_PATH="/Applications/${APP_NAME}.app"
  osascript -e "tell application \"Finder\" to delete POSIX file \"$APP_PATH\"" || rm -rf "$APP_PATH"
else
  echo "未找到 ${APP_NAME}.app，请手动删除应用（若仍存在）。"
fi

echo ""
echo "干净卸载完成。请在已打开的备份文件夹中手动删除备份（如需要）。"
read -r -p "按回车关闭…"
exit 0
