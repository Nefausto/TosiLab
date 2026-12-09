param(
  [ValidateSet('operations', 'expiry', 'recovery', 'commercial')]
  [string] $Mode = 'operations',
  [ValidateSet('QUICK', 'SMOKE', 'PILOT', 'DAILY-PILOT', 'INTENSIVE', 'SOAK', 'DAILY')]
  [string] $Profile = 'QUICK',
  [string] $ResultRoot = '',
  [switch] $Background
)

$ErrorActionPreference = 'Stop'
if ($Mode -ne 'commercial' -and $Profile -in @('SMOKE', 'PILOT', 'DAILY-PILOT')) {
  throw 'SMOKE, PILOT and DAILY-PILOT are commercial profiles.'
}
if (-not $ResultRoot) {
  $ResultRoot = Join-Path ([IO.Path]::GetTempPath()) ('tosilab-run-' + [guid]::NewGuid().ToString('N'))
}
$ResultRoot = [IO.Path]::GetFullPath($ResultRoot)
New-Item -ItemType Directory -Path $ResultRoot -Force | Out-Null
if ($Background) {
  $stdout = Join-Path $ResultRoot 'runner.stdout.log'
  $stderr = Join-Path $ResultRoot 'runner.stderr.log'
  if ((Test-Path -LiteralPath $stdout) -or (Test-Path -LiteralPath $stderr)) {
    throw 'Use a fresh results directory for a background execution.'
  }
  $shell = (Get-Process -Id $PID).Path
  $runner = Start-Process -FilePath $shell -ArgumentList @(
    '-NoProfile', '-File', ('"{0}"' -f $PSCommandPath),
    '-Mode', $Mode, '-Profile', $Profile, '-ResultRoot', ('"{0}"' -f $ResultRoot)
  ) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
  [pscustomobject] @{ Pid = $runner.Id; ResultRoot = $ResultRoot; Stdout = $stdout; Stderr = $stderr }
  return
}

Push-Location -LiteralPath $PSScriptRoot
try {
  $env:TOSILAB_QA_MODE = $Mode
  $env:TOSILAB_QA_PROFILE = $Profile
  if ($Mode -eq 'commercial') {
    $env:TOSILAB_QA_COMMERCIAL_PROFILE = if ($Profile -eq 'QUICK') { 'SMOKE' } else { $Profile }
  }
  $env:TOSILAB_QA_RESULTS = $ResultRoot
  & npm.cmd exec --yes --package=wrangler@4.171.0 --package=playwright@1.58.2 -- node qa-agenda.cjs
  $result = $LASTEXITCODE
  "QA exit code: $result"
  exit $result
} finally {
  Pop-Location
}
