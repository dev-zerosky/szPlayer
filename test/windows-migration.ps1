# Run only inside a fresh, disposable, Windows VM with an interactive desktop.
# Uses the installed Squirrel updater directly, without changing the production feed.
param([Parameter(Mandatory)][switch]$DisposableGuest)
$ErrorActionPreference = 'Stop'
if (!$DisposableGuest -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_ACTIONS -ne 'true') { throw 'Disposable Windows guest required' }
$root = Join-Path $env:LOCALAPPDATA 'szplayer'
if (Test-Path $root) { throw 'Existing installation detected' }
if (Get-Process szPlayer -ErrorAction SilentlyContinue) { throw 'Player already running' }
$dist = Join-Path $PSScriptRoot '..\dist'
$setup = Join-Path $dist 'squirrel\0.1.12\szPlayerSetup.exe'
$feed = (Resolve-Path (Join-Path $dist 'velopack\0.1.13')).Path
$archive = Join-Path $feed 'szplayer-0.1.13-full.nupkg'
$asset = (Get-Content "$feed\releases.win.json" -Raw | ConvertFrom-Json).Assets | Where-Object FileName -eq 'szplayer-0.1.13-full.nupkg'
if ((Get-FileHash $archive).Hash -ne $asset.SHA256) { throw 'Bad package checksum' }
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
if (!(Get-Process szPlayer -ErrorAction SilentlyContinue)) { Start-Process "$root\szPlayer.exe" }
$old = Wait-PlayerWindow '0.1.12'
Start-Sleep -Seconds 5
Invoke-GuestProcess "$root\Update.exe" ('--update "' + $feed + '"')
Close-PlayerWindow $old
Start-Process "$root\szPlayer.exe"
$new = Wait-PlayerWindow '0.1.13'
if ($new.Path -ne "$root\current\szPlayer.exe") { throw 'Velopack migration incomplete' }
Start-Sleep -Seconds 5
$command = (Get-Item 'HKCU:\Software\Classes\szPlayer.Video\shell\open\command').GetValue('')
if ($command -ne ('"' + $new.Path + '" -- "%1"')) { throw "Stale association $command" }
Close-PlayerWindow $new
Start-Process "$root\szPlayer.exe"
Close-PlayerWindow (Wait-PlayerWindow '0.1.13')
Write-Host 'PASS: Squirrel install, local update, Velopack restart and file registration'
