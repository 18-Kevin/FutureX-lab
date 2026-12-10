# Verifies the Windows installer without leaving the app installed.
# Run from desktop/ after `npm run dist`:
#   powershell -ExecutionPolicy Bypass -File scripts/verify-installer.ps1
#
# Checks: silent install, executable and licence resources, uninstaller,
# removal of program files, and preservation of user data.
# Copyright (c) 2026 FutureX Lab. All rights reserved.

param(
  [string]$Installer = ""
)

$ErrorActionPreference = 'Stop'
$desktop = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

if (-not $Installer) {
  $package = Get-Content (Join-Path $desktop 'package.json') -Raw | ConvertFrom-Json
  $Installer = Join-Path $desktop "release\FutureX-Lab-Setup-$($package.version)-x64.exe"
}
if (-not (Test-Path $Installer)) {
  throw "Installer not found: $Installer. Run 'npm run dist' first."
}

$installDir = Join-Path $env:LOCALAPPDATA "Temp\FutureXLabInstallCheck-$PID"
$userData = Join-Path $env:APPDATA 'FutureX Lab'
$marker = Join-Path $userData 'installer-check.txt'
$markerDirCreated = $false

function Assert-Path($path, $label) {
  if (-not (Test-Path $path)) { throw "Missing ${label}: $path" }
}

try {
  if (Test-Path $installDir) { Remove-Item $installDir -Recurse -Force }
  if (-not (Test-Path $userData)) {
    New-Item -ItemType Directory -Force $userData | Out-Null
    $markerDirCreated = $true
  }
  Set-Content -Path $marker -Value 'preserve on uninstall' -Encoding ascii

  $install = Start-Process -FilePath $Installer -ArgumentList '/S', "/D=$installDir" -Wait -PassThru
  if ($install.ExitCode -ne 0) { throw "Installer exited with $($install.ExitCode)" }
  Start-Sleep -Seconds 2

  Assert-Path (Join-Path $installDir 'FutureX Lab.exe') 'application executable'
  Assert-Path (Join-Path $installDir 'Uninstall FutureX Lab.exe') 'uninstaller'
  foreach ($document in 'LICENSE.txt', 'NOTICE.txt', 'THIRD_PARTY_NOTICES.md') {
    Assert-Path (Join-Path $installDir "resources\$document") "licence document $document"
  }
  Assert-Path (Join-Path $installDir 'resources\app.asar') 'packaged application archive'
  Write-Host 'Install OK: executable, uninstaller and licence resources present.'

  $uninstall = Start-Process -FilePath (Join-Path $installDir 'Uninstall FutureX Lab.exe') -ArgumentList '/S' -Wait -PassThru
  if ($uninstall.ExitCode -ne 0) { throw "Uninstaller exited with $($uninstall.ExitCode)" }
  Start-Sleep -Seconds 6

  if (Test-Path $installDir) { throw 'Uninstaller left the program directory behind.' }
  Assert-Path $marker 'preserved user-data marker'
  Write-Host 'Uninstall OK: program files removed and user data preserved.'
} finally {
  if (Test-Path $marker) { Remove-Item $marker -Force }
  if ($markerDirCreated -and (Test-Path $userData)) {
    $remaining = Get-ChildItem $userData -Force -ErrorAction SilentlyContinue
    if (-not $remaining) { Remove-Item $userData -Force }
  }
  if (Test-Path $installDir) { Remove-Item $installDir -Recurse -Force -ErrorAction SilentlyContinue }
}
