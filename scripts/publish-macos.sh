#!/usr/bin/env bash
# KeyShiba macOS 发行脚本：把 release-v<版本>/ 下的 macOS 双架构 dmg 同步到
# Gitee / GitHub Release（创建或更新 Release + 上传安装包）。
#
# 用法:
#   scripts/publish-macos.sh <版本号> [选项]
#   scripts/publish-macos.sh 1.0.7                 # 同步双方 Release
#   scripts/publish-macos.sh 1.0.7 --check         # 只核对两端附件，不改动
#   scripts/publish-macos.sh 1.0.7 --skip-gitee    # 只发 GitHub
#   scripts/publish-macos.sh 1.0.7 --skip-github   # 只发 Gitee
#
# 选项:
#   --skip-gitee      跳过 Gitee 同步
#   --skip-github     跳过 GitHub 同步
#   --check           只打印两端 macOS 附件并对比，不做任何改动
#   -h | --help       显示帮助
#
# 令牌来源：环境变量 GITEE_TOKEN / GITHUB_TOKEN，或根目录 .release.env
# （GITEE_TOKEN=xxx 换行 GITHUB_TOKEN=xxx，已加入 .gitignore）。
# GitHub 令牌未配置时尝试 `gh auth token` 兜底。
#
# 和 scripts/publish-windows.ps1 一样的踩坑处理：
#   * Gitee PATCH Release 必须同时带 tag_name 和 name，只传 body 会 400；
#   * Gitee 同名附件更新走“先删后传”；
#   * GitHub 单附件 DELETE/PATCH 对当前令牌常 404；发行走“追加模式”：复用已有
#     Release、PATCH 说明并上传新附件，不删整个 Release（Windows 等附件得以保留）；
#   * tag 已存在时 GitHub 创建 Release 不能带 target_commitish（422）。
set -euo pipefail

# ---------- 路径与环境 ----------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"
export PATH=/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:"$HOME/.cargo/bin":"$PATH"

if ! python3 -c 'import sys' >/dev/null 2>&1 && command -v python >/dev/null 2>&1; then
  python3() { python "$@"; }
fi

GITEE_API="https://gitee.com/api/v5/repos/zhang_fengbo/keyshiba"
GITHUB_API="https://api.github.com/repos/luckzhangfengbo/Keyshiba"
GITHUB_UPLOADS="https://uploads.github.com/repos/luckzhangfengbo/Keyshiba"

VERSION=""
SKIP_GITEE=0
SKIP_GITHUB=0
CHECK_ONLY=0

usage() {
  cat <<'EOF'
用法:
  scripts/publish-macos.sh <版本号> [选项]
  scripts/publish-macos.sh 1.0.7                 # 同步双方 Release
  scripts/publish-macos.sh 1.0.7 --check         # 只核对两端附件，不改动
  scripts/publish-macos.sh 1.0.7 --skip-gitee    # 只发 GitHub
  scripts/publish-macos.sh 1.0.7 --skip-github   # 只发 Gitee

选项:
  --skip-gitee      跳过 Gitee 同步
  --skip-github     跳过 GitHub 同步
  --check           只打印两端 macOS 附件并对比，不做任何改动
  -h | --help       显示帮助
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-gitee)  SKIP_GITEE=1; shift;;
    --skip-github) SKIP_GITHUB=1; shift;;
    --check)       CHECK_ONLY=1; shift;;
    -h|--help)     usage; exit 0;;
    -*)            echo "未知选项: $1" >&2; usage; exit 1;;
    *)             [[ -z "$VERSION" ]] && VERSION="$1" || { echo "多余参数: $1" >&2; exit 1; }; shift;;
  esac
done

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
die()  { printf '\033[1;31m[错误] %s\033[0m\n' "$*" >&2; exit 1; }

[[ -n "$VERSION" ]] || { usage; exit 1; }
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "版本号格式不对: ${VERSION}（应为 x.y.z）"

TAG="v$VERSION"
OUT_DIR="$ROOT/release-$TAG"
ASSET_NAMES=(
  "KeyShiba-$VERSION-macos-intel.dmg"
  "KeyShiba-$VERSION-macos-arm64.dmg"
)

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
if [[ -z "$GITHUB_TOKEN" ]] && command -v gh >/dev/null 2>&1; then
  GITHUB_TOKEN="$(gh auth token 2>/dev/null || true)"
