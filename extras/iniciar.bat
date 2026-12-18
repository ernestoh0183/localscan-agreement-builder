@echo off
rem Abre la app con los motores de lectura locales (funciona sin internet).
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No encuentro Node.js en esta computadora. Instalalo desde https://nodejs.org y vuelve a intentar.
  pause
  exit /b 1
)
start "Captura local - no cerrar esta ventana" /min node server.js
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8765/"
