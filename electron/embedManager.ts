import { ChildProcess, execFile, spawn } from 'child_process';
import { BrowserWindow } from 'electron';
import fs from 'fs';
import net from 'net';
import path from 'path';
import readline from 'readline';
import {
  GOOGLE_WORKSPACE_TOOL_ID,
  type AppLanguage,
  type EmbeddedSession,
  type GoogleBrowserEngine,
  type LayoutRect,
  type LocalToolItem,
  type VaultAutofillResult,
  type ViewportLayout,
} from '../shared/types';
import { tr } from '../shared/i18n';
import {
  buildBrowserLaunchArgs,
  ensureCleanBrowserProfilePrefs,
  getAllGoogleProfileDirs,
  getGoogleBrowserInfo,
  killWorkspaceBrowserProcesses,
  normalizeGoogleSearchOrUrl,
} from './googleBrowser';
import { buildLinuxX11Env, buildToolArgs, findWineBinary } from './toolLauncher';
import { resolveWindowsAppsExeToShellUri } from './nativeIntegrations';

interface InternalSession extends EmbeddedSession {
  lastRect?: LayoutRect | null;
  hostWindow?: BrowserWindow;
  lastSentBounds?: string;
}

export interface EmbedWindowSlot {
  browserWindow: BrowserWindow;
  leftId: string | null;
  rightId: string | null;
  layout: ViewportLayout;
}

export class EmbedManager {
  private mainWindow: BrowserWindow;
  private hostProc: ChildProcess | null = null;
  private hostReady = false;
  private pendingLines: string[] = [];
  private sessions = new Map<string, InternalSession>();
  private activeGoogleEngine: 'edge' | 'brave' | 'chrome' | null = null;
  private activeGoogleProfileDir: string | null = null;
  private activeGoogleCdpPort: number | null = null;
  private activeGoogleOpenedKeys = new Set<string>();
  private everUsedGoogleWorkspace = false;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private detachedGooglePid: number | null = null;
  private detachedGoogleEngine: 'edge' | 'brave' | 'chrome' | null = null;
  private lastWindowWidth = 0;
  private lastWindowHeight = 0;
  private onSessionsChanged: (sessions: EmbeddedSession[]) => void;
  private onSessionClosed: (sessionId: string) => void;
  private autofillResolvers = new Map<string, (res: VaultAutofillResult) => void>();
  private autofillSeq = 0;

  constructor(opts: {
    mainWindow: BrowserWindow;
    onSessionsChanged: (sessions: EmbeddedSession[]) => void;
    onSessionClosed: (sessionId: string) => void;
  }) {
    this.mainWindow = opts.mainWindow;
    this.onSessionsChanged = opts.onSessionsChanged;
    this.onSessionClosed = opts.onSessionClosed;
  }

