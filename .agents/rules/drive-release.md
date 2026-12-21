# Publicación automática de releases de Advantun Hub en GitHub Privado

A partir de la migración a GitHub, **ya no se suben releases a Google Drive**. Cada vez que se realicen cambios o el usuario pida generar/compilar un nuevo release de **Advantun Hub**:

1. Incrementá el número de versión en `package.json` (por ejemplo `1.7.0` → `1.7.1`, o minor `1.8.0` si son varias funciones nuevas) antes de compilar.
2. Ejecutá `scripts/publish-github-release.ps1 -Notes "Resumen breve"` (o compilá con `npm run build` + `npx electron-builder --config.electronDist="node_modules/electron/dist"` y luego `scripts/publish-github-release.ps1 -SkipBuild -Notes "..."`).
3. El script:
   - Copia el token de solo lectura `.github-updater.local.json` (ignorado por Git) a `assets/updater-config.json` (ignorado por Git) para que el `.msi` pueda consultar actualizaciones en el repo privado `advantuntecnica/advantun-hub`.
   - Hace `git add`, `git commit` y `git push origin main` al repositorio privado.
   - Publica el GitHub Release `vX.X.X` adjuntando `release/Advantun Hub X.X.X.msi` y `latest.json` (con SHA-256), para que todas las PCs reciban la actualización automática dentro de la app.
4. **NUNCA** commitees `.github-updater.local.json` ni `assets/updater-config.json` en Git.
5. Al finalizar, pasale al usuario tanto la ruta local del `.msi` como el enlace directo del Release en GitHub.
