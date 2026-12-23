import { execFile, execFileSync } from 'child_process';
import { app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AppLanguage, DetectedBrowserEntry, GoogleBrowserEngine, GoogleBrowserInfo } from '../shared/types';
import { tr } from '../shared/i18n';

const GOOGLE_HOST_SUFFIXES = [
  'accounts.google.com',
  'mail.google.com',
  'drive.google.com',
  'docs.google.com',
  'sheets.google.com',
  'slides.google.com',
  'forms.google.com',
  'calendar.google.com',
  'meet.google.com',
  'chat.google.com',
  'contacts.google.com',
  'keep.google.com',
  'photos.google.com',
  'admin.google.com',
  'workspace.google.com',
  'myaccount.google.com',
  'passwords.google.com',
  'classroom.google.com',
];

export function isGoogleWorkspaceUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const withProto = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    const host = new URL(withProto).hostname.toLowerCase();
    return GOOGLE_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

export function normalizeGoogleSearchOrUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return 'https://mail.google.com/';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!/\s/.test(trimmed) && /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d{1,5})?(\/.*)?$/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

export function getGoogleProfileDir(kind: 'edge' | 'brave' | 'chrome' | 'none'): string {
  const folderName =
    kind === 'edge'
      ? 'google-workspace-profile-edge'
      : kind === 'brave'
        ? 'google-workspace-profile-brave'
        : 'google-workspace-profile';
  const dir = path.join(app.getPath('userData'), folderName);
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch {
    // ignore mkdir errors; browser will attempt to create it
  }
  return dir;
}

export function getAllGoogleProfileDirs(): string[] {
  const base = app.getPath('userData');
  return [
    path.join(base, 'google-workspace-profile-edge'),
    path.join(base, 'google-workspace-profile-brave'),
    path.join(base, 'google-workspace-profile'),
  ];
}

function mergeJsonFile(filePath: string, mutator: (obj: Record<string, unknown>) => void): void {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    let data: Record<string, unknown> = {};
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (raw.trim()) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        }
      }
    }
    mutator(data);
    fs.writeFileSync(filePath, JSON.stringify(data), 'utf-8');
  } catch {
    // Never fail launch if profile JSON is temporarily locked by browser
  }
}

function ensureNested(root: Record<string, unknown>, key: string): Record<string, unknown> {
  const cur = root[key];
  if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
    return cur as Record<string, unknown>;
  }
  const fresh: Record<string, unknown> = {};
  root[key] = fresh;
  return fresh;
}

/**
 * Enforces zero-background / zero-Startup-Boost settings strictly inside Advantun Hub's
 * isolated browser profile so Edge/Chrome/Brave never stay resident in the background.
 * Never modifies the user's personal browser profile or Windows registry.
 */
export function ensureCleanBrowserProfilePrefs(info: GoogleBrowserInfo): void {
  if (!info.available || !info.profileDir) return;

  mergeJsonFile(path.join(info.profileDir, 'Local State'), (data) => {
    const bg = ensureNested(data, 'background_mode');
    bg.enabled = false;
    const sb = ensureNested(data, 'startup_boost');
    sb.enabled = false;
  });

  mergeJsonFile(path.join(info.profileDir, 'Default', 'Preferences'), (data) => {
    const bg = ensureNested(data, 'background_mode');
    bg.enabled = false;
    const sb = ensureNested(data, 'startup_boost');
    sb.enabled = false;
    const browser = ensureNested(data, 'browser');
    browser.background_mode_enabled = false;
    browser.show_hub_apps_tower = false;
    const sidebar = ensureNested(data, 'edge_sidebar');
    sidebar.enabled = false;
  });
}

/**
 * Surgical process cleanup rule: terminates ONLY msedge.exe / brave.exe / chrome.exe processes
 * whose command line belongs strictly to Advantun Hub's dedicated workspace profile folder(s).
 * Never affects the user's personal Edge/Chrome/Brave windows outside Advantun Hub.
 */
export function killWorkspaceBrowserProcesses(profileDirs: string[], sync = false): void {
  const markers = profileDirs
    .map((d) => path.basename(d).trim().toLowerCase())
    .filter((m) => m.startsWith('google-workspace-profile'));
  if (markers.length === 0) return;

  const pattern = markers.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

  if (process.platform !== 'win32') {
    const args = ['-f', pattern];
    try {
      if (sync) {
        execFileSync('pkill', args, { timeout: 3500, stdio: 'ignore' });
      } else {
        execFile('pkill', args, { timeout: 4500 }, () => {});
      }
    } catch {
      // pkill exits 1 if no matching process is running
    }
    return;
  }

  const psScript =
    `$procs = Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe' OR Name='brave.exe'" ` +
    `| Where-Object { $_.CommandLine -and ($_.CommandLine.ToLower() -match '${pattern}') }; ` +
    `foreach ($p in $procs) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }`;

  const args = ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript];
  try {
    if (sync) {
      execFileSync('powershell.exe', args, { windowsHide: true, timeout: 3500, stdio: 'ignore' });
    } else {
      execFile('powershell.exe', args, { windowsHide: true, timeout: 4500 }, () => {});
    }
  } catch {
    // ignore cleanup timeouts/errors
  }
}

function firstExisting(candidates: string[]): string {
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch {
      // ignore access errors
    }
  }
  return '';
}

/**
 * Detects installed Google-certified Chromium browsers ordered by resource efficiency.
 */
