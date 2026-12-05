# Runs the launcher tests and returns a non-zero exit code on any failure (used by CI).
$out = & (Join-Path $PSScriptRoot 'Test-Launcher.ps1')
$out
$lines = ($out -join "`n") -split "`n"
$pass = @($lines -match '^PASS').Count
$bad = @($lines -match '^FAIL|NO RESULT').Count
"passed=$pass failed=$bad"
if ($bad -gt 0 -or $pass -eq 0) { exit 1 }
