# Run on a trusted Windows release machine before uploading an installer.
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [Parameter(Mandatory = $true)][string]$SignerThumbprint
)

$ErrorActionPreference = 'Stop'
$resolved = Resolve-Path -LiteralPath $Installer
$expected = ($SignerThumbprint -replace '\s', '').ToUpperInvariant()
if ($expected -notmatch '^[0-9A-F]{40}$') {
  throw 'Supply the approved Authenticode certificate thumbprint.'
}
$signature = Get-AuthenticodeSignature -LiteralPath $resolved.Path
if ($signature.Status -ne [System.Management.Automation.SignatureStatus]::Valid) {
  throw "Windows signature verification failed: $($signature.Status)"
}
if ($signature.SignerCertificate.Thumbprint -ne $expected) {
  throw 'The installer signer does not match the approved certificate.'
}
if (-not $signature.TimeStamperCertificate) {
  throw 'The installer signature has no trusted timestamp certificate.'
}
Get-FileHash -LiteralPath $resolved.Path -Algorithm SHA256
