import { app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { detectWhatsAppPath, isShellAppsFolderUri, resolveWindowsAppsExeToShellUri } from './nativeIntegrations';
import { normalizeCompanionCharacter } from '../shared/companions';
import { normalizeLanguage } from '../shared/i18n';
import { inferPlatformCategory } from '../shared/platforms';
import { DEFAULT_CUSTOM_THEME, type AppConfig, type AppTheme, type LocalToolItem, type ReminderItem, type ReminderPriority, type WebAppItem } from '../shared/types';

const CONFIG_FILENAME = 'advantun-hub-config.json';
const CURRENT_UI_STYLE_VERSION = 10; // v10: Add bundled native AnyDesk (.exe on Windows, native binary on Linux)
const VALID_THEMES = new Set<AppTheme>(['win95', 'win95-dark', 'dark', 'light', 'custom']);
const VALID_REMINDER_PRIORITIES = new Set<ReminderPriority>(['low', 'normal', 'high']);

function sanitizeReminders(raw: unknown): ReminderItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ReminderItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id.trim() || typeof r.title !== 'string' || !r.title.trim()) continue;
    const priority: ReminderPriority =
      typeof r.priority === 'string' && VALID_REMINDER_PRIORITIES.has(r.priority as ReminderPriority)
        ? (r.priority as ReminderPriority)
        : 'normal';
    const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now();
    const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : createdAt;
    out.push({
      id: r.id.trim(),
      title: r.title.trim(),
      notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes : undefined,
      dueAt: typeof r.dueAt === 'number' && Number.isFinite(r.dueAt) ? r.dueAt : null,
      priority,
      completed: Boolean(r.completed),
      completedAt: typeof r.completedAt === 'number' && Number.isFinite(r.completedAt) ? r.completedAt : null,
      notifiedAt: typeof r.notifiedAt === 'number' && Number.isFinite(r.notifiedAt) ? r.notifiedAt : null,
      createdAt,
      updatedAt,
    });
  }
  return out;
}

export function normalizeUiZoom(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  return Math.round(Math.max(0.7, Math.min(1.5, raw)) * 100) / 100;
}

function normalizeTheme(raw: unknown): AppTheme {
  if (raw === 'win11-acrylic') return 'dark';
  return typeof raw === 'string' && VALID_THEMES.has(raw as AppTheme) ? (raw as AppTheme) : 'win95';
}

function firstExistingPath(candidates: string[]): string {
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // ignore access errors
    }
  }
  return '';
}

function searchShallow(baseDir: string, matcher: (filename: string, fullPath: string) => boolean, maxDepth = 3): string {
  if (!baseDir || !fs.existsSync(baseDir)) return '';
  const queue: Array<{ dir: string; depth: number }> = [{ dir: baseDir, depth: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(current.dir, entry.name);
      if (entry.isFile()) {
        if (matcher(entry.name.toLowerCase(), fullPath)) {
          return fullPath;
        }
      } else if (entry.isDirectory() && current.depth < maxDepth) {
        const lower = entry.name.toLowerCase();
        if (lower === 'node_modules' || lower === '.git' || lower === 'windows' || lower === 'appdata') {
          continue;
        }
        queue.push({ dir: fullPath, depth: current.depth + 1 });
      }
    }
  }
  return '';
}

export function getBundledToolsDirs(): string[] {
  const platformSubdir = process.platform === 'win32' ? 'win32' : 'linux';
  const candidates = [
    path.join(process.resourcesPath || '', 'tools'),
    path.join(__dirname, '..', '..', 'bundled-tools', platformSubdir),
  ];
  const existing: string[] = [];
  for (const dir of candidates) {
    try {
      if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        existing.push(dir);
      }
    } catch {
      // ignore access errors
    }
  }
  return existing;
}

function findBundledToolPath(relativeCandidates: string[]): string {
  for (const root of getBundledToolsDirs()) {
    for (const rel of relativeCandidates) {
      const full = path.join(root, rel);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return full;
        }
      } catch {
        // ignore
      }
    }
  }
  return '';
}

