# Sample-Tv.ps1 - bounded, READ-ONLY resource sampler for the TV (device tv55).
# Appends rows to docs\PERFORMANCE_BASELINE.csv. One SSH call per sample.
param(
  [Parameter(Mandatory)][string]$App,
  [Parameter(Mandatory)][string]$Phase,
  [int]$Seconds = 30,
  [int]$Interval = 10,
  [string]$Note = ''
)
$csv = Join-Path (Split-Path $PSScriptRoot) 'docs\PERFORMANCE_BASELINE.csv'
$remote = @'
m=/proc/meminfo
g(){ grep "^$1:" $m | tr -s " " | cut -d" " -f2; }
v(){ grep "^$1 " /proc/vmstat | cut -d" " -f2; }
echo "MA=$(g MemAvailable) MF=$(g MemFree) CA=$(g Cached) SF=$(g SwapFree) SH=$(g Shmem) AN=$(g AnonPages) CMA=$(g CmaFree) SW_IN=$(v pswpin) SW_OUT=$(v pswpout) MAJ=$(v pgmajfault) DIR=$(v pgsteal_direct) STALL=$(v allocstall_normal) OOM=$(v oom_kill)"
echo "PSI_MEM=$(head -1 /proc/pressure/memory | cut -d" " -f2) PSI_MEMF=$(tail -1 /proc/pressure/memory | cut -d" " -f2) PSI_IO=$(head -1 /proc/pressure/io | cut -d" " -f2) PSI_CPU=$(head -1 /proc/pressure/cpu | cut -d" " -f2) UP=$(cut -d" " -f1 /proc/uptime) NPROC=$(ls /proc | grep -c -E "^[0-9]+$")"
echo "TOP;$(ps -eo rss,comm --sort=-rss | head -13 | tail -12 | tr -s " " | tr "\n" ";")"
'@
New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '..\data') | Out-Null
$n = [math]::Floor($Seconds / $Interval) + 1
for ($i = 0; $i -lt $n; $i++) {
  $t0 = Get-Date
  $out = & "$PSScriptRoot\Invoke-Tv.ps1" -Script $remote
  $kv = @{}
  foreach ($line in @($out | Where-Object { $_ -match '=' -and $_ -notmatch '^TOP;' })) {
    foreach ($mm in [regex]::Matches($line, '(\w+)=(\S+)')) { $kv[$mm.Groups[1].Value] = $mm.Groups[2].Value }
  }
  $top = ($out | Where-Object { $_ -match '^TOP;' } | Select-Object -First 1)
  $row = [pscustomobject][ordered]@{
    timestamp = (Get-Date -Format s); app = $App; phase = $Phase; t_sec = $i * $Interval
    MemAvailable_kB = $kv.MA; MemFree_kB = $kv.MF; Cached_kB = $kv.CA; SwapFree_kB = $kv.SF
    Shmem_kB = $kv.SH; AnonPages_kB = $kv.AN; CmaFree_kB = $kv.CMA
    pswpin = $kv.SW_IN; pswpout = $kv.SW_OUT; pgmajfault = $kv.MAJ; pgsteal_direct = $kv.DIR
    allocstall = $kv.STALL; oom_kill = $kv.OOM
    psi_mem_some10 = $kv.PSI_MEM; psi_mem_full10 = $kv.PSI_MEMF; psi_io_some10 = $kv.PSI_IO; psi_cpu_some10 = $kv.PSI_CPU
    uptime_s = $kv.UP; nproc = $kv.NPROC
    sample_cost_ms = [int]((Get-Date) - $t0).TotalMilliseconds
    top_rss_procs = ("$top" -replace '^TOP;', '').Trim(); note = $Note
  }
  $row | Export-Csv $csv -NoTypeInformation -Append
  "{0} {1} #{2} t={3}s MemAvail={4}MB SwapFree={5}MB psiMem={6} psiIO={7} swapout={8} cost={9}ms" -f $App, $Phase, $i, ($i * $Interval), [int]($kv.MA / 1024), [int]($kv.SF / 1024), $kv.PSI_MEM, $kv.PSI_IO, $kv.SW_OUT, $row.sample_cost_ms
  if ($i -lt $n - 1) { $sl = $Interval - ((Get-Date) - $t0).TotalSeconds; if ($sl -gt 0) { Start-Sleep -Seconds $sl } }
}
