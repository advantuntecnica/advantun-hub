import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { LocalDriveEntry, LocalDriveRootInfo } from '../shared/types';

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
 * Detects Microsoft Outlook installed on Windows:
 * 1. Custom user-configured path
 * 2. Classic Office Outlook (OUTLOOK.EXE)
 * 3. New Windows 11 Outlook (olk.exe)
 */
export function detectNativeOutlookPath(customPath?: string): string {
  if (customPath && fs.existsSync(customPath)) return customPath;
  if (process.platform !== 'win32') return '';

  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env['LOCALAPPDATA'] || path.join(os.homedir(), 'AppData', 'Local');

  const direct = firstExisting([
    path.join(pf, 'Microsoft Office', 'root', 'Office16', 'OUTLOOK.EXE'),
    path.join(pf86, 'Microsoft Office', 'root', 'Office16', 'OUTLOOK.EXE'),
    path.join(pf, 'Microsoft Office', 'Office16', 'OUTLOOK.EXE'),
    path.join(pf86, 'Microsoft Office', 'Office16', 'OUTLOOK.EXE'),
    path.join(pf, 'Microsoft Office', 'Office15', 'OUTLOOK.EXE'),
    path.join(pf86, 'Microsoft Office', 'Office15', 'OUTLOOK.EXE'),
    path.join(localAppData, 'Microsoft', 'WindowsApps', 'olk.exe'),
  ]);
  if (direct) return direct;

  // Scan WindowsApps for Microsoft.OutlookForWindows_*
  try {
    const winApps = path.join(pf, 'WindowsApps');
    if (fs.existsSync(winApps)) {
      const dirs = fs.readdirSync(winApps).filter((d) => d.startsWith('Microsoft.OutlookForWindows_'));
      for (const d of dirs) {
        const candidate = path.join(winApps, d, 'olk.exe');
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  } catch {
    // WindowsApps may deny listing; ignore cleanly
  }

  // Fallback for Windows 11 New Outlook via AppxPackage (when WindowsApps folder is restricted)
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        "$p = Get-AppxPackage -Name 'Microsoft.OutlookForWindows' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { Write-Output ($p.PackageFamilyName + '|' + $p.InstallLocation) }",
      ],
      { encoding: 'utf-8', windowsHide: true, timeout: 3500 },
    ).trim();
    if (out) {
      const [pfn, loc] = out.split('|');
      if (loc) {
        const cand = path.join(loc.trim(), 'olk.exe');
        if (fs.existsSync(cand)) return cand;
      }
      if (pfn && pfn.trim()) {
        return `shell:AppsFolder\\${pfn.trim()}!Microsoft.OutlookforWindows`;
      }
    }
  } catch {
    // ignore
  }

  return '';
}

/**
 * Detects WhatsApp Desktop on both Windows 10 and Windows 11:
 * 1. Windows 11 / Store App Execution Alias (%LOCALAPPDATA%\Microsoft\WindowsApps\WhatsApp.exe)
 * 2. Classic Windows 10 Squirrel installer (%LOCALAPPDATA%\WhatsApp\WhatsApp.exe or app-*\WhatsApp.exe)
 * 3. Program Files / Local Programs
 * 4. Microsoft Store MSIX package via Get-AppxPackage (*WhatsApp*)
 */
export function detectWhatsAppPath(): { path: string; source: string } | null {
  if (process.platform !== 'win32') return null;

  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env['LOCALAPPDATA'] || path.join(os.homedir(), 'AppData', 'Local');

  const winAppsAlias = path.join(localAppData, 'Microsoft', 'WindowsApps', 'WhatsApp.exe');
  if (fs.existsSync(winAppsAlias)) {
    return { path: winAppsAlias, source: 'WindowsApps (Win10/11 Store)' };
  }

  const directCandidates = [
    path.join(localAppData, 'WhatsApp', 'WhatsApp.exe'),
    path.join(localAppData, 'Programs', 'WhatsApp', 'WhatsApp.exe'),
    path.join(pf, 'WhatsApp', 'WhatsApp.exe'),
    path.join(pf86, 'WhatsApp', 'WhatsApp.exe'),
  ];
  const direct = firstExisting(directCandidates);
  if (direct) {
    return { path: direct, source: 'Desktop (.exe)' };
  }

  // Squirrel versioned folders (%LOCALAPPDATA%\WhatsApp\app-2.x.x\WhatsApp.exe)
  try {
    const waBase = path.join(localAppData, 'WhatsApp');
    if (fs.existsSync(waBase)) {
      const appDirs = fs
        .readdirSync(waBase, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith('app-'))
        .map((d) => d.name)
        .sort()
        .reverse();
      for (const d of appDirs) {
        const cand = path.join(waBase, d, 'WhatsApp.exe');
        if (fs.existsSync(cand)) {
          return { path: cand, source: 'Desktop (Win10)' };
        }
      }
    }
  } catch {
    // ignore
  }

  // Microsoft Store MSIX package (Windows 10 & Windows 11)
  // IMPORTANT: Never return a direct path inside "C:\Program Files\WindowsApps\..." because Windows blocks
  // direct spawn() of MSIX executables without AppContainer activation (EACCES / package identity error).
  // Always return "shell:AppsFolder\<PackageFamilyName>!<AppId>" which Explorer activates cleanly on Win10 & Win11!
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        "$p = Get-AppxPackage -Name '*WhatsApp*' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { $appId = 'App'; $m = Join-Path $p.InstallLocation 'AppxManifest.xml'; if (Test-Path $m) { try { $id = ([xml](Get-Content $m -Raw)).Package.Applications.Application[0].Id; if (-not $id) { $id = ([xml](Get-Content $m -Raw)).Package.Applications.Application.Id }; if ($id) { $appId = $id } } catch {} }; Write-Output ($p.PackageFamilyName + '!' + $appId) }",
      ],
      { encoding: 'utf-8', windowsHide: true, timeout: 4500 },
    ).trim();
    if (out && out.includes('!')) {
      return {
        path: `shell:AppsFolder\\${out}`,
        source: 'Microsoft Store (Win10/11)',
      };
    }
  } catch {
    // ignore
  }

  return null;
}

