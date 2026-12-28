import { spawn } from 'child_process';
import crypto from 'crypto';
import { app, shell } from 'electron';
import fs from 'fs';
import http from 'http';
import https from 'https';
import os from 'os';
import path from 'path';
import { tr } from '../shared/i18n';
import type { AppLanguage, AppToastEvent, AppUpdateInfo, AppUpdateState } from '../shared/types';

/** Permanent Google Drive file ID of `latest.json` inside the public `Advantun Hub Releases` folder. */
export const DRIVE_MANIFEST_FILE_ID = '1LPLxlCLo_4Ek_Ub4pxxz9VmE074ulj5C';
/** Permanent Google Drive folder ID of `Advantun Hub Releases`. */
export const DRIVE_RELEASES_FOLDER_ID = '1o8lLD3YBTq7InP2zp3Lo2aTl2f29YeoK';
export const DRIVE_RELEASES_URL = `https://drive.google.com/drive/folders/${DRIVE_RELEASES_FOLDER_ID}`;

interface PlatformManifestEntry {
  fileId?: string;
  fileName?: string;
  downloadUrl?: string;
  sizeBytes?: number;
  sha256?: string;
}

interface DriveManifest extends Partial<AppUpdateInfo> {
  platforms?: {
    win32?: PlatformManifestEntry;
    linuxDeb?: PlatformManifestEntry;
    linuxAppImage?: PlatformManifestEntry;
  };
}

const CHECK_INITIAL_DELAY_MS = 8_000;
const CHECK_INTERVAL_MS = 3 * 60 * 1000; // every 3 minutes
const MAX_REDIRECTS = 8;

export function buildDriveDownloadUrl(fileId: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
}

export function extractDriveFileIdFromUrl(url: string): string {
  const raw = (url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const qId = parsed.searchParams.get('id');
    if (qId && qId.trim()) return qId.trim();
    const pathMatch = parsed.pathname.match(/\/d\/([A-Za-z0-9_-]+)/);
    if (pathMatch) return pathMatch[1];
  } catch {
    const match = raw.match(/[?&]id=([A-Za-z0-9_-]+)/) || raw.match(/\/d\/([A-Za-z0-9_-]+)/);
    if (match) return match[1];
  }
  return '';
}

function parseSemver(v: string): [number, number, number] {
  const clean = (v || '').trim().replace(/^v/i, '');
  const parts = clean.split('.').map((n) => parseInt(n, 10));
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0,
  ];
}

export function isNewerVersion(remote: string, current: string): boolean {
  const r = parseSemver(remote);
  const c = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (r[i] > c[i]) return true;
    if (r[i] < c[i]) return false;
  }
  return false;
}

