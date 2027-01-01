---
trigger: always_on
---

# Publicación automática de releases de Advantun Hub en Google Drive

**Google Drive es el único canal oficial de releases y auto-actualizaciones de Advantun Hub.** GitHub Releases quedó obsoleto a partir de `v1.8.4`.

**SIEMPRE** que se terminen cambios, mejoras o correcciones en el código de **Advantun Hub** — **sin consultarlo ni esperar confirmación previa del usuario** — publicá un nuevo release en Google Drive:

1. Incrementá el número de versión en `package.json` (por ejemplo `1.9.0` → `1.9.1` para patch/fix, o `1.10.0` para funciones nuevas) antes de compilar.
2. Publicá los instaladores en Google Drive dentro de la carpeta padre configurada en `.drive-release.json` (`Advantun Hub Releases`, ID `1o8lLD3YBTq7InP2zp3Lo2aTl2f29YeoK`), creando o reutilizando la subcarpeta `Advantun Hub release vX.X.X` (o `vX.X` si patch es `0`):
   - **Windows (`.msi`)**: ejecutá `scripts/publish-drive-release.ps1 -Notes "Resumen breve"` (o `-SkipBuild` si ya compilaste).
   - **Linux (`.deb` + `.AppImage`)**: ejecutá `scripts/publish-drive-release.sh --notes "Resumen breve"` (o `--skip-build` si ya compilaste).
   - **Entorno remoto (sin escritorio Windows/Linux local)**: commiteá y pusheá a `main` (sin tags), ejecutá `gh workflow run release.yml --ref main` (solo artefactos, sin GitHub Releases), descargá los 3 instaladores (`.msi`, `.deb`, `.AppImage`), subilos a Drive, verificá permisos `anyoneWithLink: reader` y actualizá `latest.json` en el lugar.
3. Ambos scripts actualizan **en el lugar** (sin borrar ni recrear) el archivo permanente `latest.json` (`manifestFileId`: `1LPLxlCLo_4Ek_Ub4pxxz9VmE074ulj5C`) usando `gdrive mutate update ... --mime-type application/json`, manteniendo:
   - Los campos de nivel superior de Windows (`version`, `shortVersion`, `fileId`, `fileName`, `downloadUrl`, `sizeBytes`, `sha256`, `notes`, `publishedAt`) para retrocompatibilidad con versiones `<= v1.6.5`.
   - El mapa multiplataforma `platforms.{win32,linuxDeb,linuxAppImage}` con `fileId`, `fileName`, `downloadUrl`, `sizeBytes` y `sha256` en Google Drive.
4. No vuelvas a publicar releases en GitHub ni commitees tokens locales.
5. Al finalizar, pasale al usuario tanto la ruta local de los instaladores como el enlace directo de la carpeta de Google Drive de ese release.
