import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { tr } from '../shared/i18n';
import type { AppLanguage, LaunchToolRequest, LaunchToolResult, LocalToolItem } from '../shared/types';
import { resolveWindowsAppsExeToShellUri } from './nativeIntegrations';

export function isSingleInstanceTool(tool: Pick<LocalToolItem, 'id' | 'kind' | 'name' | 'path'>): boolean {
  if (tool.kind === 'thedude' || tool.id === 'thedude') return true;
  const base = path.basename(tool.path || '').toLowerCase();
  return base === 'dude.exe';
}

export function isProcessPidAlive(pid: number | null | undefined): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function buildLinuxX11Env(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GDK_BACKEND: 'x11',
    QT_QPA_PLATFORM: 'xcb',
  };
}

export function findWineBinary(): string {
  const candidates = [
    process.env['ADVANTUN_WINE_BIN'] || '',
    '/usr/bin/wine',
    '/usr/local/bin/wine',
    '/opt/wine-stable/bin/wine',
    '/usr/bin/wine64',
    '/usr/local/bin/wine64',
  ];
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  for (const cmd of ['wine', 'wine64']) {
    try {
      const resolved = execFileSync('which', [cmd], { encoding: 'utf-8', timeout: 2000 }).trim();
      if (resolved && fs.existsSync(resolved)) return resolved;
    } catch {
      // ignore
    }
  }
  return '';
}

/**
 * Busca si ya existe un proceso con el mismo ejecutable (p. ej. dude.exe) corriendo en Windows o Linux.
 */
export function findRunningExePid(exePathOrName: string): number | null {
  const base = path.basename(exePathOrName || '').trim();
  if (!base) return null;
  if (process.platform !== 'win32') {
    try {
      const out = execFileSync('pgrep', ['-f', base], {
        encoding: 'utf-8',
        timeout: 2500,
      });
      for (const line of out.split(/\r?\n/)) {
        const pid = Number(line.trim());
        if (pid > 0 && pid !== process.pid) return pid;
      }
    } catch {
      // pgrep exits 1 when no process matches
    }
    return null;
  }
  try {
    const out = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${base}`, '/FO', 'CSV', '/NH'], {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 2500,
    });
    for (const line of out.split(/\r?\n/)) {
      const m = /^"[^"]+","(\d+)"/.exec(line.trim());
      if (m) {
        const pid = Number(m[1]);
        if (pid > 0) return pid;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Trae al frente la ventana principal de un proceso externo (Win32 en Windows, wmctrl/xdotool en Linux).
 */
export function focusExternalProcessByPid(pid: number): boolean {
  if (!pid || pid <= 0) return false;
  if (process.platform !== 'win32') {
    try {
      const out = execFileSync('wmctrl', ['-lp'], { encoding: 'utf-8', timeout: 2000 });
      for (const line of out.split(/\r?\n/)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 3 && Number(parts[2]) === pid) {
          const child = spawn('wmctrl', ['-i', '-a', parts[0]], {
            detached: true,
            stdio: 'ignore',
          });
          child.unref();
          return true;
        }
      }
    } catch {
      // wmctrl optional
    }
    try {
      const wid = execFileSync('xdotool', ['search', '--pid', String(pid)], {
        encoding: 'utf-8',
        timeout: 2000,
      })
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean);
      if (wid) {
        const child = spawn('xdotool', ['windowactivate', wid], {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        return true;
      }
    } catch {
      // xdotool optional
    }
    return false;
  }
  try {
    const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocusHelper {
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
}
"@
$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue
if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) {
  if ([WinFocusHelper]::IsIconic($p.MainWindowHandle)) {
    [void][WinFocusHelper]::ShowWindowAsync($p.MainWindowHandle, 9)
  } else {
    [void][WinFocusHelper]::ShowWindowAsync($p.MainWindowHandle, 5)
  }
  [void][WinFocusHelper]::SetForegroundWindow($p.MainWindowHandle)
  exit 0
}
exit 1
`;
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript], {
      windowsHide: true,
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function splitArgs(input: string): string[] {
  const result: string[] = [];
  const regex = /[^\s"']+|"([^"]*)"|'([^']*)'/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    result.push(match[1] ?? match[2] ?? match[0]);
  }
  return result;
}

function sanitizeTarget(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/[\r\n\t\0]/g, '');
}

function parseHostAndPort(target: string): { host: string; port?: string } {
  const ipv6WithPort = /^\[([^\]]+)\]:(\d{1,5})$/.exec(target);
  if (ipv6WithPort) {
    return { host: ipv6WithPort[1], port: ipv6WithPort[2] };
  }
  const ipv6Bare = /^\[([^\]]+)\]$/.exec(target);
  if (ipv6Bare) {
    return { host: ipv6Bare[1] };
  }
  const hostPort = /^([^:]+):(\d{1,5})$/.exec(target);
  if (hostPort) {
    return { host: hostPort[1], port: hostPort[2] };
  }
  return { host: target };
}

