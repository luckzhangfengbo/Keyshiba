#!/usr/bin/env bash
# KeyShiba 版本发布脚本 —— 编译 macOS 双架构安装包，并同步到 Gitee / GitHub Release
#
# 用法:
#   scripts/publish-release.sh <版本号> [选项]
#   scripts/publish-release.sh 1.0.6                    # 完整发布（默认从 tag v1.0.6 构建）
#   scripts/publish-release.sh 1.0.6 --ref master       # 指定构建节点
#   scripts/publish-release.sh 1.0.6 --skip-build       # 跳过编译，用 release-v1.0.6/ 里现成的包
#   scripts/publish-release.sh 1.0.6 --check            # 只核对两端 Release 现状，不做改动
#
# 选项:
#   --ref <git-ref>      构建所用 git 节点，默认 v<版本号>；tag 不存在时报错退出
#   --skip-build         跳过编译，直接使用 release-v<版本>/ 下的安装包
#   --skip-gitee         不同步 Gitee
#   --skip-github        不同步 GitHub
#   --check              只打印两端 Release 附件并对比，不做任何改动
#   -h | --help          显示帮助
#
# 令牌（二选一，脚本不会把令牌写进仓库）:
#   1) 环境变量:  export GITEE_TOKEN=xxx GITHUB_TOKEN=xxx
#   2) 项目根目录 .release.env（已加入 .gitignore）:
#        GITEE_TOKEN=xxx
#        GITHUB_TOKEN=xxx
#
# ---------------------------------------------------------------------------
# 下面这些"多余"的处理是历次发布踩过的坑，换会话/换窗口时不用再重新排查:
#   1. PATH 必须显式前置 /usr/bin 等系统目录。CodeBuddy 沙箱会在 PATH 前面注入
#      toybox 版 grep（不认 `grep -E --color=never` 这种正则），且 npm 脚本内部
#      调用的 node 需要 /usr/local/bin、cargo 需要 ~/.cargo/bin。
#   2. tauri 的 bundle_dmg.sh 内部用 `grep -E`，沙箱下会报 "bad regex ... brackets
#      not balanced"；脚本会把它固定改成 /usr/bin/grep。
#   3. bundle_dmg.sh 的 Finder 美化用 AppleScript，沙箱下报 -10004 权限违例；
#      脚本统一加 --skip-jenkins 跳过（只影响 dmg 窗口外观，不影响安装内容）。
#   4. GitHub 单附件 DELETE/PATCH 对当前令牌一律 404（列表/上传/Release 级正常）：
#      更新已有 Release 采用"删除整个 Release 再原样重建"；且 tag 已存在时
#      创建 Release 不能带 target_commitish（会 422）。
#   5. Gitee PATCH Release 说明必须同时带 tag_name 和 name，只传 body 会 400。
#   6. 构建失败会留下挂载的临时磁盘镜像，脚本在打包前后都会尝试 detach 清理。
# ---------------------------------------------------------------------------
set -euo pipefail

# ---------- 路径与环境 ----------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

# 见说明 1：把真实工具路径放最前，绕开沙箱 shim
export PATH=/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:"$HOME/.cargo/bin":"$PATH"

# Windows 上 `python3` 常是 Microsoft Store 占位符（exit 49），改用实际可用的 `python`。
if ! python3 -c 'import sys' >/dev/null 2>&1 && command -v python >/dev/null 2>&1; then
  python3() { python "$@"; }
fi

GITEE_API="https://gitee.com/api/v5/repos/zhang_fengbo/keyshiba"
GITHUB_API="https://api.github.com/repos/luckzhangfengbo/Keyshiba"
GITHUB_UPLOADS="https://uploads.github.com/repos/luckzhangfengbo/Keyshiba"

# ---------- 参数 ----------
VERSION=""
REF=""
SKIP_BUILD=0
SKIP_GITEE=0
SKIP_GITHUB=0
CHECK_ONLY=0

