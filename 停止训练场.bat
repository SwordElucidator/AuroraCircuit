@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul 2>&1
title Aurora Circuit - 停止训练场服务器
cd /d "%~dp0"

set "PORT=4175"
echo.
echo  ============================================================
echo    Aurora Circuit . 停止训练场服务器
echo  ============================================================
echo.

set "SERVERPID="
for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess)"`) do set "SERVERPID=%%P"

if not defined SERVERPID goto :not_running

echo   停止 PID !SERVERPID!
taskkill /PID !SERVERPID! /F >nul 2>&1
if errorlevel 1 goto :stop_failed

>nul ping -n 3 127.0.0.1
echo.
echo   训练场服务器已停止。
echo.
timeout /t 4 >nul 2>&1
exit /b 0

:not_running
echo   端口 %PORT% 上没有运行中的训练场服务器，无需操作。
echo.
timeout /t 4 >nul 2>&1
exit /b 0

:stop_failed
echo.
echo   [警告] 无法停止 PID !SERVERPID!。
echo   该进程可能由管理员权限启动，请用管理员身份重新运行本脚本。
echo.
timeout /t 6 >nul 2>&1
exit /b 1
