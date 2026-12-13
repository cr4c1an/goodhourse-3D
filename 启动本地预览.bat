@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node_modules\esbuild" (
  if exist "dist\index.html" (
    start "" "dist\index.html"
  ) else (
    echo 源码预览需要 Node.js 20 或更高版本。在项目目录先执行 npm ci。
    pause
  )
  exit /b
)
node tools\serve.js --open
if errorlevel 1 pause
