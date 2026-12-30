@echo off
title Marquee
cd /d "%~dp0"
where node >nul 2>nul || (echo Marquee needs Node.js 24 or newer: https://nodejs.org & pause & exit /b 1)
start "Marquee server - close this window to stop" /min node server.js
ping -n 3 127.0.0.1 >nul
start "" http://127.0.0.1:4747
