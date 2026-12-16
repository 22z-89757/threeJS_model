@echo off
setlocal
cd /d "%~dp0three" || exit /b 1
where npm >nul 2>nul || (
  echo Please install Node.js 22.12 or newer first.
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" goto install
if not exist "node_modules\lucide\package.json" goto install
if exist "node_modules\playwright-core\package.json" goto launch
:install
(
  call npm ci
  if errorlevel 1 goto failed
)
:launch
call npm run dev -- --open
if not errorlevel 1 exit /b 0
:failed
echo Could not start the workbench. Check the messages above.
pause
exit /b 1
