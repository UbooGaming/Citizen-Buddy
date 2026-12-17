@echo off
title Citizen Buddy - Allow Tablet and Phone Access
echo.
echo  ============================================================
echo    CITIZEN BUDDY - One-Click Tablet / Phone Wi-Fi Setup
echo  ============================================================
echo.
echo  This allows tablets and phones on your home Wi-Fi to connect
echo  to Citizen Buddy on port 8765 (Private networks only).
echo  Click "Yes" on the Windows permission prompt.
echo.

powershell -NoProfile -Command "Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile -Command \"Remove-NetFirewallRule -DisplayName ''Citizen Buddy Tablet (8765)'' -ErrorAction SilentlyContinue; New-NetFirewallRule -DisplayName ''Citizen Buddy Tablet (8765)'' -Direction Inbound -Protocol TCP -LocalPort 8765 -Profile Private -Action Allow\"'"

echo.
echo  [DONE] Your tablet or phone can now connect to Citizen Buddy!
echo  Open the SETUP tab in Citizen Buddy and scan the QR code.
echo.
pause
