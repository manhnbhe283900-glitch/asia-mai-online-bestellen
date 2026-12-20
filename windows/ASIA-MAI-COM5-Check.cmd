@echo off
setlocal
title ASIA MAI - COM5 - Read only
echo === EPSON / Windows / COM5 ===
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Printer | Where-Object { $_.PortName -match '(^|,\s*)COM5:?(,|$)' -or $_.DriverName -like '*m30*' } | Select-Object DriverName,PortName,PrinterStatus,WorkOffline,Direct,Queued,EnableBIDI,PrintProcessor | Format-List; Get-Service Spooler | Select-Object Name,Status | Format-Table"
echo === ASIA MAI timing.log - ms ===
powershell.exe -NoProfile -NonInteractive -Command "$p=Join-Path $env:LOCALAPPDATA 'AsiaMaiPrint\timing.log'; if(Test-Path -LiteralPath $p){ Get-Content -LiteralPath $p -Tail 10 } else { Write-Output 'No timing.log for this Windows user.' }"
echo.
echo Read only. No print request or configuration change.
pause
