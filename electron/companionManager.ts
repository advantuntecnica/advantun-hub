import { execFile } from 'child_process';
import { BrowserWindow, desktopCapturer, screen } from 'electron';
import fs from 'fs';
import path from 'path';
import type { AppConfig } from '../shared/types';

const COLLAPSED_W = 114;
const COLLAPSED_H = 132;
const EXPANDED_W = 424;
const EXPANDED_H = 524;
const MARGIN_RIGHT = 14;
const MARGIN_BOTTOM = 30; // Just above the 25px Win95 StatusBar

export class CompanionManager {
  private mainWindow: BrowserWindow;
  private win: BrowserWindow | null = null;
  private enabled = true;
  private expanded = false;
  private readyToShow = false;
  private offsetX = 0;
  private offsetY = 0;
  private extraBottomMargin = 0;
  private lastRect: { x: number; y: number; width: number; height: number } | null = null;
  private getFallbackCapture: () => Promise<string | null>;

  constructor(opts: {
    mainWindow: BrowserWindow;
    enabled: boolean;
    getFallbackCapture: () => Promise<string | null>;
  }) {
    this.mainWindow = opts.mainWindow;
    this.enabled = opts.enabled;
    this.getFallbackCapture = opts.getFallbackCapture;

    if (this.enabled) {
      this.createOverlayWindow();
    }
  }

