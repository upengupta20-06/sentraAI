@echo off
cd /d "%~dp0"

if not exist "backend\node_modules" (
    echo Run setup.bat first.
    pause
    exit /b 1
)

echo Starting SentraAI on http://localhost:3000
echo Press Ctrl+C to stop.
echo.
call npm run dev
pause
