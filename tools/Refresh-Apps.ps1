# Refresh-Apps.ps1 - PC-side refresh of the launcher's app list after you install/remove apps on the TV.
# Read-only on the TV (official SSAP app list + icons from the TV's own /resources server, certificate PINNED).
# New apps are appended AFTER your current order inside the launcher (your saved order is never reset).
#   .\Refresh-Apps.ps1            rebuild metadata + package (no install)
#   .\Refresh-Apps.ps1 -Install   also install the new package on the TV
param([switch]$Install, [string]$Device = 'tv55', [string]$Ip = $(if ($env:CLEANLG_TV_IP) { $env:CLEANLG_TV_IP } else { '192.0.2.10' }))
$root = Split-Path $PSScriptRoot
New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '..\data') | Out-Null
Push-Location "$root\tools"
node Get-LaunchPoints.mjs $Ip | Select-String 'Got|error|TIMEOUT'
node Fetch-Icons.mjs $Ip | Select-String 'FAIL'
Pop-Location
powershell -NoProfile -ExecutionPolicy Bypass -File "$root\tools\Build-IconMeta.ps1"
# bump the patch version so the TV treats it as an update
$ai = Get-Content "$root\launcher\appinfo.json" -Raw
if ($ai -match '"version": "(\d+)\.(\d+)\.(\d+)"') { $new = "$($Matches[1]).$($Matches[2]).$([int]$Matches[3] + 1)"; $ai = $ai -replace '"version": "[\d\.]+"', "`"version`": `"$new`""; Set-Content "$root\launcher\appinfo.json" $ai -Encoding ascii; "version -> $new" }
ares-package "$root\launcher" -o "$root\dist" | Select-Object -Last 1
if ($Install) { $ipk = Get-ChildItem "$root\dist\com.cleanlg.ultimate_*_all.ipk" | Sort-Object LastWriteTime | Select-Object -Last 1; ares-install -d $Device $ipk.FullName }