  private createOverlayWindow(): void {
    if (this.win && !this.win.isDestroyed()) return;
    if (this.mainWindow.isDestroyed()) return;

    const rect = this.computeBounds();
    this.readyToShow = false;

    this.win = new BrowserWindow({
      parent: this.mainWindow,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.win.once('ready-to-show', () => {
      this.readyToShow = true;
      this.syncPosition(true);
    });

    this.win.on('closed', () => {
      this.win = null;
      this.readyToShow = false;
      this.lastRect = null;
    });

    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
      const sep = devUrl.includes('?') ? '&' : '?';
      this.win.loadURL(`${devUrl}${sep}mode=companion`).catch(() => {});
    } else {
      this.win
        .loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'), {
          query: { mode: 'companion' },
        })
        .catch(() => {});
    }
  }

  private computeBounds(): { x: number; y: number; width: number; height: number } {
    const mainBounds = this.mainWindow.getBounds();
    const targetW = this.expanded ? Math.min(EXPANDED_W, Math.max(300, mainBounds.width - 24)) : COLLAPSED_W;
    const targetH = this.expanded ? Math.min(EXPANDED_H, Math.max(320, mainBounds.height - 80)) : COLLAPSED_H;

    const baseX = mainBounds.x + mainBounds.width - targetW - MARGIN_RIGHT;
    const baseY = mainBounds.y + mainBounds.height - targetH - (MARGIN_BOTTOM + this.extraBottomMargin);

    const minX = mainBounds.x + 8;
    const maxX = Math.max(minX, mainBounds.x + mainBounds.width - targetW - 8);
    const minY = mainBounds.y + 42;
    const maxY = Math.max(minY, mainBounds.y + mainBounds.height - targetH - 28);

    const x = Math.round(Math.min(maxX, Math.max(minX, baseX + this.offsetX)));
    const y = Math.round(Math.min(maxY, Math.max(minY, baseY + this.offsetY)));
    return { x, y, width: targetW, height: targetH };
  }

  public setExtraBottomMargin(marginPx: number): void {
    const next = Math.max(0, Math.round(marginPx));
    if (next === this.extraBottomMargin) return;
    this.extraBottomMargin = next;
    this.syncPosition(false);
  }

  public dragBy(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (this.mainWindow.isDestroyed() || !this.win || this.win.isDestroyed()) return;
    const mainBounds = this.mainWindow.getBounds();
    const targetW = this.expanded ? Math.min(EXPANDED_W, Math.max(300, mainBounds.width - 24)) : COLLAPSED_W;
    const targetH = this.expanded ? Math.min(EXPANDED_H, Math.max(320, mainBounds.height - 80)) : COLLAPSED_H;
    const baseX = mainBounds.x + mainBounds.width - targetW - MARGIN_RIGHT;
    const baseY = mainBounds.y + mainBounds.height - targetH - (MARGIN_BOTTOM + this.extraBottomMargin);
    const minX = mainBounds.x + 8;
    const maxX = Math.max(minX, mainBounds.x + mainBounds.width - targetW - 8);
    const minY = mainBounds.y + 42;
    const maxY = Math.max(minY, mainBounds.y + mainBounds.height - targetH - 28);

    const nextX = Math.min(maxX, Math.max(minX, baseX + this.offsetX + dx));
    const nextY = Math.min(maxY, Math.max(minY, baseY + this.offsetY + dy));
    this.offsetX = Math.round(nextX - baseX);
    this.offsetY = Math.round(nextY - baseY);
    this.syncPosition(false);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.expanded = false;
      if (this.win && !this.win.isDestroyed()) {
        this.win.hide();
      }
      return;
    }

    if (!this.win || this.win.isDestroyed()) {
      this.createOverlayWindow();
    } else {
      this.syncPosition(true);
    }
  }

  public setExpanded(expanded: boolean): void {
    const wasFocused = Boolean(this.win && !this.win.isDestroyed() && this.win.isFocused());
    this.expanded = expanded;
    this.syncPosition(false);
    if (expanded && this.win && !this.win.isDestroyed()) {
      this.win.focus();
    } else if (!expanded && wasFocused && !this.mainWindow.isDestroyed()) {
      this.mainWindow.focus();
    }
  }

  public syncPosition(ensureVisible = false): void {
    if (!this.enabled || this.mainWindow.isDestroyed()) return;
    if (!this.win || this.win.isDestroyed()) return;

    if (this.mainWindow.isMinimized() || !this.mainWindow.isVisible()) {
      if (this.win.isVisible()) this.win.hide();
      return;
    }

    const rect = this.computeBounds();
    const changed =
      !this.lastRect ||
      this.lastRect.x !== rect.x ||
      this.lastRect.y !== rect.y ||
      this.lastRect.width !== rect.width ||
      this.lastRect.height !== rect.height;

    if (changed) {
      this.lastRect = rect;
      this.win.setBounds(rect, false);
    }

    if (this.readyToShow && (ensureVisible || !this.win.isVisible())) {
      if (!this.win.isVisible()) {
        this.win.showInactive();
      }
      this.win.moveTop();
    }
  }

  public raiseAboveChildren(): void {
    if (!this.enabled || !this.win || this.win.isDestroyed() || !this.win.isVisible()) return;
    try {
      this.win.moveTop();
    } catch {
      // ignore
    }
  }

  public sendConfig(cfg: AppConfig): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send('config:updated', cfg);
    }
  }

  public destroy(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
    this.readyToShow = false;
  }

  private getScreenSnapExePath(): string {
    const candidates = [
      path.join(process.resourcesPath || '', 'assets', 'ScreenSnap.exe'),
      path.join(__dirname, '..', '..', 'assets', 'ScreenSnap.exe'),
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    return '';
  }

  private captureViaScreenSnapExe(): Promise<string | null> {
    if (process.platform !== 'win32') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const exe = this.getScreenSnapExePath();
      if (!exe || this.mainWindow.isDestroyed()) {
        resolve(null);
        return;
      }

      const dip = this.mainWindow.getBounds();
      const phys = screen.dipToScreenRect(this.mainWindow, dip);
      execFile(
        exe,
        [
          String(Math.round(phys.x)),
          String(Math.round(phys.y)),
          String(Math.max(100, Math.round(phys.width))),
          String(Math.max(100, Math.round(phys.height))),
          '1440',
          '82',
        ],
        { windowsHide: true, maxBuffer: 10 * 1024 * 1024, timeout: 6000 },
        (err, stdout) => {
          if (err || !stdout || stdout.trim().length < 100) {
            resolve(null);
          } else {
            resolve(stdout.trim());
          }
        },
      );
    });
  }

  /**
   * Captures the exact Advantun Hub window area (including WebContentsViews, Tools,
   * Split View, and embedded WinBox/PuTTY windows) while briefly hiding Clippy so
   * he doesn't block or appear inside the screenshot.
   */
  public async captureMainWindow(): Promise<string | null> {
    if (this.mainWindow.isDestroyed()) return null;

    const wasVisible = Boolean(this.win && !this.win.isDestroyed() && this.win.isVisible());
    if (wasVisible && this.win && !this.win.isDestroyed()) {
      this.win.hide();
      // Give Windows DWM ~55ms to compose one clean frame without Clippy
      await new Promise((r) => setTimeout(r, 55));
    }

    try {
      // Method 1 (Primary): Electron native desktopCapturer (DXGI/WGC)
      try {
        const bounds = this.mainWindow.getBounds();
        const display = screen.getDisplayMatching(bounds);
        const scale = display.scaleFactor || 1;
        const thumbW = Math.max(640, Math.round(display.size.width * scale));
        const thumbH = Math.max(480, Math.round(display.size.height * scale));

        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: thumbW, height: thumbH },
        });

        const matched =
          sources.find((s) => s.display_id && String(s.display_id) === String(display.id)) || sources[0];

        if (matched && !matched.thumbnail.isEmpty()) {
          const fullSize = matched.thumbnail.getSize();
          const scaleX = fullSize.width / Math.max(1, display.size.width);
          const scaleY = fullSize.height / Math.max(1, display.size.height);

          const relX = Math.max(0, Math.round((bounds.x - display.bounds.x) * scaleX));
          const relY = Math.max(0, Math.round((bounds.y - display.bounds.y) * scaleY));
          const cropW = Math.max(32, Math.min(fullSize.width - relX, Math.round(bounds.width * scaleX)));
          const cropH = Math.max(32, Math.min(fullSize.height - relY, Math.round(bounds.height * scaleY)));

          let img = matched.thumbnail.crop({ x: relX, y: relY, width: cropW, height: cropH });
          if (cropW > 1440) {
            img = img.resize({ width: 1440, quality: 'better' });
          }
          const jpg = img.toJPEG(82);
          if (jpg && jpg.length > 500) {
            return jpg.toString('base64');
          }
        }
      } catch (err) {
        console.warn('[CompanionManager] desktopCapturer fallback:', err);
      }

      // Method 2: Native ScreenSnap.exe (Win32 CopyFromScreen)
      const snap = await this.captureViaScreenSnapExe();
      if (snap) return snap;

      // Method 3: Active WebContentsView or mainWindow webContents capturePage()
      return await this.getFallbackCapture();
    } finally {
      if (wasVisible && this.enabled && this.win && !this.win.isDestroyed()) {
        this.syncPosition(true);
        if (this.expanded) {
          this.win.focus();
        }
      }
    }
  }
}
