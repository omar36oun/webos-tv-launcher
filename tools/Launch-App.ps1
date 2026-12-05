# Launch-App.ps1 - safe wrapper around `ares-launch` for Windows PowerShell 5.1.
# Problem it fixes: PS 5.1 strips the double quotes from a JSON argument ({"a":1} arrives as {a:1}), so ares-launch says
# "Ignoring invalid arguments" and the app gets NO parameters. This wrapper escapes the quotes AND prints every output line.
#   .\Launch-App.ps1 -AppId com.cleanlg.ultimate -Params '{"profile":"ambient","ambient":true}'
#   .\Launch-App.ps1 -AppId io.github.theogal.homehelper -Params '{"nativeHomeStop":true}'
param([Parameter(Mandatory)][string]$AppId, [string]$Params = '', [string]$Device = 'tv55', [switch]$Close)
if ($Close) { $o = ares-launch -d $Device --close $AppId 2>&1 | Out-String; $o.Trim(); exit 0 }
if ($Params) { try { $null = $Params | ConvertFrom-Json } catch { Write-Error "Params is not valid JSON: $Params"; exit 2 } }
$o = if ($Params) { ares-launch -d $Device $AppId -p ($Params.Replace('"', '\"')) 2>&1 | Out-String } else { ares-launch -d $Device $AppId 2>&1 | Out-String }
$o = $o.Trim()
$o
if ($o -match 'WARN|Ignoring|ERR') { Write-Warning 'ares-launch reported a problem: the parameters may NOT have been delivered.'; exit 1 }