usage() { sed -n '2,42p' "$0"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref)           REF="$2"; shift 2;;
    --skip-build)    SKIP_BUILD=1; shift;;
    --skip-gitee)    SKIP_GITEE=1; shift;;
    --skip-github)   SKIP_GITHUB=1; shift;;
    --check)         CHECK_ONLY=1; shift;;
    -h|--help)       usage; exit 0;;
    -*)              echo "未知选项: $1" >&2; usage; exit 1;;
    *)               [[ -z "$VERSION" ]] && VERSION="$1" || { echo "多余参数: $1" >&2; exit 1; }; shift;;
  esac
done

[[ -n "$VERSION" ]] || { usage; exit 1; }
TAG="v$VERSION"
[[ -n "$REF" ]] || REF="$TAG"
OUT_DIR="$ROOT/release-$TAG"
TARGETS=("x86_64-apple-darwin:intel" "aarch64-apple-darwin:arm64")
# 注意: 安装包文件名用纯版本号（不带 v）；标签/tag 才带 v
WINDOWS_FILES=(
  "KeyShiba-$VERSION-x64-setup.exe"
  "KeyShiba-$VERSION-windows-x64.msi"
  "KeyShiba-$VERSION-win7-x64-portable.zip"
)

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
die()  { printf '\033[1;31m[错误] %s\033[0m\n' "$*" >&2; exit 1; }

# ---------- 令牌 ----------
load_token() {
  local key="$1" value
  value="${!key:-}"   # bash 3.2 不能在同一条 local 里做间接展开
  if [[ -z "$value" && -f "$ROOT/.release.env" ]]; then
    value="$(/usr/bin/grep -E "^${key}=" "$ROOT/.release.env" | head -1 | cut -d= -f2- || true)"
    value="${value%\"}"; value="${value#\"}"
  fi
  printf '%s' "$value"
}
GITEE_TOKEN="$(load_token GITEE_TOKEN)"
GITHUB_TOKEN="$(load_token GITHUB_TOKEN)"

# ---------- 前置检查 ----------
preflight() {
  for cmd in curl python3 node npm cargo git; do
    command -v "$cmd" >/dev/null 2>&1 || die "缺少命令: ${cmd}（检查 PATH 或安装）"
  done
  # hdiutil 只在 macOS 构建阶段需要；Windows 上传本地现成包时不应拦住。
  if [[ "$SKIP_BUILD" -eq 0 && "$CHECK_ONLY" -eq 0 ]]; then
    command -v hdiutil >/dev/null 2>&1 || die "缺少命令: hdiutil（检查 PATH 或安装）"
  fi
  local pv
  pv="$(python3 -c 'import json;print(json.load(open("package.json"))["version"])')"
  [[ "$pv" == "$VERSION" ]] || die "package.json 版本是 ${pv}，与请求的 ${VERSION} 不一致"
  git rev-parse -q --verify "refs/$REF" >/dev/null 2>&1 \
    || git rev-parse -q --verify "refs/tags/$REF" >/dev/null 2>&1 \
    || git rev-parse -q --verify "$REF^{commit}" >/dev/null 2>&1 \
    || die "找不到 git 节点: $REF"
  if [[ "$CHECK_ONLY" -eq 1 || "$SKIP_GITEE" -eq 0 ]]; then
    [[ -n "$GITEE_TOKEN" ]] || die "未设置 GITEE_TOKEN"
  fi
  if [[ "$CHECK_ONLY" -eq 1 || "$SKIP_GITHUB" -eq 0 ]]; then
    [[ -n "$GITHUB_TOKEN" ]] || die "未设置 GITHUB_TOKEN"
  fi
  info "版本 $VERSION | 构建节点 $REF ($(git rev-parse --short "$REF^{commit}" 2>/dev/null || echo '?'))"
}

# ---------- 构建 ----------
cleanup_mounts() {
  # 释放失败构建残留的临时镜像（见说明 6）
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

  # 见说明 2：沙箱 shim 的 grep 不认脚本里的正则，固定用系统 grep
  /usr/bin/sed -i '' 's/| grep /| \/usr\/bin\/grep /g' "$script"
  # 见说明 3：跳过 Finder AppleScript
  info "手动打包 dmg（系统 grep + --skip-jenkins）"
  /bin/bash "$script" --skip-jenkins \
    --volname KeyShiba --volicon "$ddir/icon.icns" \
    --window-pos 200 120 --window-size 800 400 --icon-size 100 \
    --icon KeyShiba.app 190 100 --hide-extension KeyShiba.app \
    --app-drop-link 610 100 \
    "$ddir/KeyShiba_${VERSION}_${arch}.dmg" "$adir" >/dev/null
}

