@echo off
setlocal enabledelayedexpansion
pushd "%~dp0"
title Guiyuan Portable

set "ROOT=%CD%"
set "APPDIR=%ROOT%\app"
set "DATA=%ROOT%\data"
set "LOGS=%DATA%\logs"
set "JAVA=%APPDIR%\runtime\bin\java.exe"
set "APPPORT=8088"
set "CFG=%DATA%\config.cmd"
set "LOGINFILE=%DATA%\first-login.txt"
set "SHOWN=%DATA%\guide-shown.txt"

if not exist "%DATA%" mkdir "%DATA%"
if not exist "%LOGS%" mkdir "%LOGS%"

if not exist "%JAVA%" (
  echo [ERROR] Missing app\runtime\bin\java.exe - please extract the full zip again.
  goto :end
)
if not exist "%APPDIR%\app.jar" (
  echo [ERROR] Missing app\app.jar - please extract the full zip again.
  goto :end
)

echo.
echo   Guiyuan Portable
echo   ----------------------------------------
echo   Data folder: %DATA%
echo.

rem Random credentials, generated once and stored next to the data.
rem %RANDOM% is sufficient: the app only listens on 127.0.0.1.
if not exist "%CFG%" (
  set "ADMINPWD=Guiyuan!RANDOM!9"
  set "JWTSECRET=g!RANDOM!!RANDOM!!RANDOM!!RANDOM!!RANDOM!!RANDOM!!RANDOM!"
  > "%CFG%" echo set "ADMINPWD=!ADMINPWD!"
  >> "%CFG%" echo set "JWTSECRET=!JWTSECRET!"
)
call "%CFG%"

echo   Starting Guiyuan, first launch takes about 15-30 seconds...
set "APP_DATA_DIR=%DATA%"
set "APP_UPLOAD_DIR=%DATA%\uploads"
set "SERVER_PORT=%APPPORT%"
set "SERVER_ADDRESS=127.0.0.1"
set "SPRING_PROFILES_ACTIVE=portable,production"
set "SPRING_DATASOURCE_URL=jdbc:h2:file:%DATA:\=/%/db/guiyuan;MODE=MySQL;DATABASE_TO_LOWER=TRUE"
set "ADMINENV=INITIAL_ADMIN_PASSWORD"
set "%ADMINENV%=!ADMINPWD!"
set "JWT_SECRET=!JWTSECRET!"
set "TZ=Asia/Shanghai"

start "Guiyuan" /min cmd /c ""%JAVA%" -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xms256m -Xmx1024m -jar "%APPDIR%\app.jar" >> "%LOGS%\app.log" 2>&1"

set /a tries=0
:waitapp
curl.exe -s -o nul --max-time 2 http://127.0.0.1:%APPPORT%/api/health 2>nul
if not errorlevel 1 goto :appready
powershell -NoProfile -Command "try{exit [int]((Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:%APPPORT%/api/health' -TimeoutSec 2).StatusCode -ne 200)}catch{exit 1}" >nul 2>&1
if not errorlevel 1 goto :appready
set /a tries+=1
if !tries! GEQ 90 (
  echo   [ERROR] Guiyuan did not start. See %LOGS%\app.log
  goto :end
)
ping -n 2 127.0.0.1 >nul
goto :waitapp

:appready
if not exist "%LOGINFILE%" (
  echo Admin user: root> "%LOGINFILE%"
  echo Admin password: !ADMINPWD!>> "%LOGINFILE%"
  echo Change this password in Settings after the first login.>> "%LOGINFILE%"
)
echo.
echo   ----------------------------------------
echo    Guiyuan is ready: http://127.0.0.1:%APPPORT%/
echo.
echo    Admin user:     root
echo    Admin password: !ADMINPWD!
echo    (also saved in data\first-login.txt)
echo.
echo    Closing this window keeps Guiyuan running.
echo    To stop it, double-click "stop.bat".
echo   ----------------------------------------
echo.
start "" http://127.0.0.1:%APPPORT%/
if not exist "%SHOWN%" (
  for %%g in ("%ROOT%\*.html") do start "" "%%~fg"
  echo shown> "%SHOWN%"
)
goto :end

:end
echo.
echo Press any key to close this window...
pause >nul
popd
endlocal
