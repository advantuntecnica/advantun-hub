# Advantun Hub — Centro de Trabajo para Windows y Linux

Aplicación de escritorio para **Windows 10/11** y **Linux (x64)** diseñada para centralizar tus plataformas web y herramientas locales de red dentro de una sola interfaz moderna, intuitiva y rápida.

## Qué incluye

### Plataformas Web (con notificaciones y sesiones persistentes)
- **Wispro** — `https://cloud.wispro.co` (`Ctrl+1`)
- **NetMon** — `https://netmon.advantun.com/overview` (`Ctrl+2`, monitoreo activo de **Alerts** en segundo plano)
- **Ordy** — `https://ordy.advantun.com` (`Ctrl+3`)
- **Suricata** — `https://advantun.suricata.cloud` (`Ctrl+4`)

### Herramientas locales incluidas en el instalador (Windows y Linux)
Ambos instaladores empaquetan y configuran automáticamente las 5 herramientas esenciales:
- **WinBox 4 (v4.5)** — nativo en Windows (`WinBox.exe`) y nativo en Linux (`WinBox`)
- **WinBox Legacy v3 (v3.41)** — `winbox64.exe` (nativo en Windows; vía Wine en Linux)
- **PuTTY (SSH / Telnet)** — `putty.exe` v0.85 en Windows; paquete nativo `putty` en Linux `.deb` (+ fallback `putty.exe` vía Wine en AppImage)
- **The Dude (v7.14.3)** — `dude.exe` + librerías requeridas (nativo en Windows; vía Wine en Linux)
- **AnyDesk** — `AnyDesk.exe` nativo en Windows y binario nativo `anydesk` (v8.1.0) en Linux para soporte remoto

En Windows, las herramientas se ejecutan **integradas dentro de Advantun Hub** mediante integración nativa Win32 (puedes usar varias a la vez, combinarlas en **Vista dividida** junto a Wispro/NetMon, o hacer clic en **Desacoplar**). En Linux se lanzan directamente como ventanas nativas / Wine.

### Conexión rápida (IP / Host / AnyDesk ID)
- Conecta al instante con **WinBox v4**, **WinBox Legacy**, **PuTTY (SSH/Telnet)**, **AnyDesk (ID/Alias)** o **Web (HTTP/HTTPS)** desde la barra lateral, la paleta `Ctrl+K`, o haciendo **clic derecho sobre cualquier IP o MAC** dentro de tus plataformas web.

### Notificaciones y Bóveda Cifrada
- Globo de notificación en cada app de la barra lateral ante novedades y alertas.
- Bóveda cifrada localmente (`safeStorage`) con autocompletado en plataformas web.

## Instalación y compilación de instaladores

### Instalar en Linux
- **Debian / Ubuntu / Linux Mint (`.deb`)**:
  ```bash
  sudo apt install ./advantun-hub_<version>_amd64.deb
  ```
  Instala automáticamente Advantun Hub, las librerías gráficas de WinBox 4, **PuTTY** nativo y recomienda **Wine** (para WinBox 3 y The Dude 7.14.3).
- **Cualquier distribución Linux (`.AppImage`)**:
  ```bash
  chmod +x "Advantun Hub-<version>.AppImage"
  ./"Advantun Hub-<version>.AppImage"
  ```
  *(Para ejecutar WinBox 3 y The Dude 7.14.3 en Linux asegúrate de tener `wine` instalado).*

### Compilar instaladores desde código fuente
- **Windows (`.msi`)**: `npm run dist:win`
- **Linux (`.deb` y `.AppImage`)**: `npm run dist:linux`
- **Preparar solo las herramientas embebidas**: `npm run prepare:tools:all`

Los scripts descargan y verifican The Dude 7.14.3, WinBox 4, WinBox 3, PuTTY y AnyDesk antes de empaquetar.