  private getHostExePath(): string {
    if (process.platform === 'linux') {
      if (!process.env.DISPLAY) return '';
      const candidates = [
        path.join(process.resourcesPath || '', 'assets', 'EmbedHostLinux'),
        path.join(__dirname, '..', '..', 'assets', 'EmbedHostLinux'),
      ];
      for (const c of candidates) {
        if (c && fs.existsSync(c)) return c;
      }
      return '';
    }
    if (process.platform !== 'win32') return '';
    const candidates = [
      path.join(process.resourcesPath || '', 'assets', 'EmbedHost.exe'),
      path.join(__dirname, '..', '..', 'assets', 'EmbedHost.exe'),
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    return '';
  }

  public isSupported(): boolean {
    return Boolean(this.getHostExePath());
  }

  private ensureHost(): boolean {
    if (this.hostProc && !this.hostProc.killed && this.hostProc.exitCode === null) {
      return true;
    }

    const hostExe = this.getHostExePath();
    if (!hostExe) {
      console.error('[EmbedManager] Native embed host binary not found for platform:', process.platform);
      return false;
    }

    this.hostReady = false;
    this.hostProc = spawn(hostExe, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.hostProc.on('error', () => {
      // Ignore transient host errors during shutdown
    });
    this.hostProc.stdin?.on('error', () => {
      // Prevent uncaught EPIPE / ERR_STREAM_DESTROYED when EmbedHost exits on shutdown
    });
    this.hostProc.stdout?.on('error', () => {});
    this.hostProc.stderr?.on('error', () => {});

    if (this.hostProc.stdout) {
      const rl = readline.createInterface({ input: this.hostProc.stdout });
      rl.on('line', (line) => this.handleHostLine(line.trim()));
      rl.on('error', () => {});
    }

    this.hostProc.on('exit', () => {
      this.hostProc = null;
      this.hostReady = false;
    });

    return true;
  }

  private sendLine(line: string): void {
    if (!this.ensureHost() || !this.hostProc?.stdin) return;
    if (this.hostProc.stdin.destroyed || !this.hostProc.stdin.writable) return;
    if (!this.hostReady) {
      this.pendingLines.push(line);
      return;
    }
    try {
      this.hostProc.stdin.write(`${line}\n`, (err) => {
        if (err) {
          // Silently ignore EPIPE / closed pipe on shutdown
        }
      });
    } catch {
      // Ignore write errors when helper is shutting down
    }
  }

  private scheduleGoogleBackgroundCleanup(profileDir: string | null): void {
    if (!profileDir) return;
    if (this.cleanupTimer) clearTimeout(this.cleanupTimer);
    this.cleanupTimer = setTimeout(() => {
      this.cleanupTimer = null;
      if (this.getGoogleWorkspaceSession()) return;
      if (this.detachedGooglePid && this.isPidAlive(this.detachedGooglePid)) return;
      killWorkspaceBrowserProcesses([profileDir], false);
    }, 1800);
  }

  private cleanTitle(rawTitle: string): string {
    return rawTitle
      .replace(/\s*[-–—]\s*(Microsoft\s*Edge|Google\s*Chrome|Brave)(\s*-\s*.*)?$/i, '')
      .trim();
  }

  private handleHostLine(line: string): void {
    if (!line) return;
    const parts = line.split('|');
    const event = parts[0];

    if (event === 'HOST_READY') {
      this.hostReady = true;
      const queued = this.pendingLines.splice(0, this.pendingLines.length);
      for (const q of queued) this.sendLine(q);
      return;
    }

    if (event === 'READY' && parts.length >= 4) {
      const id = parts[1];
      const title = parts.slice(3).join('|');
      const s = this.sessions.get(id);
      if (s) {
        s.status = 'ready';
        if (title) {
          s.title = s.toolId === GOOGLE_WORKSPACE_TOOL_ID ? this.cleanTitle(title) || s.title : title;
        }
        this.emitSessions();
      }
      return;
    }

    if (event === 'TITLE' && parts.length >= 3) {
      const id = parts[1];
      const rawTitle = parts.slice(2).join('|');
      const s = this.sessions.get(id);
      if (s && rawTitle) {
        const nextTitle = s.toolId === GOOGLE_WORKSPACE_TOOL_ID ? this.cleanTitle(rawTitle) || s.title : rawTitle;
        if (nextTitle !== s.title) {
          s.title = nextTitle;
          this.emitSessions();
        }
      }
      return;
    }

    if (event === 'FAILED' && parts.length >= 3) {
      const id = parts[1];
      const reason = parts.slice(2).join('|');
      const s = this.sessions.get(id);
      if (s) {
        s.status = 'failed';
        s.error = reason;
        this.emitSessions();
      }
      return;
    }

    if (event === 'AUTOFILL_RES' && parts.length >= 7) {
      const reqId = parts[1];
      const ok = parts[2] === '1';
      const filledUser = parts[3] === '1';
      const filledPass = parts[4] === '1';
      const modeRaw = parts[5];
      const mode =
        modeRaw === 'terminal' || modeRaw === 'win32' || modeRaw === 'uia' ? modeRaw : 'none';
      const msg = parts.slice(6).join('|');
      const resolver = this.autofillResolvers.get(reqId);
      if (resolver) {
        this.autofillResolvers.delete(reqId);
        resolver({
          ok,
          filledUser,
          filledPass,
          mode,
          error: ok ? undefined : msg,
        });
      }
      return;
    }

    if (event === 'CLOSED' || event === 'DETACHED') {
      const id = parts[1];
      const existing = this.sessions.get(id);
      if (existing) {
        this.sessions.delete(id);
        const wasGoogle = existing.toolId === GOOGLE_WORKSPACE_TOOL_ID;
        if (wasGoogle && !this.getGoogleWorkspaceSession()) {
          const profDir = this.activeGoogleProfileDir;
          this.activeGoogleEngine = null;
          if (event === 'CLOSED') {
            this.scheduleGoogleBackgroundCleanup(profDir);
          }
        }
        this.emitSessions();
        this.onSessionClosed(id);
      }
    }
  }

  private emitSessions(): void {
    this.onSessionsChanged(this.getSessions());
  }

  public getSessions(): EmbeddedSession[] {
    return Array.from(this.sessions.values()).map(({ lastRect: _r, ...pub }) => pub);
  }

  public hasSession(id: string): boolean {
    return this.sessions.has(id);
  }

  public getGoogleWorkspaceSession(): EmbeddedSession | undefined {
    for (const s of this.sessions.values()) {
      if (s.toolId === GOOGLE_WORKSPACE_TOOL_ID && s.status !== 'failed') {
        const { lastRect: _r, ...pub } = s;
        return pub;
      }
    }
    return undefined;
  }

  private isPidAlive(pid: number | null): boolean {
    if (!pid || pid <= 0) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }

  private getWindowCssSize(overrideW?: number, overrideH?: number): { w: number; h: number } {
    if (overrideW && overrideW > 100 && overrideH && overrideH > 100) {
      return { w: overrideW, h: overrideH };
    }
    if (this.lastWindowWidth > 100 && this.lastWindowHeight > 100) {
      return { w: this.lastWindowWidth, h: this.lastWindowHeight };
    }
    if (!this.mainWindow.isDestroyed()) {
      const cb = this.mainWindow.getContentBounds();
      if (cb.width > 100 && cb.height > 100) {
        return { w: cb.width, h: cb.height };
      }
    }
    return { w: 1440, h: 900 };
  }

  private formatDipRect(rect: LayoutRect | null, winW?: number, winH?: number): string {
    const win = this.getWindowCssSize(winW, winH);
    if (!rect || rect.width <= 10 || rect.height <= 10) {
      const fallbackW = Math.max(400, win.w - 236);
      const fallbackH = Math.max(300, win.h - 90);
      return `232|62|${fallbackW}|${fallbackH}|${win.w}|${win.h}`;
    }
    return `${rect.x}|${rect.y}|${rect.width}|${rect.height}|${win.w}|${win.h}`;
  }

  private findFreeLocalPort(): Promise<number> {
    return new Promise((resolve) => {
      const srv = net.createServer();
      srv.unref();
      srv.on('error', () => resolve(0));
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        srv.close(() => resolve(port));
      });
    });
  }

