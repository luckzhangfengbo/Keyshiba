#!/usr/bin/env bash
# KeyShiba 编译脚本 (macOS / Linux)
# 用法:
#   ./build.sh            前端构建 (tsc + vite, 输出 dist/)
#   ./build.sh fast       快速桌面构建 (release-fast profile, 仅 .app 不打 dmg, 日常用这个)
#   ./build.sh tauri      正式发布构建 (完整 release + 全量安装包 dmg)
#   ./build.sh dev        开发模式 (tauri dev, 热重载)
#   ./build.sh linux      Linux(Kylin) 前端构建
#   ./build.sh android    Android Web 资源构建
#   ./build.sh clean      清理 Rust 编译缓存 (释放磁盘, 下次编译变慢)
set -e
cd "$(dirname "$0")"

TARGET="${1:-web}"

echo "=========================================="
echo " KeyShiba 编译 [target: $TARGET]"
echo "=========================================="

if ! command -v npm >/dev/null 2>&1; then
    echo "[错误] 未找到 npm，请先安装 Node.js"
    exit 1
fi

# 首次运行自动安装依赖
if [ ! -d node_modules ]; then
    echo "[1/2] 首次运行，安装依赖..."
    npm install
else
    echo "[1/2] 依赖已就绪"
fi

echo "[2/2] 编译中..."
case "$TARGET" in
    fast)
        npm run tauri:build:fast
        ;;
    tauri)
        npm run tauri:build
        ;;
    dev)
        npm run tauri:dev
        ;;
    linux)
        npm run build:linux
        ;;
    android)
        npm run build:android-web
        ;;
    clean)
        rm -rf src-tauri/target
        echo "已清理 src-tauri/target"
        exit 0
        ;;
    web)
        npm run build
        ;;
    *)
        echo "[错误] 未知参数: $TARGET"
        echo "可用参数: web(默认) / fast / tauri / dev / linux / android / clean"
        exit 1
        ;;
esac

echo "=========================================="
echo " 完成！"
case "$TARGET" in
    fast)
        echo " 应用: src-tauri/target/release-fast/bundle/macos/KeyShiba.app"
        echo " 可直接运行: open src-tauri/target/release-fast/bundle/macos/KeyShiba.app"
        ;;
    tauri)
        echo " 产物见 src-tauri/target/release/bundle/"
        ;;
    web|linux|android)
        echo " 产物见 dist/"
        ;;
esac
echo "=========================================="
