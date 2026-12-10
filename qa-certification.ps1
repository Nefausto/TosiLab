param(
  [Parameter(Mandatory)][string] $IntensiveReport,
  [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string] $IntensiveSource,
  [string] $PilotReport,
  [Parameter(Mandatory)][string] $ResultsRoot,
  [Parameter(Mandatory)][string] $Repo,
  [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string] $Candidate
)
$ErrorActionPreference = 'Stop'
$IntensiveReport = [IO.Path]::GetFullPath($IntensiveReport)
$ResultsRoot = [IO.Path]::GetFullPath($ResultsRoot)
if (!(Test-Path -LiteralPath $IntensiveReport -PathType Leaf)) { throw 'The existing INTENSIVE report is required.' }
if ($PilotReport) {
  $PilotReport = [IO.Path]::GetFullPath($PilotReport)
  if (!(Test-Path -LiteralPath $PilotReport -PathType Leaf)) { throw 'The specified DAILY-PILOT report is missing.' }
}
if ((& git -C $PSScriptRoot rev-parse HEAD) -ne $Candidate -or $LASTEXITCODE) { throw 'The runner must be checked out at Candidate.' }
if ((& git -C $PSScriptRoot status --porcelain) -or $LASTEXITCODE) { throw 'The runner checkout must be clean.' }
if (Test-Path -LiteralPath $ResultsRoot) { throw 'Use a fresh directory for certification results.' }
New-Item -ItemType Directory -Path $ResultsRoot | Out-Null
$statusFile = Join-Path $ResultsRoot 'certification.json'
$stop = Join-Path $ResultsRoot 'STOP'
$step = 'waiting-intensive'
$evidence = [ordered]@{ INTENSIVE = $IntensiveReport }
function Record($state, $reason = '') {
  [ordered]@{ state = $state; step = $step; candidate = $Candidate; intensiveSource = $IntensiveSource; at = (Get-Date -Format o); reason = $reason; evidence = $evidence } |
    ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $statusFile -Encoding utf8
}
function GuardStop {
  if (Test-Path -LiteralPath $stop) { throw 'Operator stopped the sequence before the next step.' }
}
function RunNode($script, [string[]] $arguments = @(), [string] $log = '') {
  GuardStop
  if ($log) { & node $script @arguments 2>&1 | Tee-Object -FilePath (Join-Path $ResultsRoot $log) | Out-Host }
  else { & node $script @arguments }
  if ($LASTEXITCODE -ne 0) { throw "Failed: $script ($LASTEXITCODE)" }
}
function VerifyReport($report, $profile, $log) {
  RunNode (Join-Path $PSScriptRoot 'qa-certify-report.cjs') @($report,$profile) $log
}
function RunProfile($profile) {
  $out = Join-Path $ResultsRoot $profile
  $env:TOSILAB_QA_MODE = 'commercial'
  $env:TOSILAB_QA_COMMERCIAL_PROFILE = $profile
  $env:TOSILAB_QA_RESULTS = $out
  $script:step = $profile
  $evidence[$profile] = $out
  Record 'running'
  RunNode (Join-Path $PSScriptRoot 'qa-agenda.cjs') @() ("runner-$profile.log")
  $report = @(Get-ChildItem -LiteralPath $out -Filter 'commercial-results.json' -Recurse -File)
  if ($report.Count -ne 1) { throw "Expected one report for $profile." }
  $evidence[$profile] = $report[0].FullName
  VerifyReport $report[0].FullName $profile ("audit-$profile.log")
}
try {
  $env:npm_config_offline = 'true'
  $env:WRANGLER_SEND_METRICS = 'false'
  Record 'running'
  $deadline = (Get-Date).AddHours(2).AddMinutes(15)
  while ($true) {
    GuardStop
    if ((Get-Date) -ge $deadline) { throw 'INTENSIVE did not finish within the supervision window.' }
    $report = Get-Content -LiteralPath $IntensiveReport -Raw | ConvertFrom-Json
    if ($report.state -eq 'passed') { break }
    if ($report.state -ne 'running') { throw "INTENSIVE finished with status $($report.state). No other profile started." }
    if ((Get-Item -LiteralPath $IntensiveReport).LastWriteTime -lt (Get-Date).AddMinutes(-15)) {
      throw 'INTENSIVE report has not advanced in 15 minutes. The original process was not touched.'
    }
    Start-Sleep -Seconds 45
  }
  VerifyReport $IntensiveReport 'INTENSIVE' 'audit-INTENSIVE.log'
  if ($PilotReport) {
    $step = 'DAILY-PILOT'
    $evidence['DAILY-PILOT'] = $PilotReport
    Record 'running'
    VerifyReport $PilotReport 'DAILY-PILOT' 'audit-DAILY-PILOT.log'
  } else {
    RunProfile 'DAILY-PILOT'
  }
  RunProfile 'SOAK'
  RunProfile 'DAILY'
  Remove-Item Env:TOSILAB_QA_MODE -ErrorAction SilentlyContinue
  Remove-Item Env:TOSILAB_QA_COMMERCIAL_PROFILE -ErrorAction SilentlyContinue
  $step = 'performance'
  Record 'running'
  $base = Join-Path $ResultsRoot 'statistics-baseline'
  New-Item -ItemType Directory -Path $base | Out-Null
  $archive = Join-Path $base 'baseline.tar'
  & git -C $Repo archive --format=tar --output=$archive da06e38
  if ($LASTEXITCODE) { throw 'Taking the statistics baseline failed.' }
  & tar -xf $archive -C $base
  if ($LASTEXITCODE) { throw 'Extracting the statistics baseline failed.' }
  Copy-Item (Join-Path $PSScriptRoot 'qa-statistics-profile.cjs') -Destination $base
  RunNode (Join-Path $base 'qa-statistics-profile.cjs') @() 'statistics-server-before.log'
  RunNode (Join-Path $PSScriptRoot 'qa-statistics-profile.cjs') @() 'statistics-server-after.log'
  $env:TOSILAB_QA_UI_MODE = 'statistics'
  $env:TOSILAB_QA_REPO = $Repo
  $env:TOSILAB_QA_UI_CANDIDATE = $Candidate
  RunNode (Join-Path $PSScriptRoot 'qa-ui-review.cjs') @() 'statistics-browser.log'
  $step = 'regression'
  Record 'running'
  RunNode '--test' @('agenda.test.cjs','agenda-calendar.test.cjs','qa-storage.test.cjs') 'regression-node.log'
  $env:TOSILAB_QA_RESULTS = Join-Path $ResultsRoot 'regression-browser'
  $env:TOSILAB_QA_CHANNEL = 'chrome'
  RunNode (Join-Path $PSScriptRoot 'qa-agenda.cjs') @() 'regression-wrangler-chrome.log'
  RunNode (Join-Path $PSScriptRoot 'qa-calendar.cjs') @() 'regression-calendar.log'
  Record 'local-checks-passed'
} catch {
  Record 'stopped' $_.Exception.Message
  throw
}
