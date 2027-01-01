import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, Notification, powerMonitor, screen, session, shell, type MenuItemConstructorOptions } from 'electron';
import fs from 'fs';
import path from 'path';

// Suppress harmless pipe/shutdown errors (e.g. write EPIPE on exit, Object has been destroyed)
// so Electron never displays an unhandled exception popup dialog when closing the app.
process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
  const code = err?.code || '';
  const msg = String(err?.message || err || '');
  if (
    code === 'EPIPE' ||
    code === 'ERR_STREAM_DESTROYED' ||
    code === 'ECONNRESET' ||
    /EPIPE|broken pipe|Object has been destroyed|stream was destroyed/i.test(msg)
  ) {
    return;
  }
  console.error('[Advantun Hub] Uncaught exception:', err);
});

process.on('unhandledRejection', (reason) => {
  const msg = String(reason || '');
  if (/EPIPE|broken pipe|Object has been destroyed|stream was destroyed/i.test(msg)) {
    return;
  }
  console.error('[Advantun Hub] Unhandled rejection:', reason);
});
import { getCompanionMeta, normalizeCompanionCharacter } from '../shared/companions';
import { tr } from '../shared/i18n';
import {
  GOOGLE_HUB_ITEM_ID,
  GOOGLE_WORKSPACE_TOOL_ID,
  LOCAL_DRIVE_ITEM_ID,
  OUTLOOK_TOOL_ID,
  TOOLS_ITEM_ID,
  type AppConfig,
  type AppTheme,
  type AppToastEvent,
  type CompanionAskRequest,
  type CredentialSavePromptEvent,
  type CustomProfileInput,
  type CustomProfileSummary,
  type DisplayMonitorInfo,
  type DnsLookupRequest,
  type GoogleCalendarCreateRequest,
  type GoogleMailSendRequest,
  type GoogleWorkspaceOpenRequest,
  type GoogleWorkspaceOpenResult,
  type IpScanRequest,
  type LaunchToolRequest,
  type LaunchToolResult,
  type LayoutRect,
  type LocalToolKind,
  type MultiScreenPreset,
  type MultiScreenSnapshot,
  type PingRequest,
  type PlatformNotificationPayload,
  type PortScanRequest,
  type ReminderItem,
  type TracertRequest,
  type VaultActiveContext,
  type VaultAutofillResult,
  type VaultEntryInput,
  type VaultEntrySummary,
  type VaultPopupAnchor,
  type ViewportLayout,
  type WebAppItem,
  type WorkspaceWindowState,
  type FeedbackAdminConfigRequest,
  type FeedbackSubmitRequest,
  type FeedbackUpdateRequest,
} from '../shared/types';
import { AiCompanionService } from './aiCompanion';
import { DriveAutoUpdater } from './autoUpdater';
import { CompanionManager } from './companionManager';
import { FeedbackService } from './feedbackService';
import { NetMonMonitorService } from './netmonMonitor';
import { NetMonPopupManager } from './netmonPopupManager';
import { ReminderScheduler } from './reminderScheduler';
import { RemindersPopupManager } from './remindersPopupManager';
import { ConfigStore, findExecutableInDirectory, normalizeUiZoom } from './configStore';
import { CustomProfileVault } from './customProfileVault';
import { EmbedManager, type EmbedWindowSlot } from './embedManager';
import { extractFaviconDataUrl, fetchImageAsDataUrl } from './faviconExtractor';
import { GoogleApiService } from './googleApiService';
import { getGoogleBrowserInfo } from './googleBrowser';
import {
  detectGoogleDriveDesktopExe,
  detectLocalGoogleDrive,
  detectNativeOutlookPath,
  detectWhatsAppPath,
  isShellAppsFolderUri,
  listLocalDriveDir,
  resolveWindowsAppsExeToShellUri,
  searchLocalDrive,
} from './nativeIntegrations';
import {
  getMyPublicIp,
  runIpReputationCheck,
  runMacVendorLookup,
  runSpeedtestLookup,
  runWhoisLookup,
  searchMacVendorsByName,
} from './netIntel';
import { NetToolsManager, getLocalNetworkInterfaces, runDnsLookup } from './netTools';
import { PasswordVault } from './passwordVault';
import {
  findRunningExePid,
  focusExternalProcessByPid,
  isProcessPidAlive,
  isSingleInstanceTool,
  launchLocalTool,
} from './toolLauncher';
import { VaultPopupManager } from './vaultPopupManager';
import { ViewManager, type ViewWindowSlot } from './viewManager';

interface SecondaryWindowRecord {
  id: string;
  index: number;
  win: BrowserWindow;
  items: string[];
  activeItemId: string | null;
  splitEnabled: boolean;
  splitRightItemId: string | null;
  splitRatio: number;
  focusedPane: 'left' | 'right';
  layout: ViewportLayout;
  evacuated: boolean;
  lastDisplayId: number;
}

let mainWindow: BrowserWindow | null = null;
let configStore: ConfigStore;
let viewManager: ViewManager | null = null;
let embedManager: EmbedManager | null = null;
let netToolsManager: NetToolsManager | null = null;
let aiCompanion: AiCompanionService;
let driveAutoUpdater: DriveAutoUpdater | null = null;
let feedbackService: FeedbackService | null = null;
let netmonMonitor: NetMonMonitorService | null = null;
let netmonPopupManager: NetMonPopupManager | null = null;
let remindersPopupManager: RemindersPopupManager | null = null;
let reminderScheduler: ReminderScheduler | null = null;
let companionManager: CompanionManager | null = null;
let vaultPopupManager: VaultPopupManager | null = null;
let passwordVault: PasswordVault;
let customProfileVault: CustomProfileVault;
let googleApiService: GoogleApiService;

const secondaryWindows = new Map<string, SecondaryWindowRecord>();
let nextSecondaryWindowSeq = 2;
let lastFocusedWindowId = 'main';
const singleInstanceExternalPids = new Map<string, number>();
const faviconFetchInFlight = new Set<string>();

async function persistWebFaviconFromUrl(webId: string, faviconUrl: string): Promise<void> {
  if (!webId || !faviconUrl || faviconFetchInFlight.has(`live:${webId}`)) return;
  const cur = configStore.get();
  const web = cur.webs.find((w) => w.id === webId);
  if (!web || web.faviconDataUrl) return;
  faviconFetchInFlight.add(`live:${webId}`);
  try {
    const dataUrl = await fetchImageAsDataUrl(faviconUrl, Boolean(web.ignoreCertErrors));
    if (!dataUrl) return;
    const latest = configStore.get();
    const updated = latest.webs.map((w) => (w.id === webId ? { ...w, faviconDataUrl: dataUrl } : w));
    const next = configStore.update({ webs: updated });
    companionManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    sendConfigUpdate(next);
  } finally {
    faviconFetchInFlight.delete(`live:${webId}`);
  }
}

async function refreshMissingWebFavicons(): Promise<void> {
  const cur = configStore.get();
  const targets = cur.webs.filter((w) => !w.faviconDataUrl && w.url && !faviconFetchInFlight.has(w.id));
  if (targets.length === 0) return;

  await Promise.all(
    targets.map(async (w) => {
      faviconFetchInFlight.add(w.id);
      try {
        const dataUrl = await extractFaviconDataUrl(w.url, Boolean(w.ignoreCertErrors));
        if (!dataUrl) return;
        const latest = configStore.get();
        const stillThere = latest.webs.find((item) => item.id === w.id);
        if (!stillThere || stillThere.faviconDataUrl) return;
        const updated = latest.webs.map((item) =>
          item.id === w.id ? { ...item, faviconDataUrl: dataUrl } : item,
        );
        const next = configStore.update({ webs: updated });
        companionManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    sendConfigUpdate(next);
      } finally {
        faviconFetchInFlight.delete(w.id);
      }
    }),
  );
}

function applyUiZoomToWindow(win: BrowserWindow | null, zoom: number): void {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
  try {
    win.webContents.setZoomFactor(normalizeUiZoom(zoom));
  } catch {
    // ignore
  }
}

function applyUiZoomAll(zoom: number): void {
  const z = normalizeUiZoom(zoom);
  applyUiZoomToWindow(mainWindow, z);
  for (const rec of secondaryWindows.values()) {
    applyUiZoomToWindow(rec.win, z);
  }
  setTimeout(() => syncAllLayouts(), 35);
}

function scaleRectByZoom(rect: LayoutRect | null, zoom: number): LayoutRect | null {
  if (!rect) return null;
  if (zoom === 1) return rect;
  return {
    x: Math.round(rect.x * zoom),
    y: Math.round(rect.y * zoom),
    width: Math.round(rect.width * zoom),
    height: Math.round(rect.height * zoom),
  };
}

function scaleLayoutByZoom(layout: ViewportLayout, zoom: number): ViewportLayout {
  const z = normalizeUiZoom(zoom);
  if (z === 1) return layout;
  return {
    visible: layout.visible,
    left: scaleRectByZoom(layout.left, z),
    right: scaleRectByZoom(layout.right, z),
    windowWidth: layout.windowWidth ? Math.round(layout.windowWidth * z) : undefined,
    windowHeight: layout.windowHeight ? Math.round(layout.windowHeight * z) : undefined,
  };
}

function resolveSenderWindowId(sender: Electron.WebContents): string {
  const win = BrowserWindow.fromWebContents(sender);
  if (!win || win === mainWindow) return 'main';
  for (const rec of secondaryWindows.values()) {
    if (rec.win === win) return rec.id;
  }
  return 'main';
}

const STANDARD_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

// Prevent Chromium from throttling, suspending, or occluding background WebContentsViews (keeps NetMon running 24/7)
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (process.platform === 'linux' && process.env.DISPLAY) {
  // Force X11/XWayland backend so native X11 window embedding (EmbedHostLinux) works on both X11 and Wayland desktops
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}

function getThemeBg(theme: AppTheme): string {
  switch (theme) {
    case 'win95':
      return '#d4d0c8';
    case 'win95-dark':
      return '#2b2d30';
    case 'light':
      return '#f3f5f9';
    case 'custom':
      return configStore?.get()?.customTheme?.bgApp || '#0f111a';
    case 'dark':
    default:
      return '#0d1017';
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.moveTop();
      mainWindow.focus();
    }
  });
}

function getAppIconPath(): string | undefined {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.resourcesPath || '', 'assets', 'icon.ico'),
          path.join(__dirname, '..', '..', 'assets', 'icon.ico'),
          path.join(process.resourcesPath || '', 'assets', 'icon.png'),
          path.join(__dirname, '..', '..', 'assets', 'icon.png'),
        ]
      : [
          path.join(process.resourcesPath || '', 'assets', 'icon.png'),
          path.join(__dirname, '..', '..', 'assets', 'icon.png'),
          path.join(process.resourcesPath || '', 'assets', 'icon.ico'),
          path.join(__dirname, '..', '..', 'assets', 'icon.ico'),
        ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function broadcastToWorkspaces(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    try {
      mainWindow.webContents.send(channel, payload);
    } catch {
      // Ignore shutdown races when webContents is tearing down
    }
  }
  for (const rec of secondaryWindows.values()) {
    if (!rec.win.isDestroyed() && !rec.win.webContents.isDestroyed()) {
      try {
        rec.win.webContents.send(channel, payload);
      } catch {
        // Ignore shutdown races
      }
    }
  }
}

function sendToast(toast: AppToastEvent): void {
  broadcastToWorkspaces('app:toast', toast);
}

function sendConfigUpdate(cfg: AppConfig): void {
  broadcastToWorkspaces('config:updated', cfg);
  companionManager?.sendConfig(cfg);
  vaultPopupManager?.sendConfig(cfg);
  const nmWc = netmonPopupManager?.getWebContents();
  if (nmWc && !nmWc.isDestroyed()) {
    try { nmWc.send('config:updated', cfg); } catch {}
  }
  remindersPopupManager?.sendConfig(cfg);
}

function broadcastVaultUpdated(entries?: VaultEntrySummary[]): void {
  const list = entries ?? passwordVault.list();
  broadcastToWorkspaces('vault:updated', list);
}

function broadcastCustomVaultUpdated(entries?: CustomProfileSummary[]): void {
  const list = entries ?? customProfileVault.list();
  broadcastToWorkspaces('custom-vault:updated', list);
  vaultPopupManager?.sendCustomProfiles(list);
}

function getOrderedDisplays(): DisplayMonitorInfo[] {
  const primary = screen.getPrimaryDisplay();
  const raw = [...screen.getAllDisplays()].sort((a, b) => {
    if (a.id === primary.id) return -1;
    if (b.id === primary.id) return 1;
    if (a.bounds.x !== b.bounds.x) return a.bounds.x - b.bounds.x;
    return a.bounds.y - b.bounds.y;
  });

  const lang = configStore?.get().language || 'es';
  return raw.map((d, idx) => ({
    id: d.id,
    index: idx + 1,
    label:
      d.label?.trim() ||
      (d.id === primary.id
        ? tr(lang, `Pantalla ${idx + 1} (Principal)`, `Monitor ${idx + 1} (Primary)`)
        : tr(lang, `Pantalla ${idx + 1}`, `Monitor ${idx + 1}`)),
    primary: d.id === primary.id,
    bounds: { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height },
    workArea: { x: d.workArea.x, y: d.workArea.y, width: d.workArea.width, height: d.workArea.height },
    scaleFactor: d.scaleFactor || 1,
  }));
}

function getMultiScreenSnapshot(): MultiScreenSnapshot {
  const displays = getOrderedDisplays();
  const findDisplayInfo = (win: BrowserWindow | null): { id: number; index: number } => {
    if (!win || win.isDestroyed()) {
      return { id: displays[0]?.id ?? 0, index: 1 };
    }
    const matched = screen.getDisplayMatching(win.getBounds());
    const found = displays.find((d) => d.id === matched.id) || displays[0];
    return { id: found?.id ?? matched.id, index: found?.index ?? 1 };
  };

  const cfg = configStore.get();
  const lang = cfg.language;
  const mainDisp = findDisplayInfo(mainWindow);
  const windows: WorkspaceWindowState[] = [
    {
      id: 'main',
      index: 1,
      isMain: true,
      title: tr(lang, 'Ventana Principal', 'Main Window'),
      displayId: mainDisp.id,
      displayIndex: mainDisp.index,
      items: [],
      activeItemId: cfg.activeWebId,
      splitEnabled: cfg.splitEnabled,
      splitRightItemId: cfg.splitRightWebId,
      splitRatio: cfg.splitRatio || 0.5,
      focusedPane: cfg.focusedPane || 'left',
      isMaximized: mainWindow && !mainWindow.isDestroyed() ? mainWindow.isMaximized() : false,
    },
  ];

  const sortedSec = Array.from(secondaryWindows.values()).sort((a, b) => a.index - b.index);
  for (const rec of sortedSec) {
    if (rec.win.isDestroyed()) continue;
    const dInfo = findDisplayInfo(rec.win);
    windows.push({
      id: rec.id,
      index: rec.index,
      isMain: false,
      title: tr(lang, `Ventana ${rec.index}`, `Window ${rec.index}`),
      displayId: dInfo.id,
      displayIndex: dInfo.index,
      items: [...rec.items],
      activeItemId: rec.activeItemId,
      splitEnabled: rec.splitEnabled,
      splitRightItemId: rec.splitRightItemId,
      splitRatio: rec.splitRatio,
      focusedPane: rec.focusedPane,
      isMaximized: rec.win.isMaximized(),
    });
  }

  return { displays, windows };
}

function broadcastMultiScreenUpdated(): void {
  const snap = getMultiScreenSnapshot();
  broadcastToWorkspaces('multi:updated', snap);
}

function findSecondaryHostingItem(itemId: string | null | undefined): SecondaryWindowRecord | null {
  if (!itemId) return null;
  for (const rec of secondaryWindows.values()) {
    if (!rec.win.isDestroyed() && rec.items.includes(itemId)) {
      return rec;
    }
  }
  return null;
}

function getAllSecondaryItemIds(): Set<string> {
  const set = new Set<string>();
  for (const rec of secondaryWindows.values()) {
    if (rec.win.isDestroyed()) continue;
    for (const id of rec.items) set.add(id);
  }
  return set;
}

