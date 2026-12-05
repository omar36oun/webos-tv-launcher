# Invoke-Tv.ps1 - run a READ-ONLY shell script on the TV via official ares-novacom (base64 to avoid cmd.exe quoting)
param([Parameter(Mandatory)][string]$Script,[string]$Device='tv55')
$b64=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script))
ares-novacom -d $Device --run "echo $b64 | base64 -d | sh" 2>&1 | Where-Object { $_ -notmatch '^\[Info\]' }
