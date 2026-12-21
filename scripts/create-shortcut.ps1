param(
  [string]$DestinationDir = $PSScriptRoot
)

$projectDir = Split-Path -Parent $PSScriptRoot
$electronExe = Join-Path $projectDir "node_modules\electron\dist\electron.exe"
$iconPath = Join-Path $projectDir "assets\icon.ico"

if (-not (Test-Path $electronExe)) {
  Write-Error "No se encontró electron.exe en $electronExe"
  exit 1
}

$shortcutPath = Join-Path $DestinationDir "Advantun Hub.lnk"
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $electronExe
$shortcut.Arguments = "`"$projectDir`""
$shortcut.WorkingDirectory = $projectDir
$shortcut.Description = "Advantun Hub - Centro de trabajo unificado"
if (Test-Path $iconPath) {
  $shortcut.IconLocation = "$iconPath,0"
}
$shortcut.Save()
Write-Output "Acceso directo creado: $shortcutPath"