function getFocusedItemId(): string | null {
  if (lastFocusedWindowId !== 'main') {
    const sec = secondaryWindows.get(lastFocusedWindowId);
    if (sec && !sec.win.isDestroyed()) {
      if (sec.splitEnabled && sec.focusedPane === 'right' && sec.splitRightItemId) {
        return sec.splitRightItemId;
      }
      if (sec.activeItemId) return sec.activeItemId;
    }
  }
  const cfg = configStore.get();
  if (cfg.splitEnabled && cfg.focusedPane === 'right' && cfg.splitRightWebId) {
    return cfg.splitRightWebId;
  }
  return cfg.activeWebId;
}

function getActiveVaultContext(): VaultActiveContext {
  const cfg = configStore.get();
  const lang = cfg.language;
  const focusedId = getFocusedItemId();
  if (!focusedId) {
    return { kind: 'none', label: 'Advantun Hub' };
  }
  if (focusedId === TOOLS_ITEM_ID) {
    return { kind: 'tools', label: tr(lang, 'Tools de Red', 'Network Tools') };
  }
  if (focusedId === GOOGLE_HUB_ITEM_ID) {
    return { kind: 'tools', label: 'Google Hub' };
  }
  if (focusedId === LOCAL_DRIVE_ITEM_ID) {
    return { kind: 'tools', label: 'Google Drive (Nativo)' };
  }
  const emb = embedManager?.getSessions().find((s) => s.id === focusedId);
  if (emb) {
    return { kind: 'embedded', label: emb.title };
  }
  const web = [...cfg.webs, ...(viewManager?.getQuickWebs() ?? [])].find((w) => w.id === focusedId);
  if (web) {
    const subSnap = viewManager?.getSubTabsSnapshot();
    const activeTabId = subSnap?.activeByParent[web.id] || web.id;
    const states = viewManager?.getAllStates() ?? {};
    const st = states[activeTabId] || states[web.id];
    return {
      kind: 'web',
      label: web.name,
      url: st?.url || web.url,
    };
  }
  return { kind: 'none', label: 'Advantun Hub' };
}

function isValidItemId(id: string | null | undefined): boolean {
  if (!id) return false;
  if (id === TOOLS_ITEM_ID || id === GOOGLE_HUB_ITEM_ID || id === LOCAL_DRIVE_ITEM_ID) return true;
  if (viewManager?.isWebId(id)) return true;
  if (embedManager?.hasSession(id)) return true;
  return false;
}

function getAllViewWindowSlots(): ViewWindowSlot[] {
  const slots: ViewWindowSlot[] = [];
  if (mainWindow && !mainWindow.isDestroyed()) {
    const cfg = configStore.get();
    const leftId = cfg.activeWebId;
    const rightId = cfg.splitEnabled && cfg.splitRightWebId && cfg.splitRightWebId !== leftId ? cfg.splitRightWebId : null;
    slots.push({
      windowId: 'main',
      browserWindow: mainWindow,
      layout: viewManager?.getLastLayout() ?? { visible: true, left: null, right: null },
      leftItemId: leftId,
      rightItemId: rightId,
    });
  }
  for (const rec of secondaryWindows.values()) {
    if (rec.win.isDestroyed()) continue;
    const leftId = rec.activeItemId;
    const rightId =
      rec.splitEnabled && rec.splitRightItemId && rec.splitRightItemId !== leftId ? rec.splitRightItemId : null;
    slots.push({
      windowId: rec.id,
      browserWindow: rec.win,
      layout: rec.layout,
      leftItemId: leftId,
      rightItemId: rightId,
    });
  }
  return slots;
}

let syncLayoutTimer: NodeJS.Timeout | null = null;
let batchingMultiScreen = false;

function syncAllLayouts(): void {
  if (syncLayoutTimer) {
    clearTimeout(syncLayoutTimer);
    syncLayoutTimer = null;
  }
  if (!viewManager) return;
  const slots = getAllViewWindowSlots();
  viewManager.applyLayout();
  const embedSlots: EmbedWindowSlot[] = slots.map((s) => ({
    browserWindow: s.browserWindow,
    leftId: s.leftItemId,
    rightId: s.rightItemId,
    layout: s.layout,
  }));
  embedManager?.syncMultiWindowLayouts(embedSlots);
  companionManager?.syncPosition();
}

function scheduleSyncAllLayouts(): void {
  if (syncLayoutTimer) return;
  syncLayoutTimer = setTimeout(() => {
    syncLayoutTimer = null;
    syncAllLayouts();
  }, 16);
}

/**
 * Places a BrowserWindow cleanly onto a target display on Windows without DWM
 * unmaximize/setBounds/maximize race conditions or animation lag.
 */
function placeWindowOnDisplay(
  win: BrowserWindow,
  targetDisp: DisplayMonitorInfo,
  maximize: boolean,
): void {
  if (win.isDestroyed()) return;
  const wa = targetDisp.workArea;
  const curDisplay = screen.getDisplayMatching(win.getBounds());
  const alreadyOnDisplay = curDisplay.id === targetDisp.id;
  const isMax = win.isMaximized();

  if (alreadyOnDisplay && maximize && isMax) {
    // Already maximized on the exact target display — nothing to move!
    return;
  }

  const targetBounds: LayoutRect = {
    x: Math.round(wa.x + 20),
    y: Math.round(wa.y + 20),
    width: Math.max(820, Math.round(wa.width - 40)),
    height: Math.max(560, Math.round(wa.height - 40)),
  };

  if (alreadyOnDisplay && maximize && !isMax) {
    win.maximize();
    return;
  }

  if (isMax) {
    win.unmaximize();
  }
  win.setBounds(targetBounds, false);

  if (maximize) {
    // Give Windows DWM one short tick to register the new monitor/DPI before maximizing
    setTimeout(() => {
      if (win.isDestroyed()) return;
      win.maximize();
      setTimeout(() => {
        if (win.isDestroyed()) return;
        syncAllLayouts();
        viewManager?.refreshVisibleViews(true, win);
        broadcastMultiScreenUpdated();
      }, 45);
    }, 28);
  }
}

function ensureMainNotShowingDetached(detachedIds: Set<string>): void {
  const cfg = configStore.get();
  let nextLeft = cfg.activeWebId;
  let nextRight = cfg.splitRightWebId;
  let nextSplit = cfg.splitEnabled;
  let changed = false;

  const pickAvailableForMain = (exclude: Array<string | null | undefined>): string | null => {
    const blocked = new Set(exclude.filter(Boolean) as string[]);
    const candidate =
      cfg.webs.find((w) => !detachedIds.has(w.id) && !blocked.has(w.id) && !w.useNativeBrowser)?.id ||
      cfg.webs.find((w) => !detachedIds.has(w.id) && !blocked.has(w.id))?.id ||
      viewManager?.getQuickWebs().find((w) => !detachedIds.has(w.id) && !blocked.has(w.id))?.id ||
      embedManager?.getSessions().find((s) => !detachedIds.has(s.id) && !blocked.has(s.id))?.id ||
      (!detachedIds.has(TOOLS_ITEM_ID) && !blocked.has(TOOLS_ITEM_ID) ? TOOLS_ITEM_ID : null);
    return candidate || null;
  };

  if (nextLeft && detachedIds.has(nextLeft)) {
    nextLeft = pickAvailableForMain([nextRight]);
    changed = true;
  }
  if (nextRight && (detachedIds.has(nextRight) || nextRight === nextLeft)) {
    nextRight = pickAvailableForMain([nextLeft]);
    if (!nextRight) nextSplit = false;
    changed = true;
  }

  if (changed) {
    const updated = configStore.update({
      activeWebId: nextLeft,
      splitRightWebId: nextRight,
      splitEnabled: nextSplit && Boolean(nextRight),
      focusedPane: nextSplit && Boolean(nextRight) ? cfg.focusedPane : 'left',
    });
    sendConfigUpdate(updated);
  }
}

function removeItemFromSecondary(rec: SecondaryWindowRecord, itemId: string, closeIfEmpty = true): void {
  if (!rec.items.includes(itemId)) return;
  rec.items = rec.items.filter((id) => id !== itemId);
  if (rec.activeItemId === itemId) {
    rec.activeItemId = rec.items.find((id) => id !== rec.splitRightItemId) ?? rec.items[0] ?? null;
  }
  if (rec.splitRightItemId === itemId) {
    rec.splitRightItemId = rec.items.find((id) => id !== rec.activeItemId) ?? null;
    if (!rec.splitRightItemId) {
      rec.splitEnabled = false;
      rec.focusedPane = 'left';
    }
  }
  if (closeIfEmpty && rec.items.length === 0 && !rec.win.isDestroyed()) {
    rec.win.close();
  }
}

function evacuateSecondaryWindow(rec: SecondaryWindowRecord): void {
  if (rec.evacuated) return;
  rec.evacuated = true;
  vaultPopupManager?.detachFromWindow(rec.win);
  viewManager?.evacuateWindow(rec.win);
  embedManager?.evacuateWindow(rec.win);
  secondaryWindows.delete(rec.id);
  if (lastFocusedWindowId === rec.id) {
    lastFocusedWindowId = 'main';
  }
  if (secondaryWindows.size === 0) {
    nextSecondaryWindowSeq = 2;
  }
  // If Main had no active item (e.g. everything was moved out), restore first docked item
  const cfg = configStore.get();
  if (!cfg.activeWebId && rec.items.length > 0) {
    const updated = configStore.update({ activeWebId: rec.items[0] });
    sendConfigUpdate(updated);
  }
  if (!batchingMultiScreen) {
    syncAllLayouts();
    broadcastMultiScreenUpdated();
  }
}

