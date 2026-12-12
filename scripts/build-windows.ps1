<#
.SYNOPSIS
    KeyShiba Windows 编译脚本：产出 setup.exe / msi / portable.zip 三种安装包。

.DESCRIPTION
    自动定位 VS Build Tools 与 Windows SDK，手动配置 MSVC 环境（绕开需要 reg.exe 的
    vcvars64.bat，兼容限制 reg.exe 的沙箱），临时把版本号改成目标版本后编译，
    编译完成自动恢复版本号。产物统一放到 release-v<版本>/。

    为什么不用 scripts/publish-release.sh：
    那个脚本的构建流程只做 macOS 双架构 dmg，Windows 包是从 Gitee 转传的，
    不能在 Windows 上编译；本脚本专职 Windows 三种包。

.PARAMETER Version
    目标版本号，如 1.0.7。默认读取 src-tauri/Cargo.toml 的当前版本。

.PARAMETER NoVersionBump
    不临时改版本号，直接用仓库当前版本编译（产物名跟随当前版本）。

.EXAMPLE
    .\scripts\build-windows.ps1 1.0.7
    .\scripts\build-windows.ps1                       # 用仓库当前版本
    .\scripts\build-windows.ps1 1.0.8 -NoVersionBump  # 版本文件已是 1.0.8 时

.NOTES
    前置：已安装 VS Build Tools（含 MSVC v143 + Windows 10 SDK）、Rust x86_64-pc-windows-msvc、
    Node/npm。脚本会尝试从 vswhere 找 VS；找不到时用 -VsBuildToolsPath 指定。
