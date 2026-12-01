@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul 2>&1
title Aurora Circuit - 训练场启动器
cd /d "%~dp0"

rem Dedicated training launcher. It serves the same build on its own port with
rem --training, which pins the page to the training ground and does not attach
rem the room service: this port has no route into a real match.
set "PORT=4175"
set "URL=http://127.0.0.1:%PORT%/"

echo.
echo  ============================================================
echo    Aurora Circuit . 极光回路
echo    训练场启动器（仅训练场）
echo  ============================================================
echo    机体：塞雷妮    地图：白盒训练场
echo.

rem ---------- 1/4  Node.js ----------
where node >nul 2>&1
if errorlevel 1 goto :err_node

for /f "delims=" %%v in ('node -p "process.versions.node"') do set "NODEVER=%%v"
node -e "const[a,b]=process.versions.node.split('.').map(Number);process.exit((a===22&&b>=13)||a>22?0:1)"
if errorlevel 1 goto :err_nodever
echo   [1/4] Node.js !NODEVER!  OK

rem ---------- 2/4  依赖 ----------
if not exist "node_modules\three\package.json" goto :deps_install
if not exist "node_modules\ws\package.json"    goto :deps_install
echo   [2/4] 依赖已就绪
goto :deps_done

:deps_install
echo   [2/4] 首次运行，正在安装依赖...
echo.
call npm ci --no-audit --no-fund
if errorlevel 1 goto :err_deps
echo.
echo         依赖安装完成
:deps_done

rem ---------- 3/4  资源符号链接 ----------
if not exist ".git" goto :links_skip
set "LINKTYPE="
for /f "delims=" %%t in ('powershell -NoProfile -Command "try{(Get-Item -LiteralPath 'assets\fighters\standard\caster_a.glb' -Force).LinkType}catch{'missing'}" 2^>nul') do set "LINKTYPE=%%t"
if /i "!LINKTYPE!"=="SymbolicLink" goto :links_ok

echo   [3/4] 检测到资源链接损坏，正在修复...
git config core.symlinks true >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\fix-links.ps1" -Root "%CD%"
if errorlevel 1 goto :err_links
echo         修复完成
goto :links_done

:links_ok
echo   [3/4] 资源链接正常
goto :links_done

:links_skip
echo   [3/4] 非 git 目录，跳过链接检查
:links_done

rem ---------- 4/4  端口 ----------
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 goto :already_running
echo   [4/4] 端口 %PORT% 空闲

echo.
echo  ------------------------------------------------------------
echo   正在启动训练场服务器，就绪后会自动打开浏览器
echo.
echo   地址：%URL%
echo   停止：运行同目录的「停止训练场.bat」
echo  ------------------------------------------------------------
echo.

for /f "delims=" %%P in ('powershell -NoProfile -Command "$p=Start-Process -FilePath 'node' -ArgumentList @('scripts/serve.mjs','--training') -WorkingDirectory '%CD%' -WindowStyle Minimized -PassThru; $p.Id"') do set "SERVERPID=%%P"
if "!SERVERPID!"=="" goto :err_spawn

set /a TRIES=0
:wait
set /a TRIES+=1
powershell -NoProfile -Command "$c=New-Object Net.Sockets.TcpClient; try{$c.Connect('127.0.0.1',%PORT%); exit 0} catch {exit 1} finally {$c.Close()}" >nul 2>&1
if not errorlevel 1 goto :ready
if !TRIES! geq 40 goto :err_slow
>nul ping -n 2 127.0.0.1
goto :wait

:ready
echo   训练场服务器已就绪。
start "" "%URL%"
>nul ping -n 3 127.0.0.1
echo.
echo   浏览器已打开。本窗口可以关闭，服务器在后台继续运行。
timeout /t 4 >nul 2>&1
exit /b 0

rem ================ 异常分支 ================
:already_running
echo   [4/4] 端口 %PORT% 已被占用 —— 训练场服务器看起来已经在运行。
echo.
echo   直接为你打开浏览器。
start "" "%URL%"
timeout /t 3 >nul 2>&1
exit /b 0

:err_node
echo.
echo   [错误] 没有找到 Node.js。
echo   Aurora Circuit 需要 Node.js 22.13 或更高版本（推荐 24 LTS）。
echo   请从 https://nodejs.org/zh-cn 下载安装，安装时勾选 "Add to PATH"。
echo.
pause
exit /b 1

:err_nodever
echo.
echo   [错误] Node.js 版本过低：当前 !NODEVER!
echo   需要 22.13 或更高版本（推荐 24 LTS）。
echo.
pause
exit /b 1

:err_deps
echo.
echo   [错误] 依赖安装失败。
echo     - 网络问题：npm config set registry https://registry.npmmirror.com
echo     - 权限问题：用管理员身份重新运行本脚本
echo     - 锁文件冲突：删除 node_modules 后重试
echo.
pause
exit /b 1

:err_links
echo.
echo   [错误] 资源链接修复失败。
echo   请手动执行：
echo     git config core.symlinks true
echo     powershell -ExecutionPolicy Bypass -File scripts\fix-links.ps1
echo.
pause
exit /b 1

:err_spawn
echo.
echo   [错误] 无法启动服务器进程。
echo   请尝试在项目目录手动执行：node scripts/serve.mjs --training
echo.
pause
exit /b 1

:err_slow
echo.
echo   [错误] 服务器在 40 秒内没有就绪。
echo   请尝试手动执行 node scripts/serve.mjs --training 查看具体错误。
echo.
pause
exit /b 1
