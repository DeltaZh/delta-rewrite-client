; 程序目录内「干净卸载.cmd」会启动 Uninstall.exe，最终执行本宏。
; 清理用户数据（保留 backups）并打开备份文件夹。

!macro customUnInstall
  IfFileExists "$INSTDIR\clean-userdata.ps1" 0 clean_fallback
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\clean-userdata.ps1"'
    Goto clean_done
  clean_fallback:
    StrCpy $0 "$APPDATA\${APP_FILENAME}"
    RMDir /r "$0\Cache"
    RMDir /r "$0\Code Cache"
    RMDir /r "$0\GPUCache"
    RMDir /r "$0\DawnGraphiteCache"
    RMDir /r "$0\DawnWebGPUCache"
    RMDir /r "$0\Local Storage"
    RMDir /r "$0\Session Storage"
    RMDir /r "$0\Partitions"
    RMDir /r "$0\blob_storage"
    RMDir /r "$0\IndexedDB"
    RMDir /r "$0\Network"
    RMDir /r "$0\logs"
    RMDir /r "$0\Crashpad"
    RMDir /r "$0\tasks"
    Delete "$0\config.json"
    Delete "$0\dashscope-api-key.bin"
    Delete "$0\dashscope-api-key.txt"
    Delete "$0\Preferences"
    Delete "$0\Local State"
    IfFileExists "$0\backups" 0 clean_done
      ExecShell "open" "$0\backups"
  clean_done:
!macroend