#>
[CmdletBinding()]
param(
    [string]$Version,
    [string]$VsBuildToolsPath = 'D:\zfb\软件安装目录\VSBuildTools',
    [string]$SdkVersion = '',
    [switch]$NoVersionBump
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Log([string]$msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Info([string]$msg) { Write-Host "    $msg" }
function Fail([string]$msg) { throw "[错误] $msg" }

# ---------- 路径 ----------
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $ScriptDir
Set-Location $Root

# ---------- 读取/校验版本 ----------
$CargoToml = Join-Path $Root 'src-tauri/Cargo.toml'
if (-not (Test-Path $CargoToml)) { Fail "找不到 $CargoToml" }
$currentVersion = ([regex]::Match((Get-Content $CargoToml -Raw), '(?m)^version\s*=\s*"([^"]+)"')).Groups[1].Value
if (-not $currentVersion) { Fail '无法从 Cargo.toml 读取版本号' }

if (-not $Version) { $Version = $currentVersion }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { Fail "版本号格式不对: $Version（应为 x.y.z）" }
$Tag = "v$Version"
$OutDir = Join-Path $Root "release-$Tag"

$bumpFiles = @(
    (Join-Path $Root 'package.json'),
    (Join-Path $Root 'package-lock.json'),
    (Join-Path $Root 'src-tauri/Cargo.toml'),
    (Join-Path $Root 'src-tauri/Cargo.lock'),
    (Join-Path $Root 'src-tauri/tauri.conf.json')
)

Log "目标版本 $Version（当前仓库版本 $currentVersion）"

# ---------- 临时改版本号 ----------
$didBump = $false
if (-not $NoVersionBump -and $Version -ne $currentVersion) {
    $didBump = $true
    foreach ($f in $bumpFiles) {
        if (-not (Test-Path $f)) { Fail "版本文件不存在: $f" }
        Copy-Item $f "$f.buildwindows.bak" -Force
    }
    foreach ($f in $bumpFiles) {
        $text = Get-Content $f -Raw
        if ($f -like '*Cargo.lock') {
            # 只改 keyshiba-pet 自身的版本块，不动依赖版本
            $text = [regex]::Replace($text, '(?m)(name = "keyshiba-pet"\r?\nversion = ")[^"]+(")', "`${1}$Version`${2}")
        } else {
            $text = $text -replace '"version"\s*:\s*"\d+\.\d+\.\d+"', "`"version`": `"$Version`""
            $text = $text -replace '(?m)^version\s*=\s*"\d+\.\d+\.\d+"', "version = `"$Version`""
        }
        Set-Content -Path $f -Value $text -NoNewline
    }
    Info "已临时把版本号改为 $Version（编译后恢复）"
}

# 编译后恢复版本号的清理函数
function Restore-Version {
    if (-not $didBump) { return }
    foreach ($f in $bumpFiles) {
        $bak = "$f.buildwindows.bak"
        if (Test-Path $bak) {
            Move-Item $bak $f -Force
        }
    }
    Info '已恢复仓库版本号'
}

# ---------- 定位 MSVC 与 Windows SDK ----------
Log '定位 Visual Studio Build Tools 与 Windows SDK'
$vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
if (-not $VsBuildToolsPath -and (Test-Path $vswhere)) {
    $found = & $vswhere -all -products '*' -property installationPath 2>$null | Select-Object -First 1
    if ($found) { $VsBuildToolsPath = $found.Trim() }
}
if (-not (Test-Path $VsBuildToolsPath)) {
    Restore-Version
    Fail "找不到 VS Build Tools: $VsBuildToolsPath（用 -VsBuildToolsPath 指定）"
}

$msvcRoot = Join-Path $VsBuildToolsPath 'VC\Tools\MSVC'
$msvcDirs = Get-ChildItem $msvcRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
if (-not $msvcDirs) { Restore-Version; Fail "找不到 MSVC 工具链: $msvcRoot" }
$msvcDir = $msvcDirs[0].FullName
Info "MSVC: $($msvcDir | Split-Path -Leaf)"

$sdkRoot = 'C:\Program Files (x86)\Windows Kits\10'
if (-not (Test-Path $sdkRoot)) { Restore-Version; Fail "找不到 Windows SDK: $sdkRoot" }
if (-not $SdkVersion) {
    $sdkDirs = Get-ChildItem (Join-Path $sdkRoot 'Include') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
    if (-not $sdkDirs) { Restore-Version; Fail '找不到 Windows SDK Include 版本目录' }
    $SdkVersion = $sdkDirs[0].Name
}
Info "Windows SDK: $SdkVersion"

$hostBin = Join-Path $msvcDir 'bin\HostX64\x64'
$cl = Join-Path $hostBin 'cl.exe'
if (-not (Test-Path $cl)) { Restore-Version; Fail "找不到 cl.exe: $cl" }

# 手动配置环境（不调用 vcvars64.bat，避免它内部用 reg.exe 被沙箱拦截）
$env:INCLUDE = (@(
    (Join-Path $msvcDir 'include'),
    (Join-Path $sdkRoot "Include\$SdkVersion\um"),
    (Join-Path $sdkRoot "Include\$SdkVersion\ucrt"),
    (Join-Path $sdkRoot "Include\$SdkVersion\shared"),
    (Join-Path $msvcDir 'atlmfc\include')
) -join ';')
$env:LIB = (@(
    (Join-Path $msvcDir 'lib\x64'),
    (Join-Path $sdkRoot "Lib\$SdkVersion\um\x64"),
    (Join-Path $sdkRoot "Lib\$SdkVersion\ucrt\x64")
) -join ';')
$env:PATH = "$hostBin;$env:PATH"
$env:WindowsSDKVersion = "$SdkVersion\"

# ---------- 编译 ----------
Log '编译 Windows 安装包（tauri build: nsis + msi）'
try {
    & npm run tauri:build
    if ($LASTEXITCODE -ne 0) { Fail "tauri build 失败（退出码 $LASTEXITCODE）" }
} catch {
    Restore-Version
    throw
}

$nsisSrc = Join-Path $Root "src-tauri/target/release/bundle/nsis/KeyShiba_${Version}_x64-setup.exe"
$msiSrc = Get-ChildItem (Join-Path $Root 'src-tauri/target/release/bundle/msi') -Filter "KeyShiba_${Version}_x64*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1
$exeSrc = Join-Path $Root 'src-tauri/target/release/KeyShiba.exe'
if (-not (Test-Path $nsisSrc)) { Restore-Version; Fail "NSIS 产物不存在: $nsisSrc" }
if (-not $msiSrc) { Restore-Version; Fail "MSI 产物不存在" }
if (-not (Test-Path $exeSrc)) { Restore-Version; Fail "KeyShiba.exe 不存在: $exeSrc" }

# ---------- 归集产物 ----------
Log "归集产物到 release-$Tag/"
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
Copy-Item $nsisSrc (Join-Path $OutDir "KeyShiba-$Version-x64-setup.exe") -Force
Copy-Item $msiSrc.FullName (Join-Path $OutDir "KeyShiba-$Version-windows-x64.msi") -Force
$portableZip = Join-Path $OutDir "KeyShiba-$Version-win7-x64-portable.zip"
if (Test-Path $portableZip) { Remove-Item $portableZip -Force }
Compress-Archive -Path $exeSrc -DestinationPath $portableZip -CompressionLevel Optimal

# 恢复版本号
Restore-Version

Log "编译完成 $Tag"
Get-ChildItem $OutDir -File | Where-Object { $_.Name -match '\.(exe|msi|zip)$' } |
    ForEach-Object { Info ("{0}  {1:N2} MB" -f $_.Name, ($_.Length / 1MB)) }
Info "发行说明模板: release-$Tag/notes.md（如不存在请手动创建）"