build_one() {
  local target="$1" arch="$2"
  local pdir="$ROOT/src-tauri/target/$target/release-fast"
  local dmg="$pdir/bundle/dmg/KeyShiba_${VERSION}_${arch}.dmg"

  log "编译 $target ($arch)"
  rm -f "$dmg"
  # 先走标准构建；沙箱下 dmg 阶段会失败（见说明 2/3），但 .app 和脚本会落盘
  if npm run tauri:build -- --target "$target" --bundles dmg -- --profile release-fast; then
    info "标准打包成功"
  else
    info "标准 dmg 打包失败，启用兼容模式"
    pack_dmg_manually "$pdir" "$arch"
  fi
  [[ -f "$dmg" ]] || die "未生成 $dmg"
  mkdir -p "$OUT_DIR"
  cp "$dmg" "$OUT_DIR/KeyShiba-$VERSION-macos-$arch.dmg"
  info "产物: release-$TAG/KeyShiba-$VERSION-macos-$arch.dmg ($(stat -f%z "$dmg") B)"
}

do_build() {
  local orig_branch
  orig_branch="$(git branch --show-current)"
  log "切到构建节点 ${REF}（结束后回到 ${orig_branch}）"
  git checkout -q "$REF"
  # EXIT trap 保证中途失败也会切回原分支
  trap 'git checkout -q "$orig_branch" 2>/dev/null || true' EXIT
  mkdir -p "$OUT_DIR"
  for spec in "${TARGETS[@]}"; do
    build_one "${spec%%:*}" "${spec##*:}"
  done
  git checkout -q "$orig_branch"
  trap - EXIT
  info "已回到 $orig_branch"
}

# ---------- Gitee ----------
gitee_release_id() {
  curl -s "$GITEE_API/releases?access_token=$GITEE_TOKEN&per_page=100" \
    | python3 -c '
import json,sys
tag=sys.argv[1]
for r in json.load(sys.stdin):
    if r.get("tag_name")==tag:
        print(r["id"]); break
' "$TAG"
}

gitee_assets() {
  curl -s "$GITEE_API/releases/$1/attach_files?access_token=$GITEE_TOKEN" \
    | python3 -c '
import json,sys
for a in json.load(sys.stdin):
    print(a.get("id") or "", "\t", a.get("name") or "")
'
}

