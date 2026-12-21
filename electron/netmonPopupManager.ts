import { BrowserWindow, screen } from 'electron';
import path from 'path';

const POPUP_WIDTH = 472;
const POPUP_HEIGHT = 560;

export class NetMonPopupManager {
  private win: BrowserWindow | null = null;
  private isOpen = false;
  private lastBlurAt = 0;

  constructor(
    private mainWindow: BrowserWindow,
    private preloadPath: string,
    private devServerUrl: string | undefined,
    private prodIndexHtml: string,
    private onVisibilityChanged: (open: boolean) => void,
  ) {}

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;

    this.win = new BrowserWindow({
      parent: this.mainWindow,
      width: POPUP_WIDTH,
      height: POPUP_HEIGHT,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      show: false,
      hasShadow: true,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    this.win.on('blur', () => {
      this.lastBlurAt = Date.now();
      this.hide();
    });

    this.win.on('closed', () => {
      this.win = null;
      if (this.isOpen) {
        this.isOpen = false;
        this.onVisibilityChanged(false);
      }
    });

    if (this.devServerUrl) {
      void this.win.loadURL(`${this.devServerUrl}?mode=netmon-popup`);
    } else {
      void this.win.loadFile(this.prodIndexHtml, { search: '?mode=netmon-popup' });
    }

    return this.win;
  }

  private positionAboveStatusBar(win: BrowserWindow): void {
    if (this.mainWindow.isDestroyed()) return;
    const parentBounds = this.mainWindow.getBounds();
    const display = screen.getDisplayMatching(parentBounds);
    const wa = display.workArea;

    const w = Math.min(POPUP_WIDTH, Math.max(320, wa.width - 24));
    const h = Math.min(POPUP_HEIGHT, Math.max(300, Math.min(parentBounds.height - 64, wa.height - 48)));

    let x = parentBounds.x + parentBounds.width - w - 10;
    let y = parentBounds.y + parentBounds.height - h - 34;

    if (x < wa.x + 8) x = wa.x + 8;
    if (x + w > wa.x + wa.width - 8) x = wa.x + wa.width - w - 8;
    if (y < wa.y + 8) y = wa.y + 8;
    if (y + h > wa.y + wa.height - 8) y = wa.y + wa.height - h - 8;

    win.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) }, false);
  }

  public toggle(): boolean {
    // If just closed by blur when user clicked the StatusBar toggle button, don't immediately re-open
    if (!this.isOpen && Date.now() - this.lastBlurAt < 220) {
      return false;
    }
    if (this.isOpen) {
      this.hide();
      return false;
    }
    this.show();
    return true;
  }

  public show(): void {
    if (this.mainWindow.isDestroyed()) return;
    const win = this.ensureWindow();
    this.positionAboveStatusBar(win);
    win.show();
    win.focus();
    if (!this.isOpen) {
      this.isOpen = true;
      this.onVisibilityChanged(true);
    }
  }

  public hide(): void {
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
    if (this.isOpen) {
      this.isOpen = false;
      this.onVisibilityChanged(false);
    }
  }

  public getWebContents() {
    if (this.win && !this.win.isDestroyed()) return this.win.webContents;
    return null;
  }

  public destroy(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
    this.isOpen = false;
  }
}