function getRequest(url: string, redirects = 0): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    if (redirects > MAX_REDIRECTS) {
      reject(new Error('Too many HTTP redirects'));
      return;
    }
    const parsed = new URL(url);
    const mod = parsed.protocol === 'http:' ? http : https;
    const req = mod.get(
      {
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'User-Agent': 'AdvantunHub-Updater/3.0',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
        timeout: 25_000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          getRequest(nextUrl, redirects + 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status}`));
          return;
        }
        resolve(res);
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
  });
}

function fetchText(url: string): Promise<string> {
  return getRequest(url).then(
    (res) =>
      new Promise<string>((resolve, reject) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        res.on('error', reject);
      }),
  );
}

function decodeHtmlAttr(val: string): string {
  return val
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseHtmlAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(tag)) !== null) {
    attrs[m[1].toLowerCase()] = decodeHtmlAttr(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

export function extractDriveConfirmUrl(html: string, fallbackFileId: string): string | null {
  // Prioritize id="download-form" if present, otherwise inspect all <form> tags
  const forms: Array<{ attrs: Record<string, string>; body: string }> = [];
  const formRegex = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let fm: RegExpExecArray | null;
  while ((fm = formRegex.exec(html)) !== null) {
    forms.push({ attrs: parseHtmlAttributes(fm[1]), body: fm[2] });
  }

  const orderedForms = [
    ...forms.filter((f) => (f.attrs.id || '').toLowerCase() === 'download-form'),
    ...forms.filter((f) => (f.attrs.id || '').toLowerCase() !== 'download-form'),
  ];

  for (const form of orderedForms) {
    const action = form.attrs.action;
    if (!action) continue;
    let url: URL;
    try {
      url = new URL(action, 'https://drive.usercontent.google.com/download');
    } catch {
      continue;
    }

    const inputRegex = /<input\b([^>]*)>/gi;
    let im: RegExpExecArray | null;
    while ((im = inputRegex.exec(form.body)) !== null) {
      const iAttrs = parseHtmlAttributes(im[1]);
      if (iAttrs.name && iAttrs.value !== undefined) {
        url.searchParams.set(iAttrs.name, iAttrs.value);
      }
    }

    if (!url.searchParams.get('id') && fallbackFileId) {
      url.searchParams.set('id', fallbackFileId);
    }
    if (!url.searchParams.get('export')) {
      url.searchParams.set('export', 'download');
    }
    if (!url.searchParams.get('confirm')) {
      url.searchParams.set('confirm', 't');
    }
    return url.toString();
  }

  const confirmMatch = html.match(/confirm=([0-9A-Za-z_-]+)/i);
  if (confirmMatch && fallbackFileId) {
    const url = new URL('https://drive.usercontent.google.com/download');
    url.searchParams.set('id', fallbackFileId);
    url.searchParams.set('export', 'download');
    url.searchParams.set('confirm', confirmMatch[1]);
    return url.toString();
  }

  return null;
}

export class DriveAutoUpdater {
  private state: AppUpdateState;
  private initTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private notifiedVersion: string | null = null;
  private isDownloading = false;

  constructor(
    private getLanguage: () => AppLanguage,
    private onStateChanged: (state: AppUpdateState) => void,
    private onToast: (toast: AppToastEvent) => void,
    private onBeforeQuit: () => void,
  ) {
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
    const appImagePath = process.env.APPIMAGE || '';
    const isLinux = process.platform === 'linux';
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion() || '1.0.0',
      availableUpdate: null,
      progressPercent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      targetInstallPath: isLinux
        ? appImagePath || path.join(app.getPath('downloads'), 'advantun-hub.deb')
        : portableExe || path.join(app.getPath('downloads'), 'Advantun Hub.exe'),
      isPortable: Boolean(portableExe || appImagePath),
    };
  }

  private resolveTargetInstallPath(info?: AppUpdateInfo | null): string {
    if (process.platform === 'linux') {
      const appImagePath = process.env.APPIMAGE || '';
      if (appImagePath && info?.fileName?.toLowerCase().endsWith('.appimage')) {
        return appImagePath;
      }
      const fileName = info?.fileName || (info?.version ? `advantun-hub_${info.version}_amd64.deb` : 'advantun-hub.deb');
      return path.join(app.getPath('downloads'), fileName);
    }
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
    if (portableExe) return portableExe;
    const isMsi = Boolean(info?.fileName?.toLowerCase().endsWith('.msi'));
    if (isMsi) {
      return path.dirname(app.getPath('exe'));
    }
    const fileName = info?.fileName || (info?.version ? `Advantun Hub ${info.version}.exe` : 'Advantun Hub.exe');
    return path.join(app.getPath('downloads'), fileName);
  }

  public getState(): AppUpdateState {
    return { ...this.state };
  }

  private setState(patch: Partial<AppUpdateState>): void {
    this.state = { ...this.state, ...patch };
    this.onStateChanged(this.getState());
  }

  public startBackgroundPolling(): void {
    this.stop();
    this.initTimer = setTimeout(() => {
      void this.checkForUpdates(false);
    }, CHECK_INITIAL_DELAY_MS);
    this.pollTimer = setInterval(() => {
      void this.checkForUpdates(false);
    }, CHECK_INTERVAL_MS);
  }

  public stop(): void {
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private pickPlatformFromManifest(manifest: DriveManifest): AppUpdateInfo | null {
    const versionStr = (manifest.version || '').trim().replace(/^v/i, '');
    if (!versionStr) return null;

    let entry: PlatformManifestEntry | undefined;
    if (process.platform === 'linux') {
      const isAppImage = Boolean(process.env.APPIMAGE);
      const appImage = manifest.platforms?.linuxAppImage;
      const deb = manifest.platforms?.linuxDeb;
      if (isAppImage && appImage) {
        entry = appImage;
      } else if (deb) {
        entry = deb;
      } else if (appImage) {
        entry = appImage;
      } else if (
        manifest.fileName &&
        /\.(deb|appimage)$/i.test(manifest.fileName) &&
        (manifest.fileId || manifest.downloadUrl)
      ) {
        entry = {
          fileId: manifest.fileId,
          fileName: manifest.fileName,
          downloadUrl: manifest.downloadUrl,
          sizeBytes: manifest.sizeBytes,
          sha256: manifest.sha256,
        };
      }
    } else {
      entry = manifest.platforms?.win32;
      if (!entry && (manifest.fileId || manifest.downloadUrl)) {
        entry = {
          fileId: manifest.fileId,
          fileName: manifest.fileName || `Advantun Hub ${versionStr}.msi`,
          downloadUrl: manifest.downloadUrl,
          sizeBytes: manifest.sizeBytes,
          sha256: manifest.sha256,
        };
      }
    }

    if (!entry) return null;

    const rawUrl = (entry.downloadUrl || '').trim();
    const fileId = (entry.fileId || extractDriveFileIdFromUrl(rawUrl) || '').trim();
    const fileName = (
      entry.fileName ||
      (process.platform === 'linux' ? '' : `Advantun Hub ${versionStr}.msi`)
    ).trim();
    const downloadUrl = (rawUrl || (fileId ? buildDriveDownloadUrl(fileId) : '')).trim();

    if (!fileName || !downloadUrl) return null;

    const matchedTopLevelSha =
      manifest.sha256 &&
      (!manifest.fileName || manifest.fileName.toLowerCase() === fileName.toLowerCase())
        ? manifest.sha256
        : undefined;

    return {
      version: versionStr,
      shortVersion: manifest.shortVersion || versionStr,
      fileId: fileId || `drive:${versionStr}:${fileName}`,
      fileName,
      downloadUrl,
      sizeBytes: typeof entry.sizeBytes === 'number' ? entry.sizeBytes : manifest.sizeBytes,
      sha256: entry.sha256 || matchedTopLevelSha,
      notes: typeof manifest.notes === 'string' && manifest.notes.trim() ? manifest.notes : undefined,
      publishedAt: typeof manifest.publishedAt === 'string' ? manifest.publishedAt : undefined,
    };
  }

  public async checkForUpdates(manual = false): Promise<AppUpdateState> {
    if (this.isDownloading || this.state.status === 'installing') {
      return this.getState();
    }

    const lang = this.getLanguage();
    this.setState({ status: 'checking', error: undefined });

    const ts = Date.now();
    const urls = [
      `https://drive.usercontent.google.com/download?id=${DRIVE_MANIFEST_FILE_ID}&export=download&confirm=t&_t=${ts}`,
      `https://drive.google.com/uc?export=download&id=${DRIVE_MANIFEST_FILE_ID}&_t=${ts}`,
    ];

    let parsed: AppUpdateInfo | null = null;
    let lastErr = '';

    for (const url of urls) {
      try {
        const raw = await fetchText(url);
        const trimmed = raw.trim();
        if (!trimmed.startsWith('{')) {
          lastErr = 'Manifest response is not JSON';
          continue;
        }
        const manifest = JSON.parse(trimmed) as DriveManifest;
        const candidate = this.pickPlatformFromManifest(manifest);
        if (candidate) {
          parsed = candidate;
          break;
        }
        lastErr = 'No compatible installer entry in manifest';
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }

    if (!parsed) {
      const errMsg = tr(
        lang,
        `No se pudo verificar actualizaciones en Google Drive (${lastErr || 'sin conexión'}).`,
        `Could not check Google Drive for updates (${lastErr || 'offline'}).`,
      );
      this.setState({
        status: manual ? 'error' : 'idle',
        error: manual ? errMsg : undefined,
        lastCheckedAt: Date.now(),
      });
      return this.getState();
    }

    const current = this.state.currentVersion;
    if (isNewerVersion(parsed.version, current)) {
      const displayVer = parsed.shortVersion ? `v${parsed.shortVersion}` : `v${parsed.version}`;
      this.setState({
        status: 'available',
        availableUpdate: parsed,
        progressPercent: 0,
        downloadedBytes: 0,
        totalBytes: parsed.sizeBytes || 0,
        targetInstallPath: this.resolveTargetInstallPath(parsed),
        lastCheckedAt: Date.now(),
        error: undefined,
      });

      if (manual || this.notifiedVersion !== parsed.version) {
        this.notifiedVersion = parsed.version;
        this.onToast({
          id: `app-update-${parsed.version}-${Date.now()}`,
          type: 'info',
          title: tr(
            lang,
            `Nueva versión disponible: Advantun Hub ${displayVer}`,
            `New version available: Advantun Hub ${displayVer}`,
          ),
          message:
            parsed.notes ||
            tr(
              lang,
              'Hacé clic para descargar, instalar y reiniciar automáticamente.',
              'Click to download, install and restart automatically.',
            ),
          actionLabel: tr(lang, 'Descargar y actualizar', 'Download & update'),
          actionType: 'start-app-update',
        });
      }
    } else {
      this.setState({
        status: 'up-to-date',
        availableUpdate: null,
        lastCheckedAt: Date.now(),
        error: undefined,
      });
      if (manual) {
        this.onToast({
          id: `app-uptodate-${Date.now()}`,
          type: 'success',
          title: tr(lang, 'Advantun Hub está actualizado', 'Advantun Hub is up to date'),
          message: tr(lang, `Tenés instalada la última versión (v${current}).`, `You are running the latest version (v${current}).`),
        });
      }
    }

    return this.getState();
  }

  public async downloadUpdate(): Promise<{ ok: boolean; error?: string }> {
    const info = this.state.availableUpdate;
    const lang = this.getLanguage();
    if (!info) {
      return { ok: false, error: tr(lang, 'No hay ninguna actualización disponible.', 'No update available.') };
    }
    if (this.isDownloading) {
      return { ok: true };
    }

    this.isDownloading = true;
    const lowerName = info.fileName.toLowerCase();
    const isMsi = lowerName.endsWith('.msi');
    const isDeb = lowerName.endsWith('.deb');
    const isAppImage = lowerName.endsWith('.appimage');
    const ext = isMsi ? 'msi' : isDeb ? 'deb' : isAppImage ? 'AppImage' : 'exe';
    const tempPath = path.join(os.tmpdir(), `AdvantunHub-Update-${info.version}-${Date.now()}.${ext}`);
    this.setState({
      status: 'downloading',
      progressPercent: 0,
      downloadedBytes: 0,
      totalBytes: info.sizeBytes || 0,
      error: undefined,
    });

    try {
      await this.downloadFileFromDrive(info.downloadUrl, info.fileId, tempPath, info.sizeBytes || 0);

      // Verify binary header: OLE2 for .msi, '!<arch>\n' for .deb, ELF for .AppImage, PE ('MZ') for .exe
      const fd = fs.openSync(tempPath, 'r');
      const header = Buffer.alloc(8);
      fs.readSync(fd, header, 0, 8, 0);
      fs.closeSync(fd);
      const validHeader = isMsi
        ? header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 && header[3] === 0xe0
        : isDeb
          ? header.toString('ascii', 0, 8) === '!<arch>\n'
          : isAppImage
            ? header[0] === 0x7f && header[1] === 0x45 && header[2] === 0x4c && header[3] === 0x46
            : header[0] === 0x4d && header[1] === 0x5a;
      if (!validHeader) {
        throw new Error(
          tr(
            lang,
            `El archivo descargado no es un instalador .${ext} válido (verificá que el enlace público de Google Drive esté habilitado).`,
            `Downloaded file is not a valid .${ext} installer (verify the Google Drive public link is enabled).`,
          ),
        );
      }

      // Verify SHA-256 if provided in manifest
      if (info.sha256) {
        const hash = await this.computeSha256(tempPath);
        if (hash.toLowerCase() !== info.sha256.trim().toLowerCase()) {
          throw new Error(
            tr(
              lang,
              'Error de integridad (SHA-256 no coincide). Reintentá la descarga.',
              'Integrity check failed (SHA-256 mismatch). Please retry.',
            ),
          );
        }
      }

      this.isDownloading = false;
      const targetPath = this.resolveTargetInstallPath(info);
      this.setState({
        status: 'downloaded',
        progressPercent: 100,
        downloadedPath: tempPath,
        targetInstallPath: targetPath,
        error: undefined,
      });

      this.onToast({
        id: `app-update-ready-${Date.now()}`,
        type: 'success',
        title: tr(lang, `Advantun Hub v${info.version} listo para instalar`, `Advantun Hub v${info.version} ready to install`),
        message: tr(
          lang,
          `Destino: ${targetPath}. Al instalar se aplicará la nueva versión automáticamente.`,
          `Target: ${targetPath}. Installing will apply the new version automatically.`,
        ),
        actionLabel: tr(lang, 'Instalar y reiniciar', 'Install & restart'),
        actionType: 'install-app-update',
      });

      return { ok: true };
    } catch (err) {
      this.isDownloading = false;
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {}
      const msg = err instanceof Error ? err.message : String(err);
      this.setState({
        status: 'error',
        error: msg,
      });
      this.onToast({
        id: `app-update-err-${Date.now()}`,
        type: 'error',
        title: tr(lang, 'Error al descargar actualización', 'Update download failed'),
        message: msg,
      });
      return { ok: false, error: msg };
    }
  }

  private async downloadFileFromDrive(
    url: string,
    fileId: string,
    destPath: string,
    expectedSize: number,
    allowHtmlRetry = true,
  ): Promise<void> {
    const res = await getRequest(url);
    const contentType = String(res.headers['content-type'] || '').toLowerCase();

    if (contentType.includes('text/html')) {
      if (allowHtmlRetry) {
        const html = await new Promise<string>((resolve, reject) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
          res.on('error', reject);
        });
        const confirmUrl = extractDriveConfirmUrl(html, extractDriveFileIdFromUrl(url) || fileId);
        if (confirmUrl) {
          return this.downloadFileFromDrive(confirmUrl, fileId, destPath, expectedSize, false);
        }
      } else {
        res.resume();
      }
      throw new Error('Google Drive returned HTML instead of the installer file (verify public link permissions).');
    }

    const headerLen = parseInt(String(res.headers['content-length'] || '0'), 10);
    const totalBytes = headerLen > 0 ? headerLen : expectedSize;
    let downloadedBytes = 0;
    let lastEmit = 0;

    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(destPath);
      res.on('data', (chunk: Buffer) => {
        downloadedBytes += chunk.length;
        const now = Date.now();
        if (now - lastEmit >= 220) {
          lastEmit = now;
          const pct = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
          this.setState({
            progressPercent: pct,
            downloadedBytes,
            totalBytes,
          });
        }
      });
      res.pipe(out);
      out.on('finish', () => {
        out.close();
        resolve();
      });
      out.on('error', reject);
      res.on('error', reject);
    });
  }

  private computeSha256(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  public async installAndRestart(): Promise<{ ok: boolean; error?: string }> {
    const downloadedPath = this.state.downloadedPath;
    const info = this.state.availableUpdate;
    const lang = this.getLanguage();

    if (!downloadedPath || !fs.existsSync(downloadedPath) || !info) {
      return {
        ok: false,
        error: tr(lang, 'Primero descargá la actualización.', 'Download the update first.'),
      };
    }

    this.setState({ status: 'installing' });

    if (process.platform === 'linux') {
      const lowerPath = downloadedPath.toLowerCase();
      const targetPath = this.resolveTargetInstallPath(info);
      const appImagePath = process.env.APPIMAGE || '';

      if (lowerPath.endsWith('.appimage') && appImagePath) {
        const stamp = Date.now();
        const shPath = path.join(os.tmpdir(), `advantun-apply-update-${stamp}.sh`);
        const escSh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
        const script = [
          '#!/bin/sh',
          `PID=${process.pid}`,
          'for i in $(seq 1 80); do',
          '  kill -0 "$PID" 2>/dev/null || break',
          '  sleep 0.25',
          'done',
          'sleep 0.4',
          `chmod +x ${escSh(downloadedPath)}`,
          `mv -f ${escSh(downloadedPath)} ${escSh(appImagePath)} || cp -f ${escSh(downloadedPath)} ${escSh(appImagePath)}`,
          `chmod +x ${escSh(appImagePath)}`,
          `nohup ${escSh(appImagePath)} >/dev/null 2>&1 &`,
          `rm -f ${escSh(shPath)}`,
        ].join('\n');
        fs.writeFileSync(shPath, script, { encoding: 'utf-8', mode: 0o755 });
        const child = spawn('/bin/sh', [shPath], { detached: true, stdio: 'ignore' });
        child.unref();
        this.onBeforeQuit();
        setTimeout(() => app.exit(0), 220);
        return { ok: true };
      }

      try {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        if (downloadedPath !== targetPath) {
          fs.copyFileSync(downloadedPath, targetPath);
          try {
            fs.unlinkSync(downloadedPath);
          } catch {}
        }
        if (lowerPath.endsWith('.appimage')) {
          fs.chmodSync(targetPath, 0o755);
        }
        const openErr = await shell.openPath(targetPath);
        if (openErr) {
          shell.showItemInFolder(targetPath);
        }
        this.setState({ status: 'downloaded', downloadedPath: targetPath, targetInstallPath: targetPath });
        this.onToast({
          id: `app-update-linux-${Date.now()}`,
          type: 'info',
          title: tr(lang, `Instalador Linux listo (v${info.version})`, `Linux installer ready (v${info.version})`),
          message: lowerPath.endsWith('.deb')
            ? tr(
                lang,
                `Guardado en ${targetPath}. Instalalo desde el instalador gráfico o con: sudo apt install "${targetPath}"`,
                `Saved to ${targetPath}. Install via Software Center or run: sudo apt install "${targetPath}"`,
              )
            : tr(lang, `Guardado y listo para ejecutar: ${targetPath}`, `Saved and ready to run: ${targetPath}`),
        });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.setState({ status: 'error', error: msg });
        return { ok: false, error: msg };
      }
    }

    const isMsi = downloadedPath.toLowerCase().endsWith('.msi');
    const currentExe = app.getPath('exe');
    const targetExe = this.resolveTargetInstallPath(info);
    const targetDir = path.dirname(targetExe);
    const fallbackExe = path.join(targetDir, info.fileName || `Advantun Hub ${info.version}.exe`);

    const stamp = Date.now();
    const scriptPath = path.join(os.tmpdir(), `advantun-apply-update-${stamp}.ps1`);
    const vbsPath = path.join(os.tmpdir(), `advantun-launch-updater-${stamp}.vbs`);
    const logPath = path.join(os.tmpdir(), 'advantun-updater.log');

    const escPs = (p: string) => p.replace(/'/g, "''");

    const psScript = isMsi
      ? [
          `$ErrorActionPreference = 'Continue'`,
          `$log = '${escPs(logPath)}'`,
          `function Log($m) { Add-Content -LiteralPath $log -Value ("[" + (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "] " + $m) -ErrorAction SilentlyContinue }`,
          `Log "Starting MSI update to v${info.version}. PID=${process.pid} MSI=${downloadedPath}"`,
          `$pidToWait = ${process.pid}`,
          `for ($i = 0; $i -lt 80; $i++) {`,
          `  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }`,
          `  Start-Sleep -Milliseconds 250`,
          `}`,
          `for ($k = 0; $k -lt 40; $k++) {`,
          `  $still = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { ($_.ExecutablePath + '').ToLowerInvariant() -like '*\\advantun hub.exe' }`,
          `  if (-not $still) { break }`,
          `  if ($k -ge 20) { foreach ($p in $still) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } }`,
          `  Start-Sleep -Milliseconds 250`,
          `}`,
          `Start-Sleep -Milliseconds 700`,
          `$msi = '${escPs(downloadedPath)}'`,
          `Log "Running msiexec /i $msi /qb!"`,
          `$proc = Start-Process -FilePath "msiexec.exe" -ArgumentList @('/i', ('"' + $msi + '"'), '/qb!') -Wait -PassThru`,
          `Log "msiexec exited with code $($proc.ExitCode)"`,
          `Start-Sleep -Milliseconds 800`,
          `$candidates = @(`,
          `  '${escPs(currentExe)}',`,
          `  (Join-Path $env:ProgramFiles 'Advantun Hub\\Advantun Hub.exe'),`,
          `  (Join-Path \${env:ProgramFiles(x86)} 'Advantun Hub\\Advantun Hub.exe')`,
          `)`,
          `$launchExe = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1`,
          `if ($launchExe) {`,
          `  Log "Relaunching installed app: $launchExe"`,
          `  Start-Process -FilePath $launchExe -WorkingDirectory (Split-Path -Parent $launchExe)`,
          `}`,
          `Remove-Item -LiteralPath $msi -Force -ErrorAction SilentlyContinue`,
          `Remove-Item -LiteralPath '${escPs(vbsPath)}' -Force -ErrorAction SilentlyContinue`,
          `Remove-Item -LiteralPath '${escPs(scriptPath)}' -Force -ErrorAction SilentlyContinue`,
        ].join('\r\n')
      : [
          `$ErrorActionPreference = 'Continue'`,
          `$log = '${escPs(logPath)}'`,
          `function Log($m) { Add-Content -LiteralPath $log -Value ("[" + (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "] " + $m) -ErrorAction SilentlyContinue }`,
          `Log "Starting update to v${info.version}. PID=${process.pid} SRC=${downloadedPath} DST=${targetExe}"`,
          `$pidToWait = ${process.pid}`,
          `$src = '${escPs(downloadedPath)}'`,
          `$dst = '${escPs(targetExe)}'`,
          `$dstLower = $dst.ToLowerInvariant()`,
          `$fallback = '${escPs(fallbackExe)}'`,
          `$targetDir = '${escPs(targetDir)}'`,
          `for ($i = 0; $i -lt 80; $i++) {`,
          `  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }`,
          `  Start-Sleep -Milliseconds 250`,
          `}`,
          `for ($k = 0; $k -lt 60; $k++) {`,
          `  $stillRunning = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {`,
          `    $p = ($_.ExecutablePath + '').ToLowerInvariant()`,
          `    $p -eq $dstLower -or $p -like '*\\advantun hub.exe'`,
          `  }`,
          `  if (-not $stillRunning) { break }`,
          `  if ($k -ge 24) {`,
          `    foreach ($proc in $stillRunning) {`,
          `      Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue`,
          `    }`,
          `  }`,
          `  Start-Sleep -Milliseconds 300`,
          `}`,
          `Start-Sleep -Milliseconds 1400`,
          `$finalExe = $null`,
          `for ($j = 0; $j -lt 35; $j++) {`,
          `  try {`,
          `    if (Test-Path -LiteralPath $dst) {`,
          `      $fs = [System.IO.File]::Open($dst, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)`,
          `      $fs.Close()`,
          `    }`,
          `    Copy-Item -LiteralPath $src -Destination $dst -Force -ErrorAction Stop`,
          `    $finalExe = $dst`,
          `    break`,
          `  } catch {`,
          `    Start-Sleep -Milliseconds 450`,
          `  }`,
          `}`,
          `if (-not $finalExe) {`,
          `  try {`,
          `    Copy-Item -LiteralPath $src -Destination $fallback -Force -ErrorAction Stop`,
          `    $finalExe = $fallback`,
          `  } catch {`,
          `    $finalExe = $src`,
          `  }`,
          `} else {`,
          `  Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue`,
          `}`,
          `Start-Sleep -Milliseconds 600`,
          `try {`,
          `  Start-Process -FilePath $finalExe -WorkingDirectory $targetDir -ErrorAction Stop`,
          `} catch {`,
          `  Start-Process -FilePath "explorer.exe" -ArgumentList ('"' + $finalExe + '"')`,
          `}`,
          `Remove-Item -LiteralPath '${escPs(vbsPath)}' -Force -ErrorAction SilentlyContinue`,
          `Remove-Item -LiteralPath '${escPs(scriptPath)}' -Force -ErrorAction SilentlyContinue`,
        ].join('\r\n');

    fs.writeFileSync(scriptPath, psScript, 'utf-8');

    // Launch via WScript.Shell so the updater lives completely outside Electron/NSIS's process tree & job object
    const vbsContent = `CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ""${scriptPath.replace(/"/g, '""')}""", 0, False\r\n`;
    fs.writeFileSync(vbsPath, vbsContent, 'utf-8');

    const child = spawn('wscript.exe', ['//B', '//NoLogo', vbsPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    // Cleanly tear down windows & helpers and force-exit Electron so no lingering GPU/renderer process blocks the relaunch
    this.onBeforeQuit();
    setTimeout(() => {
      app.exit(0);
    }, 220);

    return { ok: true };
  }
}
