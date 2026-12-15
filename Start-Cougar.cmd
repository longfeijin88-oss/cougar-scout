@echo off
cd /d "%~dp0"
where npm >nul 2>&1 || (echo Install Node.js 24 from https://nodejs.org/ first. & goto finish)
if not exist .env copy .env.example .env
if not exist node_modules (call npm ci || goto finish)
call npm run build || goto finish
echo Open http://127.0.0.1:3000 after the server starts.
call npm start
:finish
pause
