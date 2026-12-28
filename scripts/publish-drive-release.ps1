param(
  [switch]$BumpMinor,
  [switch]$BumpPatch,
  [switch]$SkipBuild,
  [string]$Notes = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$pkgPath = Join-Path $root 'package.json'
$cfgPath = Join-Path $root '.drive-release.json'

if (-not (Test-Path $pkgPath)) { throw "package.json not found at $pkgPath" }
if (-not (Test-Path $cfgPath)) { throw ".drive-release.json not found at $cfgPath" }

$pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
$cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json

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

if (-not $SkipBuild) {
  Write-Host "Preparando herramientas embebidas para Windows (The Dude 7.14.3, WinBox 3/4, PuTTY)..." -ForegroundColor Cyan
  node scripts/prepare-bundled-tools.mjs --platform win32
  if ($LASTEXITCODE -ne 0) { throw "prepare-bundled-tools.mjs failed with exit code $LASTEXITCODE" }
  Write-Host "Compilando y empaquetando Advantun Hub v$newVersion para Windows..." -ForegroundColor Cyan
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
  npx electron-builder --win --publish never --config.electronDist="node_modules/electron/dist"
  if ($LASTEXITCODE -ne 0) { throw "electron-builder failed with exit code $LASTEXITCODE" }
}

$msiPath = Join-Path $root "release\Advantun Hub $newVersion.msi"
$exePath = Join-Path $root "release\Advantun Hub $newVersion.exe"
$artifactPath = if (Test-Path $msiPath) { $msiPath } elseif (Test-Path $exePath) { $exePath } else { $null }
if (-not $artifactPath) {
  throw "No se encontro el instalador esperado: $msiPath (ni $exePath)"
}

$artifactInfo = Get-Item -LiteralPath $artifactPath
$sha256 = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLower()

$shortVer = if ($parts[2] -eq 0) { "$($parts[0]).$($parts[1])" } else { "$($parts[0]).$($parts[1]).$($parts[2])" }
$folderName = "$($cfg.folderPrefix)$shortVer"

function Invoke-GdriveRetry {
  param([string[]]$GdriveArgs, [int]$MaxAttempts = 8)
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    for ($i = 1; $i -le $MaxAttempts; $i++) {
      $out = (& gdrive @GdriveArgs 2>&1 | Out-String)
      if ($LASTEXITCODE -eq 0) { return $out }
      if ($out -match 'RATE_LIMIT_EXCEEDED|rateLimitExceeded' -and $i -lt $MaxAttempts) {
        Write-Host "Drive API ocupado (intento $i/$MaxAttempts), reintentando en 10s..." -ForegroundColor Yellow
        Start-Sleep -Seconds 10
        continue
      }
      throw "gdrive fallo: $out"
    }
  } finally {
    $ErrorActionPreference = $prevPref
  }
}

function Get-DriveItemsFromJson {
  param([string]$JsonText)
  $parsed = $JsonText | ConvertFrom-Json
  if ($parsed -is [System.Array]) { return $parsed }
  if ($parsed.files) { return @($parsed.files) }
  if ($parsed.items) { return @($parsed.items) }
  return @()
}

Write-Host "Buscando o creando carpeta en Google Drive: $folderName..." -ForegroundColor Cyan
$parentListJson = Invoke-GdriveRetry -GdriveArgs @('readonly', 'ls', $cfg.parentFolderId, '--json')
$parentItems = Get-DriveItemsFromJson -JsonText $parentListJson
$existingFolder = $parentItems | Where-Object { $_.name -eq $folderName } | Select-Object -First 1

if ($existingFolder -and $existingFolder.id) {
  $folderId = $existingFolder.id
  Write-Host "Reutilizando carpeta existente ID: $folderId" -ForegroundColor Cyan
} else {
  $mkdirOut = Invoke-GdriveRetry -GdriveArgs @('mutate', 'mkdir', $folderName, '--parent', $cfg.parentFolderId)
  if ($mkdirOut -match 'ID:\s*([A-Za-z0-9_-]+)') {
    $folderId = $Matches[1]
  } else {
    throw "No se pudo leer el ID de la carpeta creada: $mkdirOut"
  }
}

