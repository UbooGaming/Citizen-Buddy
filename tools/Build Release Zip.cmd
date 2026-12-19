@echo off
setlocal
title Build Citizen Buddy Release Zip
cd /d "%~dp0.."
set "ROOT=%CD%"

set "VERSION=v0.1.0"
set "OUT_DIR=%ROOT%\dist"
set "ZIP_PATH=%OUT_DIR%\Citizen-Buddy-%VERSION%.zip"
set "STAGE_DIR=%OUT_DIR%\_release_stage\Citizen Buddy"

echo.
echo  ============================================================
echo    Building Clean GitHub Release Zip: Citizen-Buddy-%VERSION%.zip
echo  ============================================================
echo.

if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"
if exist "%OUT_DIR%\_release_stage" rmdir /s /q "%OUT_DIR%\_release_stage"
if exist "%ZIP_PATH%" del /f /q "%ZIP_PATH%"
mkdir "%STAGE_DIR%\tools"

:: Copy clean app files (excluding .venv, data, dist, __pycache__, .git, pack_mining_data.py, and plaintext data.js)
robocopy "%ROOT%\app" "%STAGE_DIR%\app" /E /NFL /NDL /NJH /NJS /NC /NS /NP >nul
robocopy "%ROOT%\server" "%STAGE_DIR%\server" /E /XD __pycache__ /XF *.pyc data.js /NFL /NDL /NJH /NJS /NC /NS /NP >nul

copy /y "%ROOT%\Start Citizen Buddy.cmd" "%STAGE_DIR%\" >nul
copy /y "%ROOT%\READ ME FIRST.txt" "%STAGE_DIR%\" >nul
copy /y "%ROOT%\requirements.txt" "%STAGE_DIR%\" >nul
copy /y "%ROOT%\README.md" "%STAGE_DIR%\" >nul
copy /y "%ROOT%\tools\first_time_setup.cmd" "%STAGE_DIR%\tools\" >nul
copy /y "%ROOT%\tools\Stop Citizen Buddy.cmd" "%STAGE_DIR%\tools\" >nul
copy /y "%ROOT%\tools\Enable Tablet Access.cmd" "%STAGE_DIR%\tools\" >nul

powershell -NoProfile -Command "Compress-Archive -Path '%OUT_DIR%\_release_stage\Citizen Buddy' -DestinationPath '%ZIP_PATH%' -Force"
rmdir /s /q "%OUT_DIR%\_release_stage"

echo [OK] Release zip ready:
echo      %ZIP_PATH%
echo.
pause
endlocal