export function extractConnectableTarget(selection: string): string | null {
  const text = selection.trim();
  if (!text || text.length > 90) return null;

  const ipv4Match = /\b((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})(?::(\d{1,5}))?\b/.exec(
    text,
  );
  if (ipv4Match) {
    return ipv4Match[2] ? `${ipv4Match[1]}:${ipv4Match[2]}` : ipv4Match[1];
  }

  const macMatch = /\b([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})\b/.exec(text);
  if (macMatch) {
    return macMatch[1].toUpperCase();
  }

  return null;
}

export function buildToolArgs(tool: LocalToolItem, req: LaunchToolRequest): string[] {
  const target = sanitizeTarget(req.target);
  const args: string[] = [];

  if (tool.defaultArgs?.trim()) {
    args.push(...splitArgs(tool.defaultArgs.trim()));
  }

  if (target) {
    if (tool.kind === 'putty') {
      const { host, port } = parseHostAndPort(target);
      const protoFlag = req.protocol === 'telnet' ? '-telnet' : '-ssh';
      args.push(protoFlag, host);
      if (port) {
        args.push('-P', port);
      }
    } else if (tool.kind === 'winbox4' || tool.kind === 'winbox3') {
      args.push(target);
    } else if (tool.kind === 'anydesk') {
      const normalized = /^[\d\s]+$/.test(target) ? target.replace(/\s+/g, '') : target;
      args.push(normalized);
    } else {
      args.push(target);
    }
  }

  if (req.extraArgs?.trim()) {
    args.push(...splitArgs(req.extraArgs.trim()));
  }

  return args;
}

export function launchLocalTool(
  tool: LocalToolItem,
  req: LaunchToolRequest,
  lang: AppLanguage = 'es',
): LaunchToolResult & { pid?: number } {
  let exePath = tool.path?.trim() || '';
  if (!exePath) {
    return {
      ok: false,
      error: tr(
        lang,
        `No hay ruta configurada para "${tool.name}". Configura el ejecutable en Ajustes.`,
        `No path is configured for "${tool.name}". Configure the executable in Settings.`,
      ),
    };
  }

  const isWin = process.platform === 'win32';
  if (isWin && /\\Program Files\\WindowsApps\\/i.test(exePath)) {
    const resolved = resolveWindowsAppsExeToShellUri(exePath);
    if (resolved) exePath = resolved;
  }

  const isShellAppsFolder = isWin && /^shell:AppsFolder\\/i.test(exePath);
  const isWindowsAppsAlias = isWin && /\\Microsoft\\WindowsApps\\[^\\]+\.exe$/i.test(exePath);

  if (!isShellAppsFolder && !fs.existsSync(exePath)) {
    return {
      ok: false,
      error: tr(
        lang,
        `No se encontró el archivo "${exePath}". Verifica la ruta en Ajustes.`,
        `File "${exePath}" was not found. Check the path in Settings.`,
      ),
    };
  }

  const args = buildToolArgs(tool, req);

  if (!isWin && exePath.toLowerCase().endsWith('.exe')) {
    const wineBin = findWineBinary();
    if (!wineBin) {
      return {
        ok: false,
        error: tr(
          lang,
          `"${tool.name}" es una aplicación Windows (.exe) y requiere Wine en Linux. Instálalo con: sudo apt install wine`,
          `"${tool.name}" is a Windows executable (.exe) and requires Wine on Linux. Install it with: sudo apt install wine`,
        ),
      };
    }
    try {
      const child = spawn(wineBin, [exePath, ...args], {
        cwd: path.dirname(exePath),
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
      child.unref();
      const launchedCommand = [path.basename(wineBin), path.basename(exePath), ...args].join(' ');
      return { ok: true, launchedCommand, embedded: false, pid: child.pid };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: tr(lang, `Error al abrir "${tool.name}" con Wine: ${message}`, `Error opening "${tool.name}" with Wine: ${message}`),
      };
    }
  }

  try {
    const child = isShellAppsFolder
      ? spawn('explorer.exe', [exePath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
          shell: false,
        })
      : isWindowsAppsAlias
        ? spawn('cmd.exe', ['/c', 'start', '""', exePath, ...args], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
            shell: false,
          })
        : spawn(exePath, args, {
            cwd: path.dirname(exePath),
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
            shell: false,
          });
    child.unref();

    const launchedCommand = [path.basename(exePath), ...args].join(' ');
    return { ok: true, launchedCommand, embedded: false, pid: child.pid };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: tr(lang, `Error al abrir "${tool.name}": ${message}`, `Error opening "${tool.name}": ${message}`),
    };
  }
}
