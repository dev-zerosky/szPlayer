# Run only inside a fresh, disposable Windows VM with an interactive desktop.
param(
  [Parameter(Mandatory)][switch]$DisposableGuest,
  [ValidateSet('Fresh','Staged','Public')][string]$Mode = 'Fresh',
  [string]$ExpectedHash
)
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
if ($Mode -ne 'Fresh') {
  $setup = Join-Path $env:RUNNER_TEMP 'previous-setup.exe'
  Invoke-WebRequest 'https://github.com/dev-zerosky/szPlayer/releases/download/v0.1.14/szPlayerSetup.exe' -OutFile $setup -MaximumRetryCount 3
  if ((Get-FileHash $setup).Hash -ne 'b1ed89052a442a24ace051953f405f6b8968f65eb913b2cf136c0c7b96e66775') { throw 'Unexpected 0.1.14 installer' }
}
Invoke-GuestProcess $setup '--silent'
$exe = Join-Path $root 'current\szPlayer.exe'
if (!(Test-Path $exe) -or !(Test-Path "$root\Update.exe")) { throw 'Incomplete installation' }
if (!(Get-Process szPlayer -ErrorAction SilentlyContinue)) { Start-Process $exe }
if ($Mode -ne 'Fresh') {
  $old = Wait-PlayerWindow '0.1.14'
  $archive = "szplayer-$version-full.nupkg"
  if ($Mode -eq 'Staged') {
    # Use the installed Velopack layout and the unpublished feed, then let the app apply it.
    $expectedHash = (Get-FileHash "$dist\velopack\$version\$archive").Hash
    node "$PSScriptRoot/stage-update.cjs"
    if ($LASTEXITCODE) { throw 'Staging failed' }
  }
  # In Public mode only the unmodified installed app checks GitHub and downloads.
  if ($ExpectedHash -notmatch '^[a-f0-9]{64}$') { throw 'Missing package hash' }
  $download = Join-Path $root "packages\$archive"
  $deadline = (Get-Date).AddMinutes(4)
  do {
    Start-Sleep -Seconds 2
    if ($old.HasExited) { throw '0.1.14 exited before download completed' }
    $hash = (Get-FileHash $download -ErrorAction SilentlyContinue).Hash
    if ($hash -eq $ExpectedHash) { break }
  } until ((Get-Date) -gt $deadline)
  if ($hash -ne $ExpectedHash) { throw 'No matching update downloaded' }
  Write-Host "Verified $Mode download of $archive"
  Close-PlayerWindow $old
  Start-Process $exe
}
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