$folderListJson = Invoke-GdriveRetry -GdriveArgs @('readonly', 'ls', $folderId, '--json')
$folderItems = Get-DriveItemsFromJson -JsonText $folderListJson
$existingFile = $folderItems | Where-Object { $_.name -eq $artifactInfo.Name } | Select-Object -First 1

if ($existingFile -and $existingFile.id) {
  $fileId = $existingFile.id
  Write-Host "Actualizando $($artifactInfo.Name) en Drive (file ID: $fileId)..." -ForegroundColor Cyan
  $null = Invoke-GdriveRetry -GdriveArgs @('mutate', 'update', $fileId, $artifactPath)
} else {
  Write-Host "Subiendo $artifactPath a Drive (carpeta ID: $folderId)..." -ForegroundColor Cyan
  $uploadOut = Invoke-GdriveRetry -GdriveArgs @('mutate', 'upload', $artifactPath, '--parent', $folderId)
  if ($uploadOut -match 'ID:\s*([A-Za-z0-9_-]+)') {
    $fileId = $Matches[1]
  } else {
    throw "No se pudo leer el ID del instalador subido: $uploadOut"
  }
}

if ($cfg.manifestFileId) {
  $tempDir = Join-Path $env:TEMP "advantun-drive-manifest-$newVersion"
  New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
  $existingManifestPath = Join-Path $tempDir 'existing-latest.json'
  $tempManifestPath = Join-Path $tempDir "advantun-latest-$newVersion.json"

  $downloadUrl = "https://drive.usercontent.google.com/download?id=$fileId&export=download&confirm=t"
  $win32Entry = [ordered]@{
    fileId      = $fileId
    fileName    = $artifactInfo.Name
    downloadUrl = $downloadUrl
    sizeBytes   = [int64]$artifactInfo.Length
    sha256      = $sha256
  }

  $platforms = [ordered]@{
    win32 = $win32Entry
  }
  $existingNotes = ''

  try {
    $null = Invoke-GdriveRetry -GdriveArgs @('readonly', 'download', $cfg.manifestFileId, '--out', $existingManifestPath)
    if (Test-Path $existingManifestPath) {
      $prevManifest = Get-Content $existingManifestPath -Raw | ConvertFrom-Json
      if ($prevManifest -and $prevManifest.version -eq $newVersion) {
        if ($prevManifest.notes) { $existingNotes = [string]$prevManifest.notes }
        if ($prevManifest.platforms) {
          if ($prevManifest.platforms.linuxDeb) {
            $platforms['linuxDeb'] = $prevManifest.platforms.linuxDeb
          }
          if ($prevManifest.platforms.linuxAppImage) {
            $platforms['linuxAppImage'] = $prevManifest.platforms.linuxAppImage
          }
        }
      }
    }
  } catch {
    Write-Host "Advertencia: no se pudo leer latest.json previo para preservar plataformas Linux: $_" -ForegroundColor Yellow
  }

  $finalNotes = if ($Notes) {
    $Notes
  } elseif ($existingNotes) {
    $existingNotes
  } else {
    "Advantun Hub v$shortVer publicado en Google Drive."
  }

  # Top-level Windows fields preserve backward compatibility with <= v1.6.5 and v1.7.0-v1.8.1 without token
  $manifestObj = [ordered]@{
    version      = $newVersion
    shortVersion = $shortVer
    fileId       = $fileId
    fileName     = $artifactInfo.Name
    downloadUrl  = $downloadUrl
    sizeBytes    = [int64]$artifactInfo.Length
    sha256       = $sha256
    notes        = $finalNotes
    publishedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms    = $platforms
  }

  [System.IO.File]::WriteAllText($tempManifestPath, ($manifestObj | ConvertTo-Json -Depth 6), $utf8NoBom)
  Write-Host "Actualizando latest.json en Drive (ID: $($cfg.manifestFileId))..." -ForegroundColor Cyan
  $null = Invoke-GdriveRetry -GdriveArgs @('mutate', 'update', $cfg.manifestFileId, $tempManifestPath, '--mime-type', 'application/json')
  Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "Release publicado en Google Drive y sincronizado con el auto-actualizador!" -ForegroundColor Green
Write-Host "  Version : v$shortVer ($newVersion)"
Write-Host "  Carpeta : $folderName"
Write-Host "  Link    : https://drive.google.com/drive/folders/$folderId"
Write-Host "  File ID : $fileId"
Write-Host "  SHA-256 : $sha256"
