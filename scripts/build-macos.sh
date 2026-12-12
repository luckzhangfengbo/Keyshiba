#!/usr/bin/env bash
# KeyShiba macOS 编译脚本：产出 Intel / Apple Silicon 两个 dmg 安装包。
#
# 用法:
#   scripts/build-macos.sh <版本号> [选项]
#   scripts/build-macos.sh 1.0.7                       # 临时把版本改成 1.0.7 后编译
#   scripts/build-macos.sh 1.0.7 --ref v1.0.7          # 从指定 tag/分支编译
#   scripts/build-macos.sh 1.0.8 --no-version-bump     # 版本文件已是 1.0.8 时
#   scripts/build-macos.sh                             # 用 Cargo.toml 当前版本
#
# 选项:
#   --ref <git-ref>      从指定 git 节点编译，结束后回到原分支
#   --no-version-bump    不临时改版本号（要求仓库当前版本等于目标版本）
#   -h | --help          显示帮助
#
# 与 scripts/build-windows.ps1 保持一致：版本号只是临时改，产物名按目标版本生成，
# 编译结束后一定恢复版本文件和原分支。产物统一放到 release-v<版本>/。
# macOS dmg 打包沿用 scripts/publish-release.sh 的兼容经验：标准打包失败时手动
# 调 bundle_dmg.sh，固定系统 grep 并跳过 Finder AppleScript。
set -euo pipefail

# ---------- 路径与环境 ----------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

# 沙箱环境的 PATH 会注入 toybox grep；显式前置真实工具路径。
export PATH=/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:"$HOME/.cargo/bin":"$PATH"

if ! python3 -c 'import sys' >/dev/null 2>&1 && command -v python >/dev/null 2>&1; then
  python3() { python "$@"; }
fi

TARGETS=("x86_64-apple-darwin:intel" "aarch64-apple-darwin:arm64")
BUMP_SUFFIX=".buildmacos.bak"
BUMP_FILES=(
  "package.json"
  "package-lock.json"
  "src-tauri/Cargo.toml"
  "src-tauri/Cargo.lock"
  "src-tauri/tauri.conf.json"
)

VERSION=""
REF=""
NO_BUMP=0
ORIG_REF=""
CHECKED_OUT=0
DID_BUMP=0

usage() { sed -n '2,19p' "$0"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref)             REF="$2"; shift 2;;
    --no-version-bump) NO_BUMP=1; shift;;
    -h|--help)         usage; exit 0;;
    -*)                echo "未知选项: $1" >&2; usage; exit 1;;
    *)                 [[ -z "$VERSION" ]] && VERSION="$1" || { echo "多余参数: $1" >&2; exit 1; }; shift;;
  esac
done

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
die()  { printf '\033[1;31m[错误] %s\033[0m\n' "$*" >&2; exit 1; }

current_version() {
  { /usr/bin/grep -m1 '^version[[:space:]]*=' "$ROOT/src-tauri/Cargo.toml" || true; } \
    | /usr/bin/sed -E 's/^version[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/'
}

cleanup() {
  local status=$?
  if [[ "$DID_BUMP" -eq 1 ]]; then
    local f
    for f in "${BUMP_FILES[@]}"; do
      if [[ -f "$ROOT/$f$BUMP_SUFFIX" ]]; then
        mv -f "$ROOT/$f$BUMP_SUFFIX" "$ROOT/$f"
      fi
    done
    info "已恢复仓库版本号"
  fi
  if [[ "$CHECKED_OUT" -eq 1 && -n "$ORIG_REF" ]]; then
    git checkout -q "$ORIG_REF" 2>/dev/null || true
    info "已回到原分支/节点 $ORIG_REF"
  fi
  return "$status"
}
trap cleanup EXIT

# ---------- 前置检查 ----------
for cmd in python3 node npm cargo git hdiutil; do
  command -v "$cmd" >/dev/null 2>&1 || die "缺少命令: ${cmd}（检查 PATH 或安装）"
done

REPO_VERSION="$(current_version)"
[[ -n "$REPO_VERSION" ]] || die "无法从 src-tauri/Cargo.toml 读取版本号"
[[ -n "$VERSION" ]] || VERSION="$REPO_VERSION"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "版本号格式不对: ${VERSION}（应为 x.y.z）"

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  die "工作区有未提交的改动，请先提交或 stash（脚本会临时改版本号）"
fi
if [[ -n "$REF" ]]; then
  git rev-parse -q --verify "${REF}^{commit}" >/dev/null 2>&1 || die "找不到 git 节点: $REF"
fi

TAG="v$VERSION"
OUT_DIR="$ROOT/release-$TAG"
log "目标版本 ${VERSION}（仓库当前版本 ${REPO_VERSION}）"

ORIG_REF="$(git symbolic-ref --quiet --short HEAD || git rev-parse HEAD)"
if [[ -n "$REF" && "$REF" != "$ORIG_REF" ]]; then
  info "切到构建节点 ${REF}（结束后回到 ${ORIG_REF}）"
  git checkout -q "$REF"
  CHECKED_OUT=1
fi

