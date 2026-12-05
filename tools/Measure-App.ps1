# Measure-App.ps1 - bounded, READ-ONLY resource measurement of one running webOS app (renderer process found by --app-id).
# Usage: .\Measure-App.ps1 -AppId com.cleanlg.ultimate -Seconds 30 -Label ambient   -> appends to data\app_measurements.csv
param([Parameter(Mandatory)][string]$AppId, [int]$Seconds = 30, [string]$Label = '', [string]$Device = 'tv55')
$remote = @'
APP="$1"
pid=""
for p in $(ls /proc | grep -E "^[0-9]+$"); do
  case "$(tr "\0" " " < /proc/$p/cmdline 2>/dev/null)" in *--app-id=APPID*|*appId\":\"APPID\"*) pid=$p; break;; esac
done
if [ -z "$pid" ]; then echo "NOPID"; exit 0; fi
st=$(cat /proc/$pid/stat); ut=$(echo "$st" | cut -d" " -f14); sy=$(echo "$st" | cut -d" " -f15)
echo "PID=$pid TICKS=$((ut+sy)) RSS=$(grep VmRSS /proc/$pid/status | tr -s " " | cut -d" " -f2) SWAP=$(grep VmSwap /proc/$pid/status | tr -s " " | cut -d" " -f2) THREADS=$(grep Threads /proc/$pid/status | tr -s " " | cut -d" " -f2)"
echo "SYS=$(head -1 /proc/stat | tr -s " " | cut -d" " -f2-9 | tr " " ",") MA=$(grep MemAvailable /proc/meminfo | tr -s " " | cut -d" " -f2) UP=$(cut -d" " -f1 /proc/uptime)"
'@.Replace('APPID', $AppId)
function Read-Snap { $o = & "$PSScriptRoot\Invoke-Tv.ps1" -Script $remote -Device $Device | Out-String
  if ($o -match 'NOPID') { return $null }
  $kv = @{}; foreach ($m in [regex]::Matches($o, '(\w+)=(\S+)')) { $kv[$m.Groups[1].Value] = $m.Groups[2].Value }
  $sys = $kv.SYS -split ','; $kv.sysTotal = ($sys | ForEach-Object { [double]$_ } | Measure-Object -Sum).Sum; $kv.sysIdle = [double]$sys[3] + [double]$sys[4]; $kv.t = Get-Date; $kv }
$a = Read-Snap; if (-not $a) { Write-Error "app $AppId is not running (no renderer found)"; exit 1 }
Start-Sleep -Seconds $Seconds
$b = Read-Snap; if (-not $b) { Write-Error "app $AppId exited during measurement"; exit 1 }
$dt = ($b.t - $a.t).TotalSeconds
$appCpu = 100.0 * ([double]$b.TICKS - [double]$a.TICKS) / (100.0 * $dt)           # % of ONE core (CLK_TCK=100)
$sysBusy = 100.0 * (1 - ($b.sysIdle - $a.sysIdle) / ($b.sysTotal - $a.sysTotal))     # % of all 4 cores
$r = [pscustomobject]@{ time = (Get-Date -Format s); app = $AppId; label = $Label; seconds = [int]$dt; app_cpu_pct_of_one_core = [math]::Round($appCpu, 1)
  system_cpu_pct = [math]::Round($sysBusy, 1); app_rss_MB = [math]::Round([double]$b.RSS / 1024, 1); app_swap_MB = [math]::Round([double]$b.SWAP / 1024, 1)
  threads = $b.THREADS; mem_available_MB = [math]::Round([double]$b.MA / 1024, 0) }
New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '..\data') | Out-Null
$r | Export-Csv (Join-Path $PSScriptRoot '..\data\app_measurements.csv') -NoTypeInformation -Append
$r | Format-List