function createSecondaryWindow(opts: {
  items: string[];
  displayId?: number;
  bounds?: LayoutRect;
  maximize?: boolean;
  splitEnabled?: boolean;
  splitRightItemId?: string | null;
}): SecondaryWindowRecord | null {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const cleanItems = opts.items.filter((id) => isValidItemId(id));
  if (cleanItems.length === 0) return null;

  const cfg = configStore.get();
  const displays = getOrderedDisplays();
  const mainDisplayId = screen.getDisplayMatching(mainWindow.getBounds()).id;

  let targetDisplay =
    (opts.displayId !== undefined ? displays.find((d) => d.id === opts.displayId) : undefined) ||
    displays.find((d) => d.id !== mainDisplayId) ||
    displays[0];

  const wa = targetDisplay?.workArea ?? { x: 80, y: 60, width: 1280, height: 820 };
  let winRect: LayoutRect;
  let shouldMaximize = Boolean(opts.maximize);

  if (opts.bounds) {
    winRect = opts.bounds;
  } else if (targetDisplay && targetDisplay.id !== mainDisplayId) {
    // Dedicated secondary monitor: tidy inset bounds & maximize cleanly on that monitor!
    winRect = {
      x: wa.x + 24,
      y: wa.y + 24,
      width: Math.max(820, wa.width - 48),
      height: Math.max(560, wa.height - 48),
    };
    shouldMaximize = opts.maximize !== false;
  } else {
    // Single-monitor fallback: clean staggered window
    const offset = ((nextSecondaryWindowSeq - 2) % 4) * 32;
    const w = Math.max(760, Math.round(wa.width * 0.56));
    const h = Math.max(540, Math.round(wa.height * 0.86));
    winRect = {
      x: Math.min(wa.x + wa.width - w - 12, wa.x + Math.round(wa.width * 0.42) + offset),
      y: wa.y + 24 + offset,
      width: w,
      height: h,
    };
  }

  const index = nextSecondaryWindowSeq++;
  const id = `win-${index}`;
  const iconPath = getAppIconPath();

  const win = new BrowserWindow({
    x: Math.round(winRect.x),
    y: Math.round(winRect.y),
    width: Math.round(winRect.width),
    height: Math.round(winRect.height),
    minWidth: 540,
    minHeight: 400,
    frame: false,
    show: false,
    paintWhenInitiallyHidden: true,
    title: `Advantun Hub — ${tr(cfg.language, `Ventana ${index}`, `Window ${index}`)}`,
    icon: iconPath ? nativeImage.createFromPath(iconPath) : undefined,
    backgroundColor: getThemeBg(cfg.theme),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Pull items out of any previous secondary window
  for (const itemId of cleanItems) {
    const prevHost = findSecondaryHostingItem(itemId);
    if (prevHost) {
      removeItemFromSecondary(prevHost, itemId, true);
    }
  }

  const activeItemId = cleanItems[0];
  const splitRight =
    opts.splitEnabled && opts.splitRightItemId && cleanItems.includes(opts.splitRightItemId) && opts.splitRightItemId !== activeItemId
      ? opts.splitRightItemId
      : opts.splitEnabled && cleanItems.length >= 2
        ? cleanItems[1]
        : null;

  const rec: SecondaryWindowRecord = {
    id,
    index,
    win,
    items: [...cleanItems],
    activeItemId,
    splitEnabled: Boolean(opts.splitEnabled && splitRight),
    splitRightItemId: splitRight,
    splitRatio: 0.5,
    focusedPane: 'left',
    layout: { visible: true, left: null, right: null },
    evacuated: false,
    lastDisplayId: targetDisplay?.id ?? mainDisplayId,
  };

  secondaryWindows.set(id, rec);
  ensureMainNotShowingDetached(getAllSecondaryItemIds());

  let revealed = false;
  const revealWindow = () => {
    if (revealed || win.isDestroyed()) return;
    revealed = true;
    // Re-apply bounds without animation right before showing so Windows places it on the exact monitor
    win.setBounds(
      {
        x: Math.round(winRect.x),
        y: Math.round(winRect.y),
        width: Math.round(winRect.width),
        height: Math.round(winRect.height),
      },
      false,
    );
    if (shouldMaximize) {
      win.maximize();
    }
    win.show();
    win.focus();
    setTimeout(() => {
      if (!win.isDestroyed()) {
        syncAllLayouts();
        viewManager?.refreshVisibleViews(true, win);
        broadcastMultiScreenUpdated();
      }
    }, 35);
  };

  win.once('ready-to-show', revealWindow);
  const revealFallbackTimer = setTimeout(revealWindow, 550);

  let secMoveTimer: NodeJS.Timeout | null = null;
  win.on('focus', () => {
    lastFocusedWindowId = rec.id;
    win.flashFrame(false);
    viewManager?.refreshVisibleViews(false, win);
  });
  win.on('resize', () => {
    vaultPopupManager?.hide();
    scheduleSyncAllLayouts();
  });
  win.on('move', () => {
    vaultPopupManager?.hide();
    if (secMoveTimer) clearTimeout(secMoveTimer);
    secMoveTimer = setTimeout(() => {
      secMoveTimer = null;
      if (win.isDestroyed()) return;
      const curDisp = screen.getDisplayMatching(win.getBounds()).id;
      if (curDisp !== rec.lastDisplayId) {
        rec.lastDisplayId = curDisp;
        broadcastMultiScreenUpdated();
      }
    }, 180);
  });
  win.on('maximize', () => {
    broadcastMultiScreenUpdated();
    setTimeout(() => {
      if (!win.isDestroyed()) {
        syncAllLayouts();
        viewManager?.refreshVisibleViews(false, win);
      }
    }, 45);
  });
  win.on('unmaximize', () => {
    broadcastMultiScreenUpdated();
    setTimeout(() => {
      if (!win.isDestroyed()) {
        syncAllLayouts();
        viewManager?.refreshVisibleViews(false, win);
      }
    }, 45);
  });
  win.on('restore', () => {
    setTimeout(() => {
      if (!win.isDestroyed()) {
        syncAllLayouts();
        viewManager?.refreshVisibleViews(true, win);
      }
    }, 55);
  });
  win.on('close', () => {
    clearTimeout(revealFallbackTimer);
    if (secMoveTimer) clearTimeout(secMoveTimer);
    evacuateSecondaryWindow(rec);
  });
  win.on('closed', () => {
    clearTimeout(revealFallbackTimer);
    if (secMoveTimer) clearTimeout(secMoveTimer);
    evacuateSecondaryWindow(rec);
  });

  win.webContents.on('did-finish-load', () => {
    applyUiZoomToWindow(win, configStore.get().uiZoom ?? 1);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const sep = devUrl.includes('?') ? '&' : '?';
    win.loadURL(`${devUrl}${sep}mode=secondary&winId=${encodeURIComponent(id)}`).catch(() => {});
  } else {
    win
      .loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'), {
        query: { mode: 'secondary', winId: id },
      })
      .catch(() => {});
  }

  lastFocusedWindowId = id;
  if (!batchingMultiScreen) {
    syncAllLayouts();
    broadcastMultiScreenUpdated();
  }
  return rec;
}

function moveItemToWindow(itemId: string, targetWindowId: string, pane?: 'left' | 'right'): void {
  if (!isValidItemId(itemId)) return;

  if (targetWindowId === 'main') {
    const prevHost = findSecondaryHostingItem(itemId);
    if (prevHost) {
      removeItemFromSecondary(prevHost, itemId, true);
    }
    activateItem(itemId, pane, true);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    broadcastMultiScreenUpdated();
    return;
  }

  const target = secondaryWindows.get(targetWindowId);
  if (!target || target.win.isDestroyed()) return;

  const prevHost = findSecondaryHostingItem(itemId);
  if (prevHost && prevHost.id !== target.id) {
    removeItemFromSecondary(prevHost, itemId, true);
  }

  if (!target.items.includes(itemId)) {
    target.items.push(itemId);
  }

  if (pane === 'right') {
    if (target.activeItemId === itemId) {
      target.activeItemId = target.items.find((i) => i !== itemId) ?? itemId;
    }
    if (target.activeItemId !== itemId) {
      target.splitEnabled = true;
      target.splitRightItemId = itemId;
      target.focusedPane = 'right';
    }
  } else if (pane === 'left') {
    if (target.splitRightItemId === itemId) {
      target.splitRightItemId = target.activeItemId !== itemId ? target.activeItemId : null;
    }
    target.activeItemId = itemId;
    target.focusedPane = 'left';
  } else {
    if (target.splitEnabled && target.splitRightItemId === itemId) {
      target.focusedPane = 'right';
    } else {
      target.activeItemId = itemId;
      target.focusedPane = 'left';
    }
  }

  if (viewManager?.isWebId(itemId)) {
    viewManager.clearNotifications(itemId);
  }
  ensureMainNotShowingDetached(getAllSecondaryItemIds());
  syncAllLayouts();
  broadcastMultiScreenUpdated();
  if (target.win.isMinimized()) target.win.restore();
  target.win.focus();
  if (embedManager?.hasSession(itemId)) {
    setTimeout(() => embedManager?.focusSession(itemId), 45);
  }
}

function applyMultiScreenPreset(
  preset: MultiScreenPreset,
  secondaryItemId?: string,
  thirdItemId?: string,
): MultiScreenSnapshot {
  if (!mainWindow || mainWindow.isDestroyed()) return getMultiScreenSnapshot();
  const cfg = configStore.get();
  const displays = getOrderedDisplays();

  if (preset === 'gather-all') {
    batchingMultiScreen = true;
    try {
      for (const rec of Array.from(secondaryWindows.values())) {
        if (!rec.win.isDestroyed()) {
          rec.win.close();
        }
      }
    } finally {
      batchingMultiScreen = false;
    }
    syncAllLayouts();
    broadcastMultiScreenUpdated();
    return getMultiScreenSnapshot();
  }

  const pickItem = (preferred: string | undefined, exclude: Set<string>): string | null => {
    if (preferred && isValidItemId(preferred) && !exclude.has(preferred)) {
      const w = cfg.webs.find((x) => x.id === preferred);
      if (!w?.useNativeBrowser) return preferred;
    }
    const orderedCandidates = [
      cfg.splitEnabled ? cfg.splitRightWebId : null,
      'netmon',
      ...cfg.webs.filter((w) => !w.useNativeBrowser).map((w) => w.id),
      TOOLS_ITEM_ID,
    ];
    for (const c of orderedCandidates) {
      if (c && isValidItemId(c) && !exclude.has(c)) return c;
    }
    return null;
  };

  if (preset === 'side-by-side') {
    // Close extra windows beyond window 2
    const existing = Array.from(secondaryWindows.values()).sort((a, b) => a.index - b.index);
    for (const extra of existing.slice(1)) {
      if (!extra.win.isDestroyed()) extra.win.close();
    }

    const curDisplay = screen.getDisplayMatching(mainWindow.getBounds());
    const wa = curDisplay.workArea;
    const halfW = Math.floor(wa.width / 2);

    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setBounds({ x: wa.x, y: wa.y, width: halfW, height: wa.height }, false);

    const rightBounds: LayoutRect = {
      x: wa.x + halfW,
      y: wa.y,
      width: wa.width - halfW,
      height: wa.height,
    };

    const existingWin2 = Array.from(secondaryWindows.values())[0];
    if (existingWin2 && !existingWin2.win.isDestroyed()) {
      if (existingWin2.win.isMaximized()) existingWin2.win.unmaximize();
      existingWin2.win.setBounds(rightBounds, false);
      if (secondaryItemId && isValidItemId(secondaryItemId)) {
        moveItemToWindow(secondaryItemId, existingWin2.id);
      }
    } else {
      const used = new Set<string>(cfg.activeWebId ? [cfg.activeWebId] : []);
      const pick = pickItem(secondaryItemId, used);
      if (pick) {
        createSecondaryWindow({ items: [pick], bounds: rightBounds, maximize: false });
      }
    }

    syncAllLayouts();
    broadcastMultiScreenUpdated();
    return getMultiScreenSnapshot();
  }

  if (preset === 'dual-monitors' || preset === 'triple-monitors') {
    if (displays.length < 2) {
      return applyMultiScreenPreset('side-by-side', secondaryItemId);
    }

    batchingMultiScreen = true;
    try {
      // Place main cleanly on display 1
      const d1 = displays[0];
      placeWindowOnDisplay(mainWindow, d1, true);

      const targetWinCount = preset === 'triple-monitors' && displays.length >= 3 ? 2 : 1;
      const existing = Array.from(secondaryWindows.values()).sort((a, b) => a.index - b.index);
      for (const extra of existing.slice(targetWinCount)) {
        if (!extra.win.isDestroyed()) extra.win.close();
      }

      const used = new Set<string>(cfg.activeWebId ? [cfg.activeWebId] : []);

      // Secondary Window 2 -> Monitor 2
      const d2 = displays[1];
      const win2 = Array.from(secondaryWindows.values()).sort((a, b) => a.index - b.index)[0];
      if (win2 && !win2.win.isDestroyed()) {
        placeWindowOnDisplay(win2.win, d2, true);
        if (secondaryItemId && isValidItemId(secondaryItemId)) {
          moveItemToWindow(secondaryItemId, win2.id);
        }
        for (const it of win2.items) used.add(it);
      } else {
        const pick2 = pickItem(secondaryItemId, used);
        if (pick2) {
          used.add(pick2);
          createSecondaryWindow({ items: [pick2], displayId: d2.id, maximize: true });
        }
      }

      // Optional Secondary Window 3 -> Monitor 3
      if (targetWinCount >= 2 && displays[2]) {
        const d3 = displays[2];
        const allNow = Array.from(secondaryWindows.values()).sort((a, b) => a.index - b.index);
        const win3 = allNow[1];
        if (win3 && !win3.win.isDestroyed()) {
          placeWindowOnDisplay(win3.win, d3, true);
          if (thirdItemId && isValidItemId(thirdItemId)) {
            moveItemToWindow(thirdItemId, win3.id);
          }
        } else {
          const pick3 = pickItem(thirdItemId, used);
          if (pick3) {
            used.add(pick3);
            createSecondaryWindow({ items: [pick3], displayId: d3.id, maximize: true });
          }
        }
      }
    } finally {
      batchingMultiScreen = false;
    }

    syncAllLayouts();
    broadcastMultiScreenUpdated();
    return getMultiScreenSnapshot();
  }

  return getMultiScreenSnapshot();
}

function describeActiveScreenContext(): string {
  const cfg = configStore.get();
  const lang = cfg.language;
  const describeOne = (id: string | null | undefined): string => {
    if (!id) return '';
    if (id === TOOLS_ITEM_ID) {
      return tr(
        lang,
        'Tools de Red (Ping / Tracert / IP Scan / Whois / Verificador IP / MAC Vendor / Puertos-DNS)',
        'Network Tools (Ping / Tracert / IP Scan / Whois / IP Checker / MAC Vendor / Ports-DNS)',
      );
    }
    if (id === GOOGLE_HUB_ITEM_ID) {
      return 'Google Hub (Gmail / Drive / Sheets)';
    }
    if (id === LOCAL_DRIVE_ITEM_ID) {
      return 'Google Drive (Nativo)';
    }
    const emb = embedManager?.getSessions().find((s) => s.id === id);
    if (emb) return tr(lang, `Aplicación integrada: ${emb.title}`, `Embedded app: ${emb.title}`);
    const web = [...cfg.webs, ...(viewManager?.getQuickWebs() ?? [])].find((w) => w.id === id);
    if (web) {
      const states = viewManager?.getAllStates() ?? {};
      const st = states[web.id];
      return `${web.name} (${st?.url || web.url})`;
    }
    return '';
  };

  const leftDesc = describeOne(cfg.activeWebId);
  if (cfg.splitEnabled && cfg.splitRightWebId && cfg.splitRightWebId !== cfg.activeWebId) {
    const rightDesc = describeOne(cfg.splitRightWebId);
    return tr(
      lang,
      `Vista dividida — Izquierda: ${leftDesc} | Derecha: ${rightDesc}`,
      `Split View — Left: ${leftDesc} | Right: ${rightDesc}`,
    );
  }
  return leftDesc || 'Advantun Hub';
}

function activateItem(itemId: string, pane?: 'left' | 'right', forceInMain = false): void {
  if (!isValidItemId(itemId)) return;
  const cfg = configStore.get();

  // If this permanent web is configured to run in the real embedded Chrome/Edge engine, route there directly
  const matchingWeb = cfg.webs.find((w) => w.id === itemId);
  if (matchingWeb?.useNativeBrowser) {
    handleOpenGoogleWorkspace({ url: matchingWeb.url, label: matchingWeb.name, pane });
    return;
  }

  // If this item currently lives in a secondary multi-screen window:
  // - clicking normally focuses that secondary window & selects it cleanly without ripping it off Monitor 2
  // - opening explicitly in Main right-split or forceInMain docks it back to Main
  const hostedSec = findSecondaryHostingItem(itemId);
  if (hostedSec) {
    if (forceInMain || pane === 'right') {
      removeItemFromSecondary(hostedSec, itemId, true);
      broadcastMultiScreenUpdated();
    } else {
      moveItemToWindow(itemId, hostedSec.id);
      return;
    }
  }

  if (viewManager?.isWebId(itemId)) {
    viewManager.clearNotifications(itemId);
  }

  if (pane === 'right' && !cfg.splitEnabled) {
    if (cfg.activeWebId !== itemId) {
      configStore.update({ splitEnabled: true, splitRightWebId: itemId, focusedPane: 'right' });
    } else {
      configStore.update({ activeWebId: itemId, focusedPane: 'left' });
    }
  } else if (cfg.splitEnabled && pane === 'right') {
    if (cfg.activeWebId === itemId) {
      configStore.update({
        activeWebId: cfg.splitRightWebId || cfg.webs.find((w) => w.id !== itemId)?.id || itemId,
        splitRightWebId: itemId,
        focusedPane: 'right',
      });
    } else {
      configStore.update({ splitRightWebId: itemId, focusedPane: 'right' });
    }
  } else if (cfg.splitEnabled && pane === 'left' && cfg.splitRightWebId === itemId) {
    configStore.update({
      activeWebId: itemId,
      splitRightWebId: cfg.activeWebId || cfg.webs.find((w) => w.id !== itemId)?.id || null,
      focusedPane: 'left',
    });
  } else if (cfg.splitEnabled && cfg.splitRightWebId === itemId) {
    configStore.update({ focusedPane: 'right' });
  } else if (
    cfg.splitEnabled &&
    pane === undefined &&
    cfg.focusedPane === 'right' &&
    (itemId.startsWith('exe-') || itemId.startsWith('gws-') || itemId.startsWith('qweb-') || itemId === TOOLS_ITEM_ID)
  ) {
    configStore.update({ splitRightWebId: itemId, focusedPane: 'right' });
  } else {
    configStore.update({ activeWebId: itemId, focusedPane: 'left' });
  }

  const updated = configStore.get();
  sendConfigUpdate(updated);
  syncAllLayouts();

  if (embedManager?.hasSession(itemId)) {
    setTimeout(() => embedManager?.focusSession(itemId), 40);
  }
}

function handleEphemeralClosed(closedId: string): void {
  const secHost = findSecondaryHostingItem(closedId);
  if (secHost) {
    removeItemFromSecondary(secHost, closedId, true);
    broadcastMultiScreenUpdated();
  }

  const cfg = configStore.get();
  let changed = false;
  const patch: Partial<AppConfig> = {};

  if (cfg.activeWebId === closedId) {
    const fallback =
      cfg.webs.find((w) => w.id !== cfg.splitRightWebId && !w.useNativeBrowser)?.id ||
      cfg.webs.find((w) => w.id !== cfg.splitRightWebId)?.id ||
      cfg.webs[0]?.id ||
      null;
    patch.activeWebId = fallback;
    changed = true;
  }
  if (cfg.splitRightWebId === closedId) {
    const nextLeft = patch.activeWebId ?? cfg.activeWebId;
    const fallback =
      cfg.webs.find((w) => w.id !== nextLeft && !w.useNativeBrowser)?.id ||
      cfg.webs.find((w) => w.id !== nextLeft)?.id ||
      null;
    patch.splitRightWebId = fallback;
    if (!fallback) patch.splitEnabled = false;
    changed = true;
  }

  if (changed) {
    const updated = configStore.update(patch);
    sendConfigUpdate(updated);
  }
  syncAllLayouts();
}

function handleOpenQuickWeb(
  address: string,
  protocol: 'http' | 'https' = 'http',
  targetWindowId = 'main',
): WebAppItem | null {
  if (!viewManager || !address.trim()) return null;
  const lang = configStore.get().language;
  const item = viewManager.createQuickWeb(address.trim(), protocol);
  const updated = configStore.recordRecentTarget(address.trim(), '__web__', protocol);
  sendConfigUpdate(updated);
  if (targetWindowId !== 'main' && secondaryWindows.has(targetWindowId)) {
    moveItemToWindow(item.id, targetWindowId);
  } else {
    activateItem(item.id);
  }
  sendToast({
    id: `qweb-${Date.now()}`,
    type: 'info',
    title: tr(lang, 'Abriendo conexión Web', 'Opening Web connection'),
    message: item.url,
  });
  return item;
}

async function handleOpenGoogleWorkspace(
  req?: GoogleWorkspaceOpenRequest,
  targetWindowId = 'main',
): Promise<GoogleWorkspaceOpenResult> {
  const cfg = configStore.get();
  const lang = cfg.language;
  if (!embedManager || !viewManager) {
    return {
      ok: false,
      error: tr(lang, 'Gestor de ventanas integradas no inicializado.', 'Embedded window manager not initialized.'),
    };
  }

  const targetSec = targetWindowId !== 'main' ? secondaryWindows.get(targetWindowId) : undefined;
  const layout = targetSec ? targetSec.layout : viewManager.getLastLayout();
  const useRight = targetSec
    ? req?.pane === 'right' || (targetSec.splitEnabled && targetSec.focusedPane === 'right')
    : req?.pane === 'right' || (cfg.splitEnabled && cfg.focusedPane === 'right');
  const targetPaneRect = useRight && layout.right ? layout.right : layout.left;

  const result = await embedManager.openGoogleWorkspace({
    url: req?.url,
    label: req?.label,
    initialRect: targetPaneRect,
    windowWidth: layout.windowWidth,
    windowHeight: layout.windowHeight,
    external: req?.external,
    appMode: Boolean(cfg.experimentalNativeEmbedMode),
    preferredEngine: cfg.googleBrowserEngine || 'auto',
    lang,
  });

  if (result.ok && result.session) {
    if (targetSec && !targetSec.win.isDestroyed()) {
      moveItemToWindow(result.session.id, targetSec.id, req?.pane);
    } else {
      activateItem(result.session.id, req?.pane);
    }
    if (!result.reused) {
      sendToast({
        id: `gws-${Date.now()}`,
        type: 'success',
        title: tr(lang, 'Google Workspace integrado', 'Embedded Google Workspace'),
        message: tr(
          lang,
          `${result.browserName || 'Microsoft Edge'} optimizado con cierre automático sin procesos en segundo plano.`,
          `${result.browserName || 'Microsoft Edge'} optimized with automatic shutdown and zero background processes.`,
        ),
      });
    } else if (req?.url && !result.activatedExistingTab) {
      sendToast({
        id: `gws-tab-${Date.now()}`,
        type: 'info',
        title: req.label
          ? tr(lang, `Abriendo ${req.label}`, `Opening ${req.label}`)
          : tr(lang, 'Nueva pestaña en Google Workspace', 'New tab in Google Workspace'),
        message: req.url.replace(/^https?:\/\//i, ''),
      });
    }
    return {
      ok: true,
      sessionId: result.session.id,
      reused: result.reused,
      browserName: result.browserName,
    };
  }

  if (result.ok && result.openedInDetached) {
    sendToast({
      id: `gws-ext-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Abierto en Google Workspace (desacoplado)', 'Opened in Google Workspace (detached)'),
      message: tr(
        lang,
        `La pestaña se abrió en tu ventana externa de ${result.browserName || 'Chrome'}.`,
        `The tab opened in your external ${result.browserName || 'Chrome'} window.`,
      ),
    });
    return { ok: true, openedInDetached: true, browserName: result.browserName };
  }

  if (result.ok && req?.external) {
    sendToast({
      id: `gws-ext-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Abriendo en navegador real', 'Opening in real browser'),
      message: tr(
        lang,
        `${result.browserName || 'Chrome'} con perfil de Google Workspace.`,
        `${result.browserName || 'Chrome'} with Google Workspace profile.`,
      ),
    });
    return { ok: true, browserName: result.browserName };
  }

  sendToast({
    id: `gws-err-${Date.now()}`,
    type: 'error',
    title: tr(lang, 'No se pudo abrir Google Workspace', 'Could not open Google Workspace'),
    message: result.error,
  });
  return { ok: false, error: result.error };
}

function handleLaunchTool(req: LaunchToolRequest, targetWindowId = 'main'): LaunchToolResult {
  const cfg = configStore.get();
  const lang = cfg.language;
  const tool = cfg.tools.find((t) => t.id === req.toolId);
  if (!tool) {
    const errMsg = tr(lang, 'Herramienta no encontrada.', 'Tool not found.');
    sendToast({
      id: `err-${Date.now()}`,
      type: 'error',
      title: tr(lang, 'Error al abrir', 'Failed to open'),
      message: errMsg,
    });
    return { ok: false, error: errMsg };
  }

  // Prohibir multi-instancia para The Dude: si ya está abierto (integrado o externo), traer esa instancia al frente.
  if (isSingleInstanceTool(tool)) {
    const existingSession = embedManager
      ?.getSessions()
      .find(
        (s) =>
          s.status !== 'failed' &&
          (s.toolId === tool.id || s.toolName.toLowerCase().includes('the dude')),
      );
    if (existingSession) {
      const hostSec = findSecondaryHostingItem(existingSession.id);
      if (hostSec && !hostSec.win.isDestroyed()) {
        moveItemToWindow(existingSession.id, hostSec.id);
      } else {
        activateItem(existingSession.id);
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
      }
      setTimeout(() => embedManager?.focusSession(existingSession.id), 60);
      sendToast({
        id: `single-inst-${Date.now()}`,
        type: 'info',
        title: tr(lang, `${tool.name} ya está abierto`, `${tool.name} is already running`),
        message: tr(
          lang,
          'Se enfocó la instancia activa (solo se permite 1 instancia a la vez).',
          'Focused the active instance (only 1 instance is allowed at a time).',
        ),
      });
      return { ok: true, sessionId: existingSession.id, embedded: true };
    }

    const trackedPid = singleInstanceExternalPids.get(tool.id);
    const livePid = isProcessPidAlive(trackedPid)
      ? trackedPid!
      : tool.path
        ? findRunningExePid(tool.path)
        : null;
    if (livePid) {
      singleInstanceExternalPids.set(tool.id, livePid);
      focusExternalProcessByPid(livePid);
      sendToast({
        id: `single-inst-ext-${Date.now()}`,
        type: 'info',
        title: tr(lang, `${tool.name} ya está abierto`, `${tool.name} is already running`),
        message: tr(
          lang,
          'Se trajo al frente la instancia existente (solo se permite 1 instancia).',
          'Brought the existing instance to front (only 1 instance allowed).',
        ),
      });
      return { ok: true, embedded: false };
    } else if (trackedPid) {
      singleInstanceExternalPids.delete(tool.id);
    }
  }

  const shouldEmbed = !req.external && tool.embedInApp !== false && Boolean(embedManager?.isSupported());

  // Si AnyDesk ya está integrado y se pasa un ID/alias destino, enviarlo al proceso existente sin duplicar pestaña.
  if (tool.kind === 'anydesk' && shouldEmbed && req.target?.trim() && embedManager) {
    const existingAnyDesk = embedManager
      .getSessions()
      .find((s) => s.toolId === tool.id && s.status !== 'failed');
    if (existingAnyDesk) {
      const fwdRes = launchLocalTool(tool, req, lang);
      if (fwdRes.ok) {
        const updated = configStore.recordRecentTarget(req.target.trim(), tool.id, req.protocol);
        sendConfigUpdate(updated);
      }
      const hostSec = findSecondaryHostingItem(existingAnyDesk.id);
      if (hostSec && !hostSec.win.isDestroyed()) {
        moveItemToWindow(existingAnyDesk.id, hostSec.id);
      } else {
        activateItem(existingAnyDesk.id);
      }
      setTimeout(() => embedManager?.focusSession(existingAnyDesk.id), 60);
      sendToast({
        id: `anydesk-fwd-${Date.now()}`,
        type: fwdRes.ok ? 'info' : 'error',
        title: fwdRes.ok
          ? tr(lang, `Conectando AnyDesk a ${req.target.trim()}`, `Connecting AnyDesk to ${req.target.trim()}`)
          : tr(lang, `No se pudo enviar ID a ${tool.name}`, `Could not send ID to ${tool.name}`),
        message: fwdRes.ok
          ? tr(lang, 'Se envió la conexión a la sesión activa de AnyDesk.', 'Sent connection to the active AnyDesk session.')
          : fwdRes.error,
      });
      return { ok: fwdRes.ok, sessionId: existingAnyDesk.id, embedded: true, error: fwdRes.error };
    }
  }

  // Evitar instancias duplicadas al hacer clic de nuevo en una herramienta .exe ya abierta (sin IP destino específica)
  if (shouldEmbed && !req.target?.trim() && embedManager) {
    const existingForTool = embedManager
      .getSessions()
      .find((s) => s.toolId === tool.id && s.status !== 'failed' && !s.target);
    if (existingForTool) {
      const hostSec = findSecondaryHostingItem(existingForTool.id);
      if (hostSec && !hostSec.win.isDestroyed()) {
        moveItemToWindow(existingForTool.id, hostSec.id);
      } else {
        activateItem(existingForTool.id);
      }
      setTimeout(() => embedManager?.focusSession(existingForTool.id), 50);
      return { ok: true, sessionId: existingForTool.id, embedded: true };
    }
  }

  if (shouldEmbed && embedManager && viewManager) {
    const targetSec = targetWindowId !== 'main' ? secondaryWindows.get(targetWindowId) : undefined;
    const layout = targetSec ? targetSec.layout : viewManager.getLastLayout();
    const useRight = targetSec
      ? targetSec.splitEnabled && targetSec.focusedPane === 'right'
      : cfg.splitEnabled && cfg.focusedPane === 'right';
    const targetPaneRect = useRight && layout.right ? layout.right : layout.left;

    const result = embedManager.launchEmbedded(tool, {
      target: req.target,
      protocol: req.protocol,
      extraArgs: req.extraArgs,
      initialRect: targetPaneRect,
      windowWidth: layout.windowWidth,
      windowHeight: layout.windowHeight,
      lang,
    });

    if (result.ok && result.session) {
      if (req.target?.trim()) {
        const updated = configStore.recordRecentTarget(req.target.trim(), tool.id, req.protocol);
        sendConfigUpdate(updated);
      }
      if (targetSec && !targetSec.win.isDestroyed()) {
        moveItemToWindow(result.session.id, targetSec.id);
      } else {
        activateItem(result.session.id);
      }
      sendToast({
        id: `embed-${Date.now()}`,
        type: 'success',
        title: tr(lang, `${tool.name} integrado en la app`, `${tool.name} embedded in app`),
        message: req.target?.trim()
          ? tr(lang, `Conectando a ${req.target.trim()}`, `Connecting to ${req.target.trim()}`)
          : tr(lang, 'Ventana lista', 'Window ready'),
      });
      return {
        ok: true,
        sessionId: result.session.id,
        launchedCommand: result.launchedCommand,
        embedded: true,
      };
    }

    sendToast({
      id: `launch-err-${Date.now()}`,
      type: 'error',
      title: tr(lang, `No se pudo abrir ${tool.name}`, `Could not open ${tool.name}`),
      message: result.error,
      actionLabel: tr(lang, 'Configurar ruta', 'Configure path'),
      actionType: 'open-settings',
    });
    return { ok: false, error: result.error };
  }

  const result = launchLocalTool(tool, req, lang);
  if (result.ok) {
    if (isSingleInstanceTool(tool) && result.pid) {
      singleInstanceExternalPids.set(tool.id, result.pid);
    }
    if (req.target?.trim()) {
      const updated = configStore.recordRecentTarget(req.target.trim(), tool.id, req.protocol);
      sendConfigUpdate(updated);
    }
    sendToast({
      id: `launch-${Date.now()}`,
      type: 'success',
      title: tr(lang, `Abriendo ${tool.name}`, `Opening ${tool.name}`),
      message: req.target?.trim()
        ? tr(lang, `Destino: ${req.target.trim()}`, `Target: ${req.target.trim()}`)
        : tool.subtitle || undefined,
    });
  } else {
    sendToast({
      id: `launch-err-${Date.now()}`,
      type: 'error',
      title: tr(lang, `No se pudo abrir ${tool.name}`, `Could not open ${tool.name}`),
      message: result.error,
      actionLabel: tr(lang, 'Configurar ruta', 'Configure path'),
      actionType: 'open-settings',
    });
  }
  return result;
}

function getSafeWindowBounds(saved?: { x?: number; y?: number; width: number; height: number }) {
  const width = Math.max(980, saved?.width || 1440);
  const height = Math.max(640, saved?.height || 900);
  if (typeof saved?.x === 'number' && typeof saved?.y === 'number') {
    const displays = screen.getAllDisplays();
    const visibleOnSomeDisplay = displays.some((d) => {
      const b = d.workArea;
      return saved.x! + 100 > b.x && saved.x! < b.x + b.width - 100 && saved.y! + 80 > b.y && saved.y! < b.y + b.height - 80;
    });
    if (visibleOnSomeDisplay) {
      return { x: saved.x, y: saved.y, width, height };
    }
  }
  return { x: undefined, y: undefined, width, height };
}

function createWindow(): void {
  const cfg = configStore.get();
  const bounds = getSafeWindowBounds(cfg.windowBounds);
  const iconPath = getAppIconPath();

  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    show: true,
    title: 'Advantun Hub',
    icon: iconPath ? nativeImage.createFromPath(iconPath) : undefined,
    backgroundColor: getThemeBg(cfg.theme),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (cfg.windowBounds?.isMaximized) {
    mainWindow.maximize();
  }

  embedManager = new EmbedManager({
    mainWindow,
    onSessionsChanged: (sessions) => {
      broadcastToWorkspaces('embed:sessions-updated', sessions);
    },
    onSessionClosed: (sessionId) => {
      handleEphemeralClosed(sessionId);
    },
  });

  viewManager = new ViewManager({
    mainWindow,
    getConfig: () => configStore.get(),
    getWindowSlots: () => getAllViewWindowSlots(),
    broadcastToWorkspaces,
    onLaunchTool: handleLaunchTool,
    onOpenQuickWeb: (address, protocol) => {
      handleOpenQuickWeb(address, protocol);
    },
    onOpenGoogleWorkspace: (url, label) => {
      handleOpenGoogleWorkspace({ url, label });
    },
    onToast: sendToast,
    onShortcut: (action, sourceWindow) => {
      if (sourceWindow && sourceWindow !== mainWindow && !sourceWindow.isDestroyed()) {
        sourceWindow.webContents.send('shortcut:triggered', action);
        return;
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('shortcut:triggered', action);
      }
    },
    onTrustCert: (webId) => {
      const current = configStore.get();
      const updatedWebs = current.webs.map((w) => (w.id === webId ? { ...w, ignoreCertErrors: true } : w));
      const next = configStore.update({ webs: updatedWebs });
      companionManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    sendConfigUpdate(next);
      sendToast({
        id: `cert-${Date.now()}`,
        type: 'info',
        title: tr(next.language, 'Certificado interno permitido', 'Internal certificate trusted'),
        message: tr(next.language, 'Recargando sitio con confianza local.', 'Reloading site with local trust.'),
      });
    },
    onFaviconDetected: (webId, faviconUrl) => {
      void persistWebFaviconFromUrl(webId, faviconUrl);
    },
    onFindResult: (result) => {
      broadcastToWorkspaces('web:find-result', result);
    },
    onNotification: (ev) => {
      broadcastToWorkspaces('web:notification', ev);
      const lang = configStore.get().language;
      sendToast({
        id: `notif-${ev.webId}-${ev.timestamp}`,
        type: 'warning',
        title: ev.title,
        message: ev.body,
        actionLabel: tr(lang, `Ir a ${ev.webName}`, `Go to ${ev.webName}`),
        actionType: 'focus-web',
        actionPayload: ev.webId,
      });
    },
    onQuickWebsChanged: (webs) => {
      broadcastToWorkspaces('web:quick-webs-updated', webs);
    },
    onSubTabsChanged: (snapshot) => {
      broadcastToWorkspaces('web:subtabs-updated', snapshot);
    },
  });

  const saveWindowBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMaximized = mainWindow.isMaximized();
    const normalBounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    configStore.update({
      windowBounds: {
        x: normalBounds.x,
        y: normalBounds.y,
        width: normalBounds.width,
        height: normalBounds.height,
        isMaximized,
      },
    });
  };

  let boundsTimer: NodeJS.Timeout | null = null;
  const scheduleSaveBounds = () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(saveWindowBounds, 350);
  };

  let lastBlurAt = 0;
  let recoveryTimer: NodeJS.Timeout | null = null;
  const scheduleViewRecovery = (delayMs = 60, forceBoundsNudge = true) => {
    if (recoveryTimer) clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(() => {
      recoveryTimer = null;
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
      syncAllLayouts();
      viewManager?.refreshVisibleViews(forceBoundsNudge);
    }, delayMs);
  };

  let moveDisplayTimer: NodeJS.Timeout | null = null;
  mainWindow.on('resize', () => {
    vaultPopupManager?.hide();
    netmonPopupManager?.hide();
    remindersPopupManager?.handleParentMoveOrResize();
    scheduleSaveBounds();
    scheduleSyncAllLayouts();
  });
  mainWindow.on('move', () => {
    // Pure window move does NOT change window-relative WebContentsView bounds!
    // Only hide popup, sync companion position, and debounce bounds/display check.
    vaultPopupManager?.hide();
    netmonPopupManager?.hide();
    remindersPopupManager?.handleParentMoveOrResize();
    scheduleSaveBounds();
    companionManager?.syncPosition();
    if (secondaryWindows.size > 0) {
      if (moveDisplayTimer) clearTimeout(moveDisplayTimer);
      moveDisplayTimer = setTimeout(() => {
        moveDisplayTimer = null;
        broadcastMultiScreenUpdated();
      }, 220);
    }
  });
  mainWindow.on('blur', () => {
    lastBlurAt = Date.now();
  });
  mainWindow.on('focus', () => {
    lastFocusedWindowId = 'main';
    mainWindow?.flashFrame(false);
    companionManager?.raiseAboveChildren();
    const awayMs = lastBlurAt > 0 ? Date.now() - lastBlurAt : 0;
    lastBlurAt = 0;
    if (awayMs >= 15_000) {
      scheduleViewRecovery(40, true);
    } else {
      viewManager?.refreshVisibleViews(false, mainWindow || undefined);
    }
  });
  mainWindow.on('show', () => {
    scheduleViewRecovery(60, true);
  });
  mainWindow.on('minimize', () => {
    vaultPopupManager?.hide();
    netmonPopupManager?.hide();
    remindersPopupManager?.hide();
    companionManager?.syncPosition();
  });
  mainWindow.on('restore', () => {
    scheduleViewRecovery(80, true);
    setTimeout(() => companionManager?.syncPosition(true), 80);
  });
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
    broadcastMultiScreenUpdated();
    scheduleSaveBounds();
    scheduleViewRecovery(70, false);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
    broadcastMultiScreenUpdated();
    scheduleSaveBounds();
    scheduleViewRecovery(70, false);
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      companionManager = new CompanionManager({
        mainWindow,
        enabled: configStore.get().companionEnabled !== false,
        getFallbackCapture: async () => {
          const webShot = await viewManager?.captureActiveViewJpeg();
          if (webShot) return webShot;
          if (mainWindow && !mainWindow.isDestroyed()) {
            try {
              let img = await mainWindow.webContents.capturePage();
              if (!img.isEmpty()) {
                if (img.getSize().width > 1440) img = img.resize({ width: 1440 });
                return img.toJPEG(82).toString('base64');
              }
            } catch {
              // ignore
            }
          }
          return null;
        },
      });
      vaultPopupManager = new VaultPopupManager({
        mainWindow,
        onVisibilityChanged: (open) => {
          broadcastToWorkspaces('vault-popup:state', open);
        },
      });
      netmonPopupManager = new NetMonPopupManager(
        mainWindow,
        path.join(__dirname, 'preload.js'),
        process.env.VITE_DEV_SERVER_URL,
        path.join(__dirname, '..', '..', 'dist', 'index.html'),
        (open) => {
          broadcastToWorkspaces('netmon-popup:state', open);
        },
      );
      remindersPopupManager = new RemindersPopupManager(
        mainWindow,
        path.join(__dirname, 'preload.js'),
        process.env.VITE_DEV_SERVER_URL,
        path.join(__dirname, '..', '..', 'dist', 'index.html'),
        (open) => {
          broadcastToWorkspaces('reminders-popup:state', open);
        },
        configStore.get().sidebarPosition === 'bottom' ? 48 : 0,
      );
      setTimeout(() => vaultPopupManager?.prewarm(), 1100);
      setTimeout(() => remindersPopupManager?.prewarm(), 1350);
    }
    setTimeout(() => {
      viewManager?.preloadBackgroundWebs();
    }, 350);
  });

  mainWindow.on('closed', () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    if (recoveryTimer) clearTimeout(recoveryTimer);
    if (moveDisplayTimer) clearTimeout(moveDisplayTimer);
    for (const rec of Array.from(secondaryWindows.values())) {
      rec.evacuated = true;
      if (!rec.win.isDestroyed()) {
        rec.win.destroy();
      }
    }
    secondaryWindows.clear();
    vaultPopupManager?.destroy();
    vaultPopupManager = null;
    netmonPopupManager?.destroy();
    netmonPopupManager = null;
    remindersPopupManager?.destroy();
    remindersPopupManager = null;
    reminderScheduler?.stop();
    companionManager?.destroy();
    companionManager = null;
    embedManager?.closeAll();
    embedManager = null;
    viewManager?.destroyAll();
    viewManager = null;
    mainWindow = null;
  });

  mainWindow.webContents.on('did-finish-load', () => {
    applyUiZoomToWindow(mainWindow, configStore.get().uiZoom ?? 1);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl).catch((err) => console.error('Failed to load dev server:', err));
  } else {
    mainWindow
      .loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'))
      .catch((err) => console.error('Failed to load renderer build:', err));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('config:get', () => configStore.get());

  ipcMain.handle('config:save', (_event, partial: Partial<AppConfig>) => {
    const prevEngine = configStore.get().googleBrowserEngine || 'auto';
    const next = configStore.update(partial);
    if (partial.theme) {
      const bg = getThemeBg(partial.theme);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setBackgroundColor(bg);
      for (const rec of secondaryWindows.values()) {
        if (!rec.win.isDestroyed()) rec.win.setBackgroundColor(bg);
      }
    }
    if (partial.companionEnabled !== undefined) {
      companionManager?.setEnabled(partial.companionEnabled !== false);
    }
    if (partial.uiZoom !== undefined) {
      applyUiZoomAll(next.uiZoom ?? 1);
    }
    if (partial.googleBrowserEngine && partial.googleBrowserEngine !== prevEngine) {
      if (embedManager?.getGoogleWorkspaceSession()) {
        embedManager?.closeAllGoogleWorkspace();
      }
      const nextInfo = getGoogleBrowserInfo(next.googleBrowserEngine || 'auto');
      if (nextInfo.available) {
        sendToast({
          id: `gws-eng-${Date.now()}`,
          type: 'info',
          title: tr(
            next.language,
            `Motor de Google cambiado a ${nextInfo.name}`,
            `Google engine changed to ${nextInfo.name}`,
          ),
          message: tr(
            next.language,
            'El próximo clic en Gmail/Planillas abrirá integrado con este motor.',
            'The next click on Gmail/Sheets will open embedded with this browser.',
          ),
        });
      }
    }
    if (partial.netmonDevices || partial.netmonMonitorIntervalMin !== undefined) {
      netmonMonitor?.reschedule();
      if (partial.netmonDevices) void netmonMonitor?.refreshAll();
    }
    companionManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    remindersPopupManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    sendConfigUpdate(next);
    viewManager?.syncWithConfig(next);
    syncAllLayouts();
    if (partial.webs) {
      void refreshMissingWebFavicons();
    }
    return next;
  });

  ipcMain.handle('config:reset', () => {
    const next = configStore.reset();
    const bg = getThemeBg(next.theme);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(bg);
    }
    for (const rec of secondaryWindows.values()) {
      if (!rec.win.isDestroyed()) rec.win.setBackgroundColor(bg);
    }
    companionManager?.setEnabled(next.companionEnabled !== false);
    applyUiZoomAll(next.uiZoom ?? 1);
    companionManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    remindersPopupManager?.setExtraBottomMargin(next.sidebarPosition === 'bottom' ? 48 : 0);
    sendConfigUpdate(next);
    viewManager?.syncWithConfig(next);
    syncAllLayouts();
    void refreshMissingWebFavicons();
    return next;
  });

  ipcMain.handle('tools:auto-detect', () => {
    const tools = configStore.autoDetectAndRefreshTools();
    sendConfigUpdate(configStore.get());
    return tools;
  });

  ipcMain.handle('tools:detect-whatsapp', () => {
    const found = detectWhatsAppPath();
    if (!found) return { ok: false };
    return { ok: true, path: found.path, source: found.source };
  });

  ipcMain.handle('dialog:pick-exe', async (event) => {
    const parentWin = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!parentWin) return null;
    const lang = configStore.get().language;
    const filters =
      process.platform === 'win32'
        ? [
            { name: tr(lang, 'Aplicaciones Windows', 'Windows Applications'), extensions: ['exe', 'bat', 'cmd', 'lnk'] },
            { name: tr(lang, 'Todos los archivos', 'All files'), extensions: ['*'] },
          ]
        : [
            { name: tr(lang, 'Todos los ejecutables', 'All executables'), extensions: ['*'] },
            { name: tr(lang, 'Ejecutables Windows / Wine (.exe)', 'Windows / Wine Executables (.exe)'), extensions: ['exe', 'AppImage', 'sh'] },
          ];
    const res = await dialog.showOpenDialog(parentWin, {
      title: tr(lang, 'Seleccionar herramienta ejecutable', 'Select executable tool'),
      filters,
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const picked = res.filePaths[0];
    if (process.platform === 'win32' && /\\Program Files\\WindowsApps\\/i.test(picked)) {
      const shellUri = resolveWindowsAppsExeToShellUri(picked);
      if (shellUri) return shellUri;
    }
    return picked;
  });

  ipcMain.handle('dialog:pick-tool-dir', async (event, kind?: LocalToolKind) => {
    const parentWin = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!parentWin) return { ok: false, canceled: true };
    const lang = configStore.get().language;
    const res = await dialog.showOpenDialog(parentWin, {
      title:
        kind === 'thedude'
          ? tr(lang, 'Seleccionar directorio de instalación de The Dude', 'Select The Dude installation directory')
          : tr(lang, 'Seleccionar carpeta de instalación', 'Select installation folder'),
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const dir = res.filePaths[0];
    const exe = findExecutableInDirectory(dir, kind);
    if (!exe) {
      return {
        ok: false,
        error:
          kind === 'thedude'
            ? tr(
                lang,
                `No se encontró dude.exe dentro de "${dir}". Selecciona la carpeta donde está instalado The Dude o elige el ejecutable directamente.`,
                `dude.exe was not found inside "${dir}". Select The Dude installation folder or pick the executable directly.`,
              )
            : tr(lang, `No se encontró un archivo ejecutable dentro de "${dir}".`, `No executable file was found inside "${dir}".`),
      };
    }
    return { ok: true, path: exe };
  });

  ipcMain.handle('web:get-states', () => viewManager?.getAllStates() ?? {});
  ipcMain.handle('web:get-quick-webs', () => viewManager?.getQuickWebs() ?? []);
  ipcMain.handle('web:get-subtabs', () => viewManager?.getSubTabsSnapshot() ?? { tabsByParent: {}, activeByParent: {} });

  ipcMain.handle('web:open-subtab', (_event, parentWebId: string, url?: string) => {
    return viewManager?.openSubTab(parentWebId, url) ?? null;
  });

  ipcMain.handle('web:select-subtab', (_event, parentWebId: string, tabId: string) => {
    viewManager?.selectSubTab(parentWebId, tabId);
  });

  ipcMain.handle('web:close-subtab', (_event, parentWebId: string, tabId: string) => {
    viewManager?.closeSubTab(parentWebId, tabId);
  });

  ipcMain.handle('web:open-quick', (event, address: string, protocol?: 'http' | 'https') => {
    return handleOpenQuickWeb(address, protocol, resolveSenderWindowId(event.sender));
  });

  ipcMain.handle('web:close-quick', (_event, webId: string) => {
    if (viewManager?.removeQuickWeb(webId)) {
      handleEphemeralClosed(webId);
    }
  });

  ipcMain.handle('web:pin-quick', (_event, webId: string) => {
    const qweb = viewManager?.getQuickWebs().find((w) => w.id === webId);
    if (!qweb) return;
    const cfg = configStore.get();
    const permanent: WebAppItem = {
      ...qweb,
      id: `web-${Date.now()}`,
      subtitle: qweb.url.replace(/^https?:\/\//, ''),
      isTemporary: false,
      notificationsEnabled: true,
    };
    viewManager?.removeQuickWeb(webId);
    const updated = configStore.update({
      webs: [...cfg.webs, permanent],
      activeWebId: permanent.id,
    });
    sendConfigUpdate(updated);
    syncAllLayouts();
    sendToast({
      id: `pin-${Date.now()}`,
      type: 'success',
      title: tr(updated.language, 'Web fijada en tu barra lateral', 'Web pinned to sidebar'),
      message: permanent.name,
    });
  });

  ipcMain.on('web:clear-notifications', (_event, webId: string) => {
    viewManager?.clearNotifications(webId);
  });

  ipcMain.on('web:native-notification', (event, payload: { title?: string; body?: string }) => {
    viewManager?.handleNativeNotification(event.sender.id, payload?.title || '', payload?.body || '');
  });

  ipcMain.on(
    'web:credential-captured',
    (_event, payload: { url?: string; title?: string; username?: string; password?: string }) => {
      try {
        const url = String(payload?.url || '').trim();
        const username = String(payload?.username || '').trim();
        const password = String(payload?.password || '');
        if (!url || !password) return;
        let hostname = '';
        try {
          hostname = new URL(url).hostname.toLowerCase();
        } catch {
          return;
        }
        if (!hostname) return;

        const vaultMatch = passwordVault.findCaptureMatch(url, username, password);
        const customMatch = customProfileVault.findCaptureMatch(hostname, username, password);
        if (vaultMatch.exact || customMatch.exact) return;

        const ev: CredentialSavePromptEvent = {
          id: `csave-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url,
          hostname,
          pageTitle: String(payload?.title || hostname).slice(0, 120),
          username,
          password,
          existingVaultMatch: vaultMatch.conflict,
          existingCustomMatch: customMatch.conflict,
        };
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('vault:save-prompt', ev);
        }
      } catch {
        // ignore capture errors
      }
    },
  );

  ipcMain.on('web:platform-notification', (event, payload: PlatformNotificationPayload) => {
    viewManager?.handlePlatformNotification(event.sender.id, payload);
  });

  ipcMain.on('layout:update', (_event, layout: ViewportLayout) => {
    const scaled = scaleLayoutByZoom(layout, configStore.get().uiZoom ?? 1);
    viewManager?.updateLayout(scaled);
    const slots = getAllViewWindowSlots();
    embedManager?.syncMultiWindowLayouts(
      slots.map((s) => ({
        browserWindow: s.browserWindow,
        leftId: s.leftItemId,
        rightId: s.rightItemId,
        layout: s.layout,
      })),
    );
  });

  ipcMain.handle('item:activate', (_event, itemId: string, pane?: 'left' | 'right') => {
    activateItem(itemId, pane);
  });

  ipcMain.on('pane:focus', (_event, pane: 'left' | 'right') => {
    lastFocusedWindowId = 'main';
    const updated = configStore.update({ focusedPane: pane });
    sendConfigUpdate(updated);
  });

  ipcMain.handle('split:set', (_event, enabled: boolean, rightItemId?: string | null) => {
    const cfg = configStore.get();
    const detached = getAllSecondaryItemIds();
    let targetRight = rightItemId ?? cfg.splitRightWebId;
    if (enabled && targetRight && detached.has(targetRight)) {
      if (rightItemId) {
        const host = findSecondaryHostingItem(targetRight);
        if (host) {
          removeItemFromSecondary(host, targetRight, true);
          broadcastMultiScreenUpdated();
        }
      } else {
        targetRight = null;
      }
    }
    if (enabled && (!targetRight || targetRight === cfg.activeWebId || !isValidItemId(targetRight))) {
      targetRight =
        cfg.webs.find((w) => w.id !== cfg.activeWebId && !w.useNativeBrowser && !detached.has(w.id))?.id ??
        cfg.webs.find((w) => w.id !== cfg.activeWebId && !detached.has(w.id))?.id ??
        cfg.webs.find((w) => w.id !== cfg.activeWebId && !w.useNativeBrowser)?.id ??
        null;
    }
    if (enabled && targetRight === GOOGLE_WORKSPACE_TOOL_ID) {
      handleOpenGoogleWorkspace({ pane: 'right' });
      return;
    }
    const targetRightWeb = enabled && targetRight ? cfg.webs.find((w) => w.id === targetRight) : undefined;
    if (targetRightWeb?.useNativeBrowser) {
      handleOpenGoogleWorkspace({ url: targetRightWeb.url, label: targetRightWeb.name, pane: 'right' });
      return;
    }
    const updated = configStore.update({
      splitEnabled: enabled && Boolean(targetRight),
      splitRightWebId: targetRight,
      focusedPane: enabled ? cfg.focusedPane : 'left',
    });
    sendConfigUpdate(updated);
    syncAllLayouts();
  });

  ipcMain.handle('web:action', (_event, webId: string, action) => {
    viewManager?.performAction(webId, action);
  });

  ipcMain.handle('web:navigate', (_event, webId: string, rawUrlOrQuery: string) => {
    viewManager?.navigateTo(webId, rawUrlOrQuery);
  });

  ipcMain.handle('web:clear-cache', async () => {
    const sessionsCleared = (await viewManager?.clearAllCache()) ?? 0;
    const lang = configStore.get().language;
    sendToast({
      id: `clear-cache-${Date.now()}`,
      type: 'success',
      title: tr(lang, 'Caché limpiada correctamente', 'Cache cleared successfully'),
      message: tr(
        lang,
        'Se borró la caché de navegación sin cerrar tus sesiones activas.',
        'Browser cache was cleared without signing you out of active sessions.',
      ),
    });
    return { ok: true, sessionsCleared };
  });

  ipcMain.handle('web:hibernate-inactive', () => {
    const count = viewManager?.hibernateInactiveWebs() ?? 0;
    return { count };
  });

  ipcMain.handle('web:reload-all', () => {
    const count = viewManager?.reloadAllWebs() ?? 0;
    return { count };
  });

  ipcMain.handle('sys:get-stats', () => {
    let memoryMb = 0;
    try {
      const metrics = app.getAppMetrics();
      const totalKb = metrics.reduce((sum, m) => sum + (m.memory?.workingSetSize || 0), 0);
      memoryMb = Math.round(totalKb / 1024);
    } catch {
      memoryMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    }
    return {
      memoryMb,
      activeViews: viewManager?.getActiveViewCount() ?? 0,
      uptimeSec: Math.round(process.uptime()),
    };
  });

  ipcMain.handle('sys:get-data-paths', () => {
    const userDataDir = app.getPath('userData');
    const cfg = configStore.get();
    const gInfo = getGoogleBrowserInfo(cfg.googleBrowserEngine || 'auto', cfg.language);
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
    return {
      userDataDir,
      configFile: path.join(userDataDir, 'advantun-hub-config.json'),
      vaultFile: path.join(userDataDir, 'advantun-vault.enc'),
      customVaultFile: path.join(userDataDir, 'advantun-custom-profiles.enc'),
      googleProfileDir: gInfo.profileDir || path.join(userDataDir, 'google-workspace-profile'),
      executablePath: portableExe || app.getPath('exe'),
      isPortable: Boolean(portableExe),
    };
  });

  ipcMain.handle('sys:read-clipboard', () => {
    try {
      return clipboard.readText() || '';
    } catch {
      return '';
    }
  });

  ipcMain.handle('web:zoom', (_event, webId: string, action: 'in' | 'out' | 'reset') => {
    return viewManager?.setZoom(webId, action) ?? 1;
  });

  ipcMain.on('web:find', (_event, webId: string, text: string, options?: { forward?: boolean; findNext?: boolean }) => {
    viewManager?.findInWeb(webId, text, options);
  });

  ipcMain.on('web:stop-find', (_event, webId: string) => {
    viewManager?.stopFindInWeb(webId);
  });

  ipcMain.handle('embed:get-sessions', () => embedManager?.getSessions() ?? []);
  ipcMain.handle('tools:launch', (event, req: LaunchToolRequest) =>
    handleLaunchTool(req, resolveSenderWindowId(event.sender)),
  );

  ipcMain.handle('tools:show-popup-menu', (event, x: number, y: number) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win || win.isDestroyed()) return;
    const cfg = configStore.get();
    const lang = cfg.language;
    const winId = resolveSenderWindowId(event.sender);
    const activeSessions = (embedManager?.getSessions() || []).filter(
      (s) => s.toolId !== GOOGLE_WORKSPACE_TOOL_ID,
    );

    const template: MenuItemConstructorOptions[] = [];

    if (activeSessions.length > 0) {
      template.push({
        label: tr(lang, '── Sesiones abiertas ──', '── Open sessions ──'),
        enabled: false,
      });
      for (const sess of activeSessions) {
        template.push({
          label: `● ${sess.title}`,
          click: () => {
            activateItem(sess.id);
          },
        });
      }
      template.push({ type: 'separator' });
    }

    template.push({
      label: tr(lang, '── Herramientas (.exe) ──', '── Local Tools (.exe) ──'),
      enabled: false,
    });

    for (const tool of cfg.tools) {
      const configured = Boolean(tool.path && (isShellAppsFolderUri(tool.path) || fs.existsSync(tool.path)));
      template.push({
        label: configured ? tool.name : `${tool.name} (${tr(lang, 'sin configurar', 'not configured')})`,
        sublabel: tool.subtitle || undefined,
        click: () => {
          void handleLaunchTool({ toolId: tool.id }, winId);
        },
      });
    }

    template.push({ type: 'separator' });
    template.push({
      label: tr(lang, '⚙ Configurar herramientas...', '⚙ Configure tools...'),
      click: () => {
        win.webContents.send('shortcut:triggered', 'open-settings:tools');
      },
    });

    const menu = Menu.buildFromTemplate(template);
    menu.popup({
      window: win,
      x: Number.isFinite(x) ? Math.round(x) : undefined,
      y: Number.isFinite(y) ? Math.round(y) : undefined,
    });
  });

  ipcMain.handle('embed:detach', (_event, sessionId: string) => {
    const cfg = configStore.get();
    const lang = cfg.language;
    const session = embedManager?.getSessions().find((s) => s.id === sessionId);
    if (session) {
      const tool = cfg.tools.find((t) => t.id === session.toolId);
      if (tool && isSingleInstanceTool(tool) && session.pid > 0) {
        singleInstanceExternalPids.set(tool.id, session.pid);
      }
    }
    embedManager?.detachSession(sessionId);
    sendToast({
      id: `detach-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Ventana desacoplada', 'Window detached'),
      message: tr(
        lang,
        'La aplicación ahora corre como ventana independiente.',
        'The application is now running as a standalone window.',
      ),
    });
  });

  ipcMain.handle('embed:close', (_event, sessionId: string) => {
    embedManager?.closeSession(sessionId);
  });

  ipcMain.on('embed:focus', (_event, sessionId: string) => {
    embedManager?.focusSession(sessionId);
  });

  // Native Google Hub (Official APIs via OAuth 2.0 Loopback + PKCE)
  ipcMain.handle('google-api:get-status', () => googleApiService.getStatus());
  ipcMain.handle('google-api:save-credentials', (_event, clientId: string, clientSecret?: string) =>
    googleApiService.saveCredentials(clientId, clientSecret),
  );
  ipcMain.handle('google-api:import-credentials-json', () => googleApiService.importCredentialsJson());
  ipcMain.handle('google-api:clear-credentials', () => googleApiService.clearCredentials());
  ipcMain.handle('google-api:connect', () => googleApiService.connect());
  ipcMain.handle('google-api:disconnect', () => googleApiService.disconnect());
  ipcMain.handle('google-api:gmail-list', (_event, opts?: { query?: string; label?: string; maxResults?: number }) =>
    googleApiService.gmailList(opts),
  );
  ipcMain.handle('google-api:gmail-get', (_event, messageId: string) => googleApiService.gmailGetMessage(messageId));
  ipcMain.handle('google-api:gmail-send', (_event, req: GoogleMailSendRequest) => googleApiService.gmailSend(req));
  ipcMain.handle('google-api:gmail-mark-read', (_event, messageId: string, unread: boolean) =>
    googleApiService.gmailMarkRead(messageId, unread),
  );
  ipcMain.handle('google-api:gmail-trash', (_event, messageId: string) => googleApiService.gmailTrash(messageId));
  ipcMain.handle(
    'google-api:drive-list',
    (_event, opts?: { folderId?: string; query?: string; filter?: 'all' | 'folders' | 'sheets' | 'recent' | 'starred' }) =>
      googleApiService.driveList(opts),
  );
  ipcMain.handle('google-api:drive-download', (_event, fileId: string, fileName: string, mimeType: string) =>
    googleApiService.driveDownload(fileId, fileName, mimeType),
  );
  ipcMain.handle('google-api:calendar-list', (_event, days?: number) => googleApiService.calendarListEvents(days));
  ipcMain.handle('google-api:calendar-create', (_event, req: GoogleCalendarCreateRequest) =>
    googleApiService.calendarCreateEvent(req),
  );
  ipcMain.handle('google-api:calendar-delete', (_event, eventId: string) =>
    googleApiService.calendarDeleteEvent(eventId),
  );
  ipcMain.handle('google-api:sheets-list', (_event, query?: string) => googleApiService.sheetsList(query));
  ipcMain.handle('google-api:sheets-read', (_event, spreadsheetId: string, sheetTitle?: string) =>
    googleApiService.sheetsRead(spreadsheetId, sheetTitle),
  );
  ipcMain.handle(
    'google-api:sheets-update-cell',
    (_event, spreadsheetId: string, sheetTitle: string, rowIndex: number, colIndex: number, value: string) =>
      googleApiService.sheetsUpdateCell(spreadsheetId, sheetTitle, rowIndex, colIndex, value),
  );
  ipcMain.handle('google-api:sheets-append-row', (_event, spreadsheetId: string, sheetTitle: string, values: string[]) =>
    googleApiService.sheetsAppendRow(spreadsheetId, sheetTitle, values),
  );
  ipcMain.handle('google-api:sheets-create', (_event, title: string) => googleApiService.sheetsCreate(title));

  ipcMain.handle('google:get-browser-info', () => {
    const cfg = configStore.get();
    return getGoogleBrowserInfo(cfg.googleBrowserEngine || 'auto', cfg.language);
  });

  ipcMain.handle('google:open-workspace', (event, req?: GoogleWorkspaceOpenRequest) => {
    return handleOpenGoogleWorkspace(req, resolveSenderWindowId(event.sender));
  });

  ipcMain.handle('outlook:open-native', async (_event, pane?: 'left' | 'right', external?: boolean) => {
    const cfg = configStore.get();
    const lang = cfg.language;

    // Focus existing embedded Outlook session if already running
    const existing = embedManager
      ?.getSessions()
      .find((s) => s.toolId === OUTLOOK_TOOL_ID && s.status !== 'failed');
    if (existing && !external) {
      activateItem(existing.id, pane);
      return { ok: true, sessionId: existing.id, embedded: true };
    }

    const outlookPath = detectNativeOutlookPath(cfg.nativeOutlookPath);
    if (!outlookPath) {
      // Fallback: try launching Windows Outlook URI protocol cleanly
      try {
        await shell.openExternal('ms-outlook:');
        sendToast({
          id: `outlook-uri-${Date.now()}`,
          type: 'info',
          title: tr(lang, 'Abriendo Outlook de Windows', 'Opening Windows Outlook'),
          message: tr(
            lang,
            'No se encontró el .exe directo; se abrió Outlook mediante el protocolo del sistema.',
            'Direct .exe was not found; launched Outlook via system protocol.',
          ),
        });
        return { ok: true, embedded: false };
      } catch {
        const msg = tr(
          lang,
          'No se encontró Microsoft Outlook instalado en este equipo.',
          'Microsoft Outlook was not found on this PC.',
        );
        sendToast({ id: `outlook-missing-${Date.now()}`, type: 'warning', title: 'Outlook', message: msg });
        return { ok: false, error: msg };
      }
    }

    const outlookTool = {
      id: OUTLOOK_TOOL_ID,
      name: 'Outlook (Gmail)',
      subtitle: 'Correo nativo de Windows',
      path: outlookPath,
      kind: 'custom' as const,
      color: '#ea4335',
      icon: 'mail',
      embedInApp: !external,
    };

    if (external) {
      const res = launchLocalTool(outlookTool, { toolId: OUTLOOK_TOOL_ID, external: true }, lang);
      return res;
    }

    if (!embedManager || !viewManager) return { ok: false, error: 'EmbedManager not ready' };
    const layout = viewManager.getLastLayout();
    const targetPaneRect = pane === 'right' && layout.right ? layout.right : layout.left;
    const res = embedManager.launchEmbedded(outlookTool, {
      initialRect: targetPaneRect,
      windowWidth: layout.windowWidth,
      windowHeight: layout.windowHeight,
      lang,
    });
    if (res.ok && res.session) {
      activateItem(res.session.id, pane);
      return { ok: true, sessionId: res.session.id, embedded: true };
    }
    return { ok: false, error: res.error };
  });

  ipcMain.handle('local-drive:get-info', () => {
    return detectLocalGoogleDrive(configStore.get().localDriveRootPath);
  });

  ipcMain.handle('local-drive:list', (_event, dirPath?: string) => {
    const info = detectLocalGoogleDrive(configStore.get().localDriveRootPath);
    const target = dirPath || info.rootPath;
    return listLocalDriveDir(target);
  });

  ipcMain.handle('local-drive:search', (_event, query: string, rootPath?: string) => {
    const info = detectLocalGoogleDrive(configStore.get().localDriveRootPath);
    return searchLocalDrive(query, rootPath || info.rootPath);
  });

  ipcMain.handle('local-drive:pick-root', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const lang = configStore.get().language;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: tr(lang, 'Seleccionar carpeta de Google Drive (ej. G:\\Mi unidad)', 'Select Google Drive folder (e.g. G:\\My Drive)'),
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    const chosen = res.filePaths[0];
    const updated = configStore.update({ localDriveRootPath: chosen });
    sendConfigUpdate(updated);
    return { ok: true, path: chosen };
  });

  ipcMain.handle('local-drive:launch-app', async () => {
    const exe = detectGoogleDriveDesktopExe();
    const lang = configStore.get().language;
    if (!exe) {
      return {
        ok: false,
        error: tr(
          lang,
          'No se encontró Google Drive para Escritorio instalado (GoogleDriveFS.exe).',
          'Google Drive for Desktop (GoogleDriveFS.exe) was not found.',
        ),
      };
    }
    try {
      await shell.openPath(exe);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('google:close-all', () => {
    const lang = configStore.get().language;
    embedManager?.closeAllGoogleWorkspace();
    sendToast({
      id: `gws-closed-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Google Workspace cerrado', 'Google Workspace closed'),
      message: tr(
        lang,
        'Se detuvieron todos los procesos en segundo plano del motor integrado.',
        'All background processes of the embedded browser engine were stopped.',
      ),
    });
  });

  ipcMain.handle('google:sign-in', () => {
    const lang = configStore.get().language;
    return handleOpenGoogleWorkspace({
      url: 'https://accounts.google.com/',
      label: tr(lang, 'Iniciar sesión', 'Sign in'),
    });
  });

  ipcMain.handle('google:passwords-export', () => {
    shell.openExternal('https://passwords.google.com/options').catch(() => {});
  });

  ipcMain.handle('vault:list', () => passwordVault.list());
  ipcMain.handle('vault:find-for-url', (_event, url: string) => passwordVault.findForUrl(url));
  ipcMain.handle('vault:save', (_event, entry: VaultEntryInput) => {
    const list = passwordVault.save(entry);
    broadcastVaultUpdated(list);
    return list;
  });
  ipcMain.handle('vault:delete', (_event, id: string) => {
    const list = passwordVault.delete(id);
    broadcastVaultUpdated(list);
    return list;
  });
  ipcMain.handle('vault:get-active-context', () => getActiveVaultContext());

  ipcMain.on('vault-popup:toggle', (event, anchor: VaultPopupAnchor) => {
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    if (senderWin && senderWin !== mainWindow) {
      for (const rec of secondaryWindows.values()) {
        if (rec.win === senderWin) {
          lastFocusedWindowId = rec.id;
          break;
        }
      }
    } else {
      lastFocusedWindowId = 'main';
    }
    const zoom = normalizeUiZoom(configStore.get().uiZoom ?? 1);
    const scaledAnchor: VaultPopupAnchor =
      zoom === 1
        ? anchor
        : {
            x: Math.round(anchor.x * zoom),
            y: Math.round(anchor.y * zoom),
            width: Math.round(anchor.width * zoom),
            height: Math.round(anchor.height * zoom),
          };
    vaultPopupManager?.toggle(scaledAnchor, senderWin);
  });
  ipcMain.on('vault-popup:close', () => {
    vaultPopupManager?.hide();
  });
  ipcMain.on('vault-popup:open-settings', () => {
    vaultPopupManager?.hide();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.webContents.send('shortcut:triggered', 'open-settings:vault-custom');
    }
  });

  // Independent Custom Profiles Vault (TopBar quick passwords — completely separate from CSV URL vault)
  ipcMain.handle('custom-vault:list', () => customProfileVault.list());
  ipcMain.handle('custom-vault:save', (_event, entry: CustomProfileInput) => {
    const list = customProfileVault.save(entry);
    broadcastCustomVaultUpdated(list);
    return list;
  });
  ipcMain.handle('custom-vault:delete', (_event, id: string) => {
    const list = customProfileVault.delete(id);
    broadcastCustomVaultUpdated(list);
    return list;
  });
  ipcMain.handle('custom-vault:copy-username', (_event, entryId: string) => {
    const lang = configStore.get().language;
    const raw = customProfileVault.getRaw(entryId);
    if (!raw || !raw.username) return false;
    clipboard.writeText(raw.username);
    sendToast({
      id: `ccu-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Usuario copiado', 'Username copied'),
      message: raw.name,
    });
    return true;
  });
  ipcMain.handle('custom-vault:copy-password', (_event, entryId: string) => {
    const lang = configStore.get().language;
    const raw = customProfileVault.getRaw(entryId);
    if (!raw || !raw.password) return false;
    clipboard.writeText(raw.password);
    sendToast({
      id: `ccp-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Contraseña copiada', 'Password copied'),
      message: raw.name,
    });
    return true;
  });

  // Multi-Screen / Multi-Window Workspace IPCs
  ipcMain.handle('multi:get-state', () => getMultiScreenSnapshot());

  ipcMain.handle('multi:bootstrap', () => {
    const cfg = configStore.get();
    const gInfo = getGoogleBrowserInfo(cfg.googleBrowserEngine || 'auto', cfg.language);
    return {
      config: cfg,
      multiSnap: getMultiScreenSnapshot(),
      webStates: viewManager?.getAllStates() ?? {},
      quickWebs: viewManager?.getQuickWebs() ?? [],
      subTabs: viewManager?.getSubTabsSnapshot() ?? { tabsByParent: {}, activeByParent: {} },
      embeddedSessions: embedManager?.getSessions() ?? [],
      customVaultCount: customProfileVault.list().length,
      googleBrowserLabel: gInfo.shortName || 'Edge',
    };
  });

  ipcMain.handle(
    'multi:open-item-window',
    async (_event, itemId: string, opts?: { displayId?: number; targetWindowId?: string }) => {
      const cfg = configStore.get();
      let resolvedId = itemId;

      if (resolvedId === GOOGLE_WORKSPACE_TOOL_ID) {
        const gRes = await handleOpenGoogleWorkspace({});
        if (!gRes.ok || !gRes.sessionId) return { ok: false };
        resolvedId = gRes.sessionId;
      } else {
        const matchingWeb = cfg.webs.find((w) => w.id === resolvedId);
        if (matchingWeb?.useNativeBrowser) {
          const gRes = await handleOpenGoogleWorkspace({ url: matchingWeb.url, label: matchingWeb.name });
          if (!gRes.ok || !gRes.sessionId) return { ok: false };
          resolvedId = gRes.sessionId;
        }
      }

      if (!isValidItemId(resolvedId)) return { ok: false };

      if (opts?.targetWindowId && secondaryWindows.has(opts.targetWindowId)) {
        moveItemToWindow(resolvedId, opts.targetWindowId);
        return { ok: true, windowId: opts.targetWindowId };
      }

      const existingHost = findSecondaryHostingItem(resolvedId);
      if (existingHost && opts?.displayId === undefined) {
        moveItemToWindow(resolvedId, existingHost.id);
        return { ok: true, windowId: existingHost.id };
      }

      const rec = createSecondaryWindow({
        items: [resolvedId],
        displayId: opts?.displayId,
      });
      return rec ? { ok: true, windowId: rec.id } : { ok: false };
    },
  );

  ipcMain.handle('multi:move-item', (_event, itemId: string, targetWindowId: string, pane?: 'left' | 'right') => {
    moveItemToWindow(itemId, targetWindowId, pane);
  });

  ipcMain.handle('multi:dock-item', (_event, itemId: string) => {
    moveItemToWindow(itemId, 'main');
  });

  ipcMain.handle('multi:close-window', (_event, windowId: string) => {
    const rec = secondaryWindows.get(windowId);
    if (rec && !rec.win.isDestroyed()) {
      rec.win.close();
    }
  });

  ipcMain.on('multi:focus-window', (_event, windowId: string) => {
    if (windowId === 'main') {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
      return;
    }
    const rec = secondaryWindows.get(windowId);
    if (rec && !rec.win.isDestroyed()) {
      if (rec.win.isMinimized()) rec.win.restore();
      rec.win.focus();
    }
  });

  ipcMain.handle('multi:move-window-display', (_event, windowId: string, displayId: number, maximize = true) => {
    const displays = getOrderedDisplays();
    const targetDisp = displays.find((d) => d.id === displayId);
    if (!targetDisp) return;

    const targetWin = windowId === 'main' ? mainWindow : secondaryWindows.get(windowId)?.win;
    if (!targetWin || targetWin.isDestroyed()) return;

    placeWindowOnDisplay(targetWin, targetDisp, maximize);
    targetWin.focus();
    if (!maximize) {
      setTimeout(() => {
        syncAllLayouts();
        viewManager?.refreshVisibleViews(true, targetWin);
        broadcastMultiScreenUpdated();
      }, 40);
    }
  });

  ipcMain.handle(
    'multi:apply-preset',
    (_event, preset: MultiScreenPreset, secondaryItemId?: string, thirdItemId?: string) => {
      return applyMultiScreenPreset(preset, secondaryItemId, thirdItemId);
    },
  );

  ipcMain.on('multi:update-layout', (_event, windowId: string, layout: ViewportLayout) => {
    const rec = secondaryWindows.get(windowId);
    if (!rec || rec.win.isDestroyed()) return;
    rec.layout = scaleLayoutByZoom(layout, configStore.get().uiZoom ?? 1);
    syncAllLayouts();
  });

  ipcMain.handle('multi:set-window-active', (_event, windowId: string, itemId: string, pane?: 'left' | 'right') => {
    const rec = secondaryWindows.get(windowId);
    if (!rec || rec.win.isDestroyed()) return;
    const cfg = configStore.get();
    if (itemId === GOOGLE_WORKSPACE_TOOL_ID) {
      handleOpenGoogleWorkspace({ pane }, windowId);
      return;
    }
    const matchingWeb = cfg.webs.find((w) => w.id === itemId);
    if (matchingWeb?.useNativeBrowser) {
      handleOpenGoogleWorkspace({ url: matchingWeb.url, label: matchingWeb.name, pane }, windowId);
      return;
    }
    if (!isValidItemId(itemId)) return;
    moveItemToWindow(itemId, windowId, pane);
  });

  ipcMain.handle('multi:set-window-split', (_event, windowId: string, enabled: boolean, rightItemId?: string | null) => {
    const rec = secondaryWindows.get(windowId);
    if (!rec || rec.win.isDestroyed()) return;

    if (!enabled) {
      rec.splitEnabled = false;
      rec.focusedPane = 'left';
      syncAllLayouts();
      broadcastMultiScreenUpdated();
      return;
    }

    let targetRight = rightItemId ?? rec.splitRightItemId;
    if (!targetRight || targetRight === rec.activeItemId || !isValidItemId(targetRight)) {
      targetRight = rec.items.find((id) => id !== rec.activeItemId) ?? null;
    }
    if (!targetRight) {
      // Auto-pick a free platform from main if this window only had 1 item so Split works in 1 click!
      const cfg = configStore.get();
      const detached = getAllSecondaryItemIds();
      targetRight =
        cfg.webs.find((w) => w.id !== cfg.activeWebId && !w.useNativeBrowser && !detached.has(w.id))?.id ??
        cfg.webs.find((w) => !w.useNativeBrowser && !detached.has(w.id))?.id ??
        null;
    }
    if (targetRight && !rec.items.includes(targetRight)) {
      const prevHost = findSecondaryHostingItem(targetRight);
      if (prevHost && prevHost.id !== rec.id) {
        removeItemFromSecondary(prevHost, targetRight, true);
      }
      rec.items.push(targetRight);
    }

    rec.splitEnabled = Boolean(targetRight && targetRight !== rec.activeItemId);
    rec.splitRightItemId = targetRight;
    ensureMainNotShowingDetached(getAllSecondaryItemIds());
    syncAllLayouts();
    broadcastMultiScreenUpdated();
  });

  ipcMain.on('multi:set-window-focus-pane', (_event, windowId: string, pane: 'left' | 'right') => {
    const rec = secondaryWindows.get(windowId);
    if (!rec || rec.win.isDestroyed()) return;
    rec.focusedPane = pane;
    lastFocusedWindowId = windowId;
    broadcastMultiScreenUpdated();
  });

  ipcMain.on('multi:set-window-split-ratio', (_event, windowId: string, ratio: number) => {
    const rec = secondaryWindows.get(windowId);
    if (!rec || rec.win.isDestroyed()) return;
    rec.splitRatio = Math.max(0.25, Math.min(0.75, ratio));
    broadcastMultiScreenUpdated();
  });

  ipcMain.on('multi:window-minimize', (_event, windowId: string) => {
    const rec = secondaryWindows.get(windowId);
    if (rec && !rec.win.isDestroyed()) rec.win.minimize();
  });

  ipcMain.on('multi:window-toggle-maximize', (_event, windowId: string) => {
    const rec = secondaryWindows.get(windowId);
    if (!rec || rec.win.isDestroyed()) return;
    if (rec.win.isMaximized()) rec.win.unmaximize();
    else rec.win.maximize();
  });

  ipcMain.handle('vault:import-google-csv', async () => {
    const lang = configStore.get().language;
    if (!mainWindow) {
      return { ok: false, imported: 0, skipped: 0, error: tr(lang, 'Ventana no disponible', 'Window unavailable') };
    }
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: tr(lang, 'Importar contraseñas CSV de Google Chrome', 'Import Google Chrome Passwords CSV'),
      filters: [{ name: tr(lang, 'Archivo CSV de Google Passwords', 'Google Passwords CSV File'), extensions: ['csv'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, imported: 0, skipped: 0 };
    }
    const res = passwordVault.importGoogleCsvFile(picked.filePaths[0], lang);
    if (res.ok) {
      broadcastVaultUpdated();
      sendToast({
        id: `vault-imp-${Date.now()}`,
        type: 'success',
        title: tr(lang, 'Contraseñas importadas y cifradas', 'Passwords imported & encrypted'),
        message: tr(
          lang,
          `${res.imported} cuentas guardadas de forma segura en Windows.`,
          `${res.imported} accounts securely saved on Windows.`,
        ),
      });
    } else if (res.error) {
      sendToast({
        id: `vault-err-${Date.now()}`,
        type: 'error',
        title: tr(lang, 'Error al importar CSV', 'CSV import error'),
        message: res.error,
      });
    }
    return res;
  });

  const emitAutofillToast = (res: VaultAutofillResult, profileName: string) => {
    const lang = configStore.get().language;
    if (res.ok) {
      const what =
        res.filledUser && res.filledPass
          ? tr(lang, 'Usuario y contraseña', 'Username & password')
          : res.filledUser
            ? tr(lang, 'Usuario', 'Username')
            : tr(lang, 'Contraseña', 'Password');
      sendToast({
        id: `af-${Date.now()}`,
        type: 'success',
        title: tr(lang, `Autocompletado: ${what}`, `Autofilled: ${what}`),
        message: res.targetLabel ? `${profileName} → ${res.targetLabel}` : profileName,
      });
    } else {
      sendToast({
        id: `af-err-${Date.now()}`,
        type: 'warning',
        title: tr(lang, 'No se pudo autocompletar', 'Could not autofill'),
        message: res.error,
      });
    }
  };

  ipcMain.handle('vault:autofill-web', async (_event, webId: string, entryId: string) => {
    const lang = configStore.get().language;
    const raw = passwordVault.getRaw(entryId);
    if (!raw || !viewManager) {
      return {
        ok: false,
        mode: 'none',
        error: tr(lang, 'Credencial no encontrada.', 'Credential not found.'),
      } satisfies VaultAutofillResult;
    }
    const res = await viewManager.autofillCredentials(webId, raw.username, raw.password);
    emitAutofillToast(res, raw.name || raw.username || raw.hostname);
    return res;
  });

  const autofillActiveTarget = async (
    profileName: string,
    username: string,
    password: string,
  ): Promise<VaultAutofillResult> => {
    const lang = configStore.get().language;
    // Close the floating vault dropdown first so focus cleanly returns to the active page/program
    vaultPopupManager?.hide();
    await new Promise((r) => setTimeout(r, 55));

    const focusedId = getFocusedItemId();
    if (!focusedId || focusedId === TOOLS_ITEM_ID) {
      const res: VaultAutofillResult = {
        ok: false,
        mode: 'none',
        error: tr(
          lang,
          'Abre una web o programa integrado (WinBox, PuTTY, Google) antes de usar Autocompletar.',
          'Open a web page or embedded program (WinBox, PuTTY, Google) before using Autofill.',
        ),
      };
      emitAutofillToast(res, profileName);
      return res;
    }

    if (embedManager?.hasSession(focusedId)) {
      const res = await embedManager.autofillSession(focusedId, username, password, lang);
      emitAutofillToast(res, profileName);
      return res;
    }

    if (viewManager?.isWebId(focusedId)) {
      const res = await viewManager.autofillCredentials(focusedId, username, password);
      emitAutofillToast(res, profileName);
      return res;
    }

    const res: VaultAutofillResult = {
      ok: false,
      mode: 'none',
      error: tr(
        lang,
        'No hay ninguna vista activa compatible para autocompletar.',
        'There is no compatible active view to autofill.',
      ),
    };
    emitAutofillToast(res, profileName);
    return res;
  };

  ipcMain.handle('vault:autofill-active', async (_event, entryId: string): Promise<VaultAutofillResult> => {
    const lang = configStore.get().language;
    const raw = passwordVault.getRaw(entryId);
    if (!raw) {
      return { ok: false, mode: 'none', error: tr(lang, 'Perfil no encontrado.', 'Profile not found.') };
    }
    return autofillActiveTarget(raw.name, raw.username, raw.password);
  });

  ipcMain.handle('custom-vault:autofill-active', async (_event, entryId: string): Promise<VaultAutofillResult> => {
    const lang = configStore.get().language;
    const raw = customProfileVault.getRaw(entryId);
    if (!raw) {
      return { ok: false, mode: 'none', error: tr(lang, 'Perfil no encontrado.', 'Profile not found.') };
    }
    return autofillActiveTarget(raw.name, raw.username, raw.password);
  });

  ipcMain.handle('vault:copy-username', (_event, entryId: string) => {
    const lang = configStore.get().language;
    const raw = passwordVault.getRaw(entryId);
    if (!raw || !raw.username) return false;
    clipboard.writeText(raw.username);
    sendToast({
      id: `cu-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Usuario copiado', 'Username copied'),
      message: raw.hostname ? `${raw.name} (${raw.hostname})` : raw.name,
    });
    return true;
  });

  ipcMain.handle('vault:copy-password', (_event, entryId: string) => {
    const lang = configStore.get().language;
    const raw = passwordVault.getRaw(entryId);
    if (!raw || !raw.password) return false;
    clipboard.writeText(raw.password);
    sendToast({
      id: `cp-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Contraseña copiada', 'Password copied'),
      message: raw.hostname ? `${raw.name} (${raw.hostname})` : raw.name,
    });
    return true;
  });

  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
    if (targetPath) await shell.openPath(targetPath);
  });

  ipcMain.handle('shell:show-in-folder', (_event, targetPath: string) => {
    if (targetPath) shell.showItemInFolder(targetPath);
  });

  // Network Tools (Ping, Tracert, IP Scan, Port Scan, DNS, CSV Export)
  ipcMain.handle('net:get-interfaces', () => getLocalNetworkInterfaces());

  ipcMain.handle('net:start-ping', (_event, req: PingRequest) => {
    const lang = configStore.get().language;
    if (!netToolsManager) {
      return { ok: false, error: tr(lang, 'Servicio de red no inicializado.', 'Network service not initialized.') };
    }
    return netToolsManager.startPing(req);
  });

  ipcMain.handle('net:start-tracert', (_event, req: TracertRequest) => {
    const lang = configStore.get().language;
    if (!netToolsManager) {
      return { ok: false, error: tr(lang, 'Servicio de red no inicializado.', 'Network service not initialized.') };
    }
    return netToolsManager.startTracert(req);
  });

  ipcMain.handle('net:start-ipscan', (_event, req: IpScanRequest) => {
    const lang = configStore.get().language;
    if (!netToolsManager) {
      return { ok: false, error: tr(lang, 'Servicio de red no inicializado.', 'Network service not initialized.') };
    }
    return netToolsManager.startIpScan(req);
  });

  ipcMain.handle('net:start-portscan', (_event, req: PortScanRequest) => {
    const lang = configStore.get().language;
    if (!netToolsManager) {
      return { ok: false, error: tr(lang, 'Servicio de red no inicializado.', 'Network service not initialized.') };
    }
    return netToolsManager.startPortScan(req);
  });

  ipcMain.handle('net:stop-job', (_event, jobId: string) => {
    netToolsManager?.stopJob(jobId);
  });

  ipcMain.handle('net:dns-lookup', async (_event, req: DnsLookupRequest) => {
    return runDnsLookup(req, configStore.get().language);
  });

  ipcMain.handle('net:whois', async (_event, target: string) => {
    return runWhoisLookup(target, configStore.get().language);
  });

  ipcMain.handle('net:public-ip', async () => {
    return getMyPublicIp(configStore.get().language);
  });

  ipcMain.handle('net:ip-reputation', async (_event, target: string) => {
    return runIpReputationCheck(target, configStore.get().language);
  });

  ipcMain.handle('net:mac-lookup', async (_event, rawInput: string) => {
    return runMacVendorLookup(rawInput, configStore.get().language);
  });

  ipcMain.handle('net:mac-search-vendor', (_event, query: string) => {
    return searchMacVendorsByName(query);
  });

  ipcMain.handle('net:speedtest-lookup', async (_event, rawIdOrUrl: string) => {
    return runSpeedtestLookup(rawIdOrUrl, configStore.get().language);
  });

  // AI Companion (Clippy + Google Gemini API)
  ipcMain.handle('companion:get-status', () => {
    return aiCompanion.getStatus(configStore.get());
  });

  ipcMain.handle('companion:save-api-key', async (_event, apiKey: string) => {
    aiCompanion.saveApiKey(apiKey);
    const curCfg = configStore.get();
    // Automatically discover live models available on this key and pick the best working model
    const discovered = await aiCompanion.listModels(true, curCfg.language);
    if (discovered.ok && discovered.recommendedModel) {
      if (!discovered.models.some((m) => m.id === curCfg.companionModel)) {
        configStore.update({ companionModel: discovered.recommendedModel });
      }
    }
    const updatedCfg = configStore.get();
    sendConfigUpdate(updatedCfg);
    return aiCompanion.getStatus(updatedCfg);
  });

  ipcMain.handle('companion:clear-api-key', () => {
    aiCompanion.clearApiKey();
    const status = aiCompanion.getStatus(configStore.get());
    sendConfigUpdate(configStore.get());
    return status;
  });

  ipcMain.handle('companion:list-models', async () => {
    return aiCompanion.listModels(true, configStore.get().language);
  });

  ipcMain.handle('companion:test-api', async (_event, model?: string) => {
    const cfg = configStore.get();
    const res = await aiCompanion.testApiConnection(
      model || cfg.companionModel,
      normalizeCompanionCharacter(cfg.companionCharacter),
      cfg.language,
    );
    if (res.ok && res.usedModel && res.usedModel !== cfg.companionModel) {
      const updated = configStore.update({ companionModel: res.usedModel });
      sendConfigUpdate(updated);
    }
    return res;
  });

  ipcMain.handle('companion:ask', async (_event, req: CompanionAskRequest) => {
    const cfg = configStore.get();
    const activeChar = normalizeCompanionCharacter(cfg.companionCharacter);
    if (!aiCompanion.hasApiKey()) {
      const charMeta = getCompanionMeta(activeChar, cfg.language);
      return {
        ok: false,
        needsApiKey: true,
        mood: 'curious' as const,
        error: tr(
          cfg.language,
          `Configura tu API Key de Google Gemini para que ${charMeta.shortName} pueda ayudarte.`,
          `Set up your Google Gemini API Key so ${charMeta.shortName} can assist you.`,
        ),
      };
    }

    let screenshotBase64: string | undefined;
    let screenContextLabel: string | undefined;

    if (req.includeScreen) {
      screenContextLabel = describeActiveScreenContext();
      const shot = await companionManager?.captureMainWindow();
      if (shot) {
        screenshotBase64 = shot;
      }
    }

    const res = await aiCompanion.ask({
      model: cfg.companionModel,
      character: activeChar,
      lang: cfg.language,
      prompt: req.prompt,
      screenshotBase64,
      screenContextLabel,
      history: req.history || [],
    });

    if (res.ok && res.usedModel && res.usedModel !== cfg.companionModel) {
      const updated = configStore.update({ companionModel: res.usedModel });
      sendConfigUpdate(updated);
    }

    return res;
  });

  ipcMain.on('companion:set-expanded', (_event, expanded: boolean) => {
    companionManager?.setExpanded(Boolean(expanded));
  });

  ipcMain.on('companion:drag-by', (_event, dx: number, dy: number) => {
    companionManager?.dragBy(Number(dx) || 0, Number(dy) || 0);
  });

  ipcMain.handle('companion:open-external', async (_event, url: string) => {
    if (url && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.on('companion:open-settings', () => {
    companionManager?.setExpanded(false);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.focus();
      mainWindow.webContents.send('shortcut:triggered', 'open-settings:companion');
    }
  });

  ipcMain.handle('net:export-csv', async (event, defaultFileName: string, content: string) => {
    const parentWin = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!parentWin) return { ok: false };
    const lang = configStore.get().language;
    const res = await dialog.showSaveDialog(parentWin, {
      title: tr(lang, 'Exportar resultados a CSV', 'Export results to CSV'),
      defaultPath: defaultFileName || 'advantun-tools.csv',
      filters: [
        { name: tr(lang, 'Archivo CSV (Excel)', 'CSV File (Excel)'), extensions: ['csv'] },
        { name: tr(lang, 'Texto plano', 'Plain text'), extensions: ['txt'] },
      ],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    try {
      // UTF-8 with BOM so Excel on Windows renders accents cleanly
      fs.writeFileSync(res.filePath, `\uFEFF${content}`, 'utf-8');
      sendToast({
        id: `csv-${Date.now()}`,
        type: 'success',
        title: tr(lang, 'Archivo exportado', 'File exported'),
        message: path.basename(res.filePath),
        actionLabel: tr(lang, 'Mostrar', 'Show'),
        actionType: 'show-in-folder',
        actionPayload: res.filePath,
      });
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      sendToast({
        id: `csv-err-${Date.now()}`,
        type: 'error',
        title: tr(lang, 'No se pudo exportar el archivo', 'Could not export file'),
        message: err instanceof Error ? err.message : tr(lang, 'Error de escritura', 'Write error'),
      });
      return { ok: false };
    }
  });

  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false);

  ipcMain.handle('updater:get-state', () =>
    driveAutoUpdater?.getState() ?? {
      status: 'idle',
      currentVersion: app.getVersion() || '1.0.0',
      availableUpdate: null,
      progressPercent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
    },
  );
  ipcMain.handle('updater:check', (_event, manual?: boolean) =>
    driveAutoUpdater?.checkForUpdates(Boolean(manual)),
  );
  ipcMain.handle('updater:download', () =>
    driveAutoUpdater?.downloadUpdate() ?? { ok: false, error: 'Updater not ready' },
  );
  ipcMain.handle('updater:install-restart', () =>
    driveAutoUpdater?.installAndRestart() ?? { ok: false, error: 'Updater not ready' },
  );

  ipcMain.handle('feedback:get-state', () =>
    feedbackService?.getState() ?? {
      configured: false,
      hasDefaultEndpoint: false,
      adminEnabled: false,
      defaultAuthor: '',
      appVersion: app.getVersion() || '1.0.0',
      unreadCount: 0,
      syncing: false,
      items: [],
      mySubmissions: [],
    },
  );
  ipcMain.handle('feedback:submit', (_event, req: FeedbackSubmitRequest) =>
    feedbackService?.submit(req) ?? { ok: false, error: 'Feedback service not ready' },
  );
  ipcMain.handle('feedback:refresh-my-submissions', () =>
    feedbackService?.refreshMySubmissions() ?? {
      configured: false,
      hasDefaultEndpoint: false,
      adminEnabled: false,
      defaultAuthor: '',
      appVersion: app.getVersion() || '1.0.0',
      unreadCount: 0,
      syncing: false,
      items: [],
      mySubmissions: [],
    },
  );
  ipcMain.on('feedback:set-live-mode', (_event, active: boolean) => {
    feedbackService?.setLiveMode(Boolean(active));
  });
  ipcMain.handle('feedback:admin-configure', (_event, req: FeedbackAdminConfigRequest) =>
    feedbackService?.configureAdmin(req) ?? { ok: false, error: 'Feedback service not ready' },
  );
  ipcMain.handle('feedback:admin-disable', () =>
    feedbackService?.disableAdmin() ?? {
      configured: false,
      hasDefaultEndpoint: false,
      adminEnabled: false,
      defaultAuthor: '',
      appVersion: app.getVersion() || '1.0.0',
      unreadCount: 0,
      syncing: false,
      items: [],
      mySubmissions: [],
    },
  );
  ipcMain.handle('feedback:admin-sync', (_event, manual?: boolean) =>
    feedbackService?.syncInbox(Boolean(manual)) ?? {
      ok: false,
      state: {
        configured: false,
        hasDefaultEndpoint: false,
        adminEnabled: false,
        defaultAuthor: '',
        appVersion: app.getVersion() || '1.0.0',
        unreadCount: 0,
        syncing: false,
        items: [],
        mySubmissions: [],
      },
      error: 'Feedback service not ready',
    },
  );
  ipcMain.handle('feedback:admin-update', (_event, req: FeedbackUpdateRequest) =>
    feedbackService?.updateItem(req) ?? { ok: false, error: 'Feedback service not ready' },
  );
  ipcMain.handle('feedback:admin-delete', (_event, id: string) =>
    feedbackService?.deleteItem(id) ?? { ok: false, error: 'Feedback service not ready' },
  );

  ipcMain.handle('netmon:get-state', () =>
    netmonMonitor?.getState() ?? { loading: false, intervalSec: 300, intervalMin: 5, devices: [] },
  );
  ipcMain.handle('netmon:refresh-now', () =>
    netmonMonitor?.refreshAll() ?? { loading: false, intervalSec: 300, intervalMin: 5, devices: [] },
  );
  ipcMain.handle('netmon:probe-device', (_event, url: string) =>
    netmonMonitor?.probeDevice(url),
  );
  ipcMain.handle('netmon-popup:toggle', () => {
    remindersPopupManager?.hide();
    return netmonPopupManager?.toggle() ?? false;
  });
  ipcMain.on('netmon-popup:close', () => {
    netmonPopupManager?.hide();
  });
  ipcMain.on('netmon-popup:open-settings', () => {
    netmonPopupManager?.hide();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.focus();
      mainWindow.webContents.send('netmon:open-settings');
    }
  });
  ipcMain.on('netmon-popup:open-url', (_event, url: string) => {
    netmonPopupManager?.hide();
    if (mainWindow && !mainWindow.isDestroyed() && url) {
      mainWindow.focus();
      mainWindow.webContents.send('netmon:open-url', url);
    }
  });

  ipcMain.handle('reminders-popup:toggle', () => {
    netmonPopupManager?.hide();
    return remindersPopupManager?.toggle() ?? false;
  });
  ipcMain.handle('reminders-popup:open', () => {
    netmonPopupManager?.hide();
    remindersPopupManager?.show();
    return true;
  });
  ipcMain.on('reminders-popup:close', () => {
    remindersPopupManager?.hide();
  });
  ipcMain.on('reminders-popup:set-pinned', (_event, pinned: boolean) => {
    remindersPopupManager?.setPinned(Boolean(pinned));
  });
}

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.advantun.hub');
    // Best-effort cleanup of any previous hot-swapped native helper binary
    try {
      const prevHost = path.join(__dirname, '..', '..', 'assets', 'EmbedHost.prev.exe');
      if (fs.existsSync(prevHost)) fs.unlinkSync(prevHost);
    } catch {
      // ignore if still in use
    }
  }

  configStore = new ConfigStore();
  passwordVault = new PasswordVault();
  customProfileVault = new CustomProfileVault(passwordVault.listRaw());
  googleApiService = new GoogleApiService({
    onStatusChange: (status) => {
      broadcastToWorkspaces('google-api:status-updated', status);
    },
    onNewGmail: (delta) => {
      const lang = configStore.get().language;
      sendToast({
        id: `gmail-new-${Date.now()}`,
        type: 'info',
        title: tr(lang, `Nuevo correo en Gmail (+${delta})`, `New Gmail message (+${delta})`),
        message: tr(lang, 'Haz clic en Google Hub para leerlo.', 'Open Google Hub to read it.'),
      });
    },
    onFocusApp: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    },
  });
  aiCompanion = new AiCompanionService();
  driveAutoUpdater = new DriveAutoUpdater(
    () => configStore.get().language,
    (state) => {
      broadcastToWorkspaces('updater:state-changed', state);
    },
    sendToast,
    () => {
      configStore?.flushSync();
      feedbackService?.stop();
      reminderScheduler?.stop();
      vaultPopupManager?.destroy();
      netmonPopupManager?.destroy();
      remindersPopupManager?.destroy();
      companionManager?.destroy();
      netToolsManager?.dispose();
      googleApiService?.dispose();
      embedManager?.closeAll();
      for (const win of BrowserWindow.getAllWindows()) {
        try {
          if (!win.isDestroyed()) win.destroy();
        } catch {}
      }
    },
  );
  feedbackService = new FeedbackService(
    () => configStore.get().language,
    () => {
      const g = googleApiService?.getStatus();
      return g?.name || g?.email || undefined;
    },
    (state) => {
      broadcastToWorkspaces('feedback:state-changed', state);
    },
    sendToast,
  );
  netToolsManager = new NetToolsManager(
    (ev) => {
      broadcastToWorkspaces('net:event', ev);
    },
    () => configStore.get().language,
  );
  registerIpcHandlers();
  createWindow();
  driveAutoUpdater.startBackgroundPolling();
  feedbackService.startBackgroundPolling();
  reminderScheduler = new ReminderScheduler({
    getReminders: () => configStore.get().reminders || [],
    markNotified: (ids, now) => {
      const idSet = new Set(ids);
      const current = configStore.get().reminders || [];
      const updated = current.map((r) => (idSet.has(r.id) ? { ...r, notifiedAt: now, updatedAt: now } : r));
      const next = configStore.update({ reminders: updated });
      sendConfigUpdate(next);
    },
    onDue: (reminder: ReminderItem) => {
      const lang = configStore.get().language;
      broadcastToWorkspaces('reminder:due', reminder);
      const body = reminder.notes?.trim() || tr(lang, 'Recordatorio personal vencido.', 'Personal reminder is due.');
      const title = tr(lang, `Recordatorio: ${reminder.title}`, `Reminder: ${reminder.title}`);
      sendToast({
        id: `reminder-${reminder.id}-${Date.now()}`,
        type: reminder.priority === 'high' ? 'warning' : 'info',
        title,
        message: body,
        actionLabel: tr(lang, 'Ver recordatorios', 'Open reminders'),
        actionType: 'open-reminders',
      });

      if (mainWindow && !mainWindow.isDestroyed() && (!mainWindow.isFocused() || mainWindow.isMinimized())) {
        mainWindow.flashFrame(true);
        if (Notification.isSupported()) {
          try {
            const osNotif = new Notification({ title, body });
            osNotif.on('click', () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                mainWindow.focus();
                netmonPopupManager?.hide();
                remindersPopupManager?.show();
              }
            });
            osNotif.show();
          } catch {
            // ignore OS notification failure
          }
        }
      }
    },
  });
  reminderScheduler.start();
  netmonMonitor = new NetMonMonitorService(
    () => configStore.get(),
    (st) => {
      broadcastToWorkspaces('netmon:state-updated', st);
      const nmWc = netmonPopupManager?.getWebContents();
      if (nmWc && !nmWc.isDestroyed()) {
        try { nmWc.send('netmon:state-updated', st); } catch {}
      }
    },
  );
  netmonMonitor.start();
  setTimeout(() => {
    void refreshMissingWebFavicons();
  }, 2500);

  const recoverCompositorAfterSystemEvent = (delayMs = 250) => {
    setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
      syncAllLayouts();
      viewManager?.refreshVisibleViews(true);
    }, delayMs);
  };

  powerMonitor.on('resume', () => recoverCompositorAfterSystemEvent(300));
  powerMonitor.on('unlock-screen', () => recoverCompositorAfterSystemEvent(250));
  screen.on('display-added', () => broadcastMultiScreenUpdated());
  screen.on('display-removed', () => broadcastMultiScreenUpdated());
  screen.on('display-metrics-changed', () => {
    recoverCompositorAfterSystemEvent(120);
    broadcastMultiScreenUpdated();
  });
  app.on('child-process-gone', (_event, details) => {
    if (details.type === 'GPU') {
      recoverCompositorAfterSystemEvent(350);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  driveAutoUpdater?.stop();
  feedbackService?.stop();
  reminderScheduler?.stop();
  netmonMonitor?.stop();
  configStore?.flushSync();
  vaultPopupManager?.destroy();
  netmonPopupManager?.destroy();
  remindersPopupManager?.destroy();
  companionManager?.destroy();
  netToolsManager?.dispose();
  googleApiService?.dispose();
  embedManager?.closeAll();
});

app.on('window-all-closed', () => {
  reminderScheduler?.stop();
  configStore?.flushSync();
  vaultPopupManager?.destroy();
  netmonPopupManager?.destroy();
  remindersPopupManager?.destroy();
  companionManager?.destroy();
  netToolsManager?.dispose();
  googleApiService?.dispose();
  embedManager?.closeAll();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
