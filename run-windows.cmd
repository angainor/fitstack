@echo off
setlocal EnableExtensions
title FitStack Server

cd /d "%~dp0"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8000"

if not exist "tools\serve.py" (
  echo.
  echo FitStack server files were not found next to this script.
  echo Run this from the FitStack folder, or reinstall FitStack.
  echo.
  pause
  exit /b 1
)

set "PY="
where py >nul 2>&1
if not errorlevel 1 (
  py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
  if not errorlevel 1 set "PY=py -3"
)
if not defined PY (
  where python >nul 2>&1
  if not errorlevel 1 (
    python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
    if not errorlevel 1 set "PY=python"
  )
)
if not defined PY (
  where python3 >nul 2>&1
  if not errorlevel 1 (
    python3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
    if not errorlevel 1 set "PY=python3"
  )
)

if not defined PY (
  echo.
  echo FitStack server needs Python 3.8 or newer.
  echo Install it from https://www.python.org/downloads/windows/
  echo Enable "Add python.exe to PATH" during installation, then try again.
  echo.
  start "" "https://www.python.org/downloads/windows/"
  pause
  exit /b 1
)

echo.
echo Starting FitStack at http://127.0.0.1:%PORT%/
echo Close this window to stop the server.
echo.

start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 900; Start-Process 'http://127.0.0.1:%PORT%/'"
%PY% "tools\serve.py" "%PORT%"

set "RC=%ERRORLEVEL%"
echo.
echo FitStack server stopped.
pause
exit /b %RC%