export function isShellAppsFolderUri(targetPath?: string | null): boolean {
  const trimmed = (targetPath || '').trim();
  return /^shell:AppsFolder\\.+$/i.test(trimmed);
}

/**
 * If a user selected a direct .exe inside "C:\Program Files\WindowsApps\<PackageFullName>\...",
 * resolves it to its proper "shell:AppsFolder\<PackageFamilyName>!<AppId>" activation URI
 * so Windows 10/11 can launch it cleanly without EACCES / MSIX package identity errors.
 */
export function resolveWindowsAppsExeToShellUri(exePath: string): string | null {
  if (process.platform !== 'win32') return null;
  const trimmed = (exePath || '').trim();
  if (!/\\Program Files\\WindowsApps\\/i.test(trimmed)) return null;
  try {
    const parts = trimmed.split(/\\Program Files\\WindowsApps\\/i);
    const pkgFolder = (parts[1] || '').split('\\')[0];
    if (!pkgFolder) return null;
    const safeFolder = pkgFolder.replace(/'/g, "''");
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        `$p = Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { $_.PackageFullName -eq '${safeFolder}' } | Select-Object -First 1; if ($p) { $appId = 'App'; $m = Join-Path $p.InstallLocation 'AppxManifest.xml'; if (Test-Path $m) { try { $xml = [xml](Get-Content $m -Raw); $id = $xml.Package.Applications.Application.Id; if ($id -is [array]) { $id = $id[0] }; if ($id) { $appId = $id } } catch {} }; Write-Output ($p.PackageFamilyName + '!' + $appId) }`,
      ],
      { encoding: 'utf-8', windowsHide: true, timeout: 4500 },
    ).trim();
    if (out && out.includes('!')) {
      return `shell:AppsFolder\\${out}`;
    }
  } catch {
    // ignore
  }
  if (/whatsapp/i.test(trimmed)) {
    const wa = detectWhatsAppPath();
    if (wa?.path && /^shell:AppsFolder\\/i.test(wa.path)) return wa.path;
  }
  return null;
}

