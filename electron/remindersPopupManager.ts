import { BrowserWindow, screen } from 'electron';
import type { AppConfig } from '../shared/types';

const POPUP_WIDTH = 416;
const POPUP_HEIGHT = 520;

export class RemindersPopupManager {
  private win: BrowserWindow | null = null;
  private isOpen = false;
  private readyToShow = false;
  private pinned = false;
  private lastBlurAt = 0;
  private extraBottomMargin = 0;

  constructor(
    private mainWindow: BrowserWindow,
    private preloadPath: string,
    private devServerUrl: string | undefined,
    private prodIndexHtml: string,
    private onVisibilityChanged: (open: boolean) => void,
    initialExtraBottomMargin = 0,
  ) {
    this.extraBottomMargin = Math.max(0, Math.round(initialExtraBottomMargin));
  }

  private ensureWindow(): BrowserWindow | null {
    if (this.mainWindow.isDestroyed()) return null;
    if (this.win && !this.win.isDestroyed()) return this.win;

    this.readyToShow = false;
    this.win = new BrowserWindow({
      parent: this.mainWindow,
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
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.win.once('ready-to-show', () => {
      this.readyToShow = true;
      if (this.isOpen && this.win && !this.win.isDestroyed()) {
        this.positionAboveStatusBar(this.win);
        this.win.show();
        this.win.moveTop();
        this.win.focus();
      }
    });

    this.win.on('blur', () => {
      if (this.pinned) return;
      this.lastBlurAt = Date.now();
      this.hide();
    });

    this.win.on('closed', () => {
      this.win = null;
      this.readyToShow = false;
      if (this.isOpen) {
        this.isOpen = false;
        this.onVisibilityChanged(false);
      }
    });

    if (this.devServerUrl) {
      const sep = this.devServerUrl.includes('?') ? '&' : '?';
      void this.win.loadURL(`${this.devServerUrl}${sep}mode=reminders-popup`).catch(() => {});
    } else {
      void this.win
        .loadFile(this.prodIndexHtml, { query: { mode: 'reminders-popup' } })
        .catch(() => {});
    }

    return this.win;
  }

  public prewarm(): void {
    this.ensureWindow();
  }

  private positionAboveStatusBar(win: BrowserWindow): void {
    if (this.mainWindow.isDestroyed()) return;
    const parentBounds = this.mainWindow.getBounds();
    const display = screen.getDisplayMatching(parentBounds);
    const wa = display.workArea;

    const w = Math.min(POPUP_WIDTH, Math.max(320, wa.width - 24));
    const h = Math.min(POPUP_HEIGHT, Math.max(300, Math.min(parentBounds.height - 64, wa.height - 48)));

    let x = parentBounds.x + parentBounds.width - w - 10;
    let y = parentBounds.y + parentBounds.height - h - (34 + this.extraBottomMargin);

    if (x < wa.x + 8) x = wa.x + 8;
    if (x + w > wa.x + wa.width - 8) x = wa.x + wa.width - w - 8;
    if (y < wa.y + 8) y = wa.y + 8;
    if (y + h > wa.y + wa.height - 8) y = wa.y + wa.height - h - 8;

    win.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) }, false);
  }

  public toggle(): boolean {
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
    if (!win || win.isDestroyed()) return;
    this.positionAboveStatusBar(win);
    if (!this.isOpen) {
      this.isOpen = true;
      this.onVisibilityChanged(true);
    }
    if (this.readyToShow) {
      win.show();
      win.moveTop();
      win.focus();
      win.webContents.send('reminders-popup:state', true);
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

  public setPinned(pinned: boolean): void {
    this.pinned = Boolean(pinned);
  }

  public setExtraBottomMargin(marginPx: number): void {
    const next = Math.max(0, Math.round(marginPx));
    if (next === this.extraBottomMargin) return;
    this.extraBottomMargin = next;
    if (this.isOpen && this.win && !this.win.isDestroyed()) {
      this.positionAboveStatusBar(this.win);
    }
  }

  public handleParentMoveOrResize(): void {
    if (this.pinned && this.isOpen && this.win && !this.win.isDestroyed()) {
      this.positionAboveStatusBar(this.win);
    } else {
      this.hide();
    }
  }

  public sendConfig(cfg: AppConfig): void {
    if (this.win && !this.win.isDestroyed()) {
      try {
        this.win.webContents.send('config:updated', cfg);
      } catch {
        // ignore
      }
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
    this.readyToShow = false;
  }
}
