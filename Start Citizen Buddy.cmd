@echo off
setlocal
cd /d "%~dp0"
set "ROOT=%CD%"
set "PORT=8765"
set "VENV_DIR=%LOCALAPPDATA%\CitizenBuddy\venv"
set "PY=%VENV_DIR%\Scripts\python.exe"
set "PYW=%VENV_DIR%\Scripts\pythonw.exe"

if not exist "%PYW%" (
    call "%ROOT%\tools\first_time_setup.cmd"
    exit /b %ERRORLEVEL%
)
if not exist "%PY%" (
    call "%ROOT%\tools\first_time_setup.cmd"
    exit /b %ERRORLEVEL%
)
"%PY%" -c "import sys" >nul 2>&1
if %ERRORLEVEL% neq 0 (
    call "%ROOT%\tools\first_time_setup.cmd"
    exit /b %ERRORLEVEL%
)

:: Cleanly stop any previous Citizen Buddy session (even if running as Admin)
powershell -NoProfile -WindowStyle Hidden -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:%PORT%/api/server/shutdown' -Method Post -TimeoutSec 2 -ErrorAction SilentlyContinue | Out-Null; Start-Sleep -Milliseconds 500 } catch {}; $c=Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue; foreach($x in $c){ Stop-Process -Id $x.OwningProcess -Force -ErrorAction SilentlyContinue }; Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Citizen Buddy.*(run_silent\.py|app-profile)' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 250"

:: Launch server and cockpit window silently (no lingering CMD window)
start "" "%PYW%" "%ROOT%\server\run_silent.py" %PORT%
start "" "%PYW%" "%ROOT%\server\open_window.py" http://127.0.0.1:%PORT%
exit /b 0