# ---------- 临时改版本号 ----------
bump_version() {
  local f
  DID_BUMP=1
  for f in "${BUMP_FILES[@]}"; do
    [[ -f "$ROOT/$f" ]] || die "版本文件不存在: $f"
    cp "$ROOT/$f" "$ROOT/$f$BUMP_SUFFIX"
  done

  # JSON 只改本包自己的 version，不动 package-lock 里 80 多个依赖版本。
  python3 - "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/src-tauri/tauri.conf.json" "$VERSION" <<'PY'
import json, sys

paths = sys.argv[1:4]
version = sys.argv[4]
for path in paths:
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if path.endswith("package-lock.json"):
        data["version"] = version
        packages = data.get("packages") or {}
        if "" in packages:
            packages[""]["version"] = version
    else:
        data["version"] = version
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
PY

  # Cargo.lock 只改 keyshiba-pet 自己的版本块。
  python3 - "$ROOT/src-tauri/Cargo.toml" "$ROOT/src-tauri/Cargo.lock" "$VERSION" <<'PY'
import re, sys

toml, lock, version = sys.argv[1:4]
with open(toml, encoding="utf-8") as f:
    text = f.read()
text, n = re.subn(
    r'(?m)^version\s*=\s*"\d+\.\d+\.\d+"',
    'version = "' + version + '"', text, count=1)
if n != 1:
    raise SystemExit("Cargo.toml version field not found")
with open(toml, "w", encoding="utf-8") as f:
    f.write(text)

with open(lock, encoding="utf-8") as f:
    text = f.read()
text, n = re.subn(
    r'(?m)(name = "keyshiba-pet"\r?\nversion = ")[^"]+(")',
    r'\g<1>' + version + r'\g<2>', text, count=1)
if n != 1:
    raise SystemExit("Cargo.lock keyshiba-pet version not found")
with open(lock, "w", encoding="utf-8") as f:
    f.write(text)
PY
  info "已临时把版本号改为 ${VERSION}（编译后恢复）"
}

if [[ "$NO_BUMP" -eq 1 ]]; then
  [[ "$(current_version)" == "$VERSION" ]] \
    || die "--no-version-bump 要求仓库当前版本为 ${VERSION}，实际为 $(current_version)"
elif [[ "$(current_version)" != "$VERSION" ]]; then
  bump_version
fi

# ---------- dmg 兼容打包 ----------
cleanup_mounts() {
  local dev
  for dev in $(hdiutil info | /usr/bin/grep -o '/dev/disk[0-9]*' | sort -u); do
    if hdiutil info | /usr/bin/grep -A30 "$dev" | /usr/bin/grep -q "rw\..*KeyShiba_${VERSION}"; then
      hdiutil detach "$dev" >/dev/null 2>&1 || true
    fi
  done
}

pack_dmg_manually() {
  local pdir="$1" arch="$2"
  local ddir="$pdir/bundle/dmg" adir="$pdir/bundle/macos"
  local script="$ddir/bundle_dmg.sh"
  [[ -f "$script" ]] || die "缺少 ${script}（标准 tauri build 应先生成它）"
  [[ -d "$adir/KeyShiba.app" ]] || die "缺少 ${adir}/KeyShiba.app"

  cleanup_mounts
  rm -f "$adir"/rw.*.dmg "$ddir"/rw.*.dmg
  /usr/bin/sed -i '' 's/| grep /| \/usr\/bin\/grep /g' "$script"
  info "手动打包 dmg（系统 grep + --skip-jenkins）"
  /bin/bash "$script" --skip-jenkins \
    --volname KeyShiba --volicon "$ddir/icon.icns" \
    --window-pos 200 120 --window-size 800 400 --icon-size 100 \
    --icon KeyShiba.app 190 100 --hide-extension KeyShiba.app \
    --app-drop-link 610 100 \
    "$ddir/KeyShiba_${VERSION}_${arch}.dmg" "$adir" >/dev/null
}

# ---------- 编译 ----------
mkdir -p "$OUT_DIR"
for spec in "${TARGETS[@]}"; do
  target="${spec%%:*}"
  arch="${spec##*:}"
  pdir="$ROOT/src-tauri/target/$target/release-fast"
  dmg="$pdir/bundle/dmg/KeyShiba_${VERSION}_${arch}.dmg"

  log "编译 $target ($arch)"
  rm -f "$dmg"
  if npm run tauri:build -- --target "$target" --bundles dmg -- --profile release-fast; then
    info "标准打包成功"
  else
    info "标准 dmg 打包失败，启用兼容模式"
    pack_dmg_manually "$pdir" "$arch"
  fi
  [[ -f "$dmg" ]] || die "未生成 $dmg"
  cp "$dmg" "$OUT_DIR/KeyShiba-$VERSION-macos-$arch.dmg"
  info "产物: release-$TAG/KeyShiba-$VERSION-macos-$arch.dmg ($(stat -f%z "$dmg") B)"
done

log "编译完成 $TAG"
for f in "$OUT_DIR"/KeyShiba-"$VERSION"-macos-*.dmg; do
  [[ -f "$f" ]] && info "$(basename "$f")  $(du -h "$f" | cut -f1)"
done
info "发行说明模板: release-$TAG/notes.md（如不存在请手动创建）"
