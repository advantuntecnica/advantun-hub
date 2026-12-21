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
  Write-Host "Compilando y empaquetando Advantun Hub $newVersion..." -ForegroundColor Cyan
  npm run dist
  if ($LASTEXITCODE -ne 0) { throw "npm run dist failed with exit code $LASTEXITCODE" }
}

$msiPath = Join-Path $root "release\Advantun Hub $newVersion.msi"
$exePath = Join-Path $root "release\Advantun Hub $newVersion.exe"
$artifactPath = if (Test-Path $msiPath) { $msiPath } elseif (Test-Path $exePath) { $exePath } else { $null }
if (-not $artifactPath) {
  throw "No se encontro el instalador esperado: $msiPath (ni $exePath)"
}

$exeInfo = Get-Item -LiteralPath $artifactPath
$sha256 = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLower()

$shortVer = if ($parts[2] -eq 0) { "$($parts[0]).$($parts[1])" } else { "$($parts[0]).$($parts[1]).$($parts[2])" }
$folderName = "$($cfg.folderPrefix)$shortVer"

function Invoke-GdriveRetry {
  param([string[]]$GdriveArgs, [int]$MaxAttempts = 5)
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    for ($i = 1; $i -le $MaxAttempts; $i++) {
      $out = (& gdrive @GdriveArgs 2>&1 | Out-String)
      if ($LASTEXITCODE -eq 0) { return $out }
      if ($out -match 'RATE_LIMIT_EXCEEDED|rateLimitExceeded' -and $i -lt $MaxAttempts) {
        Write-Host "Drive API ocupado (intento $i/$MaxAttempts), reintentando en 15s..." -ForegroundColor Yellow
        Start-Sleep -Seconds 15
        continue
      }
      throw "gdrive fallo: $out"
    }
  } finally {
    $ErrorActionPreference = $prevPref
  }
}

Write-Host "Creando carpeta en Google Drive: $folderName..." -ForegroundColor Cyan
$mkdirOut = Invoke-GdriveRetry -GdriveArgs @('mutate', 'mkdir', $folderName, '--parent', $cfg.parentFolderId)

if ($mkdirOut -match 'ID:\s*([A-Za-z0-9_-]+)') {
  $folderId = $Matches[1]
} else {
  throw "No se pudo leer el ID de la carpeta creada: $mkdirOut"
}

Write-Host "Subiendo $artifactPath a Drive (carpeta ID: $folderId)..." -ForegroundColor Cyan
$uploadOut = Invoke-GdriveRetry -GdriveArgs @('mutate', 'upload', $artifactPath, '--parent', $folderId)

if ($uploadOut -match 'ID:\s*([A-Za-z0-9_-]+)') {
  $exeFileId = $Matches[1]
} else {
  throw "No se pudo leer el ID del .exe subido: $uploadOut"
}

if ($cfg.manifestFileId) {
  $manifestObj = [ordered]@{
    version      = $newVersion
    shortVersion = $shortVer
    fileId       = $exeFileId
    fileName     = $exeInfo.Name
    downloadUrl  = "https://drive.usercontent.google.com/download?id=$exeFileId&export=download&confirm=t"
    sizeBytes    = [int64]$exeInfo.Length
    sha256       = $sha256
    notes        = if ($Notes) { $Notes } else { "Advantun Hub v$shortVer publicado en Google Drive." }
    publishedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  }
  $tempManifest = Join-Path $env:TEMP "advantun-latest-$newVersion.json"
  [System.IO.File]::WriteAllText($tempManifest, ($manifestObj | ConvertTo-Json -Depth 4), $utf8NoBom)
  Write-Host "Actualizando latest.json en Drive (ID: $($cfg.manifestFileId))..." -ForegroundColor Cyan
  $null = Invoke-GdriveRetry -GdriveArgs @('mutate', 'update', $cfg.manifestFileId, $tempManifest, '--mime-type', 'application/json')
  Remove-Item -LiteralPath $tempManifest -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "Release publicado en Google Drive y sincronizado con el auto-actualizador!" -ForegroundColor Green
Write-Host "  Version : v$shortVer ($newVersion)"
Write-Host "  Carpeta : $folderName"
Write-Host "  Link    : https://drive.google.com/drive/folders/$folderId"
Write-Host "  EXE ID  : $exeFileId"
Write-Host "  SHA-256 : $sha256"
