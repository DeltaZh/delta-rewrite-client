@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

echo.
echo  ========================================
echo   百炼图文仿写 - 干净卸载
echo  ========================================
echo.
echo  将执行：
echo   1. 清除本机配置、任务、API Key、登录会话等残留
echo   2. 保留「备份」文件夹并打开，便于你手动删除备份
echo   3. 卸载程序文件
echo.
set /p CONFIRM=输入 YES 后回车继续，其它键取消： 
if /I not "%CONFIRM%"=="YES" (
  echo 已取消。
  pause
  exit /b 1
)

echo.

rem 安装版：交给 Uninstall.exe（NSIS 会清理数据并打开备份目录）
for %%F in ("%~dp0Uninstall*.exe") do (
  if exist "%%~fF" (
    echo 正在启动卸载程序…
    start "" "%%~fF"
    endlocal
    exit /b 0
  )
)

rem 便携/解压版：仅清理用户数据
echo 未找到 Uninstall*.exe，按便携版处理：仅清理用户数据…
if exist "%~dp0clean-userdata.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0clean-userdata.ps1"
) else (
  echo 缺少 clean-userdata.ps1。
)
echo.
echo 如需删除程序文件，请手动删除本文件夹：
echo %~dp0
echo.
pause
endlocal
exit /b 0
