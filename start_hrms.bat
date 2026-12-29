@echo off
setlocal
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found at "%~dp0venv\Scripts\python.exe".
    pause
    exit /b 1
)

echo [1/3] Checking frontend bundle...
pushd frontend
call npm run build
if errorlevel 1 (
    echo [ERROR] Frontend build failed. Fix the syntax/import error above and retry.
    popd
    pause
    exit /b 1
)
echo [2/3] Starting Webpack auto-rebuild watcher (for live React/CSS edits)...
start "HRMS Frontend Watch" /min cmd /c "cd /d ""%~dp0frontend"" && npx webpack --mode production --watch"
popd

echo [3/3] Starting FastAPI HRMS Server from .env host/port (auto-reloads on Python edits)...
"%~dp0venv\Scripts\python.exe" main.py

pause
