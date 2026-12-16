@echo off
setlocal
cd /d "%~dp0"
set "PY=%LOCALAPPDATA%\AsiaMaiPrint\venv\Scripts\python.exe"
if not exist "%PY%" goto failed
"%PY%" -B service.py cancel
goto end
:failed
echo Python 3 und Installation pruefen. Einrichten.cmd zuerst starten.
:end
pause