fi

log "macOS 发行 $TAG"
info "GITEE_TOKEN: $([[ -n "$GITEE_TOKEN" ]] && echo set || echo MISSING)"
info "GITHUB_TOKEN: $([[ -n "$GITHUB_TOKEN" ]] && echo set || echo MISSING)"

# ---------- 前置检查 ----------
for cmd in curl python3 git; do
  command -v "$cmd" >/dev/null 2>&1 || die "缺少命令: $cmd"
done
COMMIT_SHA="$(git rev-parse "$TAG^{commit}" 2>/dev/null || true)"
[[ -n "$COMMIT_SHA" ]] || die "找不到 tag $TAG 对应的 commit，请先打 tag 并推送"
info "tag $TAG -> ${COMMIT_SHA:0:7}"
[[ -d "$OUT_DIR" ]] || die "找不到产物目录 ${OUT_DIR}，请先运行 build-macos.sh"
for name in "${ASSET_NAMES[@]}"; do
  [[ -s "$OUT_DIR/$name" ]] || die "缺少安装包: $name"
done
if [[ "$CHECK_ONLY" -eq 1 || "$SKIP_GITEE" -eq 0 ]]; then
  [[ -n "$GITEE_TOKEN" ]] || die "未设置 GITEE_TOKEN（环境变量或 .release.env）"
fi
if [[ "$CHECK_ONLY" -eq 1 || "$SKIP_GITHUB" -eq 0 ]]; then
  [[ -n "$GITHUB_TOKEN" ]] || die "未设置 GITHUB_TOKEN 且 gh auth 不可用"
fi

# ---------- Release 说明 ----------
release_notes() {
  local notes="$OUT_DIR/notes.md" body="" rid
  if [[ -f "$notes" ]]; then
    cat "$notes"
    return
  fi
  if [[ -n "$GITEE_TOKEN" ]]; then
    rid="$(gitee_release_id || true)"
    if [[ -n "$rid" ]]; then
      body="$(curl -s "$GITEE_API/releases/$rid?access_token=$GITEE_TOKEN" \
        | python3 -c 'import json,sys;print(json.load(sys.stdin).get("body") or "")' 2>/dev/null || true)"
    fi
  fi
  if [[ -z "$body" ]]; then
    body="## KeyShiba $TAG"
  fi
  if ! printf '%s' "$body" | /usr/bin/grep -q "KeyShiba-$VERSION-macos-intel.dmg"; then
    body="$body

### macOS 下载
- KeyShiba-$VERSION-macos-intel.dmg：Intel 芯片
- KeyShiba-$VERSION-macos-arm64.dmg：Apple Silicon（M 系列）"
  fi
  printf '%s\n' "$body"
}

write_release_json() {
  python3 - "$1" "$TAG" "$2" <<'PY'
import json, sys

path, tag, body = sys.argv[1:4]
json.dump({
    "tag_name": tag,
    "name": "KeyShiba " + tag,
    "body": body,
    "draft": False,
    "prerelease": False,
}, open(path, "w", encoding="utf-8"), ensure_ascii=False)
PY
}

# ---------- Gitee ----------
gitee_release_id() {
  curl -sL "$GITEE_API/releases/tags/$TAG" \
    | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("id") or "")' 2>/dev/null || true
}

gitee_assets() {
  curl -s "$GITEE_API/releases/$1/attach_files?access_token=$GITEE_TOKEN" \
    | python3 -c '
import json, sys
for a in json.load(sys.stdin):
    print(a.get("id") or "", "\t", a.get("name") or "")
' 2>/dev/null || true
}

