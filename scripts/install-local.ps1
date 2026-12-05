param(
  [string]$Source = (Join-Path $PSScriptRoot 'portable-release'),
  [string]$ReleaseZip,
  [string]$ZipSha256,
  [string]$InstallRoot = (Join-Path $env:LOCALAPPDATA 'Linggo'),
  [switch]$NoPath
)
$ErrorActionPreference = 'Stop'
function LongPath([string]$value) {
  $absolute = [IO.Path]::GetFullPath($value)
  if ($absolute.StartsWith('\\?\')) { return $absolute }
  if ($absolute.StartsWith('\\')) { return '\\?\UNC\' + $absolute.Substring(2) }
  return '\\?\' + $absolute
}
function FileDigest([string]$value) {
  $stream = [IO.File]::OpenRead((LongPath $value))
  $hasher = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($hasher.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
  finally { $stream.Dispose(); $hasher.Dispose() }
}
if ($ReleaseZip) {
  if ($ZipSha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'A pinned ZIP SHA-256 is required' }
  if ((Get-FileHash -LiteralPath $ReleaseZip -Algorithm SHA256).Hash -ne $ZipSha256) { throw 'Release ZIP digest mismatch' }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $Source = Join-Path ([IO.Path]::GetTempPath()) ('linggo-extract-' + [Guid]::NewGuid().ToString('N'))
  [IO.Compression.ZipFile]::ExtractToDirectory([IO.Path]::GetFullPath($ReleaseZip), $Source)
}
$Source = (Resolve-Path -LiteralPath $Source).Path
$manifestPath = Join-Path $Source 'release.json'
$bytes = [IO.File]::ReadAllBytes($manifestPath)
$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider
$rsa.FromXmlString('__PUBLIC_KEY_XML__')
$signature = [Convert]::FromBase64String([IO.File]::ReadAllText((Join-Path $Source 'release.sig')))
if (-not $rsa.VerifyData($bytes, 'SHA256', $signature)) { throw 'Release publisher signature validation failed' }
$manifest = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
$allowed = @{}; foreach ($entry in $manifest.files) { $allowed[$entry.path.Replace('/', '\')] = $true }
foreach ($entry in Get-ChildItem -LiteralPath $Source -Recurse -Force) {
  if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Release contains a link' }
  if (-not $entry.PSIsContainer) {
    $relative = $entry.FullName.Substring($Source.Length + 1)
    if ($relative -notin @('release.json','release.sig') -and -not $allowed.ContainsKey($relative)) { throw "Unlisted release file: $relative" }
  }
}
if ($manifest.platform -ne 'win32' -or $manifest.arch -ne 'x64') { throw 'This installer requires a Windows x64 release' }
foreach ($item in $manifest.files) {
  $file = [IO.Path]::GetFullPath((Join-Path $Source $item.path))
  if (-not $file.StartsWith($Source.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid release path' }
  if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item.sha256) { throw "Integrity validation failed: $($item.path)" }
}
$versionDir = Join-Path $InstallRoot ('versions\' + $manifest.version + '-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $versionDir -Force | Out-Null
$app = Join-Path $versionDir 'app'
[IO.Directory]::CreateDirectory($app) | Out-Null
foreach ($entry in $manifest.files) {
  $target = Join-Path $app $entry.path
  [IO.Directory]::CreateDirectory((LongPath ([IO.Path]::GetDirectoryName($target)))) | Out-Null
  [IO.File]::Copy((LongPath (Join-Path $Source $entry.path)), (LongPath $target), $false)
  if ((FileDigest $target) -ne $entry.sha256) { throw 'Staged file validation failed; previous installation remains active' }
}
$node = Join-Path $app 'runtime\node.exe'
$entry = Join-Path $app 'dist\index.js'
& $node $entry --help | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Installed CLI self-test failed; previous installation remains active' }
$setup = & $node $entry setup --json
if ($LASTEXITCODE -ne 0) { throw "Setup incomplete; previous launcher remains active. $setup" }
$bin = Join-Path $InstallRoot 'bin'
New-Item -ItemType Directory -Path $bin -Force | Out-Null
$launcher = '@echo off' + "`r`n" + 'chcp 65001 >nul' + "`r`n" + '"' + $node + '" "' + $entry + '" %*' + "`r`n"
[IO.File]::WriteAllText((Join-Path $bin 'linggo.cmd.new'), $launcher, (New-Object Text.UTF8Encoding($false)))
$newLauncher = Join-Path $bin 'linggo.cmd.new'
$activeLauncher = Join-Path $bin 'linggo.cmd'
if ([IO.File]::Exists($activeLauncher)) { [IO.File]::Replace($newLauncher, $activeLauncher, $null) } else { [IO.File]::Move($newLauncher, $activeLauncher) }
if (-not $NoPath) {
  $userPath = [Environment]::GetEnvironmentVariable('Path','User')
  if (($userPath -split ';') -notcontains $bin) { [Environment]::SetEnvironmentVariable('Path', (([string]$userPath).TrimEnd(';') + ';' + $bin), 'User') }
}
Write-Output $setup
Write-Output "Installed CLI: $bin\linggo.cmd"
Write-Output 'Linggo is running. The extension connects automatically. Open a new terminal to refresh PATH.'
