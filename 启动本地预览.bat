@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  start "" "index.html"
  exit /b
)
node tools\serve.js --open
if errorlevel 1 pause
