# Report-Tv.ps1 - on-demand, READ-ONLY TV memory/storage report from the PC (Smart Clean companion).
# Usage: .\Report-Tv.ps1 [-Label before]   (run again with -Label after; prints delta vs last report)
param([string]$Label = 'manual', [string]$Device = 'tv55')
$remote = @'
g(){ grep "^$1:" /proc/meminfo | tr -s " " | cut -d" " -f2; }
v(){ grep "^$1 " /proc/vmstat | cut -d" " -f2; }
echo "MA=$(g MemAvailable) MF=$(g MemFree) SF=$(g SwapFree) ST=$(g SwapTotal) CA=$(g Cached) CMA=$(g CmaFree) SWO=$(v pswpout) OOM=$(v oom_kill) UP=$(cut -d" " -f1 /proc/uptime)"
echo "PSI=$(head -1 /proc/pressure/memory | cut -d" " -f2)"
echo "DF=$(df -k /media/internal | tail -1 | tr -s " " | cut -d" " -f2,3,4 | tr " " ",")"
'@
New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '..\data') | Out-Null
$o = & "$PSScriptRoot\Invoke-Tv.ps1" -Script $remote -Device $Device | Out-String
$kv = @{}; foreach ($m in [regex]::Matches($o, '(\w+)=(\S+)')) { $kv[$m.Groups[1].Value] = $m.Groups[2].Value.Trim() }
$df = $kv.DF -split ','
$r = [pscustomobject]@{ time = (Get-Date -Format s); label = $Label
  MemAvailable_MB = [int]($kv.MA / 1024); MemFree_MB = [int]($kv.MF / 1024); SwapUsed_MB = [int](($kv.ST - $kv.SF) / 1024)
  CmaFree_MB = [int]($kv.CMA / 1024); pswpout = $kv.SWO; oom_kill = $kv.OOM; psi_mem = $kv.PSI
  InternalFree_MB = [int]($df[2] / 1024); InternalUsedPct = [int](100 * $df[1] / $df[0]); uptime_min = [int]($kv.UP / 60) }
$log = Join-Path $PSScriptRoot '..\data\smartclean_reports.csv'
$prev = if (Test-Path $log) { Import-Csv $log | Select-Object -Last 1 }
$r | Export-Csv $log -NoTypeInformation -Append
$r | Format-List
if ($prev) { "Delta vs '$($prev.label)': MemAvailable {0:+#;-#;0} MB, SwapUsed {1:+#;-#;0} MB, InternalFree {2:+#;-#;0} MB" -f ($r.MemAvailable_MB - $prev.MemAvailable_MB), ($r.SwapUsed_MB - $prev.SwapUsed_MB), ($r.InternalFree_MB - $prev.InternalFree_MB) }
Write-Host "Developer Mode session time is shown only in the TV's Developer Mode app (no supported read-out over SSH)." -ForegroundColor Yellow

