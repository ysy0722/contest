@echo off
chcp 65001 >nul
title YaoYao - SiShui ZheGou Pottery
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   [X] Node.js not found.
  echo       Install Node.js 18+ from https://nodejs.org
  echo       then double-click this file again.
  echo.
  pause
  exit /b 1
)

echo.
echo   Starting server, the browser will open automatically.
echo   If it does not, just visit: http://localhost:5173
echo.

node server.js --open

echo.
echo   Server stopped. You can close this window.
pause