  private getGooglePlatformKey(rawUrl: string): string {
    try {
      const u = new URL(normalizeGoogleSearchOrUrl(rawUrl));
      const host = u.hostname.toLowerCase();
      const pathname = u.pathname.toLowerCase();
      if (host === 'mail.google.com' || host.endsWith('.mail.google.com')) return 'google:gmail';
      if (host === 'drive.google.com') return 'google:drive';
      if (host === 'calendar.google.com') return 'google:calendar';
      if (host === 'meet.google.com') return 'google:meet';
      if (host === 'chat.google.com') return 'google:chat';
      if (host === 'accounts.google.com') return 'google:accounts';
      if (host === 'docs.google.com') {
        if (pathname.startsWith('/spreadsheets')) return 'google:sheets';
        if (pathname.startsWith('/document')) return 'google:docs';
        if (pathname.startsWith('/presentation')) return 'google:slides';
        if (pathname.startsWith('/forms')) return 'google:forms';
      }
      if (host === 'sheets.google.com') return 'google:sheets';
      if (host === 'slides.google.com') return 'google:slides';
      if (host === 'forms.google.com') return 'google:forms';
      return `${u.origin}${pathname.replace(/\/+$/, '')}`;
    } catch {
      return rawUrl.trim().toLowerCase();
    }
  }

