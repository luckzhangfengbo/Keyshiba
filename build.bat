@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

rem KeyShiba 编译脚本
rem 用法:
rem   build.bat          前端构建 (tsc + vite, 输出 dist\)
rem   build.bat tauri    前端构建 + Tauri 桌面安装包
rem   build.bat linux    Linux(Kylin) 前端构建
rem   build.bat android  Android Web 资源构建

set TARGET=%~1
if "%TARGET%"=="" set TARGET=web

echo ==========================================
echo  KeyShiba 编译 [target: %TARGET%]
echo ==========================================

where npm >nul 2>nul
if errorlevel 1 (
    echo [错误] 未找到 npm，请先安装 Node.js
    exit /b 1
)

if not exist node_modules (
    echo [1/3] 首次运行，安装依赖...
    call npm install
    if errorlevel 1 goto :fail
) else (
    echo [1/3] 依赖已就绪
)

echo [2/3] 编译中...
if /i "%TARGET%"=="tauri" (
    call npm run tauri:build
) else if /i "%TARGET%"=="linux" (
    call npm run build:linux
) else if /i "%TARGET%"=="android" (
    call npm run build:android-web
) else (
    call npm run build
)
if errorlevel 1 goto :fail

echo [3/3] 完成！
if /i "%TARGET%"=="tauri" (
    echo 产物见 src-tauri\target\release\bundle\
) else (
    echo 产物见 dist\
)
exit /b 0

:fail
echo.
echo [失败] 编译出错，请检查上方日志
exit /b 1
