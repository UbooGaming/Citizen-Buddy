' Citizen Buddy - Zero-Flash Silent Launcher (Plain-text VBScript, Zero EXE)
' Double-click this file to open Citizen Buddy with NO black CMD window.

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")

root = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = root

venvPyw = root & "\.venv\Scripts\pythonw.exe"
port = "8765"

' First-time setup (no .venv yet): run tools\first_time_setup.cmd visibly so setup progress is shown
If Not fso.FileExists(venvPyw) Then
    sh.Run "cmd.exe /c """ & root & "\tools\first_time_setup.cmd""", 1, False
    WScript.Quit 0
End If

' Silently close any previous Citizen Buddy server (even if running as Admin) & app window
killCmd = "powershell -NoProfile -WindowStyle Hidden -Command ""try { Invoke-RestMethod -Uri 'http://127.0.0.1:" & port & "/api/server/shutdown' -Method Post -TimeoutSec 2 -ErrorAction SilentlyContinue | Out-Null; Start-Sleep -Milliseconds 600 } catch {}; $c=Get-NetTCPConnection -LocalPort " & port & " -State Listen -ErrorAction SilentlyContinue; foreach($x in $c){ Stop-Process -Id $x.OwningProcess -Force -ErrorAction SilentlyContinue }; Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Citizen Buddy.*(run_silent\.py|app-profile)' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 350"""
sh.Run killCmd, 0, True

' Start silent server and open cockpit window (zero console flash)
sh.Run """" & venvPyw & """ """ & root & "\server\run_silent.py"" " & port, 0, False
sh.Run """" & venvPyw & """ """ & root & "\server\open_window.py"" http://127.0.0.1:" & port, 0, False