  private async tryActivateExistingGoogleTab(targetUrl: string): Promise<'activated' | 'not-found' | 'cdp-unavailable'> {
    const port = this.activeGoogleCdpPort;
    if (!port) return 'cdp-unavailable';
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(1200),
      });
      if (!res.ok) return 'cdp-unavailable';
      const targets = (await res.json()) as Array<{ id?: string; type?: string; url?: string }>;
      if (!Array.isArray(targets)) return 'cdp-unavailable';

      const targetKey = this.getGooglePlatformKey(targetUrl);
      const match = targets.find(
        (t) =>
          t &&
          t.type === 'page' &&
          typeof t.id === 'string' &&
          typeof t.url === 'string' &&
          this.getGooglePlatformKey(t.url) === targetKey,
      );

      if (!match || !match.id) return 'not-found';

      const actRes = await fetch(`http://127.0.0.1:${port}/json/activate/${encodeURIComponent(match.id)}`, {
        signal: AbortSignal.timeout(1200),
      });
      return actRes.ok ? 'activated' : 'not-found';
    } catch {
      return 'cdp-unavailable';
    }
  }

  public async openGoogleWorkspace(opts: {
    url?: string;
    label?: string;
    initialRect?: LayoutRect | null;
    windowWidth?: number;
    windowHeight?: number;
    external?: boolean;
    appMode?: boolean;
    preferredEngine?: GoogleBrowserEngine;
    lang?: AppLanguage;
  }): Promise<{
    ok: boolean;
    session?: EmbeddedSession;
    reused?: boolean;
    activatedExistingTab?: boolean;
    openedInDetached?: boolean;
    browserName?: string;
    error?: string;
  }> {
    const lang = opts.lang || 'es';
    const info = getGoogleBrowserInfo(opts.preferredEngine || 'auto');
    if (!info.available || !info.path || info.kind === 'none') {
      return {
        ok: false,
        error: tr(
          lang,
          'No se encontró Microsoft Edge, Brave ni Google Chrome/Chromium instalados en el sistema. Instala alguno para usar Google Workspace.',
          'Microsoft Edge, Brave, or Google Chrome/Chromium were not found on this system. Install one to use Google Workspace.',
        ),
      };
    }

    ensureCleanBrowserProfilePrefs(info);
    this.everUsedGoogleWorkspace = true;

    const rawUrl = (opts.url || '').trim();
    const targetUrl = rawUrl ? normalizeGoogleSearchOrUrl(rawUrl) : 'https://mail.google.com/';
    const targetKey = this.getGooglePlatformKey(targetUrl);

    const spawnEnv = process.platform === 'linux' ? buildLinuxX11Env() : undefined;

    const spawnTabInProfile = (urlToOpen: string, newWindow = false) => {
      const helper = spawn(
        info.path,
        buildBrowserLaunchArgs(info, { url: urlToOpen, appMode: false, newWindow }),
        {
          cwd: path.dirname(info.path),
          env: spawnEnv,
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
          shell: false,
        },
      );
      helper.unref();
    };

    // 1. Explicit external window requested (Shift+Click) or embedding host unavailable (e.g. headless)
    if (opts.external || !this.isSupported()) {
      try {
        spawnTabInProfile(targetUrl, true);
        return { ok: true, browserName: info.name };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    // 2. Reuse active embedded Google Workspace window & switch to existing tab if already open
    const existing = this.getGoogleWorkspaceSession();
    if (existing) {
      if (this.activeGoogleEngine && this.activeGoogleEngine !== info.kind) {
        this.closeAllGoogleWorkspace();
      } else {
        let activatedExistingTab = false;
        if (rawUrl) {
          const tabState = await this.tryActivateExistingGoogleTab(targetUrl);
          if (tabState === 'activated') {
            activatedExistingTab = true;
          } else if (tabState === 'cdp-unavailable' && this.activeGoogleOpenedKeys.has(targetKey)) {
            activatedExistingTab = true;
          } else {
            try {
              spawnTabInProfile(targetUrl, false);
              this.activeGoogleOpenedKeys.add(targetKey);
            } catch (err) {
              return { ok: false, error: err instanceof Error ? err.message : String(err) };
            }
          }
        }
        return { ok: true, session: existing, reused: true, activatedExistingTab, browserName: info.name };
      }
    }

    // 3. If user detached Google Workspace earlier (same engine) and it's still running, switch/open tab there
    if (
      this.detachedGooglePid &&
      this.detachedGoogleEngine === info.kind &&
      this.isPidAlive(this.detachedGooglePid)
    ) {
      try {
        const tabState = await this.tryActivateExistingGoogleTab(targetUrl);
        if (tabState !== 'activated') {
          spawnTabInProfile(targetUrl, false);
        }
        return { ok: true, openedInDetached: true, activatedExistingTab: tabState === 'activated', browserName: info.name };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    if (!this.ensureHost()) {
      return {
        ok: false,
        error: tr(
          lang,
          'No se pudo iniciar el motor de integración de ventanas nativo.',
          'Could not start the native window embedding engine.',
        ),
      };
    }

    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }

    // 4. Cold launch: clear any ghost background Edge/Chrome process left on our isolated profile first!
    this.detachedGooglePid = null;
    this.detachedGoogleEngine = null;
    this.activeGoogleCdpPort = null;
    this.activeGoogleOpenedKeys.clear();
    killWorkspaceBrowserProcesses([info.profileDir], true);

    const winBounds = !this.mainWindow.isDestroyed()
      ? this.mainWindow.getContentBounds()
      : { x: 100, y: 80, width: 1440, height: 900 };
    const dipX = Math.round(winBounds.x + (opts.initialRect?.x ?? 232));
    const dipY = Math.round(winBounds.y + (opts.initialRect?.y ?? 62));
    const dipW = Math.max(480, Math.round(opts.initialRect?.width ?? 980));
    const dipH = Math.max(360, Math.round(opts.initialRect?.height ?? 680));

    // Launch real browser WITHOUT --remote-debugging-port so Google never flags it as automated software
    // When experimentalNativeEmbedMode (appMode) is ON, launches chromeless --app=<url> so it feels native inside Advantun Hub!
    const args = buildBrowserLaunchArgs(info, {
      url: targetUrl,
      appMode: Boolean(opts.appMode),
      newWindow: !opts.appMode,
      windowRect: { x: dipX, y: dipY, width: dipW, height: dipH },
    });

    try {
      const child = spawn(info.path, args, {
        cwd: path.dirname(info.path),
        env: spawnEnv,
        detached: false,
        stdio: 'ignore',
        windowsHide: false,
        shell: false,
      });

      if (!child.pid) {
        return { ok: false, error: tr(lang, `No se pudo iniciar ${info.name}.`, `Could not start ${info.name}.`) };
      }

      const id = `gws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.activeGoogleEngine = info.kind;
      this.activeGoogleProfileDir = info.profileDir;
      this.activeGoogleCdpPort = null;
      this.activeGoogleOpenedKeys = new Set([targetKey]);

      const session: InternalSession = {
        id,
        toolId: GOOGLE_WORKSPACE_TOOL_ID,
        toolName: `Google Workspace (${info.shortName})`,
        target: targetUrl,
        title: opts.label ? `Google · ${opts.label}` : `Google Workspace (${info.shortName})`,
        pid: child.pid,
        status: 'starting',
        color: '#ea4335',
        icon: 'mail',
        lastRect: opts.initialRect ?? null,
        hostWindow: this.mainWindow,
      };

      this.sessions.set(id, session);
      this.emitSessions();

      const parentHwnd = this.getParentHwndDecimal();
      const rectStr = this.formatDipRect(opts.initialRect ?? null, opts.windowWidth, opts.windowHeight);
      this.sendLine(`EMBED|${id}|${parentHwnd}|${child.pid}|${rectStr}|1|browser`);

      // IMPORTANT: Do NOT delete the session or trigger background cleanup on child.on('exit')!
      // Edge/Brave/Chrome frequently hand off to another process and exit the launcher PID immediately;
      // EmbedHost owns the real window lifecycle and emits CLOSED|<id> / FAILED|<id>.
      child.on('error', () => {});

      const { lastRect: _r, ...pub } = session;
      return { ok: true, session: pub, reused: false, browserName: info.name };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: tr(lang, `Error al abrir ${info.name}: ${msg}`, `Error opening ${info.name}: ${msg}`),
      };
    }
  }

  private getWindowHwndDecimal(win: BrowserWindow): string {
    const buf = win.getNativeWindowHandle();
    if (process.platform === 'linux') {
      // On Linux X11, getNativeWindowHandle() returns an unsigned 32-bit or 64-bit XID
      if (buf.length >= 8) {
        return buf.readBigUInt64LE(0).toString();
      }
      return buf.readUInt32LE(0).toString();
    }
    if (buf.length >= 8) {
      return buf.readBigInt64LE(0).toString();
    }
    return buf.readInt32LE(0).toString();
  }

  private getParentHwndDecimal(): string {
    return this.getWindowHwndDecimal(this.mainWindow);
  }

  public reparentSession(sessionId: string, targetWindow: BrowserWindow): void {
    const session = this.sessions.get(sessionId);
    if (!session || targetWindow.isDestroyed()) return;
    if (session.hostWindow === targetWindow) return;
    session.hostWindow = targetWindow;
    session.lastSentBounds = undefined;
    const nextHwnd = this.getWindowHwndDecimal(targetWindow);
    this.sendLine(`SETPARENT|${sessionId}|${nextHwnd}`);
  }

  public evacuateWindow(closingWin: BrowserWindow): void {
    if (this.mainWindow.isDestroyed()) return;
    for (const [id, session] of this.sessions.entries()) {
      if (session.hostWindow === closingWin) {
        this.reparentSession(id, this.mainWindow);
        const win = this.getWindowCssSize();
        const hideLine = `BOUNDS|${id}|0|0|0|0|${win.w}|${win.h}|0`;
        session.lastSentBounds = hideLine;
        this.sendLine(hideLine);
      }
    }
  }

  public launchEmbedded(
    tool: LocalToolItem,
    opts: {
      target?: string;
      protocol?: 'ssh' | 'telnet';
      extraArgs?: string;
      initialRect?: LayoutRect | null;
      windowWidth?: number;
      windowHeight?: number;
      lang?: AppLanguage;
    },
  ): { ok: boolean; session?: EmbeddedSession; error?: string; launchedCommand?: string } {
    const lang = opts.lang || 'es';
    const isWin = process.platform === 'win32';
    let exePath = tool.path?.trim() || '';
    if (isWin && exePath && /\\Program Files\\WindowsApps\\/i.test(exePath)) {
      const resolved = resolveWindowsAppsExeToShellUri(exePath);
      if (resolved) exePath = resolved;
    }
    const isShellAppsFolder = isWin && Boolean(exePath && /^shell:AppsFolder\\/i.test(exePath));
    if (!exePath || (!isShellAppsFolder && !fs.existsSync(exePath))) {
      return {
        ok: false,
        error: tr(
          lang,
          `No se encontró el ejecutable "${exePath || tool.name}". Verifica la ruta en Ajustes.`,
          `Executable "${exePath || tool.name}" was not found. Verify the path in Settings.`,
        ),
      };
    }

    if (!this.ensureHost()) {
      return {
        ok: false,
        error: tr(
          lang,
          'No se pudo iniciar el motor de integración de ventanas nativo.',
          'Could not start the native window embedding engine.',
        ),
      };
    }

    const args = buildToolArgs(tool, {
      toolId: tool.id,
      target: opts.target,
      protocol: opts.protocol,
      extraArgs: opts.extraArgs,
    });

    const isLinuxWineExe = !isWin && exePath.toLowerCase().endsWith('.exe');
    let wineBin = '';
    if (isLinuxWineExe) {
      wineBin = findWineBinary();
      if (!wineBin) {
        return {
          ok: false,
          error: tr(
            lang,
            `"${tool.name}" es una aplicación Windows (.exe) y requiere Wine en Linux. Instálalo con: sudo apt install wine wine32 wine64`,
            `"${tool.name}" is a Windows executable (.exe) and requires Wine on Linux. Install it with: sudo apt install wine wine32 wine64`,
          ),
        };
      }
    }

    const isWindowsAppsAlias = isWin && /\\Microsoft\\WindowsApps\\[^\\]+\.exe$/i.test(exePath);
    const adoptHint =
      tool.kind === 'putty'
        ? 'putty'
        : tool.kind === 'anydesk' || /^anydesk/i.test(path.basename(exePath || ''))
          ? 'anydesk'
          : tool.kind === 'thedude'
            ? isWin
              ? ''
              : 'thedude'
            : tool.kind === 'winbox3'
              ? isWin
                ? ''
                : 'winbox3'
              : tool.kind === 'winbox4'
                ? isWin
                  ? ''
                  : 'winbox4'
                : tool.id === '__outlook_native__' || /outlook|olk/i.test(path.basename(exePath || '')) || /OutlookForWindows/i.test(exePath)
                  ? 'outlook'
                  : /whatsapp/i.test(path.basename(exePath || '')) || /WhatsApp/i.test(exePath) || /whatsapp/i.test(tool.name || '')
                    ? 'whatsapp'
                    : isLinuxWineExe
                      ? `exe:${path.basename(exePath)}`
                      : '';

    const linuxEnv = !isWin ? buildLinuxX11Env() : undefined;

    try {
      let child: ChildProcess;
      if (isShellAppsFolder) {
        // Launch MSIX Store App cleanly via explorer.exe (works on Win10 & Win11)
        child = spawn('explorer.exe', [exePath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
          shell: false,
        });
      } else if (isWindowsAppsAlias) {
        // WindowsApps App Execution Aliases (e.g. Win11 olk.exe, WhatsApp.exe) must be activated via cmd /c start
        // to avoid EACCES or broken AppContainer token handoff when spawned directly.
        child = spawn('cmd.exe', ['/c', 'start', '""', exePath, ...args], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          shell: false,
        });
      } else if (isLinuxWineExe) {
        child = spawn(wineBin, [exePath, ...args], {
          cwd: path.dirname(exePath),
          env: linuxEnv,
          detached: false,
          stdio: 'ignore',
          shell: false,
        });
      } else {
        child = spawn(exePath, args, {
          cwd: path.dirname(exePath),
          env: linuxEnv,
          detached: false,
          stdio: 'ignore',
          windowsHide: false,
          shell: false,
        });
      }

      const launchedPid = isShellAppsFolder || isWindowsAppsAlias ? 0 : (child.pid || 0);
      if (!launchedPid && !adoptHint) {
        return {
          ok: false,
          error: tr(
            lang,
            `No se pudo obtener el proceso de ${tool.name}.`,
            `Could not obtain the process for ${tool.name}.`,
          ),
        };
      }

      const id = `exe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const label = opts.target?.trim() ? `${tool.name} · ${opts.target.trim()}` : tool.name;

      const session: InternalSession = {
        id,
        toolId: tool.id,
        toolName: tool.name,
        target: opts.target?.trim() || undefined,
        title: label,
        pid: launchedPid || child.pid || 0,
        status: 'starting',
        color: tool.color,
        icon: tool.icon,
        lastRect: opts.initialRect ?? null,
        hostWindow: this.mainWindow,
      };

      this.sessions.set(id, session);
      this.emitSessions();

      const parentHwnd = this.getParentHwndDecimal();
      const rectStr = this.formatDipRect(opts.initialRect ?? null, opts.windowWidth, opts.windowHeight);
      this.sendLine(`EMBED|${id}|${parentHwnd}|${launchedPid}|${rectStr}|1${adoptHint ? `|${adoptHint}` : ''}`);

      child.on('error', () => {});
      // For multi-process / launcher-stub apps (Outlook MSIX olk.exe, WhatsApp Store, PuTTY, AnyDesk, Wine .exe on Linux),
      // the launcher PID may exit while the real window is still alive; let EmbedHost emit CLOSED|<id> when the real window closes.
      if (!isLinuxWineExe && adoptHint !== 'outlook' && adoptHint !== 'whatsapp' && adoptHint !== 'putty' && adoptHint !== 'anydesk') {
        child.on('exit', () => {
          if (this.sessions.has(id)) {
            this.sessions.delete(id);
            this.emitSessions();
            this.onSessionClosed(id);
          }
        });
      }

      const { lastRect: _r, ...pub } = session;
      return {
        ok: true,
        session: pub,
        launchedCommand: isLinuxWineExe
          ? [path.basename(wineBin), path.basename(exePath), ...args].join(' ')
          : [path.basename(exePath), ...args].join(' '),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: tr(lang, `Error al abrir ${tool.name}: ${msg}`, `Error opening ${tool.name}: ${msg}`),
      };
    }
  }

  public syncLayout(leftId: string | null, rightId: string | null, layout: ViewportLayout): void {
    this.syncMultiWindowLayouts([
      {
        browserWindow: this.mainWindow,
        leftId,
        rightId,
        layout,
      },
    ]);
  }

  public syncMultiWindowLayouts(slots: EmbedWindowSlot[]): void {
    const mainSlot = slots[0];
    if (mainSlot && mainSlot.layout.windowWidth && mainSlot.layout.windowWidth > 100 && mainSlot.layout.windowHeight && mainSlot.layout.windowHeight > 100) {
      this.lastWindowWidth = mainSlot.layout.windowWidth;
      this.lastWindowHeight = mainSlot.layout.windowHeight;
    }
    if (this.sessions.size === 0 || this.mainWindow.isDestroyed()) return;

    for (const [id, session] of this.sessions.entries()) {
      let targetRect: LayoutRect | null = null;
      let targetWindow: BrowserWindow = session.hostWindow && !session.hostWindow.isDestroyed() ? session.hostWindow : this.mainWindow;
      let targetWinW: number | undefined;
      let targetWinH: number | undefined;

      for (const slot of slots) {
        if (slot.browserWindow.isDestroyed()) continue;
        if (slot.layout.visible) {
          if (id === slot.leftId && slot.layout.left && slot.layout.left.width > 10 && slot.layout.left.height > 10) {
            targetRect = slot.layout.left;
            targetWindow = slot.browserWindow;
            targetWinW = slot.layout.windowWidth;
            targetWinH = slot.layout.windowHeight;
            break;
          }
          if (id === slot.rightId && slot.layout.right && slot.layout.right.width > 10 && slot.layout.right.height > 10) {
            targetRect = slot.layout.right;
            targetWindow = slot.browserWindow;
            targetWinW = slot.layout.windowWidth;
            targetWinH = slot.layout.windowHeight;
            break;
          }
        }
      }

      if (targetRect && session.hostWindow !== targetWindow) {
        this.reparentSession(id, targetWindow);
      }

      session.lastRect = targetRect;
      let nextLine: string;
      if (targetRect) {
        const rectStr = this.formatDipRect(targetRect, targetWinW, targetWinH);
        nextLine = `BOUNDS|${id}|${rectStr}|1`;
      } else {
        const win = this.getWindowCssSize(targetWinW, targetWinH);
        nextLine = `BOUNDS|${id}|0|0|0|0|${win.w}|${win.h}|0`;
      }

      if (session.lastSentBounds !== nextLine) {
        session.lastSentBounds = nextLine;
        this.sendLine(nextLine);
      }
    }
  }

  public focusSession(sessionId: string): void {
    if (this.sessions.has(sessionId)) {
      this.sendLine(`FOCUS|${sessionId}`);
    }
  }

  public autofillSession(
    sessionId: string,
    username: string,
    password: string,
    lang: AppLanguage = 'es',
  ): Promise<VaultAutofillResult> {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== 'ready') {
      return Promise.resolve({
        ok: false,
        mode: 'none',
        error: tr(
          lang,
          'La aplicación integrada aún no está lista para autocompletar.',
          'The embedded application is not ready for autofill yet.',
        ),
      });
    }

    const reqId = `af-${Date.now()}-${++this.autofillSeq}`;
    const b64User = username ? Buffer.from(username, 'utf-8').toString('base64') : '';
    const b64Pass = password ? Buffer.from(password, 'utf-8').toString('base64') : '';

    return new Promise<VaultAutofillResult>((resolve) => {
      const timer = setTimeout(() => {
        if (this.autofillResolvers.has(reqId)) {
          this.autofillResolvers.delete(reqId);
          resolve({
            ok: false,
            mode: 'none',
            targetLabel: session.title,
            error: tr(
              lang,
              'Tiempo de espera agotado al intentar leer los campos del programa.',
              'Timed out trying to read input fields from the program.',
            ),
          });
        }
      }, 9500);

      this.autofillResolvers.set(reqId, (res) => {
        clearTimeout(timer);
        if (!res.ok) {
          resolve({
            ...res,
            targetLabel: session.title,
            error:
              res.error === 'NO_FIELDS'
                ? tr(
                    lang,
                    'No se detectaron campos de usuario o contraseña en la ventana activa del programa.',
                    'No username or password fields were detected in the active program window.',
                  )
                : res.error || tr(lang, 'No se pudo autocompletar el programa.', 'Could not autofill the program.'),
          });
        } else {
          resolve({ ...res, targetLabel: session.title });
        }
      });

      this.sendLine(`AUTOFILL|${reqId}|${sessionId}|${b64User}|${b64Pass}`);
    });
  }

  public detachSession(sessionId: string): void {
    const s = this.sessions.get(sessionId);
    if (s) {
      if (s.toolId === GOOGLE_WORKSPACE_TOOL_ID) {
        this.detachedGooglePid = s.pid;
        this.detachedGoogleEngine = this.activeGoogleEngine;
        this.activeGoogleEngine = null;
      }
      this.sendLine(`DETACH|${sessionId}`);
    }
  }

  public closeSession(sessionId: string): void {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    const wasGoogle = s.toolId === GOOGLE_WORKSPACE_TOOL_ID;
    const profDir = this.activeGoogleProfileDir;
    const pid = s.pid;

    this.sendLine(`CLOSE|${sessionId}`);
    this.sessions.delete(sessionId);
    this.emitSessions();
    this.onSessionClosed(sessionId);

    if (wasGoogle) {
      this.activeGoogleEngine = null;
      this.scheduleGoogleBackgroundCleanup(profDir);
    } else if (pid && pid > 0) {
      // Guarantee clean process-tree termination even if PuTTY/WinBox shows a hidden confirmation dialog
      setTimeout(() => {
        if (this.isPidAlive(pid)) {
          try {
            if (process.platform === 'win32') {
              execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
            } else {
              process.kill(pid, 'SIGTERM');
              setTimeout(() => {
                if (this.isPidAlive(pid)) {
                  try {
                    process.kill(pid, 'SIGKILL');
                  } catch {
                    // ignore
                  }
                }
              }, 400);
            }
          } catch {
            // ignore
          }
        }
      }, 650);
    }
  }

  public closeAllGoogleWorkspace(): void {
    const gSession = this.getGoogleWorkspaceSession();
    const profDir = this.activeGoogleProfileDir;
    if (gSession) {
      this.sendLine(`CLOSE|${gSession.id}`);
    }
    this.activeGoogleEngine = null;
    this.activeGoogleCdpPort = null;
    this.activeGoogleOpenedKeys.clear();
    this.detachedGooglePid = null;
    this.detachedGoogleEngine = null;
    if (profDir) {
      this.scheduleGoogleBackgroundCleanup(profDir);
    } else if (this.everUsedGoogleWorkspace) {
      setTimeout(() => killWorkspaceBrowserProcesses(getAllGoogleProfileDirs(), false), 1500);
    }
  }

  public closeAll(): void {
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.hostProc && !this.hostProc.killed) {
      try {
        this.sendLine('CLOSEALL');
      } catch {
        // ignore
      }
    }
    this.sessions.clear();
    this.activeGoogleEngine = null;

    // Strict zero-background rule on app quit: guarantee NO Advantun Hub Edge/Chrome/Brave process survives!
    if (this.everUsedGoogleWorkspace) {
      killWorkspaceBrowserProcesses(getAllGoogleProfileDirs(), true);
    }
  }
}