function isExecutableFile(fullPath: string): boolean {
  try {
    const st = fs.statSync(fullPath);
    if (!st.isFile()) return false;
    if (process.platform === 'win32') return true;
    return (st.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

export function findExecutableInDirectory(dirPath: string, kind?: LocalToolItem['kind']): string {
  if (!dirPath || !fs.existsSync(dirPath)) return '';
  const isWin = process.platform === 'win32';
  if (kind === 'thedude') {
    const direct = firstExistingPath([
      path.join(dirPath, 'dude.exe'),
      path.join(dirPath, 'Dude', 'dude.exe'),
      path.join(dirPath, 'bin', 'dude.exe'),
    ]);
    if (direct) return direct;
    return searchShallow(dirPath, (f) => f === 'dude.exe' || (f.includes('dude') && f.endsWith('.exe')), 3);
  }
  if (kind === 'putty') {
    if (!isWin) {
      const directLinux = firstExistingPath([
        path.join(dirPath, 'putty'),
        path.join(dirPath, 'bin', 'putty'),
        path.join(dirPath, 'putty.exe'),
      ]);
      if (directLinux) return directLinux;
      return searchShallow(dirPath, (f) => f === 'putty' || f === 'putty.exe', 2);
    }
    return (
      firstExistingPath([path.join(dirPath, 'putty.exe')]) ||
      searchShallow(dirPath, (f) => f === 'putty.exe', 2)
    );
  }
  if (kind === 'winbox4') {
    if (!isWin) {
      const directLinux = firstExistingPath([
        path.join(dirPath, 'WinBox'),
        path.join(dirPath, 'winbox'),
        path.join(dirPath, 'WinBox.exe'),
      ]);
      if (directLinux) return directLinux;
      return searchShallow(dirPath, (f, full) => (f === 'winbox' && isExecutableFile(full)) || f === 'winbox.exe', 2);
    }
    return (
      firstExistingPath([path.join(dirPath, 'WinBox.exe')]) ||
      searchShallow(dirPath, (f) => f === 'winbox.exe', 2)
    );
  }
  if (kind === 'winbox3') {
    return (
      firstExistingPath([path.join(dirPath, 'winbox64.exe'), path.join(dirPath, 'winbox.exe')]) ||
      searchShallow(dirPath, (f) => f === 'winbox64.exe' || f === 'winbox.exe', 2)
    );
  }
  if (kind === 'anydesk') {
    if (!isWin) {
      const directLinux = firstExistingPath([
        path.join(dirPath, 'anydesk'),
        path.join(dirPath, 'bin', 'anydesk'),
        path.join(dirPath, 'AnyDesk.exe'),
        path.join(dirPath, 'anydesk.exe'),
      ]);
      if (directLinux) return directLinux;
      return searchShallow(
        dirPath,
        (f, full) => (f === 'anydesk' && isExecutableFile(full)) || f === 'anydesk.exe' || (f.startsWith('anydesk') && f.endsWith('.exe')),
        2,
      );
    }
    return (
      firstExistingPath([path.join(dirPath, 'AnyDesk.exe'), path.join(dirPath, 'anydesk.exe')]) ||
      searchShallow(dirPath, (f) => f === 'anydesk.exe' || (f.startsWith('anydesk') && f.endsWith('.exe')), 2)
    );
  }
  if (!isWin) {
    return searchShallow(dirPath, (f, full) => f.endsWith('.exe') || f.endsWith('.appimage') || isExecutableFile(full), 2);
  }
  return searchShallow(dirPath, (f) => f.endsWith('.exe'), 2);
}

export function detectSystemTools(): { putty: string; winbox4: string; winbox3: string; thedude: string; anydesk: string } {
  const home = os.homedir();
  const desktop = path.join(home, 'Desktop');
  const downloads = path.join(home, 'Downloads');

  if (process.platform !== 'win32') {
    const winePrefix = process.env['WINEPREFIX'] || path.join(home, '.wine');
    const wineDriveC = path.join(winePrefix, 'drive_c');

    const bundledWinbox4 = findBundledToolPath([path.join('winbox4', 'WinBox'), path.join('winbox4', 'winbox')]);
    const bundledWinbox3 = findBundledToolPath([path.join('winbox3', 'winbox64.exe'), path.join('winbox3', 'winbox.exe')]);
    const bundledPutty = findBundledToolPath([path.join('putty', 'putty'), path.join('putty', 'putty.exe')]);
    const bundledDude = findBundledToolPath([path.join('thedude', 'dude.exe')]);
    const bundledAnydesk = findBundledToolPath([path.join('anydesk', 'anydesk'), path.join('anydesk', 'AnyDesk.exe')]);

    // On Linux prefer native system PuTTY (installed via .deb dependency), falling back to bundled putty.exe via Wine
    const putty =
      firstExistingPath([
        '/usr/bin/putty',
        '/usr/local/bin/putty',
        '/snap/bin/putty',
        bundledPutty,
        path.join(wineDriveC, 'Program Files', 'PuTTY', 'putty.exe'),
        path.join(wineDriveC, 'Program Files (x86)', 'PuTTY', 'putty.exe'),
      ]) ||
      searchShallow(desktop, (f) => f === 'putty.exe' || f === 'putty', 2) ||
      searchShallow(downloads, (f) => f === 'putty.exe', 2);

    const winbox4 =
      firstExistingPath([
        bundledWinbox4,
        '/usr/local/bin/winbox',
        '/usr/bin/winbox',
        '/opt/winbox4/WinBox',
        '/opt/WinBox/WinBox',
        path.join(home, '.local', 'bin', 'WinBox'),
        path.join(home, '.local', 'bin', 'winbox'),
        path.join(home, 'Applications', 'WinBox'),
      ]) ||
      searchShallow(desktop, (f, full) => f === 'winbox' && isExecutableFile(full), 2) ||
      searchShallow(downloads, (f, full) => f === 'winbox' && isExecutableFile(full), 2);

    const winbox3 =
      firstExistingPath([
        bundledWinbox3,
        path.join(wineDriveC, 'Program Files', 'WinBox', 'winbox64.exe'),
        path.join(desktop, 'winbox64.exe'),
        path.join(downloads, 'winbox64.exe'),
      ]) ||
      searchShallow(desktop, (f) => f === 'winbox64.exe' || (f.includes('winbox') && f.includes('3') && f.endsWith('.exe')), 3) ||
      searchShallow(downloads, (f) => f === 'winbox64.exe', 2);

    const thedude =
      firstExistingPath([
        bundledDude,
        path.join(wineDriveC, 'Program Files (x86)', 'Dude', 'dude.exe'),
        path.join(wineDriveC, 'Program Files', 'Dude', 'dude.exe'),
        path.join(wineDriveC, 'Dude', 'dude.exe'),
        path.join(desktop, 'Dude', 'dude.exe'),
        path.join(desktop, 'dude.exe'),
      ]) ||
      searchShallow(desktop, (f) => f === 'dude.exe', 3) ||
      searchShallow(downloads, (f) => f === 'dude.exe', 2);

    const anydesk =
      firstExistingPath([
        '/usr/bin/anydesk',
        '/usr/local/bin/anydesk',
        bundledAnydesk,
        path.join(wineDriveC, 'Program Files (x86)', 'AnyDesk', 'AnyDesk.exe'),
        path.join(wineDriveC, 'Program Files', 'AnyDesk', 'AnyDesk.exe'),
        path.join(desktop, 'AnyDesk.exe'),
        path.join(downloads, 'AnyDesk.exe'),
      ]) ||
      searchShallow(desktop, (f, full) => (f === 'anydesk' && isExecutableFile(full)) || f === 'anydesk.exe', 2) ||
      searchShallow(downloads, (f, full) => (f === 'anydesk' && isExecutableFile(full)) || f === 'anydesk.exe', 2);

    return { putty, winbox4, winbox3, thedude, anydesk };
  }

  const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env['LOCALAPPDATA'] || path.join(home, 'AppData', 'Local');
  const localPrograms = path.join(localAppData, 'Programs');

  const bundledWinbox4 = findBundledToolPath([path.join('winbox4', 'WinBox.exe')]);
  const bundledWinbox3 = findBundledToolPath([path.join('winbox3', 'winbox64.exe'), path.join('winbox3', 'winbox.exe')]);
  const bundledPutty = findBundledToolPath([path.join('putty', 'putty.exe')]);
  const bundledDude = findBundledToolPath([path.join('thedude', 'dude.exe')]);
  const bundledAnydesk = findBundledToolPath([path.join('anydesk', 'AnyDesk.exe')]);

  const putty =
    firstExistingPath([
      bundledPutty,
      path.join(programFiles, 'PuTTY', 'putty.exe'),
      path.join(programFilesX86, 'PuTTY', 'putty.exe'),
      path.join(desktop, 'Herramientas ADV', 'putty.exe'),
      path.join(desktop, 'putty.exe'),
    ]) ||
    searchShallow(programFiles, (f) => f === 'putty.exe', 2) ||
    searchShallow(desktop, (f) => f === 'putty.exe', 3) ||
    searchShallow(downloads, (f) => f === 'putty.exe', 2);

  const winbox4 =
    firstExistingPath([
      bundledWinbox4,
      path.join(desktop, 'Herramientas ADV', 'WinBox_Windows', 'WinBox.exe'),
      path.join(desktop, 'WinBox_Windows', 'WinBox.exe'),
      path.join(programFiles, 'WinBox', 'WinBox.exe'),
      path.join(localPrograms, 'WinBox', 'WinBox.exe'),
    ]) ||
    searchShallow(desktop, (f, full) => f === 'winbox.exe' && !full.toLowerCase().includes('legacy'), 3) ||
    searchShallow(downloads, (f) => f === 'winbox.exe', 3) ||
    searchShallow(programFiles, (f) => f === 'winbox.exe', 2);

  const winbox3 =
    firstExistingPath([
      bundledWinbox3,
      path.join(desktop, 'Herramientas ADV', 'winbox64.exe'),
      path.join(desktop, 'Herramientas ADV', 'winbox.exe'),
      path.join(desktop, 'winbox64.exe'),
      path.join(downloads, 'winbox64.exe'),
      path.join(programFiles, 'WinBox', 'winbox64.exe'),
    ]) ||
    searchShallow(desktop, (f) => f === 'winbox64.exe' || (f.includes('winbox') && f.includes('3') && f.endsWith('.exe')), 3) ||
    searchShallow(downloads, (f) => f === 'winbox64.exe', 3);

  const thedude =
    firstExistingPath([
      bundledDude,
      path.join(programFilesX86, 'Dude', 'dude.exe'),
      path.join(programFiles, 'Dude', 'dude.exe'),
      path.join(programFilesX86, 'MikroTik', 'Dude', 'dude.exe'),
      path.join(programFiles, 'MikroTik', 'Dude', 'dude.exe'),
      'C:\\Dude\\dude.exe',
      path.join(localPrograms, 'Dude', 'dude.exe'),
      path.join(desktop, 'Herramientas ADV', 'Dude', 'dude.exe'),
      path.join(desktop, 'Herramientas ADV', 'dude.exe'),
      path.join(desktop, 'dude.exe'),
    ]) ||
    searchShallow(programFilesX86, (f) => f === 'dude.exe', 2) ||
    searchShallow(programFiles, (f) => f === 'dude.exe', 2) ||
    searchShallow(desktop, (f) => f === 'dude.exe', 3) ||
    searchShallow(downloads, (f) => f === 'dude.exe', 2);

  const anydesk =
    firstExistingPath([
      bundledAnydesk,
      path.join(programFilesX86, 'AnyDesk', 'AnyDesk.exe'),
      path.join(programFiles, 'AnyDesk', 'AnyDesk.exe'),
      path.join(localAppData, 'AnyDesk', 'AnyDesk.exe'),
      path.join(desktop, 'Herramientas ADV', 'AnyDesk.exe'),
      path.join(desktop, 'AnyDesk.exe'),
      path.join(downloads, 'AnyDesk.exe'),
    ]) ||
    searchShallow(desktop, (f) => f === 'anydesk.exe' || (f.startsWith('anydesk') && f.endsWith('.exe')), 3) ||
    searchShallow(downloads, (f) => f === 'anydesk.exe' || (f.startsWith('anydesk') && f.endsWith('.exe')), 2);

  return { putty, winbox4, winbox3, thedude, anydesk };
}

export function getDefaultWebs(): WebAppItem[] {
  return [
    {
      id: 'wispro',
      name: 'Wispro',
      subtitle: 'Gestión ISP',
      url: 'https://cloud.wispro.co',
      color: '#0284c7',
      icon: 'cloud',
      isolatedSession: false,
      ignoreCertErrors: false,
      notificationsEnabled: true,
      keepAliveInBackground: false,
    },
    {
      id: 'netmon',
      name: 'NetMon',
      subtitle: 'Monitoreo · Alerts',
      url: 'https://netmon.advantun.com/overview',
      color: '#059669',
      icon: 'activity',
      isolatedSession: false,
      ignoreCertErrors: false,
      notificationsEnabled: true,
      keepAliveInBackground: true,
      monitorHint: 'Alerts (/overview)',
    },
    {
      id: 'ordy',
      name: 'Ordy',
      subtitle: 'Órdenes y gestión',
      url: 'https://ordy.advantun.com',
      color: '#7c3aed',
      icon: 'clipboard',
      isolatedSession: false,
      ignoreCertErrors: false,
      notificationsEnabled: true,
      keepAliveInBackground: false,
    },
    {
      id: 'suricata',
      name: 'Suricata',
      subtitle: 'Ticketera / Nube',
      url: 'https://advantun.suricata.cloud',
      color: '#d97706',
      icon: 'shield',
      isolatedSession: false,
      ignoreCertErrors: false,
      notificationsEnabled: true,
      keepAliveInBackground: false,
    },
    {
      id: 'notion',
      name: 'Notion',
      subtitle: 'Docs y notas',
      url: 'https://app.notion.com/',
      color: '#64748b',
      icon: 'filetext',
      isolatedSession: false,
      ignoreCertErrors: false,
      notificationsEnabled: true,
      keepAliveInBackground: false,
    },
    {
      id: 'whatsapp',
      name: 'WhatsApp',
      subtitle: 'WhatsApp Web',
      url: 'https://web.whatsapp.com',
      color: '#16a34a',
      icon: 'message',
      isolatedSession: false,
      ignoreCertErrors: false,
      notificationsEnabled: true,
      keepAliveInBackground: true,
    },
    {
      id: 'proxmox',
      name: 'Proxmox',
      subtitle: 'Máquinas Virtuales',
      url: 'https://10.100.104.50:8006/',
      color: '#e57000',
      icon: 'server',
      isolatedSession: false,
      ignoreCertErrors: true,
      notificationsEnabled: true,
      keepAliveInBackground: true,
    },
    {
      id: 'netbox',
      name: 'NetBox',
      subtitle: 'IPAM / Red',
      url: 'https://10.100.129.5/ipam/ip-addresses/',
      color: '#2563eb',
      icon: 'network',
      isolatedSession: false,
      ignoreCertErrors: true,
      notificationsEnabled: false,
      keepAliveInBackground: false,
    },
  ];
}

export function getDefaultTools(skipDetect = false): LocalToolItem[] {
  const detected = skipDetect ? { putty: '', winbox4: '', winbox3: '', thedude: '', anydesk: '' } : detectSystemTools();
  return [
    {
      id: 'winbox4',
      name: 'WinBox (Última)',
      subtitle: 'MikroTik v4',
      path: detected.winbox4 || '',
      kind: 'winbox4',
      color: '#2563eb',
      icon: 'router',
      embedInApp: true,
    },
    {
      id: 'winbox3',
      name: 'WinBox Legacy',
      subtitle: 'MikroTik v3 (64-bit)',
      path: detected.winbox3 || '',
      kind: 'winbox3',
      color: '#0d9488',
      icon: 'history',
      embedInApp: true,
    },
    {
      id: 'putty',
      name: 'PuTTY',
      subtitle: 'SSH / Telnet',
      path: detected.putty || '',
      kind: 'putty',
      color: '#ea580c',
      icon: 'terminal',
      embedInApp: true,
    },
    {
      id: 'thedude',
      name: 'The Dude',
      subtitle: 'MikroTik Network Monitor (7.14.3)',
      path: detected.thedude || '',
      kind: 'thedude',
      color: '#4f46e5',
      icon: 'network',
      embedInApp: true,
    },
    {
      id: 'anydesk',
      name: 'AnyDesk',
      subtitle: 'Escritorio remoto',
      path: detected.anydesk || '',
      kind: 'anydesk',
      color: '#ef4444',
      icon: 'monitor',
      embedInApp: true,
    },
  ];
}

export function createDefaultConfig(skipDetect = false): AppConfig {
  return {
    webs: getDefaultWebs(),
    tools: enrichToolsWithExists(getDefaultTools(skipDetect)),
    savedHosts: [],
    recentTargets: [],
    theme: 'win95',
    customTheme: { ...DEFAULT_CUSTOM_THEME },
    language: 'es',
    uiStyleVersion: CURRENT_UI_STYLE_VERSION,
    sidebarCollapsed: false,
    activeWebId: 'wispro',
    splitEnabled: false,
    splitRightWebId: 'netmon',
    splitRatio: 0.5,
    focusedPane: 'left',
    notificationSoundEnabled: true,
    notificationSoundStyle: 'crystal-chime',
    notificationVolume: 85,
    companionEnabled: true,
    companionCharacter: 'clippy',
    companionModel: 'gemini-flash-latest',
    googleBrowserEngine: 'auto',
    uiZoom: 1,
    experimentalLayout: true,
    platformViewMode: 'cards',
    platformGroupByCategory: false,
    uiEffects: 'full',
    shiftNotes: [],
    reminders: [],
    activityHistory: [],
    netmonDevices: [],
    netmonMonitorIntervalMin: 5,
    windowBounds: {
      width: 1440,
      height: 900,
      isMaximized: false,
    },
  };
}

export function enrichToolsWithExists(tools: LocalToolItem[]): LocalToolItem[] {
  return tools.map((tool) => {
    let resolvedPath = (tool.path || '').trim();
    if (resolvedPath && /\\Program Files\\WindowsApps\\/i.test(resolvedPath)) {
      const shellUri = resolveWindowsAppsExeToShellUri(resolvedPath);
      if (shellUri) resolvedPath = shellUri;
    }
    const exists = Boolean(
      resolvedPath && (isShellAppsFolderUri(resolvedPath) || fs.existsSync(resolvedPath)),
    );
    return {
      ...tool,
      path: resolvedPath,
      embedInApp: tool.embedInApp !== undefined ? tool.embedInApp : true,
      exists,
    };
  });
}

export class ConfigStore {
  private filePath: string;
  private config: AppConfig;
  private persistTimer: NodeJS.Timeout | null = null;
  private pendingPersistConfig: AppConfig | null = null;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), CONFIG_FILENAME);
    this.config = this.load();
  }

  private load(): AppConfig {
    const hasFile = fs.existsSync(this.filePath);
    const defaults = createDefaultConfig(hasFile);
    try {
      if (hasFile) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppConfig>;

        const rawWebs = Array.isArray(parsed.webs) && parsed.webs.length > 0 ? parsed.webs : defaults.webs;
        const migratedWebs: WebAppItem[] = rawWebs.map((w) => {
          const isNetmon = w.id === 'netmon' || w.url.toLowerCase().includes('netmon.advantun.com');
          const isWhatsApp = w.id === 'whatsapp' || w.url.toLowerCase().includes('web.whatsapp.com');
          return {
            ...w,
            url:
              isNetmon && w.url.replace(/\/+$/, '') === 'https://netmon.advantun.com'
                ? 'https://netmon.advantun.com/overview'
                : w.url,
            notificationsEnabled: w.notificationsEnabled !== undefined ? w.notificationsEnabled : true,
            keepAliveInBackground: isNetmon
              ? true
              : w.keepAliveInBackground !== undefined
                ? w.keepAliveInBackground
                : isWhatsApp,
            monitorHint: w.monitorHint ?? (isNetmon ? 'Alerts (/overview)' : undefined),
            category: inferPlatformCategory(w),
          };
        });

        // One-time migrations across versions
        const prevStyleVersion = parsed.uiStyleVersion || 1;
        const needsV2Migration = prevStyleVersion < 2;
        const needsV3Migration = prevStyleVersion < 3;
        const needsV4Migration = prevStyleVersion < 4;
        const needsV5Migration = prevStyleVersion < 5;
        const needsV6Migration = prevStyleVersion < 6;
        const needsV7Migration = prevStyleVersion < 7;
        const needsV9Migration = prevStyleVersion < 9;
        const needsV10Migration = prevStyleVersion < 10;
        if (needsV2Migration && !migratedWebs.some((w) => w.url.toLowerCase().includes('whatsapp.com'))) {
          const defaultWa = defaults.webs.find((w) => w.id === 'whatsapp');
          if (defaultWa) migratedWebs.push(defaultWa);
        }
        // v4: insert Notion right below Suricata and above WhatsApp if missing
        if (
          needsV4Migration &&
          !migratedWebs.some((w) => w.id === 'notion' || /notion\.(com|so)/i.test(w.url))
        ) {
          const defaultNotion = defaults.webs.find((w) => w.id === 'notion');
          if (defaultNotion) {
            const waIdx = migratedWebs.findIndex(
              (w) => w.id === 'whatsapp' || w.url.toLowerCase().includes('whatsapp.com'),
            );
            const suricataIdx = migratedWebs.findIndex(
              (w) => w.id === 'suricata' || w.url.toLowerCase().includes('suricata'),
            );
            if (waIdx >= 0) {
              migratedWebs.splice(waIdx, 0, defaultNotion);
            } else if (suricataIdx >= 0) {
              migratedWebs.splice(suricataIdx + 1, 0, defaultNotion);
            } else {
              migratedWebs.push(defaultNotion);
            }
          }
        }

        const rawSoundStyle =
          needsV3Migration && (!parsed.notificationSoundStyle || parsed.notificationSoundStyle === 'facebook-classic')
            ? 'crystal-chime'
            : parsed.notificationSoundStyle || 'crystal-chime';
        const resolvedSoundStyle = (rawSoundStyle as string) === 'ps4-chime' ? 'crystal-chime' : rawSoundStyle;

        const merged: AppConfig = {
          ...defaults,
          ...parsed,
          webs: migratedWebs,
          theme: needsV2Migration ? 'win95' : normalizeTheme(parsed.theme),
          customTheme: parsed.customTheme
            ? { ...DEFAULT_CUSTOM_THEME, ...parsed.customTheme }
            : { ...DEFAULT_CUSTOM_THEME },
          language: normalizeLanguage(parsed.language),
          uiStyleVersion: CURRENT_UI_STYLE_VERSION,
          tools: Array.isArray(parsed.tools) ? parsed.tools : defaults.tools,
          savedHosts: Array.isArray(parsed.savedHosts) ? parsed.savedHosts : [],
          recentTargets: Array.isArray(parsed.recentTargets) ? parsed.recentTargets : [],
          notificationSoundEnabled:
            parsed.notificationSoundEnabled !== undefined ? parsed.notificationSoundEnabled : true,
          notificationSoundStyle: resolvedSoundStyle,
          notificationVolume:
            typeof parsed.notificationVolume === 'number'
              ? Math.max(10, Math.min(100, parsed.notificationVolume))
              : 85,
          companionEnabled: parsed.companionEnabled !== undefined ? parsed.companionEnabled : true,
          companionCharacter: normalizeCompanionCharacter(parsed.companionCharacter),
          companionModel: parsed.companionModel || 'gemini-2.5-flash',
          googleBrowserEngine: parsed.googleBrowserEngine || 'auto',
          uiZoom: normalizeUiZoom(parsed.uiZoom),
          experimentalLayout: true,
          platformViewMode:
            parsed.platformViewMode === 'compact' || parsed.platformViewMode === 'grid'
              ? parsed.platformViewMode
              : 'cards',
          platformGroupByCategory: Boolean(parsed.platformGroupByCategory),
          uiEffects:
            parsed.uiEffects === 'reduced' || parsed.uiEffects === 'off' ? parsed.uiEffects : 'full',
          shiftNotes: Array.isArray(parsed.shiftNotes) ? parsed.shiftNotes : [],
          reminders: sanitizeReminders(parsed.reminders),
          activityHistory: Array.isArray(parsed.activityHistory) ? parsed.activityHistory.slice(0, 20) : [],
          netmonDevices: Array.isArray(parsed.netmonDevices) ? parsed.netmonDevices : [],
          netmonMonitorIntervalSec:
            typeof parsed.netmonMonitorIntervalSec === 'number'
              ? Math.max(5, Math.min(86400, Math.round(parsed.netmonMonitorIntervalSec)))
              : typeof parsed.netmonMonitorIntervalMin === 'number'
                ? Math.max(5, Math.min(86400, Math.round(parsed.netmonMonitorIntervalMin * 60)))
                : 300,
          netmonMonitorIntervalMin:
            typeof parsed.netmonMonitorIntervalMin === 'number'
              ? Math.max(1, Math.round(parsed.netmonMonitorIntervalMin))
              : 5,
          uiRadiusPx:
            typeof parsed.uiRadiusPx === 'number'
              ? Math.max(0, Math.min(14, Math.round(parsed.uiRadiusPx)))
              : undefined,
        };

        // v5: ensure The Dude is present in .exe tools list if not already configured
        if (
          needsV5Migration &&
          !merged.tools.some(
            (t) =>
              t.id === 'thedude' ||
              t.kind === 'thedude' ||
              t.name.toLowerCase().includes('the dude') ||
              path.basename(t.path || '').toLowerCase() === 'dude.exe',
          )
        ) {
          const defaultDude = defaults.tools.find((t) => t.id === 'thedude');
          if (defaultDude) {
            merged.tools = [...merged.tools, defaultDude];
          }
        }

        // v10: ensure AnyDesk is present in tools list if not already configured
        if (
          needsV10Migration &&
          !merged.tools.some(
            (t) =>
              t.id === 'anydesk' ||
              t.kind === 'anydesk' ||
              t.name.toLowerCase().includes('anydesk') ||
              path.basename(t.path || '').toLowerCase().startsWith('anydesk'),
          )
        ) {
          const defaultAnydesk = defaults.tools.find((t) => t.id === 'anydesk');
          if (defaultAnydesk) {
            merged.tools = [...merged.tools, defaultAnydesk];
          }
        }

        // v6: ensure Proxmox & NetBox are present natively if not already configured
        if (needsV6Migration) {
          if (
            !merged.webs.some(
              (w) =>
                w.id === 'proxmox' ||
                w.name.toLowerCase().includes('proxmox') ||
                w.url.includes('10.100.104.50:8006'),
            )
          ) {
            const defaultProxmox = defaults.webs.find((w) => w.id === 'proxmox');
            if (defaultProxmox) merged.webs = [...merged.webs, defaultProxmox];
          }
          if (
            !merged.webs.some(
              (w) =>
                w.id === 'netbox' ||
                w.name.toLowerCase().includes('netbox') ||
                w.url.includes('10.100.129.5'),
            )
          ) {
            const defaultNetbox = defaults.webs.find((w) => w.id === 'netbox');
            if (defaultNetbox) merged.webs = [...merged.webs, defaultNetbox];
          }
        }

        if (!merged.activeWebId || !merged.webs.some((w) => w.id === merged.activeWebId)) {
          merged.activeWebId = merged.webs[0]?.id ?? null;
        }
        if (merged.splitRightWebId && !merged.webs.some((w) => w.id === merged.splitRightWebId)) {
          merged.splitRightWebId = merged.webs.find((w) => w.id !== merged.activeWebId)?.id ?? null;
        }

        // Repair missing or non-existent tool paths (also handles AppImage mount paths changing between launches)
        const isToolPathMissing = (t: LocalToolItem) =>
          !t.path || (!isShellAppsFolderUri(t.path) && !fs.existsSync(t.path));
        const hasMissingPath = merged.tools.some(isToolPathMissing);
        const detected = hasMissingPath ? detectSystemTools() : null;
        merged.tools = merged.tools.map((t) => {
          const upgradedEmbed =
            needsV9Migration && process.platform === 'linux'
              ? true
              : t.embedInApp !== undefined
                ? t.embedInApp
                : true;
          let next = { ...t, embedInApp: upgradedEmbed };
          if (isToolPathMissing(next) && detected) {
            if (next.kind === 'putty' && detected.putty) next = { ...next, path: detected.putty };
            if (next.kind === 'winbox4' && detected.winbox4) next = { ...next, path: detected.winbox4 };
            if (next.kind === 'winbox3' && detected.winbox3) next = { ...next, path: detected.winbox3 };
            if (next.kind === 'thedude' && detected.thedude) next = { ...next, path: detected.thedude };
            if (next.kind === 'anydesk' && detected.anydesk) next = { ...next, path: detected.anydesk };
          }
          return next;
        });

        merged.tools = enrichToolsWithExists(merged.tools);
        if (needsV2Migration || needsV3Migration || needsV4Migration || needsV5Migration || needsV6Migration || needsV7Migration || needsV9Migration || needsV10Migration || hasMissingPath) {
          this.writeSync(merged);
        }
        return merged;
      }
    } catch (err) {
      console.error('[ConfigStore] Error loading config, falling back to defaults:', err);
    }

    const freshDefaults = hasFile ? createDefaultConfig(false) : defaults;
    this.writeSync(freshDefaults);
    return freshDefaults;
  }

  private writeSync(cfg: AppConfig): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const fallbackWebId = cfg.webs[0]?.id ?? null;
      const persistedActive =
        cfg.activeWebId && cfg.webs.some((w) => w.id === cfg.activeWebId) ? cfg.activeWebId : fallbackWebId;
      const persistedRight =
        cfg.splitRightWebId && cfg.webs.some((w) => w.id === cfg.splitRightWebId)
          ? cfg.splitRightWebId
          : cfg.webs.find((w) => w.id !== persistedActive)?.id ?? null;

      const toWrite: AppConfig = {
        ...cfg,
        activeWebId: persistedActive,
        splitRightWebId: persistedRight,
        tools: cfg.tools.map(({ exists: _exists, ...rest }) => rest),
      };
      fs.writeFileSync(this.filePath, JSON.stringify(toWrite, null, 2), 'utf-8');
    } catch (err) {
      console.error('[ConfigStore] Failed to save config:', err);
    }
  }

  private schedulePersist(cfg: AppConfig): void {
    this.pendingPersistConfig = cfg;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      const toSave = this.pendingPersistConfig;
      this.pendingPersistConfig = null;
      if (toSave) this.writeSync(toSave);
    }, 180);
  }

  public flushSync(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.pendingPersistConfig) {
      const toSave = this.pendingPersistConfig;
      this.pendingPersistConfig = null;
      this.writeSync(toSave);
    }
  }

  public get(): AppConfig {
    return this.config;
  }

  public refreshToolsExists(): AppConfig {
    this.config = {
      ...this.config,
      tools: enrichToolsWithExists(this.config.tools),
    };
    return this.config;
  }

  public update(partial: Partial<AppConfig>): AppConfig {
    const next: AppConfig = {
      ...this.config,
      ...partial,
    };

    if (next.webs.length > 0 && !next.activeWebId) {
      next.activeWebId = next.webs[0].id;
    }

    if (partial.tools) {
      next.tools = enrichToolsWithExists(next.tools);
    }
    if (partial.uiZoom !== undefined) {
      next.uiZoom = normalizeUiZoom(partial.uiZoom);
    }
    this.config = next;
    this.schedulePersist(next);
    return this.config;
  }

  public reset(): AppConfig {
    const fresh = createDefaultConfig(false);
    this.config = fresh;
    this.pendingPersistConfig = null;
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.writeSync(fresh);
    return this.config;
  }

  public autoDetectAndRefreshTools(): LocalToolItem[] {
    const detected = detectSystemTools();
    const updatedTools = this.config.tools.map((tool) => {
      // Upgrade legacy broken direct "C:\Program Files\WindowsApps\..." WhatsApp paths to shell:AppsFolder URI
      if (
        (/whatsapp/i.test(tool.id) || /whatsapp/i.test(tool.name)) &&
        (!tool.path || /\\Program Files\\WindowsApps\\/i.test(tool.path) || (!/^shell:AppsFolder\\/i.test(tool.path) && !fs.existsSync(tool.path)))
      ) {
        const wa = detectWhatsAppPath();
        if (wa?.path) return { ...tool, path: wa.path };
      }
      if (tool.path && (/^shell:AppsFolder\\/i.test(tool.path) || fs.existsSync(tool.path))) {
        return tool;
      }
      if (tool.kind === 'putty' && detected.putty) return { ...tool, path: detected.putty };
      if (tool.kind === 'winbox4' && detected.winbox4) return { ...tool, path: detected.winbox4 };
      if (tool.kind === 'winbox3' && detected.winbox3) return { ...tool, path: detected.winbox3 };
      if (tool.kind === 'thedude' && detected.thedude) return { ...tool, path: detected.thedude };
      if (tool.kind === 'anydesk' && detected.anydesk) return { ...tool, path: detected.anydesk };
      if (/whatsapp/i.test(tool.id) || /whatsapp/i.test(tool.name)) {
        const wa = detectWhatsAppPath();
        if (wa?.path) return { ...tool, path: wa.path };
      }
      return tool;
    });

    this.update({ tools: updatedTools });
    return this.config.tools;
  }

  public recordRecentTarget(address: string, toolId: string, protocol?: 'ssh' | 'telnet' | 'http' | 'https'): AppConfig {
    const cleaned = address.trim();
    if (!cleaned) return this.config;
    const filtered = this.config.recentTargets.filter(
      (item) => !(item.address.toLowerCase() === cleaned.toLowerCase() && item.toolId === toolId),
    );
    const nextRecent = [{ address: cleaned, toolId, protocol, timestamp: Date.now() }, ...filtered].slice(0, 15);
    return this.update({ recentTargets: nextRecent });
  }
}