export function detectAllInstalledBrowsers(lang: AppLanguage = 'es'): DetectedBrowserEntry[] {
  const isWin = process.platform === 'win32';
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env['LOCALAPPDATA'] || path.join(os.homedir(), 'AppData', 'Local');

  const specs: Array<{
    kind: 'edge' | 'brave' | 'chrome';
    name: string;
    shortName: string;
    description: string;
    paths: string[];
  }> = isWin
    ? [
        {
          kind: 'edge',
          name: 'Microsoft Edge',
          shortName: 'Edge',
          description: tr(
            lang,
            'Más liviano en Windows 11 · Modo Eficiencia, pestañas en reposo y preinstalado',
            'Lightest on Windows 11 · Efficiency Mode, sleeping tabs & preinstalled',
          ),
          paths: [
            path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
            path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
            path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          ],
        },
        {
          kind: 'brave',
          name: 'Brave',
          shortName: 'Brave',
          description: tr(
            lang,
            'Ligero · Bloqueador de rastreadores/anuncios integrado (menor consumo)',
            'Lightweight · Built-in ad/tracker blocker (lower usage)',
          ),
          paths: [
            path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
            path.join(pf86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
            path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
          ],
        },
        {
          kind: 'chrome',
          name: 'Google Chrome',
          shortName: 'Chrome',
          description: tr(
            lang,
            'Navegador clásico de Google (mayor consumo de RAM)',
            'Classic Google browser (higher RAM usage)',
          ),
          paths: [
            path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
            path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
            path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          ],
        },
      ]
    : [
        {
          kind: 'chrome',
          name: 'Google Chrome / Chromium',
          shortName: 'Chrome',
          description: tr(
            lang,
            'Navegador Google Chrome / Chromium en Linux',
            'Google Chrome / Chromium browser on Linux',
          ),
          paths: [
            '/usr/bin/google-chrome-stable',
            '/usr/bin/google-chrome',
            '/opt/google/chrome/google-chrome',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/snap/bin/chromium',
          ],
        },
        {
          kind: 'brave',
          name: 'Brave',
          shortName: 'Brave',
          description: tr(
            lang,
            'Ligero · Bloqueador de rastreadores/anuncios integrado (menor consumo)',
            'Lightweight · Built-in ad/tracker blocker (lower usage)',
          ),
          paths: [
            '/usr/bin/brave-browser',
            '/usr/bin/brave-browser-stable',
            '/opt/brave.com/brave/brave-browser',
            '/snap/bin/brave',
          ],
        },
        {
          kind: 'edge',
          name: 'Microsoft Edge',
          shortName: 'Edge',
          description: tr(
            lang,
            'Microsoft Edge para Linux',
            'Microsoft Edge for Linux',
          ),
          paths: [
            '/usr/bin/microsoft-edge-stable',
            '/usr/bin/microsoft-edge',
            '/opt/microsoft/msedge/msedge',
          ],
        },
      ];

  const found: DetectedBrowserEntry[] = [];
  for (const spec of specs) {
    const exePath = firstExisting(spec.paths);
    if (exePath) {
      found.push({
        kind: spec.kind,
        name: spec.name,
        shortName: spec.shortName,
        path: exePath,
        description: spec.description,
      });
    }
  }
  return found;
}

export function getGoogleBrowserInfo(
  preference: GoogleBrowserEngine = 'auto',
  lang: AppLanguage = 'es',
): GoogleBrowserInfo {
  const installed = detectAllInstalledBrowsers(lang);
  const normalizedPref: GoogleBrowserEngine =
    preference === 'edge' || preference === 'brave' || preference === 'chrome' ? preference : 'auto';

  let chosen: DetectedBrowserEntry | undefined;
  if (normalizedPref !== 'auto') {
    chosen = installed.find((b) => b.kind === normalizedPref);
  }
  if (!chosen) {
    chosen = installed[0];
  }

  if (!chosen) {
    return {
      available: false,
      selectedPreference: normalizedPref,
      kind: 'none',
      name: '',
      shortName: '',
      path: '',
      profileDir: getGoogleProfileDir('none'),
      installedBrowsers: [],
    };
  }

  return {
    available: true,
    selectedPreference: normalizedPref,
    kind: chosen.kind,
    name: chosen.name,
    shortName: chosen.shortName,
    path: chosen.path,
    profileDir: getGoogleProfileDir(chosen.kind),
    installedBrowsers: installed,
  };
}

export function buildBrowserLaunchArgs(
  info: GoogleBrowserInfo,
  opts: {
    url: string;
    appMode?: boolean;
    newWindow?: boolean;
    remoteDebuggingPort?: number;
    windowRect?: { x: number; y: number; width: number; height: number };
  },
): string[] {
  const args: string[] = [
    `--user-data-dir=${info.profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-mode',
  ];

  if (process.platform === 'linux' && process.env.DISPLAY) {
    // Ensure Chromium-based browsers create X11/XWayland windows so EmbedHostLinux can embed them inside Advantun Hub
    args.push('--ozone-platform=x11');
  }

  if (opts.remoteDebuggingPort && opts.remoteDebuggingPort > 0) {
    args.push(`--remote-debugging-port=${opts.remoteDebuggingPort}`);
  }

  if (info.kind === 'edge') {
    args.push('--disable-features=msHubApps,msUndersideButton');
  }

  if (opts.windowRect) {
    args.push(`--window-position=${opts.windowRect.x},${opts.windowRect.y}`);
    args.push(`--window-size=${opts.windowRect.width},${opts.windowRect.height}`);
  }

  if (opts.appMode) {
    // Pure hosted-app mode: NO Edge search bar, NO address bar, NO browser tab strip, NO toolbar!
    args.push(`--app=${opts.url}`);
  } else {
    if (opts.newWindow) {
      args.push('--new-window');
    }
    args.push(opts.url);
  }

  return args;
}