gitee_sync() {
  log "同步 Gitee Release $TAG"
  local rid body raw name path id asset
  rid="$(gitee_release_id)"
  body="$(release_notes)"
  if [[ -z "$rid" ]]; then
    info "Gitee 上无 $TAG Release，创建中"
    raw="$(curl -sL -X POST "$GITEE_API/releases" \
      --data-urlencode "access_token=$GITEE_TOKEN" \
      --data-urlencode "tag_name=$TAG" \
      --data-urlencode "name=KeyShiba $TAG" \
      --data-urlencode "body=$body" \
      --data-urlencode "target_commitish=$COMMIT_SHA")"
    rid="$(printf '%s' "$raw" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("id") or "")' 2>/dev/null || true)"
    [[ -n "$rid" ]] || die "Gitee 创建 Release 失败: ${raw:0:200}"
    info "已创建 Gitee Release id=$rid"
  else
    # PATCH 必须同时带 tag_name + name，只传 body 会 400
    curl -sL -X PATCH "$GITEE_API/releases/$rid" \
      --data-urlencode "access_token=$GITEE_TOKEN" \
      --data-urlencode "tag_name=$TAG" \
      --data-urlencode "name=KeyShiba $TAG" \
      --data-urlencode "body=$body" -o /dev/null
    info "已更新 Gitee Release id=$rid 说明"
  fi

  while IFS=$'\t' read -r id name; do
    [[ -n "$id" ]] || continue
    for asset in "${ASSET_NAMES[@]}"; do
      if [[ "$name" == "$asset" ]]; then
        info "删除旧附件 $name (id=$id)"
        curl -sL -X DELETE "$GITEE_API/releases/$rid/attach_files/$id?access_token=$GITEE_TOKEN" \
          -o /dev/null
      fi
    done
  done < <(gitee_assets "$rid")

  for name in "${ASSET_NAMES[@]}"; do
    path="$OUT_DIR/$name"
    info "上传 $name"
    raw="$(curl -sL -X POST "$GITEE_API/releases/$rid/attach_files" \
      -F "access_token=$GITEE_TOKEN" -F "file=@$path")"
    printf '%s' "$raw" | python3 -c '
import json,sys
d=json.load(sys.stdin)
print("    ", d.get("name"), d.get("size"), d.get("message") or "ok")
' 2>/dev/null || info "${raw:0:160}"
  done
}

# ---------- GitHub ----------
github_release_id() {
  curl -sL "$GITHUB_API/releases/tags/$TAG" -H "Authorization: Bearer $GITHUB_TOKEN" \
    | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("id") or "")' 2>/dev/null || true
}

github_sync() {
  log "同步 GitHub Release ${TAG}（追加模式，保留已有 Release 与其他平台附件）"
  local rid raw name payload existing_id assets_json
  rid="$(github_release_id)"
  if [[ -n "$rid" ]]; then
    info "复用 GitHub Release id=${rid}（保留其他平台附件）"
    # Release 级 PATCH 可用：把 macOS 下载段追加到现有说明，不动其他内容。
    payload="$OUT_DIR/_gh_patch.json"
    python3 - "$payload" "$(release_notes)" <<'PY'
import json, sys
json.dump({"body": sys.argv[2]}, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False)
PY
    raw="$(curl -sL -X PATCH "$GITHUB_API/releases/$rid" \
      -H "Authorization: Bearer $GITHUB_TOKEN" \
      -H 'Accept: application/vnd.github+json' \
      -H 'Content-Type: application/json' \
      -d @"$payload")"
    if printf '%s' "$raw" | python3 -c 'import json,sys;sys.exit(0 if json.load(sys.stdin).get("id") else 1)' 2>/dev/null; then
      info "已更新 GitHub Release id=$rid 说明（追加 macOS 下载段）"
    else
      info "更新说明失败：${raw:0:120}（继续上传附件）"
    fi
  else
    info "GitHub 上无 $TAG Release，创建中"
    payload="$OUT_DIR/_gh_payload.json"
    write_release_json "$payload" "$(release_notes)"
    # tag 已存在，不能带 target_commitish（422）
    raw="$(curl -sL -X POST "$GITHUB_API/releases" \
      -H "Authorization: Bearer $GITHUB_TOKEN" \
      -H 'Accept: application/vnd.github+json' \
      -H 'Content-Type: application/json' \
      -d @"$payload")"
    rid="$(printf '%s' "$raw" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("id") or "")' 2>/dev/null || true)"
    [[ -n "$rid" ]] || die "GitHub 创建 Release 失败: ${raw:0:200}"
    info "已创建 GitHub Release id=$rid"
  fi

  # 只处理同名 macOS 附件；单附件 DELETE 对该令牌可能 404，删不掉就跳过。
  assets_json="$(curl -sL "$GITHUB_API/releases/$rid/assets" -H "Authorization: Bearer $GITHUB_TOKEN")"
  for name in "${ASSET_NAMES[@]}"; do
    existing_id="$(printf '%s' "$assets_json" | python3 -c '
import json, sys
target = sys.argv[1]
for a in json.load(sys.stdin):
    if a.get("name") == target:
        print(a.get("id") or "")
        break
' "$name" 2>/dev/null || true)"
    if [[ -n "$existing_id" ]]; then
      info "删除同名旧附件 $name (id=$existing_id)"
      curl -sL -X DELETE "$GITHUB_API/assets/$existing_id" \
        -H "Authorization: Bearer $GITHUB_TOKEN" -o /dev/null || true
    fi
  done

  for name in "${ASSET_NAMES[@]}"; do
    info "上传 $name"
    raw="$(curl -sL -X POST "$GITHUB_UPLOADS/releases/$rid/assets?name=$name" \
      -H "Authorization: Bearer $GITHUB_TOKEN" \
      -H 'Content-Type: application/octet-stream' \
      --data-binary "@$OUT_DIR/$name")"
    printf '%s' "$raw" | python3 -c '
import json,sys
d=json.load(sys.stdin)
print("    ", d.get("name"), d.get("state"), d.get("message") or "ok")
' 2>/dev/null || info "${raw:0:160}"
  done
}

