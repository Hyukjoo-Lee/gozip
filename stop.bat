@echo off
rem gozip - stop backend (8080) and frontend (3000)
cd /d "%~dp0"
for %%P in (8080 3000) do (
  for /f "tokens=5" %%I in ('netstat -ano ^| findstr /R /C:":%%P .*LISTENING"') do (
    echo stopping port %%P - PID %%I
    taskkill /PID %%I /T /F >nul 2>&1
  )
)
node deploy\dev.mjs db-stop
if errorlevel 1 exit /b 1
echo done.
