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

/** GitHub repository for Advantun Hub releases. */
export const GITHUB_RELEASE_REPO = 'advantuntecnica/advantun-hub';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_RELEASE_REPO}/releases`;

interface GitHubUpdaterConfig {
  repo: string;
  token?: string;
}

function loadGitHubUpdaterConfig(): GitHubUpdaterConfig {
  const userDataDir = (() => {
    try {
      return app.getPath('userData');
    } catch {
      return '';
    }
  })();

  const candidates = [
    userDataDir ? path.join(userDataDir, 'updater-config.json') : '',
    path.join(process.resourcesPath || '', 'assets', 'updater-config.json'),
    path.join(__dirname, '..', '..', 'assets', 'updater-config.json'),
    path.join(__dirname, '..', '..', '.github-updater.local.json'),
  ];

  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf-8')) as Partial<GitHubUpdaterConfig>;
        if (parsed && typeof parsed.token === 'string' && parsed.token.trim()) {
          return {
            repo: (parsed.repo || GITHUB_RELEASE_REPO).trim(),
            token: parsed.token.trim(),
          };
        }
      }
    } catch {
      // ignore invalid config
    }
  }

  const envToken = (process.env.ADVANTUN_GITHUB_TOKEN || '').trim();
  return {
    repo: GITHUB_RELEASE_REPO,
    token: envToken || undefined,
  };
}

interface GitHubReleaseAsset {
  id: number;
  name: string;
  url: string;
  size: number;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

interface PlatformManifestEntry {
  fileName?: string;
  assetName?: string;
  downloadUrl?: string;
  sizeBytes?: number;
  sha256?: string;
}

interface ExtendedManifest extends Partial<AppUpdateInfo> {
  assetName?: string;
  platforms?: {
    win32?: PlatformManifestEntry;
    linuxDeb?: PlatformManifestEntry;
    linuxAppImage?: PlatformManifestEntry;
  };
}

const CHECK_INITIAL_DELAY_MS = 8_000;
const CHECK_INTERVAL_MS = 5 * 60 * 1000; // every 5 minutes
const MAX_REDIRECTS = 8;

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

function getRequest(
  url: string,
  redirects = 0,
  extraHeaders?: Record<string, string>,
): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    if (redirects > MAX_REDIRECTS) {
      reject(new Error('Too many HTTP redirects'));
      return;
    }
    const parsed = new URL(url);
    const mod = parsed.protocol === 'http:' ? http : https;
    const headers: Record<string, string> = {
      'User-Agent': 'AdvantunHub-Updater/2.2',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
      ...(extraHeaders || {}),
    };
    const req = mod.get(
      {
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        headers,
        timeout: 25_000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          // CRITICAL: when GitHub redirects a private asset download to S3/objects.githubusercontent.com,
          // drop Authorization so pre-signed S3 URLs don't reject with HTTP 400.
          const nextHost = new URL(nextUrl).hostname.toLowerCase();
          let nextHeaders = extraHeaders;
          if (extraHeaders && nextHost !== parsed.hostname.toLowerCase()) {
            const copy = { ...extraHeaders };
            delete copy['Authorization'];
            delete copy['authorization'];
            nextHeaders = copy;
          }
          getRequest(nextUrl, redirects + 1, nextHeaders).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          if (status === 403 && String(res.headers['x-ratelimit-remaining'] || '') === '0') {
            reject(new Error('HTTP 403 (GitHub API rate limit exceeded)'));
            return;
          }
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

function fetchText(url: string, extraHeaders?: Record<string, string>): Promise<string> {
  return getRequest(url, 0, extraHeaders).then(
    (res) =>
      new Promise<string>((resolve, reject) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        res.on('error', reject);
      }),
  );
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

  private pickPlatformFromManifest(manifest: ExtendedManifest, repo: string): AppUpdateInfo | null {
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
      }
    } else {
      entry = manifest.platforms?.win32;
      if (!entry && manifest.fileName && /\.(msi|exe)$/i.test(manifest.fileName)) {
        entry = {
          fileName: manifest.fileName,
          assetName: manifest.assetName,
          downloadUrl: manifest.downloadUrl,
          sizeBytes: manifest.sizeBytes,
          sha256: manifest.sha256,
        };
      }
    }

    const fileName = (entry?.fileName || entry?.assetName || '').trim();
    const assetName = (entry?.assetName || fileName.replace(/\s+/g, '.')).trim();
    const downloadUrl = (
      entry?.downloadUrl ||
      (assetName ? `https://github.com/${repo}/releases/download/v${versionStr}/${encodeURIComponent(assetName)}` : '')
    ).trim();

    if (!fileName || !downloadUrl) return null;

    const matchedTopLevelSha =
      manifest.sha256 &&
      (!manifest.fileName || manifest.fileName.toLowerCase() === fileName.toLowerCase())
        ? manifest.sha256
        : undefined;

    return {
      version: versionStr,
      shortVersion: manifest.shortVersion || versionStr,
      fileId: `github-public:${versionStr}:${assetName}`,
      fileName,
      downloadUrl,
      sizeBytes: entry?.sizeBytes || manifest.sizeBytes,
      sha256: entry?.sha256 || matchedTopLevelSha,
      notes: manifest.notes || undefined,
      publishedAt: manifest.publishedAt,
    };
  }

  public async checkForUpdates(manual = false): Promise<AppUpdateState> {
    if (this.isDownloading || this.state.status === 'installing') {
      return this.getState();
    }

    const lang = this.getLanguage();
    this.setState({ status: 'checking', error: undefined });

    const ghCfg = loadGitHubUpdaterConfig();
    const repo = ghCfg.repo || GITHUB_RELEASE_REPO;
    let parsed: AppUpdateInfo | null = null;
    let lastErr = '';
    let needsPrivateToken = false;

    // 1. Primary (zero API rate limit): direct public GitHub Releases latest.json download
    // Avoids api.github.com's 60 req/hr per-IP limit when multiple office desktops share one public IP.
    try {
      const directManifestUrl = `https://github.com/${repo}/releases/latest/download/latest.json?_t=${Date.now()}`;
      const mRaw = await fetchText(directManifestUrl, { Accept: 'application/json' });
      const manifest = JSON.parse(mRaw) as ExtendedManifest;
      parsed = this.pickPlatformFromManifest(manifest, repo);
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }

    // 2. Fallback: GitHub Releases API (used for private repos with token, or if latest.json is absent)
    if (!parsed) {
      try {
        const baseHeaders: Record<string, string> = {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        };
        let usedToken: string | undefined = ghCfg.token;
        let raw: string;
        try {
          const ghHeaders = usedToken ? { ...baseHeaders, Authorization: `Bearer ${usedToken}` } : baseHeaders;
          raw = await fetchText(`https://api.github.com/repos/${repo}/releases/latest`, ghHeaders);
        } catch (apiErr) {
          const apiMsg = apiErr instanceof Error ? apiErr.message : String(apiErr);
          // If a stale/revoked local token returned 401, retry anonymously for public repos
          if (usedToken && /HTTP 401/.test(apiMsg)) {
            usedToken = undefined;
            raw = await fetchText(`https://api.github.com/repos/${repo}/releases/latest`, baseHeaders);
          } else {
            throw apiErr;
          }
        }

        const rel = JSON.parse(raw) as GitHubReleaseResponse;
        const assets = Array.isArray(rel.assets) ? rel.assets : [];

        let manifestMeta: ExtendedManifest | null = null;
        const manifestAsset = assets.find((a) => a.name.toLowerCase() === 'latest.json');
        if (manifestAsset) {
          try {
            const mUrl = usedToken ? manifestAsset.url : manifestAsset.browser_download_url || manifestAsset.url;
            const mHeaders: Record<string, string> = usedToken
              ? { Authorization: `Bearer ${usedToken}`, Accept: 'application/octet-stream' }
              : { Accept: 'application/octet-stream' };
            const mRaw = await fetchText(mUrl, mHeaders);
            manifestMeta = JSON.parse(mRaw) as ExtendedManifest;
          } catch {
            // optional metadata
          }
        }

        let installerAsset: GitHubReleaseAsset | undefined;
        let platformMeta: PlatformManifestEntry | undefined;
        if (process.platform === 'linux') {
          const isAppImage = Boolean(process.env.APPIMAGE);
          const appImageAsset = assets.find((a) => a.name.toLowerCase().endsWith('.appimage'));
          const debAsset = assets.find((a) => a.name.toLowerCase().endsWith('.deb'));
          if (isAppImage && appImageAsset) {
            installerAsset = appImageAsset;
            platformMeta = manifestMeta?.platforms?.linuxAppImage;
          } else if (debAsset) {
            installerAsset = debAsset;
            platformMeta = manifestMeta?.platforms?.linuxDeb;
          } else if (appImageAsset) {
            installerAsset = appImageAsset;
            platformMeta = manifestMeta?.platforms?.linuxAppImage;
          }
        } else {
          installerAsset =
            assets.find((a) => a.name.toLowerCase().endsWith('.msi')) ||
            assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
          platformMeta = manifestMeta?.platforms?.win32;
        }

        const matchedTopLevelSha =
          manifestMeta?.sha256 &&
          (!manifestMeta.fileName ||
            manifestMeta.fileName.toLowerCase() === (installerAsset?.name || '').toLowerCase() ||
            manifestMeta.fileName.replace(/\s+/g, '.').toLowerCase() === (installerAsset?.name || '').toLowerCase())
            ? manifestMeta.sha256
            : undefined;

        const versionStr = (manifestMeta?.version || rel.tag_name || '').trim().replace(/^v/i, '');
        const downloadUrl = usedToken
          ? installerAsset?.url
          : installerAsset?.browser_download_url || installerAsset?.url;
        if (versionStr && installerAsset && downloadUrl) {
          parsed = {
            version: versionStr,
            shortVersion: manifestMeta?.shortVersion || versionStr,
            fileId: usedToken ? `github:${installerAsset.id}` : `github-public:${installerAsset.id}`,
            fileName: installerAsset.name,
            downloadUrl,
            sizeBytes: installerAsset.size || platformMeta?.sizeBytes || manifestMeta?.sizeBytes,
            sha256: platformMeta?.sha256 || matchedTopLevelSha,
            notes: manifestMeta?.notes || (rel.body || '').trim() || undefined,
            publishedAt: rel.published_at || manifestMeta?.publishedAt,
          };
        }
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
        if (!ghCfg.token && /HTTP (401|404)/.test(lastErr)) {
          needsPrivateToken = true;
        }
      }
    }

    if (!parsed) {
      const errMsg = needsPrivateToken
        ? tr(
            lang,
            `El repositorio ${repo} es privado y falta el token de actualización (updater-config.json). Descargá el release desde ${GITHUB_RELEASES_URL}`,
            `Repository ${repo} is private and missing the updater token (updater-config.json). Download releases from ${GITHUB_RELEASES_URL}`,
          )
        : tr(
            lang,
            `No se pudo verificar actualizaciones en GitHub Releases (${lastErr || 'sin conexión'}).`,
            `Could not check GitHub Releases for updates (${lastErr || 'offline'}).`,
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
      const ghCfg = loadGitHubUpdaterConfig();
      await this.downloadFileFromGitHub(info.downloadUrl, ghCfg.token, tempPath, info.sizeBytes || 0);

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
            `El archivo descargado no es un instalador .${ext} válido.`,
            `Downloaded file is not a valid .${ext} installer.`,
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

  private async downloadFileFromGitHub(
    assetUrl: string,
    token: string | undefined,
    destPath: string,
    expectedSize: number,
  ): Promise<void> {
    const isGitHubApiUrl = /^https:\/\/api\.github\.com\//i.test(assetUrl);
    const headers: Record<string, string> = {
      Accept: 'application/octet-stream',
    };
    if (isGitHubApiUrl) {
      headers['X-GitHub-Api-Version'] = '2022-11-28';
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    const res = await getRequest(assetUrl, 0, headers);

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