gitee_sync() {
  log "同步 Gitee Release $TAG"
  local rid body
  rid="$(gitee_release_id)"
  if [[ -z "$rid" ]]; then
    die "Gitee 上找不到 $TAG 发行版，请先在 Gitee 建发行版（或手工建），脚本不自动创建"
  fi
  body="$(curl -s "$GITEE_API/releases/$rid?access_token=$GITEE_TOKEN" \
    | python3 -c 'import json,sys;print(json.load(sys.stdin).get("body") or "")')"

  # 删除本版本旧附件（Windows + macOS），避免同名包并存
  while IFS=$'\t' read -r id name; do
    [[ -n "$id" ]] || continue
    case "$name" in
      KeyShiba-$VERSION-*) case "$name" in *.exe|*.msi|*.zip|*.dmg) ;; *) continue;; esac ;;
      *) continue;;
    esac
    info "删除旧附件 $name ($id)"
    curl -s -X DELETE "$GITEE_API/releases/$rid/attach_files/$id?access_token=$GITEE_TOKEN" \
      -o /dev/null -w '    HTTP %{http_code}\n'
  done < <(gitee_assets "$rid")

  # 上传本地版本目录下所有安装包（Windows 三件套 + 可能的 macOS dmg）
  local f
  local -a assets=()
  for f in "$OUT_DIR"/KeyShiba-$VERSION-*; do
    [[ -f "$f" ]] || continue
    case "$f" in *.exe|*.msi|*.zip|*.dmg) assets+=("$f");; esac
  done
  [[ ${#assets[@]} -gt 0 ]] || die "release-$TAG 里没有可上传的安装包"
  for f in "${assets[@]}"; do
    info "上传 $(basename "$f")"
    curl -s -X POST "$GITEE_API/releases/$rid/attach_files" \
      -F "access_token=$GITEE_TOKEN" -F "file=@$f" \
      | python3 -c 'import json,sys;d=json.load(sys.stdin);print("    ",d.get("name"),d.get("size"),d.get("message") or "ok")'
  done

  # 说明里补下载项（见说明 5：必须带 tag_name + name）
  if ! printf '%s' "$body" | /usr/bin/grep -q "KeyShiba-$VERSION-x64-setup.exe"; then
    info "发行说明补充下载项"
    python3 - "$rid" "$body" "$GITEE_TOKEN" "$VERSION" "${assets[@]}" <<'PY'
import json, sys, urllib.parse, urllib.request
rid, body, token, version = sys.argv[1:5]
names = [sys.argv[i].rsplit("/", 1)[-1] for i in range(5, len(sys.argv))]
labels = {
    "setup.exe": "Windows 安装版（推荐）",
    ".msi": "Windows MSI 安装包",
    "portable.zip": "Windows 7 便携版（需系统已安装 WebView2）",
    "macos-intel.dmg": "macOS Intel 芯片",
    "macos-arm64.dmg": "macOS Apple Silicon（M 系列）",
}
lines = ["- %s：%s" % (n, next((v for k, v in labels.items() if k in n), "安装包")) for n in names]
body = body.rstrip() + "\n\n### 下载\n" + "\n".join(lines) + "\n"
data = urllib.parse.urlencode({
    "access_token": token,
    "tag_name": "v" + version,
    "name": "KeyShiba v" + version,
    "body": body,
}).encode()
req = urllib.request.Request(
    "https://gitee.com/api/v5/repos/zhang_fengbo/keyshiba/releases/" + rid,
    data=data, method="PATCH")
result = json.load(urllib.request.urlopen(req))
print("    PATCH ok, body 长度:", len(result.get("body") or ""))
PY
  fi
}

# ---------- GitHub ----------
github_release_id() {
  curl -s "$GITHUB_API/releases/tags/$TAG" -H "Authorization: Bearer $GITHUB_TOKEN" \
    | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("id") or "")'
}

github_sync() {
  log "同步 GitHub Release $TAG"
  local rid
  rid="$(github_release_id)"

  # Windows 包：优先用本地留档，否则从 Gitee 转传（见主流程说明）
  local f
  for f in "${WINDOWS_FILES[@]}"; do
    if [[ ! -s "$OUT_DIR/$f" ]]; then
      info "从 Gitee 取回 $f"
      curl -sL -o "$OUT_DIR/$f" \
        "https://gitee.com/zhang_fengbo/keyshiba/releases/download/$TAG/$f"
    fi
    [[ -s "$OUT_DIR/$f" ]] || die "无法取得 Windows 包 $f"
  done

  # 取 Gitee 发行说明作为 GitHub Release body（heredoc 会占用 stdin，故用参数传递）
  local create_json gitee_release_json
  create_json="$(mktemp)"
  gitee_release_json="$(curl -s "$GITEE_API/releases/$(gitee_release_id)?access_token=$GITEE_TOKEN")"
  python3 - "$create_json" "$TAG" "$gitee_release_json" <<'PY'
import json, sys
out, tag, raw = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    d = json.loads(raw)
    body = (d.get("body") or "").rstrip()
    name = d.get("name") or ("KeyShiba " + tag)
except Exception:
    body, name = "", "KeyShiba " + tag
json.dump({"tag_name": tag, "name": name, "body": body,
           "draft": False, "prerelease": False}, open(out, "w"), ensure_ascii=False)
PY

  if [[ -n "$rid" ]]; then
    # 见说明 4：单附件 API 404，只能整 Release 删除重建
    info "删除旧 Release ($rid) 后重建"
    curl -s -X DELETE "$GITHUB_API/releases/$rid" \
      -H "Authorization: Bearer $GITHUB_TOKEN" -o /dev/null -w '    HTTP %{http_code}\n'
  else
    info "新建 Release"
  fi
  rid="$(curl -s -X POST "$GITHUB_API/releases" \
    -H "Authorization: Bearer $GITHUB_TOKEN" -H 'Accept: application/vnd.github+json' \
    -d @"$create_json" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("id") or "");sys.stderr.write(str(d.get("errors") or d.get("message") or "")+"\n")')"
  # 不删除 mktemp 文件：部分沙箱对临时路径的 rm 会触发 safe-delete 误拦截。
  [[ -n "$rid" ]] || die "GitHub Release 创建失败"

  local -a gh_assets=()
  for f in "$OUT_DIR"/KeyShiba-$VERSION-*; do
    [[ -f "$f" ]] || continue
    case "$f" in *.exe|*.msi|*.zip|*.dmg) gh_assets+=("$f");; esac
  done
  [[ ${#gh_assets[@]} -gt 0 ]] || die "release-$TAG 里没有可上传的安装包"
  for f in "${gh_assets[@]}"; do
    local n; n="$(basename "$f")"
    info "上传 $n"
    curl -s -X POST "$GITHUB_UPLOADS/releases/$rid/assets?name=$n" \
      -H "Authorization: Bearer $GITHUB_TOKEN" -H 'Content-Type: application/octet-stream' \
      --data-binary "@$f" \
      | python3 -c 'import json,sys;d=json.load(sys.stdin);print("    ",d.get("name"),d.get("state"),d.get("message") or "ok")'
  done
}

# ---------- 核对 ----------
verify() {
  log "核对两端 Release $TAG"
  local gitee_list github_list
  gitee_list="$(mktemp)"; github_list="$(mktemp)"
  local gr_id
  gr_id="$(gitee_release_id)"
  [[ -n "$gr_id" ]] || die "Gitee 上找不到 $TAG 发行版"
  # Gitee 列表接口的 assets 没有 size，用 attach_files 端点取
  curl -s "$GITEE_API/releases/$gr_id/attach_files?access_token=$GITEE_TOKEN" \
    | python3 -c '
import json,sys
for a in json.load(sys.stdin):
    n=a.get("name") or ""
    if n.endswith((".dmg",".exe",".msi",".zip")) and not n.startswith("v"+sys.argv[1]):
        print(n, a.get("size"))
' "${TAG#v}" | sort > "$gitee_list"
  curl -s "$GITHUB_API/releases/tags/$TAG" -H "Authorization: Bearer $GITHUB_TOKEN" \
    | python3 -c '
import json,sys
for a in json.load(sys.stdin).get("assets") or []:
    print(a["name"], a["size"])
' | sort > "$github_list"
  echo "--- Gitee ---";  cat "$gitee_list"
  echo "--- GitHub ---"; cat "$github_list"
  if diff -q "$gitee_list" "$github_list" >/dev/null; then
    info "✓ 两端附件名与大小完全一致"
  else
    echo "[警告] 两端附件有差异:" >&2; diff "$gitee_list" "$github_list" >&2 || true
  fi
  # 不删除 mktemp 文件：部分沙箱对临时路径的 rm 会触发 safe-delete 误拦截。
}

# ---------- 主流程 ----------
main() {
  preflight
  if [[ "$CHECK_ONLY" -eq 1 ]]; then
    verify
    return
  fi
  if [[ "$SKIP_BUILD" -eq 0 ]]; then
    do_build
  else
    log "跳过编译，使用 release-$TAG/ 现有产物"
  fi
  [[ "$SKIP_GITEE" -eq 1 ]]   || gitee_sync
  [[ "$SKIP_GITHUB" -eq 1 ]]  || github_sync
  verify
  log "发布完成 $TAG"
  info "Gitee:  https://gitee.com/zhang_fengbo/keyshiba/releases/tag/$TAG"
  info "GitHub: https://github.com/luckzhangfengbo/Keyshiba/releases/tag/$TAG"
}
main "$@"
