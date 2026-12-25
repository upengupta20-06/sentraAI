@echo off
cd /d "%~dp0"
echo Setting up SentraAI...
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is missing. Install version 22 or newer from https://nodejs.org and run this again.
    pause
    exit /b 1
)

if not exist "backend\.env" (
    copy "backend\.env.example" "backend\.env" >nul
    echo Created backend\.env
) else (
    echo Keeping your existing backend\.env
)

call npm run setup
if errorlevel 1 (
    echo.
    echo The installation failed. See the messages above.
    pause
    exit /b 1
)

echo.
echo Setup is done.
echo   To try it with sample data and no database:  npm run demo
echo   To work on it with your own MongoDB:         start.bat
pause
