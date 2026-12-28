@echo off
setlocal
title Citizen Buddy - First-Time Setup
cd /d "%~dp0.."
set "ROOT=%CD%"

set "PORT=8765"
if not "%CITIZEN_BUDDY_PORT%"=="" set "PORT=%CITIZEN_BUDDY_PORT%"

echo.
echo  ============================================================
echo    CITIZEN BUDDY - Live Star Citizen Cockpit Dashboard
echo    Zero-EXE / Local gRPC Telemetry / PC, Ultrawide, Tablet
echo  ============================================================
echo.

:: 1. Locate Python (prefer bundled signed runtime, else working system Python)
set "PY_CMD="
if exist "%ROOT%\runtime\python.exe" (
    set "PY_CMD=%ROOT%\runtime\python.exe"
    goto :found_python
)
where python >nul 2>&1
if %errorlevel% equ 0 (
    python -c "import sys" >nul 2>&1
    if %errorlevel% equ 0 (
        set "PY_CMD=python"
        goto :found_python
    )
)
where py >nul 2>&1
if %errorlevel% equ 0 (
    py -3 -c "import sys" >nul 2>&1
    if %errorlevel% equ 0 (
        set "PY_CMD=py -3"
        goto :found_python
    )
)

echo [INFO] Python 3.10+ was not found on this PC.
echo.
where winget >nul 2>&1
if %errorlevel% neq 0 goto :manual_python

echo Citizen Buddy can install official Python 3.12 automatically using Windows winget.
set /p "INSTALL_PY=Install Python 3.12 now? (Y/N): "
if /i not "%INSTALL_PY%"=="Y" goto :manual_python

echo.
echo [SETUP] Installing official Python 3.12 via winget...
winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
echo.
echo [DONE] Python installed! Please close this window and double-click Start Citizen Buddy.cmd again.
pause
exit /b 0

:manual_python
echo Please install Python 3.12 from https://www.python.org/downloads/
echo Make sure "Add python.exe to PATH" is checked during install.
echo.
pause
exit /b 1

:found_python
:: 2. Auto-create per-machine virtual environment in %LOCALAPPDATA%\CitizenBuddy\venv (outside OneDrive)
set "VENV_BASE=%LOCALAPPDATA%\CitizenBuddy"
set "VENV_DIR=%VENV_BASE%\venv"
set "VENV_PY=%VENV_DIR%\Scripts\python.exe"
set "VENV_PYW=%VENV_DIR%\Scripts\pythonw.exe"

if exist "%VENV_PY%" if exist "%VENV_PYW%" (
    "%VENV_PY%" -c "import fastapi, uvicorn, grpc" >nul 2>&1
    if %errorlevel% equ 0 goto :launch_app
)

if exist "%VENV_DIR%" (
    echo [SETUP] Existing environment is missing or broken; rebuilding per-machine venv...
    rmdir /s /q "%VENV_DIR%"
)
if not exist "%VENV_BASE%" mkdir "%VENV_BASE%"

echo [SETUP] First-time setup: creating per-machine Python environment at "%VENV_DIR%"...
%PY_CMD% -m venv "%VENV_DIR%"
if %errorlevel% neq 0 goto :venv_fail

echo [SETUP] Installing dependencies: FastAPI, Uvicorn, gRPC...
"%VENV_PY%" -m pip install --upgrade pip --quiet
"%VENV_PY%" -m pip install -r "%ROOT%\requirements.txt" --quiet
if %errorlevel% neq 0 goto :pip_fail

echo [SETUP] Complete!
echo.
goto :launch_app

:venv_fail
echo [ERROR] Failed to create virtual environment.
pause
exit /b 1

:pip_fail
echo [ERROR] Dependency installation failed. Check your internet connection.
pause
exit /b 1

:launch_app
set "URL=http://127.0.0.1:%PORT%"
if not exist "%VENV_PYW%" set "VENV_PYW=%VENV_PY%"

echo [INFO] Closing any previous Citizen Buddy session...
powershell -NoProfile -Command "$c=Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue; foreach($x in $c){ Stop-Process -Id $x.OwningProcess -Force -ErrorAction SilentlyContinue }; Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Citizen Buddy.*(run_silent\.py|app-profile)' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 400" >nul 2>&1

echo [INFO] Starting Citizen Buddy silently in the background...
if not exist "%ROOT%\data" mkdir "%ROOT%\data"

:: Start server silently with pythonw.exe (zero console window)
start "" "%VENV_PYW%" "%ROOT%\server\run_silent.py" %PORT%

:: Open the Edge/Chrome --app cockpit window silently and exit this console
start "" "%VENV_PYW%" "%ROOT%\server\open_window.py" "%URL%"
endlocal
exit /b 0
