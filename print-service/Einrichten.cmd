@echo off
setlocal
cd /d "%~dp0"
set "PY=%LOCALAPPDATA%\AsiaMaiPrint\venv\Scripts\python.exe"
if not exist "%PY%" py -3 -m venv "%LOCALAPPDATA%\AsiaMaiPrint\venv"
if errorlevel 1 goto failed
"%PY%" -m pip install -r requirements.txt
if errorlevel 1 goto failed
if not exist "%PY%" goto failed
"%PY%" -B service.py setup
goto end
:failed
echo Python 3 und Installation pruefen. Einrichten.cmd zuerst starten.
:end
pause