export function detectGoogleDriveDesktopExe(): string {
  if (process.platform !== 'win32') return '';
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const baseDirs = [
    path.join(pf, 'Google', 'Drive File Stream'),
    path.join(pf86, 'Google', 'Drive File Stream'),
  ];
  for (const base of baseDirs) {
    try {
      if (!fs.existsSync(base)) continue;
      const direct = path.join(base, 'GoogleDriveFS.exe');
      if (fs.existsSync(direct)) return direct;
      const subdirs = fs
        .readdirSync(base, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse();
      for (const sub of subdirs) {
        const cand = path.join(base, sub, 'GoogleDriveFS.exe');
        if (fs.existsSync(cand)) return cand;
      }
    } catch {
      // ignore
    }
  }
  return '';
}

/**
 * Auto-detects Google Drive for Desktop mounted drives (e.g. G:\Mi unidad, G:\My Drive, Shared Drives)
 * or Linux GVFS / local Google Drive folders, or a user-selected custom local Drive folder.
 */
export function detectLocalGoogleDrive(customRoot?: string): LocalDriveRootInfo {
  const driveAppPath = detectGoogleDriveDesktopExe() || undefined;
  const allRoots: Array<{ path: string; label: string }> = [];
  const seen = new Set<string>();

  const pushRoot = (p: string, label: string) => {
    const key = p.toLowerCase();
    if (seen.has(key)) return;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
        seen.add(key);
        allRoots.push({ path: p, label });
      }
    } catch {
      // ignore inaccessible drives
    }
  };

  if (customRoot) {
    pushRoot(customRoot, `${path.basename(customRoot) || customRoot} (Personalizada)`);
  }

  if (process.platform === 'win32') {
    // Scan drive letters D: through Z: for Google Drive for Desktop mounts
    const letters = 'GHIJKLMNOPQRSTUVWXYZDEF'.split('');
    const myDriveNames = ['Mi unidad', 'My Drive', 'Meu Drive'];
    const sharedNames = ['Unidades compartidas', 'Shared drives', 'Drives compartilhados'];

    for (const letter of letters) {
      const root = `${letter}:\\`;
      try {
        if (!fs.existsSync(root)) continue;
        let matched = false;
        for (const name of myDriveNames) {
          const full = path.join(root, name);
          if (fs.existsSync(full)) {
            pushRoot(full, `${letter}:\\${name}`);
            matched = true;
          }
        }
        for (const name of sharedNames) {
          const full = path.join(root, name);
          if (fs.existsSync(full)) {
            pushRoot(full, `${letter}:\\${name}`);
            matched = true;
          }
        }
        if (matched) {
          pushRoot(root, `Google Drive (${letter}:\\)`);
        }
      } catch {
        // ignore
      }
    }
  } else if (process.platform === 'linux') {
    // Check GNOME Online Accounts GVFS mounts (/run/user/<uid>/gvfs/google-drive:...)
    try {
      const uid = typeof process.getuid === 'function' ? process.getuid() : null;
      if (uid !== null) {
        const gvfsDir = `/run/user/${uid}/gvfs`;
        if (fs.existsSync(gvfsDir)) {
          for (const entry of fs.readdirSync(gvfsDir)) {
            if (entry.startsWith('google-drive:')) {
              pushRoot(path.join(gvfsDir, entry), `Google Drive (${entry})`);
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // Also check classic user profile Google Drive folder
  const home = os.homedir();
  for (const cand of [path.join(home, 'Google Drive'), path.join(home, 'My Drive'), path.join(home, 'Mi unidad')]) {
    pushRoot(cand, path.basename(cand));
  }

  if (allRoots.length === 0) {
    return {
      available: false,
      rootPath: '',
      label: 'Google Drive',
      allRoots: [],
      driveAppPath,
    };
  }

  const primary = allRoots[0];
  const driveLetterMatch = primary.path.match(/^([A-Z]):\\/i);
  return {
    available: true,
    rootPath: primary.path,
    driveLetter: driveLetterMatch ? `${driveLetterMatch[1].toUpperCase()}:` : undefined,
    label: primary.label,
    allRoots,
    driveAppPath,
  };
}

export function listLocalDriveDir(dirPath: string): {
  ok: boolean;
  currentPath: string;
  entries: LocalDriveEntry[];
  error?: string;
} {
  try {
    if (!dirPath || !fs.existsSync(dirPath)) {
      return { ok: false, currentPath: dirPath || '', entries: [], error: 'La carpeta no existe o Google Drive no está montado.' };
    }
    const raw = fs.readdirSync(dirPath, { withFileTypes: true });
    const entries: LocalDriveEntry[] = [];
    for (const d of raw) {
      const name = d.name;
      if (!name || name.startsWith('.') || name.toLowerCase() === 'desktop.ini' || name.toLowerCase() === 'thumbs.db') {
        continue;
      }
      const fullPath = path.join(dirPath, name);
      try {
        const st = fs.statSync(fullPath);
        const isDirectory = st.isDirectory();
        entries.push({
          name,
          path: fullPath,
          isDirectory,
          sizeBytes: isDirectory ? 0 : st.size,
          modifiedAt: st.mtimeMs || 0,
          ext: isDirectory ? '' : path.extname(name).replace(/^\./, '').toLowerCase(),
        });
      } catch {
        // skip unreadable virtual files
      }
    }

    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

    return { ok: true, currentPath: dirPath, entries };
  } catch (err) {
    return {
      ok: false,
      currentPath: dirPath,
      entries: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function searchLocalDrive(
  query: string,
  rootPath: string,
  maxResults = 80,
): { ok: boolean; entries: LocalDriveEntry[]; error?: string } {
  const q = (query || '').trim().toLowerCase();
  if (!q || !rootPath || !fs.existsSync(rootPath)) {
    return { ok: true, entries: [] };
  }

  const results: LocalDriveEntry[] = [];
  const queue: Array<{ dir: string; depth: number }> = [{ dir: rootPath, depth: 0 }];
  let visitedDirs = 0;

  while (queue.length > 0 && results.length < maxResults && visitedDirs < 350) {
    const cur = queue.shift()!;
    visitedDirs++;
    let items: fs.Dirent[];
    try {
      items = fs.readdirSync(cur.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const d of items) {
      const name = d.name;
      if (!name || name.startsWith('.') || name.toLowerCase() === 'desktop.ini') continue;
      const fullPath = path.join(cur.dir, name);
      const isDir = d.isDirectory();
      if (name.toLowerCase().includes(q)) {
        try {
          const st = fs.statSync(fullPath);
          results.push({
            name,
            path: fullPath,
            isDirectory: isDir,
            sizeBytes: isDir ? 0 : st.size,
            modifiedAt: st.mtimeMs || 0,
            ext: isDir ? '' : path.extname(name).replace(/^\./, '').toLowerCase(),
          });
        } catch {
          // ignore
        }
        if (results.length >= maxResults) break;
      }
      if (isDir && cur.depth < 4) {
        queue.push({ dir: fullPath, depth: cur.depth + 1 });
      }
    }
  }

  return { ok: true, entries: results };
}