# ---------- 核对 ----------
verify() {
  log "核对两端 Release $TAG"
  local gitee_list github_list gr_id
  gitee_list="$OUT_DIR/_gitee_mac_check.txt"
  github_list="$OUT_DIR/_github_mac_check.txt"

  gr_id="$(gitee_release_id)"
  : > "$gitee_list"
  if [[ -n "$gr_id" ]]; then
    curl -s "$GITEE_API/releases/$gr_id/attach_files?access_token=$GITEE_TOKEN" \
      | python3 -c '
import json, sys
v = sys.argv[1]
expected = {"KeyShiba-%s-macos-intel.dmg" % v, "KeyShiba-%s-macos-arm64.dmg" % v}
for a in json.load(sys.stdin):
    n = a.get("name") or ""
    if n in expected:
        print(n, a.get("size"))
' "$VERSION" | sort >> "$gitee_list"
  fi

  curl -sL "$GITHUB_API/releases/tags/$TAG" -H "Authorization: Bearer $GITHUB_TOKEN" \
    | python3 -c '
import json, sys
v = sys.argv[1]
expected = {"KeyShiba-%s-macos-intel.dmg" % v, "KeyShiba-%s-macos-arm64.dmg" % v}
for a in json.load(sys.stdin).get("assets") or []:
    n = a.get("name") or ""
    if n in expected:
        print(n, a.get("size"))
' "$VERSION" | sort > "$github_list"

  echo "--- Gitee ---";  cat "$gitee_list"
  echo "--- GitHub ---"; cat "$github_list"
  if diff -q "$gitee_list" "$github_list" >/dev/null && [[ -s "$gitee_list" ]]; then
    info "✓ 两端 macOS 附件名与大小完全一致"
  else
    echo "[警告] 两端 macOS 附件有差异或某端为空，请检查上面的输出" >&2
  fi
}

# ---------- 主流程 ----------
if [[ "$CHECK_ONLY" -eq 1 ]]; then
  verify
  log "核对完成 $TAG"
  exit 0
fi

log "发行 $TAG"
[[ "$SKIP_GITEE" -eq 1 ]]  || gitee_sync
[[ "$SKIP_GITHUB" -eq 1 ]] || github_sync
verify
log "发行完成 $TAG"
info "GitHub: https://github.com/luckzhangfengbo/Keyshiba/releases/tag/$TAG"
info "Gitee:  https://gitee.com/zhang_fengbo/keyshiba/releases/tag/$TAG"
