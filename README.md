# Advantun Hub — Centro de Trabajo para Windows 11

Aplicación de escritorio para Windows 11 diseñada para centralizar tus plataformas web y herramientas locales (`.exe`) dentro de una sola interfaz moderna, intuitiva y rápida.

## Qué incluye

### Plataformas Web (con notificaciones y sesiones persistentes)
- **Wispro** — `https://cloud.wispro.co` (`Ctrl+1`)
- **NetMon** — `https://netmon.advantun.com/overview` (`Ctrl+2`, monitoreo activo de **Alerts** en segundo plano)
- **Ordy** — `https://ordy.advantun.com` (`Ctrl+3`)
- **Suricata** — `https://advantun.suricata.cloud` (`Ctrl+4`)

### Herramientas `.EXE` integradas dentro de la app
- **WinBox (Última / v4)**
- **WinBox Legacy (v3)**
- **PuTTY (SSH / Telnet)**

Las herramientas `.exe` se ejecutan **integradas dentro de Advantun Hub** mediante integración nativa Win32 (puedes usar varias a la vez, combinarlas en **Vista dividida** junto a Wispro/NetMon, o hacer clic en **Desacoplar** para sacar cualquier ventana afuera; también puedes mantener `Shift + clic` para abrirla directamente externa).

### Conexión rápida (IP / Host)
- Conecta al instante con **WinBox v4**, **WinBox Legacy**, **PuTTY (SSH/Telnet)** o **Web (HTTP/HTTPS)** desde la barra lateral, la paleta `Ctrl+K`, o haciendo **clic derecho sobre cualquier IP o MAC** dentro de tus plataformas web.

### Notificaciones con sonido clásico estilo Facebook
- Globo rojo de notificación en cada app de la barra lateral ante novedades, alertas de **NetMon (`/overview` Alerts)**, avisos de Wispro, Ordy o Suricata.
- Sonido sintetizado estilo **Facebook clásico** (con botón de silenciar en la barra superior y selector + botón **Probar** en **Ajustes → Sonidos y Atajos**).

### Cuenta de Google y Bóveda Cifrada de Contraseñas
- **Iniciar sesión en Google**: comparte tu sesión de Google dentro de Advantun Hub para entrar en 1 clic a sitios con Google SSO.
- **Importar contraseñas desde Google Chrome (CSV)**: importa tu archivo oficial de `passwords.google.com`, guárdalo cifrado localmente con **Windows DPAPI (`safeStorage`)** y usa el botón **🔑 Autocompletar** en la barra superior de cada plataforma web.

## Cómo abrir la aplicación
- Haz doble clic en **`Advantun Hub.lnk`** o **`Iniciar Advantun Hub.vbs`** desde el Explorador de archivos de Windows.
- O desde terminal: `npm start`.
