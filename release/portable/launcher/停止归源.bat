@echo off
setlocal
pushd "%~dp0"

set "APPPORT=8088"

echo Stopping Guiyuan...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%APPPORT%" ^| findstr LISTENING') do (
  taskkill /F /PID %%p >nul 2>&1
)

echo Stopped. Your genealogy data stays in the data folder.
timeout /t 2 >nul
popd
endlocal
