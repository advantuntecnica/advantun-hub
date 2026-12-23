param(
  [switch]$BumpMinor,
  [switch]$BumpPatch,
  [switch]$SkipBuild,
  [string]$Notes = ''
)

$ErrorActionPreference = 'Stop'
$env:PATH = "C:\Program Files\Git\cmd;C:\Program Files\GitHub CLI;" + $env:PATH
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$pkgPath = Join-Path $root 'package.json'
$localUpdaterCfg = Join-Path $root '.github-updater.local.json'
$bundledUpdaterCfg = Join-Path $root 'assets\updater-config.json'

if (-not (Test-Path $pkgPath)) { throw "package.json not found at $pkgPath" }
if (-not (Test-Path $localUpdaterCfg)) {
  throw "Falta $localUpdaterCfg con { `"repo`": `"advantuntecnica/advantun-hub`", `"token`": `"github_pat_...`" }."
}

$pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
$parts = ($pkg.version -split '\.') | ForEach-Object { [int]$_ }
while ($parts.Count -lt 3) { $parts += 0 }

if ($BumpMinor) {
  $parts[1] = $parts[1] + 1
  $parts[2] = 0
} elseif ($BumpPatch) {
  $parts[2] = $parts[2] + 1
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$newVersion = "$($parts[0]).$($parts[1]).$($parts[2])"
if ($newVersion -ne $pkg.version) {
  $rawPkg = Get-Content $pkgPath -Raw
  $updatedPkg = $rawPkg -replace '("version"\s*:\s*")([^"]+)(")', "`${1}$newVersion`${3}"
  [System.IO.File]::WriteAllText($pkgPath, $updatedPkg, $utf8NoBom)
  Write-Host "Version actualizada en package.json: $($pkg.version) -> $newVersion" -ForegroundColor Cyan
}

# Copy local read-only GitHub updater config into assets/ (git-ignored!) so electron-builder bundles it into the MSI
Copy-Item -LiteralPath $localUpdaterCfg -Destination $bundledUpdaterCfg -Force

if (-not $SkipBuild) {
  Write-Host "Preparando herramientas embebidas (The Dude 7.14.3, WinBox 3/4, PuTTY)..." -ForegroundColor Cyan
  node scripts/prepare-bundled-tools.mjs --platform win32
  if ($LASTEXITCODE -ne 0) { throw "prepare-bundled-tools.mjs failed with exit code $LASTEXITCODE" }
  Write-Host "Compilando y empaquetando Advantun Hub v$newVersion..." -ForegroundColor Cyan
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
  npx electron-builder --win --config.electronDist="node_modules/electron/dist"
  if ($LASTEXITCODE -ne 0) { throw "electron-builder failed with exit code $LASTEXITCODE" }
}

$msiPath = Join-Path $root "release\Advantun Hub $newVersion.msi"
if (-not (Test-Path $msiPath)) {
  throw "No se encontro el instalador esperado: $msiPath"
}

$msiInfo = Get-Item -LiteralPath $msiPath
$sha256 = (Get-FileHash -LiteralPath $msiPath -Algorithm SHA256).Hash.ToLower()
$shortVer = if ($parts[2] -eq 0) { "$($parts[0]).$($parts[1])" } else { "$($parts[0]).$($parts[1]).$($parts[2])" }
$tag = "v$newVersion"
$releaseNotes = if ($Notes) { $Notes } else { "Advantun Hub v$shortVer." }

$manifestDir = Join-Path $env:TEMP "advantun-manifest-$newVersion"
New-Item -ItemType Directory -Path $manifestDir -Force | Out-Null
$manifestPath = Join-Path $manifestDir "latest.json"
$existingManifestPath = Join-Path $manifestDir "existing-latest.json"

$prevPref = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$null = (& gh release view $tag 2>&1)
$releaseExists = ($LASTEXITCODE -eq 0)
if ($releaseExists) {
  $null = (& gh release download $tag -p "latest.json" -O $existingManifestPath 2>&1)
}
$ErrorActionPreference = $prevPref

$platforms = [ordered]@{
  win32 = [ordered]@{
    fileName  = $msiInfo.Name
    sizeBytes = [int64]$msiInfo.Length
    sha256    = $sha256
  }
}
if (Test-Path $existingManifestPath) {
  try {
    $prevManifest = Get-Content $existingManifestPath -Raw | ConvertFrom-Json
    if ($prevManifest.platforms) {
      foreach ($prop in $prevManifest.platforms.PSObject.Properties) {
        if ($prop.Name -ne 'win32') {
          $platforms[$prop.Name] = $prop.Value
        }
      }
    }
  } catch {
    # ignore invalid prior manifest
  }
}

# Create latest.json sidecar with SHA-256 for integrity verification (keeps backwards compatibility + platforms map)
$manifestObj = [ordered]@{
  version      = $newVersion
  shortVersion = $shortVer
  fileName     = $msiInfo.Name
  sizeBytes    = [int64]$msiInfo.Length
  sha256       = $sha256
  notes        = $releaseNotes
  publishedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  platforms    = $platforms
}
[System.IO.File]::WriteAllText($manifestPath, ($manifestObj | ConvertTo-Json -Depth 5), $utf8NoBom)

# Commit & push source changes (secrets are git-ignored)
$gitStatus = git status --porcelain
if ($gitStatus) {
  git add -A
  git commit -m "release: v$newVersion"
  git push origin main
}

# Create or replace GitHub Release on the private repository
Write-Host "Publicando release $tag en GitHub privado..." -ForegroundColor Cyan
if ($releaseExists) {
  gh release upload $tag $msiPath $manifestPath --clobber
  gh release edit $tag --title "Advantun Hub $tag" --notes $releaseNotes
} else {
  gh release create $tag $msiPath $manifestPath --title "Advantun Hub $tag" --notes $releaseNotes --latest
}
if ($LASTEXITCODE -ne 0) { throw "gh release failed with exit code $LASTEXITCODE" }

Remove-Item -LiteralPath $manifestDir -Recurse -Force -ErrorAction SilentlyContinue

$releaseUrl = (gh release view $tag --json url --jq .url).Trim()
Write-Host ""
Write-Host "Release privado publicado en GitHub y disponible para auto-actualizacion!" -ForegroundColor Green
Write-Host "  Version : $tag"
Write-Host "  MSI     : $msiPath"
Write-Host "  Release : $releaseUrl"
Write-Host "  SHA-256 : $sha256"
