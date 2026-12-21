import { BrowserWindow, screen } from 'electron';
import path from 'path';
import type { AppConfig, CustomProfileSummary, VaultPopupAnchor } from '../shared/types';

const POPUP_WIDTH = 404;
const POPUP_HEIGHT = 486;

export class VaultPopupManager {
  private mainWindow: BrowserWindow;
  private hostWindow: BrowserWindow;
  private win: BrowserWindow | null = null;
  private visible = false;
  private readyToShow = false;
  private lastBlurAt = 0;
  private onVisibilityChanged: (open: boolean) => void;

  constructor(opts: {
    mainWindow: BrowserWindow;
    onVisibilityChanged: (open: boolean) => void;
  }) {
    this.mainWindow = opts.mainWindow;
    this.hostWindow = opts.mainWindow;
    this.onVisibilityChanged = opts.onVisibilityChanged;
  }

  private ensureWindow(): BrowserWindow | null {
    if (this.mainWindow.isDestroyed()) return null;
    if (this.win && !this.win.isDestroyed()) return this.win;

    const parent = this.hostWindow && !this.hostWindow.isDestroyed() ? this.hostWindow : this.mainWindow;
    this.readyToShow = false;
    this.win = new BrowserWindow({
      parent,
      width: POPUP_WIDTH,
      height: POPUP_HEIGHT,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: true,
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
      if (this.visible && this.win && !this.win.isDestroyed()) {
        this.win.show();
        this.win.moveTop();
        this.win.focus();
      }
    });

    this.win.on('blur', () => {
      this.lastBlurAt = Date.now();
      this.hide();
    });

    this.win.on('closed', () => {
      this.win = null;
      this.visible = false;
      this.readyToShow = false;
      this.onVisibilityChanged(false);
    });

    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
      const sep = devUrl.includes('?') ? '&' : '?';
      this.win.loadURL(`${devUrl}${sep}mode=vault-popup`).catch(() => {});
    } else {
      this.win
        .loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'), {
          query: { mode: 'vault-popup' },
        })
        .catch(() => {});
    }

    return this.win;
  }

  public prewarm(): void {
    this.ensureWindow();
  }

  private computeBounds(
    anchor: VaultPopupAnchor,
    targetWin: BrowserWindow,
  ): { x: number; y: number; width: number; height: number } {
    const content = targetWin.getContentBounds();
    const display = screen.getDisplayMatching(content);
    const wa = display.workArea;

    const popupW = Math.min(POPUP_WIDTH, Math.max(300, content.width - 16));
    const popupH = Math.min(POPUP_HEIGHT, Math.max(280, content.height - 80));

    const desiredRight = content.x + anchor.x + anchor.width + 64;
    let x = Math.round(desiredRight - popupW);
    const minX = Math.max(wa.x + 6, content.x + 8);
    const maxX = Math.min(wa.x + wa.width - popupW - 6, content.x + content.width - popupW - 8);
    x = Math.max(minX, Math.min(maxX, x));

    let y = Math.round(content.y + anchor.y + anchor.height + 4);
    const maxY = Math.min(wa.y + wa.height - popupH - 6, content.y + content.height - popupH - 24);
    y = Math.max(content.y + 30, Math.min(maxY, y));

    return { x, y, width: popupW, height: popupH };
  }

  public toggle(anchor: VaultPopupAnchor, targetWindow?: BrowserWindow | null): void {
    const host = targetWindow && !targetWindow.isDestroyed() ? targetWindow : this.mainWindow;
    const sameHost = host === this.hostWindow;
    if (sameHost && (this.visible || Date.now() - this.lastBlurAt < 220)) {
      this.hide();
      return;
    }
    this.show(anchor, host);
  }

  public show(anchor: VaultPopupAnchor, targetWindow?: BrowserWindow | null): void {
    const host = targetWindow && !targetWindow.isDestroyed() ? targetWindow : this.mainWindow;
    if (host.isDestroyed()) return;

    const w = this.ensureWindow();
    if (!w || w.isDestroyed()) return;

    if (this.hostWindow !== host) {
      this.hostWindow = host;
      try {
        w.setParentWindow(host);
      } catch {
        // ignore if unsupported
      }
    }

    const bounds = this.computeBounds(anchor, host);
    w.setBounds(bounds, false);
    this.visible = true;
    this.onVisibilityChanged(true);

    if (this.readyToShow) {
      w.show();
      w.moveTop();
      w.focus();
      w.webContents.send('vault-popup:state', true);
    }
  }

  public hide(): void {
    if (!this.visible && (!this.win || this.win.isDestroyed() || !this.win.isVisible())) return;
    this.visible = false;
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
    this.onVisibilityChanged(false);
  }

  public detachFromWindow(closingWin: BrowserWindow): void {
    if (this.hostWindow === closingWin) {
      this.hide();
      this.hostWindow = this.mainWindow;
      if (this.win && !this.win.isDestroyed() && !this.mainWindow.isDestroyed()) {
        try {
          this.win.setParentWindow(this.mainWindow);
        } catch {
          // ignore
        }
      }
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public sendConfig(cfg: AppConfig): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send('config:updated', cfg);
    }
  }

  public sendCustomProfiles(entries: CustomProfileSummary[]): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send('custom-vault:updated', entries);
    }
  }

  public destroy(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
    this.visible = false;
    this.readyToShow = false;
  }
}
