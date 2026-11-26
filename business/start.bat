@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js не найден. Установите версию 22 или новее с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)
start "" http://localhost:3000
node --disable-warning=ExperimentalWarning server/server.js
pause
