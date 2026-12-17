@echo off
setlocal
title Build Citizen Buddy Release Zip
cd /d "%~dp0"

set "VERSION=v0.1.0"
set "OUT_DIR=%~dp0dist"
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
mkdir "%STAGE_DIR%"

:: Copy clean app files (excluding .venv, data, dist, __pycache__, .git, tools, and plaintext data.js)
robocopy "%~dp0app" "%STAGE_DIR%\app" /E /NFL /NDL /NJH /NJS /NC /NS /NP >nul
robocopy "%~dp0server" "%STAGE_DIR%\server" /E /XD __pycache__ /XF *.pyc data.js /NFL /NDL /NJH /NJS /NC /NS /NP >nul

copy /y "%~dp0Start Citizen Buddy.vbs" "%STAGE_DIR%\" >nul
copy /y "%~dp0Start Citizen Buddy.cmd" "%STAGE_DIR%\" >nul
copy /y "%~dp0Stop Citizen Buddy.cmd" "%STAGE_DIR%\" >nul
copy /y "%~dp0Enable Tablet Access.cmd" "%STAGE_DIR%\" >nul
copy /y "%~dp0requirements.txt" "%STAGE_DIR%\" >nul
copy /y "%~dp0README.md" "%STAGE_DIR%\" >nul

powershell -NoProfile -Command "Compress-Archive -Path '%OUT_DIR%\_release_stage\Citizen Buddy' -DestinationPath '%ZIP_PATH%' -Force"
rmdir /s /q "%OUT_DIR%\_release_stage"

echo [OK] Release zip ready:
echo      %ZIP_PATH%
echo.
echo Drag and drop this zip onto your GitHub Releases page!
echo.
pause
endlocal
