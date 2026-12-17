@echo off
title Stop Citizen Buddy
echo Stopping Citizen Buddy server on port 8765...
powershell -NoProfile -Command ^
  "$conns = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue;" ^
  "foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host ('Stopped PID ' + $c.OwningProcess) }"
echo Done.
timeout /t 2 >nul
