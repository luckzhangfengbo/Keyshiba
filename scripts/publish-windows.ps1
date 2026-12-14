<#
.SYNOPSIS
    KeyShiba Windows 发行脚本：把 release-v<版本>/ 下的 Windows 三件套同步到
    GitHub 与 Gitee 的 Release（创建/更新 Release + 上传安装包）。

.DESCRIPTION
    - 令牌来源：环境变量 GITEE_TOKEN / GITHUB_TOKEN，或项目根目录 .release.env
      （格式 GITEE_TOKEN=xxx 换行 GITHUB_TOKEN=xxx，已加入 .gitignore）。
      GitHub 令牌若未配置，会尝试 `gh auth token` 兜底。
    - 全程用 curl.exe 调 API（兼容 Windows PowerShell 5.1），JSON 用 ConvertFrom-Json
      解析，和 scripts/publish-release.sh 同一套踩坑经验：
      * Gitee PATCH Release 必须同时带 tag_name 和 name，只传 body 会 400；
      * Gitee 同名附件更新走“先删后传”；
      * GitHub 单附件 DELETE/PATCH 对部分令牌 404，更新 Release 走“删除整个再重建”；
      * tag 已存在时 GitHub 创建 Release 不能带 target_commitish（422）。
    - --check 模式只打印两端 Release 附件并对比，不改动任何东西。

.PARAMETER Version
    版本号，如 1.0.7（对应 release-v1.0.7/ 与 tag v1.0.7）。必填。

.PARAMETER SkipGitee / SkipGithub
    跳过某一端同步（只发另一端时用）。

.PARAMETER Check
    只核对两端现状，不上传。

