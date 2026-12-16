# Run only inside a fresh, disposable Windows VM with an interactive desktop.
param([Parameter(Mandatory)][switch]$DisposableGuest)
$ErrorActionPreference = 'Stop'
if (!$DisposableGuest -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_ACTIONS -ne 'true') { throw 'Disposable Windows guest required' }
$root = Join-Path $env:LOCALAPPDATA 'szplayer'
if (Test-Path $root) { throw 'Existing installation detected' }
if (Get-Process szPlayer -ErrorAction SilentlyContinue) { throw 'Player already running' }
$dist = Join-Path $PSScriptRoot '..\dist'
$version = (Get-Content (Join-Path $PSScriptRoot '../package.json') -Raw | ConvertFrom-Json).version
$setup = Join-Path $dist "velopack/$version/szplayer-win-Setup.exe"
function Wait-PlayerWindow($version) {
  $deadline = (Get-Date).AddSeconds(90)
  do {
    $player = Get-Process szPlayer -ErrorAction SilentlyContinue | Where-Object {
      $_.Path -like "$root\*\szPlayer.exe" -and $_.MainWindowTitle -eq "szPlayer v$version" -and $_.Responding
    } | Select-Object -First 1
    if ($player) { Write-Host $player.Path $player.MainWindowTitle; return $player }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $deadline)
  throw "No responsive szPlayer $version window"
}
function Close-PlayerWindow($player) {
  if (!$player.CloseMainWindow() -or !$player.WaitForExit(15000)) { throw 'Normal shutdown failed' }
}
function Invoke-GuestProcess($file, $arguments) {
  $proc = Start-Process -FilePath $file -ArgumentList $arguments -PassThru
  if (!$proc.WaitForExit(180000) -or $proc.ExitCode -ne 0) { throw "Failed to run $file" }
}
Invoke-GuestProcess $setup '--silent'
$exe = Join-Path $root 'current\szPlayer.exe'
if (!(Test-Path $exe) -or !(Test-Path "$root\Update.exe")) { throw 'Incomplete installation' }
if (!(Get-Process szPlayer -ErrorAction SilentlyContinue)) { Start-Process $exe }
$first = Wait-PlayerWindow $version
if ($first.Path -ne $exe) { throw 'Unexpected installation path' }
$key = 'HKCU:\Software\Classes\szPlayer.Video\shell\open\command'
$deadline = (Get-Date).AddSeconds(30)
do {
  $command = (Get-Item $key -ErrorAction SilentlyContinue)?.GetValue('')
  if ($command -eq ('"' + $exe + '" -- "%1"')) { break }
  Start-Sleep -Milliseconds 500
} until ((Get-Date) -gt $deadline)
if ($command -ne ('"' + $exe + '" -- "%1"')) { throw 'Incorrect file registration' }
Close-PlayerWindow $first
Start-Process $exe
Close-PlayerWindow (Wait-PlayerWindow $version)
Write-Host 'PASS: Velopack installation, launch, file registration and restart'
