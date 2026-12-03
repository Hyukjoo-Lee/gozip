@echo off
rem gozip - start backend (8080) and frontend (3000) in the background
rem logs: logs\backend.log, logs\frontend.log
cd /d "%~dp0"
if not exist logs mkdir logs

node deploy\dev.mjs db-up
if errorlevel 1 exit /b 1

netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul
if %errorlevel%==0 (
  echo [backend]  already running on 8080
) else (
  echo [backend]  starting in background...
  powershell -NoProfile -Command "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','node ..\deploy\dev.mjs backend > ..\logs\backend.log 2>&1' -WorkingDirectory '%~dp0backend' -WindowStyle Hidden"
)

netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if %errorlevel%==0 (
  echo [frontend] already running on 3000
) else (
  echo [frontend] starting in background...
  powershell -NoProfile -Command "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','node ..\deploy\dev.mjs frontend > ..\logs\frontend.log 2>&1' -WorkingDirectory '%~dp0frontend' -WindowStyle Hidden"
)

echo.
echo Waiting for servers (up to 5 minutes)...
set /a WAITED=0
:wait
set BE=0
set FE=0
netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul && set BE=1
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul && set FE=1
if %BE%==1 if %FE%==1 goto ready
if %WAITED% GEQ 300 goto timeout
timeout /t 5 /nobreak >nul
set /a WAITED+=5
goto wait

:ready
echo.
echo READY  backend: http://localhost:8080/api/health
echo        frontend: http://localhost:3000
echo To stop: stop.bat
exit /b 0

:timeout
echo.
echo NOT READY after 5 minutes. backend=%BE% frontend=%FE%
echo Check logs\backend.log and logs\frontend.log
exit /b 1
