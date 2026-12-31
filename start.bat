@echo off
rem ZhiDa local server launcher (Windows)
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 engine\server.py
  goto :done
)
where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 was not found. Please install it from https://www.python.org/ and try again.
  pause
  exit /b 1
)
python engine\server.py
:done
if errorlevel 1 pause
