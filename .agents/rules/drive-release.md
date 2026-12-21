---
trigger: always_on
---

# Publicación automática de releases de Advantun Hub en Google Drive

Cada vez que el usuario pida generar/compilar un nuevo `.exe` o release de **Advantun Hub** en este proyecto:

1. Incrementá el número de versión en `package.json` (por ejemplo `1.0.0` → `1.1.0` → `1.2.0`, o patch `1.1.1` si es un hotfix menor) antes de compilar.
2. Compilá y empaquetá con `npm run dist` (o ejecutá directamente `scripts/publish-drive-release.ps1 -BumpMinor -Notes "Resumen breve"`).
3. Subí el instalador `.msi` recién generado (`release/Advantun Hub <version>.msi`, o `.exe` si corresponde) a Google Drive usando `gdrive` dentro de la carpeta padre configurada en `.drive-release.json` (`Advantun Hub Releases`, ID `1o8lLD3YBTq7InP2zp3Lo2aTl2f29YeoK`), creando siempre una nueva subcarpeta llamada `Advantun Hub release vX.X` (p. ej. `Advantun Hub release v1.3`, `Advantun Hub release v1.4`).
4. Actualizá en el lugar el archivo `latest.json` (`manifestFileId`: `1LPLxlCLo_4Ek_Ub4pxxz9VmE074ulj5C`) con `gdrive mutate update` indicando la nueva `version`, `shortVersion`, `fileId`, `fileName`, `downloadUrl`, `sizeBytes`, `sha256` y `notes`, para que las instalaciones activas reciban la notificación de auto-actualización dentro de la app.
5. Al finalizar, pasale al usuario tanto la ruta local del `.exe` como el enlace directo de Google Drive de la carpeta de ese release.
