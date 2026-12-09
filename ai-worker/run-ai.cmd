@echo off
setlocal
cd /d "%~dp0..\backend" || exit /b 1
set "worker_python=%~dp0..\..\Work_Plan\test_AI\.venv\Scripts\python.exe"
if defined VIRTUAL_ENV set "worker_python=%VIRTUAL_ENV%\Scripts\python.exe"
"%worker_python%" "%~dp0worker.py" %*
exit /b %errorlevel%
