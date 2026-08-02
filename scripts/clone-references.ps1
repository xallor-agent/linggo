# Shallow-clone reference repos for read-only study.
# Usage: pwsh ./scripts/clone-references.ps1 [-Name ai-auto-publisher]
# Product builds must never import from references/.

param(
  [string]$Name = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$RefRoot = Join-Path $Root "references"
New-Item -ItemType Directory -Force -Path $RefRoot | Out-Null

$Repos = @(
  @{ Name = "ai-auto-publisher"; Url = "https://github.com/yupeng0512/ai-auto-publisher.git"; Branch = "main" },
  @{ Name = "elog"; Url = "https://github.com/LetTTGACO/elog.git"; Branch = "master" },
  @{ Name = "wechatsync"; Url = "https://github.com/wechatsync/Wechatsync.git"; Branch = "v2" },
  @{ Name = "multi-publisher"; Url = "https://github.com/xwh5/multi-publisher.git"; Branch = "main" },
  @{ Name = "openclaw"; Url = "https://github.com/openclaw/openclaw.git"; Branch = "main" },
  @{ Name = "pipepost"; Url = "https://github.com/DenSul/pipepost.git"; Branch = "main" }
)

function Clone-One($repo) {
  $dest = Join-Path $RefRoot $repo.Name
  if (Test-Path (Join-Path $dest ".git")) {
    Write-Host "Updating $($repo.Name)..."
    Push-Location $dest
    git fetch --depth 1 origin $repo.Branch
    git checkout -q FETCH_HEAD
    $sha = (git rev-parse HEAD)
    Pop-Location
  } else {
    Write-Host "Cloning $($repo.Name) (shallow)..."
    if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
    git clone --depth 1 --branch $repo.Branch $repo.Url $dest
    Push-Location $dest
    $sha = (git rev-parse HEAD)
    Pop-Location
  }
  Write-Host "  $($repo.Name) @ $sha"
  return $sha
}

$selected = if ($Name) { $Repos | Where-Object { $_.Name -eq $Name } } else { $Repos }
if (-not $selected) { throw "Unknown reference name: $Name" }

$pins = @{}
foreach ($repo in $selected) {
  $pins[$repo.Name] = Clone-One $repo
}

$pinFile = Join-Path $RefRoot "PINS.json"
$pins | ConvertTo-Json | Set-Content -Encoding UTF8 $pinFile
Write-Host "Wrote $pinFile"
Write-Host "Update docs/REFERENCES.md pin column with these SHAs."
Write-Host "Tip: on Windows PowerShell 5 use: powershell -ExecutionPolicy Bypass -File ./scripts/clone-references.ps1"
