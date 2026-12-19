@echo off
setlocal
title ASIA MAI - Dashboard
set "MAI_ICON=%~dp0ASIA-MAI.ico"
echo ASIA MAI - Windows 10 / 11
echo Chi dan link quan tri rieng HTTPS. Khong nhap mat khau.
echo Nur den privaten HTTPS-Link eingeben. Kein Passwort.
powershell.exe -NoLogo -NoProfile -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$link=(Read-Host 'Link').Trim().TrimEnd('/');" ^
  "if ($link -cnotmatch '^https://asiamai-meckelfeld\.de/[a-f0-9]{48}$') { throw 'Link khong hop le / Ungueltiger Link' };" ^
  "$browser=$null; foreach($app in @('Microsoft\Edge\Application\msedge.exe','Google\Chrome\Application\chrome.exe')) { foreach($dir in @(${env:ProgramFiles(x86)},$env:ProgramFiles,$env:LOCALAPPDATA)) { if ($dir) { $p=Join-Path $dir $app; if(Test-Path -LiteralPath $p -PathType Leaf){$browser=$p;break} } }; if($browser){break} };" ^
  "if (!$browser) { throw 'Can Edge hoac Chrome / Edge oder Chrome erforderlich' };" ^
  "$folder=Join-Path $env:LOCALAPPDATA 'ASIA MAI Dashboard'; [void][IO.Directory]::CreateDirectory($folder);" ^
  "$icon=Join-Path $folder 'ASIA-MAI.ico'; if($env:MAI_ICON -ne $icon){ Copy-Item -LiteralPath $env:MAI_ICON -Destination $icon -Force };" ^
  "$desktop=[Environment]::GetFolderPath('DesktopDirectory'); $file=Join-Path $desktop 'ASIA MAI - Dashboard.lnk';" ^
  "$sh=New-Object -ComObject WScript.Shell; $shortcut=$sh.CreateShortcut($file);" ^
  "$shortcut.TargetPath=$browser; $shortcut.Arguments='--app='+$link+'/'; $shortcut.IconLocation=$icon+',0'; $shortcut.Description='ASIA MAI Dashboard'; $shortcut.Save();" ^
  "if(!(Test-Path -LiteralPath $file)){throw 'Shortcut failed'}; Write-Host 'OK - ASIA MAI Dashboard / Desktop'"
if errorlevel 1 echo Loi cai dat / Installation fehlgeschlagen
pause
endlocal