.EXAMPLE
    .\scripts\publish-windows.ps1 1.0.7
    .\scripts\publish-windows.ps1 1.0.7 -Check
    .\scripts\publish-windows.ps1 1.0.7 -SkipGitee
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Version,
    [switch]$SkipGitee,
    [switch]$SkipGithub,
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
# curl 输出的 JSON 含 UTF-8 中文（Release body），PowerShell 5.1 默认按 GBK 解码会破坏
# 字节流导致 ConvertFrom-Json 失败；统一用 UTF-8 读取外部命令输出。
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Log([string]$msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Info([string]$msg) { Write-Host "    $msg" }
function Fail([string]$msg) { throw "[错误] $msg" }

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $ScriptDir
Set-Location $Root

$Tag = "v$Version"
$OutDir = Join-Path $Root "release-$Tag"
$GITEE_API = 'https://gitee.com/api/v5/repos/zhang_fengbo/keyshiba'
$GITHUB_API = 'https://api.github.com/repos/luckzhangfengbo/Keyshiba'
$GITHUB_UPLOADS = 'https://uploads.github.com/repos/luckzhangfengbo/Keyshiba'

# Windows 三件套（与 build-windows.ps1 产物一致）
$AssetNames = @(
    "KeyShiba-$Version-x64-setup.exe",
    "KeyShiba-$Version-windows-x64.msi",
    "KeyShiba-$Version-win7-x64-portable.zip"
)

# ---------- 令牌 ----------
function Load-Token([string]$key) {
    $v = [Environment]::GetEnvironmentVariable($key)
    if ($v) { return $v }
    $envFile = Join-Path $Root '.release.env'
    if (Test-Path $envFile) {
        foreach ($line in (Get-Content $envFile)) {
            if ($line -match "^\s*$key=(.+?)\s*$") { return $Matches[1].Trim('"') }
        }
    }
    return $null
}

Log "Windows 发行 $Tag"
$GITEE_TOKEN = Load-Token 'GITEE_TOKEN'
$GITHUB_TOKEN = Load-Token 'GITHUB_TOKEN'
if (-not $GITHUB_TOKEN) {
    $ghToken = (& gh auth token 2>$null | Select-Object -First 1)
    if ($LASTEXITCODE -eq 0 -and $ghToken) { $GITHUB_TOKEN = $ghToken.Trim() }
}
Info "GITEE_TOKEN: $(if ($GITEE_TOKEN) {'set'} else {'MISSING'})"
Info "GITHUB_TOKEN: $(if ($GITHUB_TOKEN) {'set'} else {'MISSING'})"

$commitSha = (& git rev-parse "$Tag^{commit}" 2>$null).Trim()
if (-not $commitSha) { Fail "找不到 tag $Tag 对应的 commit" }
Info "tag $Tag -> $($commitSha.Substring(0, 7))"

# ---------- 通用：curl + JSON 解析 ----------
function Parse-Json([string]$raw) {
    if (-not $raw -or -not $raw.Trim()) { return $null }
    try { return ($raw | ConvertFrom-Json) } catch { return $null }
}
function Curl-Get([string]$url) { return [string](& curl.exe -s $url 2>$null) }
function Curl-GetAuth([string]$url, [string]$token) {
    return [string](& curl.exe -s -H "Authorization: Bearer $token" -H 'Accept: application/vnd.github+json' $url 2>$null)
}

# ---------- 前置：产物目录 ----------
if (-not (Test-Path $OutDir)) { Fail "找不到产物目录 $OutDir，请先运行 build-windows.ps1" }
foreach ($name in $AssetNames) {
    if (-not (Test-Path (Join-Path $OutDir $name))) { Fail "缺少安装包: $name" }
}

function Get-ReleaseNotes {
    $notesFile = Join-Path $OutDir 'notes.md'
    # notes.md 是无 BOM 的 UTF-8；PowerShell 5.1 的 Get-Content 默认按系统 ANSI(GBK)
    # 解码，会把中文读成乱码，再发给 Gitee 就变成 U+FFFD。必须显式指定 UTF8。
    # 用 -Raw -Encoding UTF8 得到字符串后强制 [string]，避免 ConvertTo-Json 把结果当作
    # PSObject 深度展开成 MB 级的 JSON（GitHub 创建 Release 报 400 Problems parsing JSON）。
    if (Test-Path $notesFile) { return [string](Get-Content $notesFile -Raw -Encoding UTF8) }
    return "## KeyShiba $Tag`n`nWindows 安装包：setup.exe（安装版）/ msi / portable.zip（便携版）。"
}

function Get-GiteeBodyFile {
    # 让 curl 自己从 UTF-8（无 BOM）文件读取并做 URL 编码，彻底绕开 PowerShell 5.1
    # 把字符串参数交给原生 curl.exe 时的代码页转换，避免中文再次被改成 GBK 字节。
    $notes = Get-ReleaseNotes
    $path = Join-Path $OutDir '_gitee_body.txt'
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($path, $notes, $utf8NoBom)
    return $path
}

# ---------- Gitee ----------
function Gitee-ReleaseId {
    # 先用按 tag 查询；tags 端点偶发返回 null，再用列表接口兜底，避免误判为“不存在”而重复创建
    $j = Parse-Json (Curl-Get "$GITEE_API/releases/tags/$Tag")
    if ($j -and $j.id) { return [string]$j.id }
    $list = Parse-Json (Curl-Get "$GITEE_API/releases?per_page=100")
    if ($list) {
        foreach ($r in @($list)) {
            if ($r.tag_name -eq $Tag -and $r.id) { return [string]$r.id }
        }
    }
    return ''
}
function Gitee-Assets([string]$rid) {
    $j = Parse-Json (Curl-Get "$GITEE_API/releases/$rid/attach_files?access_token=$GITEE_TOKEN")
    if (-not $j) { return @() }
    return @($j | ForEach-Object { [pscustomobject]@{ id = [string]$_.id; name = [string]$_.name } })
}
function Gitee-Sync {
    Log "同步 Gitee Release $Tag"
    $rid = Gitee-ReleaseId
    $bodyFile = Get-GiteeBodyFile
    if (-not $rid) {
        Info "Gitee 上无 $Tag Release，创建中"
        $raw = [string](& curl.exe -s -X POST "$GITEE_API/releases" `
            --data-urlencode "access_token=$GITEE_TOKEN" --data-urlencode "tag_name=$Tag" `
            --data-urlencode "name=KeyShiba $Tag" --data-urlencode "body@$bodyFile" `
            --data-urlencode "target_commitish=$commitSha" 2>$null)
        $j = Parse-Json $raw
        $rid = if ($j -and $j.id) { [string]$j.id } else { '' }
        if (-not $rid) { Fail "Gitee 创建 Release 失败: $($raw.Substring(0, [Math]::Min(200, $raw.Length)))" }
        Info "已创建 Gitee Release id=$rid"
    } else {
        # PATCH 必须同时带 tag_name + name，只传 body 会 400
        & curl.exe -s -X PATCH "$GITEE_API/releases/$rid" `
            --data-urlencode "access_token=$GITEE_TOKEN" --data-urlencode "tag_name=$Tag" `
            --data-urlencode "name=KeyShiba $Tag" --data-urlencode "body@$bodyFile" -o NUL 2>$null
        Info "已更新 Gitee Release id=$rid 说明"
    }
    # 删旧的同名 Windows 附件（幂等）
    foreach ($a in (Gitee-Assets $rid)) {
        if ($AssetNames -contains $a.name) {
            Info "删除旧附件 $($a.name) (id=$($a.id))"
            & curl.exe -s -X DELETE "$GITEE_API/releases/$rid/attach_files/$($a.id)?access_token=$GITEE_TOKEN" -o NUL 2>$null
        }
    }
    foreach ($name in $AssetNames) {
        $path = Join-Path $OutDir $name
        Info "上传 $name"
        $raw = [string](& curl.exe -s -X POST "$GITEE_API/releases/$rid/attach_files" `
            -F "access_token=$GITEE_TOKEN" -F "file=@$path" 2>$null)
        $j = Parse-Json $raw
        if ($j -and $j.name) { Info "    -> $($j.name) $($j.size) $($j.message)" }
        else { Info "    -> $($raw.Substring(0, [Math]::Min(120, $raw.Length)))" }
    }
}

# ---------- GitHub ----------
function Github-ReleaseId {
    $j = Parse-Json (Curl-GetAuth "$GITHUB_API/releases/tags/$Tag" $GITHUB_TOKEN)
    if ($j -and $j.id) { return [string]$j.id }
    return ''
}
function Github-Sync {
    Log "同步 GitHub Release $Tag"
    $notes = Get-ReleaseNotes
    $rid = Github-ReleaseId
    if (-not $rid) {
        # tag 已存在时创建 Release 不能带 target_commitish（422）
        Info "GitHub 上无 $Tag Release，创建中"
        $jsonFile = Join-Path $OutDir "_gh_payload.json"
        $payload = @{ tag_name = $Tag; name = "KeyShiba $Tag"; body = $notes; draft = $false; prerelease = $false } |
            ConvertTo-Json -Depth 5
        # PowerShell 5.1 的 Set-Content -Encoding UTF8 会写入 BOM，curl --data-binary 原样发送后
        # GitHub 返回 400 Problems parsing JSON。显式用无 BOM UTF-8 写文件，和 Gitee body 一致。
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($jsonFile, $payload, $utf8NoBom)
        $raw = [string](& curl.exe -s -X POST "$GITHUB_API/releases" -H "Authorization: Bearer $GITHUB_TOKEN" `
            -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/json' `
            --data-binary "@$jsonFile" 2>$null)
        $j = Parse-Json $raw
        $rid = if ($j -and $j.id) { [string]$j.id } else { '' }
        if (-not $rid) { Fail "GitHub 创建 Release 失败: $($raw.Substring(0, [Math]::Min(200, $raw.Length)))" }
        Info "已创建 GitHub Release id=$rid"
    } else {
        Info "复用 GitHub Release id=$rid（保留其他平台附件）"
    }
    # 追加式上传：--clobber 覆盖同名附件，不删除 Release，macOS 包得以保留
    foreach ($name in $AssetNames) {
        $path = Join-Path $OutDir $name
        Info "上传 $name"
        & gh release upload $Tag $path --clobber --repo luckzhangfengbo/Keyshiba 2>&1 | ForEach-Object { Info $_ }
        if ($LASTEXITCODE -ne 0) { Fail "上传失败: $name" }
    }
}

# ---------- 核对 ----------
function Compare-Releases {
    Log "核对两端 Release $Tag"
    # 核对始终拉两端真实状态，不受 -SkipGitee / -SkipGithub 影响
    $giteeNames = @(); $githubNames = @()
    $rid = Gitee-ReleaseId
    if ($rid) { $giteeNames = @(Gitee-Assets $rid | ForEach-Object { $_.name } | Where-Object { $AssetNames -contains $_ } | Sort-Object) }
    $j = Parse-Json (Curl-GetAuth "$GITHUB_API/releases/tags/$Tag" $GITHUB_TOKEN)
    if ($j -and $j.assets) { $githubNames = @($j.assets | ForEach-Object { [string]$_.name } | Where-Object { $AssetNames -contains $_ } | Sort-Object) }
    Write-Host "--- Gitee ---";  $giteeNames  | ForEach-Object { Info $_ }
    Write-Host "--- GitHub ---"; $githubNames | ForEach-Object { Info $_ }
    $diff = Compare-Object $giteeNames $githubNames
    if ($null -eq $diff -and $giteeNames.Count -gt 0) {
        Info '✓ 两端 Windows 附件名完全一致'
    } else {
        Write-Warning '两端附件有差异或某端为空，请检查上面的输出'
    }
}

if ($Check) { Compare-Releases; return }
if (-not $SkipGitee -and -not $GITEE_TOKEN) { Fail '未配置 GITEE_TOKEN（环境变量或 .release.env）' }
if (-not $SkipGithub -and -not $GITHUB_TOKEN) { Fail '未配置 GITHUB_TOKEN 且 gh auth 不可用' }

Log "发行 $Tag"
if (-not $SkipGitee) { Gitee-Sync }
if (-not $SkipGithub) { Github-Sync }
Compare-Releases
Log "发行完成 $Tag"
Info "GitHub: https://github.com/luckzhangfengbo/Keyshiba/releases/tag/$Tag"
Info "Gitee:  https://gitee.com/zhang_fengbo/keyshiba/releases/tag/$Tag"
