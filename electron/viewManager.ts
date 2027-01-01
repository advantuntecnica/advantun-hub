import { BrowserWindow, Menu, WebContentsView, clipboard, session, shell } from 'electron';
import type { MenuItemConstructorOptions, Session } from 'electron';
import path from 'path';
import { tr } from '../shared/i18n';
import type {
  AppConfig,
  AppTheme,
  AppToastEvent,
  FindResultEvent,
  LaunchToolRequest,
  LaunchToolResult,
  LayoutRect,
  PlatformNotificationPayload,
  SubTabItem,
  SubTabsSnapshot,
  VaultAutofillResult,
  ViewportLayout,
  WebAppItem,
  WebNotificationEvent,
  WebRuntimeState,
} from '../shared/types';
import { isGoogleWorkspaceUrl } from './googleBrowser';
import { detectNotifierPlatform, getPlatformNotifierScript } from './platformNotifiers';
import { extractConnectableTarget } from './toolLauncher';

interface NotificationBaseline {
  urlPath: string;
  settled: boolean;
  alertKeys: Set<string>;
  badgeSum: number;
  badgeDipStrikes: number;
  toastKeys: Set<string>;
  lastTitleCount: number;
  titleDipStrikes: number;
}

export interface ViewWindowSlot {
  windowId: string;
  browserWindow: BrowserWindow;
  layout: ViewportLayout;
  leftItemId: string | null;
  rightItemId: string | null;
}

interface ManagedView {
  webId: string;
  parentWebId: string;
  isSubTab: boolean;
  view: WebContentsView;
  hostWindow: BrowserWindow;
  partition: string;
  state: WebRuntimeState;
  lastCertErrorUrl?: string;
  baseline: NotificationBaseline;
  isVisible: boolean;
  lastBounds: LayoutRect | null;
  needsSurfaceSync: boolean;
  repaintTimer?: NodeJS.Timeout;
  autoReloadTimer?: NodeJS.Timeout;
  autoReloadSec?: number;
  pendingRestoreRect?: LayoutRect | null;
  crashRecoveryCount: number;
  lastCrashAt: number;
}

const STANDARD_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

function isCertErrorCode(code: number): boolean {
  return code <= -200 && code >= -299;
}

function isNetmonWeb(web: Pick<WebAppItem, 'id' | 'url'>): boolean {
  return web.id === 'netmon' || web.url.toLowerCase().includes('netmon.advantun.com');
}

function shouldPreloadInBackground(web: Pick<WebAppItem, 'id' | 'url' | 'keepAliveInBackground'>): boolean {
  return Boolean(web.keepAliveInBackground || isNetmonWeb(web));
}

function getThemeBgHex(theme: AppTheme): string {
  switch (theme) {
    case 'win95':
      return '#d4d0c8';
    case 'win95-dark':
      return '#2b2d30';
    case 'light':
      return '#ffffff';
    case 'custom':
      return '#0f111a';
    case 'dark':
    default:
      return '#0d1017';
  }
}

const ALWAYS_ACTIVE_HOOK_SCRIPT = `
(() => {
  if (window.__advHubAlwaysActivePatched) return;
  window.__advHubAlwaysActivePatched = true;
  try {
    Object.defineProperty(Document.prototype, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(Document.prototype, 'visibilityState', { get: () => 'visible', configurable: true });
    Object.defineProperty(Document.prototype, 'webkitHidden', { get: () => false, configurable: true });
    Object.defineProperty(Document.prototype, 'webkitVisibilityState', { get: () => 'visible', configurable: true });
    Document.prototype.hasFocus = function () { return true; };
  } catch (_) {}

  try {
    const blocked = new Set(['visibilitychange', 'webkitvisibilitychange', 'pagehide', 'freeze']);
    const origDocAdd = Document.prototype.addEventListener;
    Document.prototype.addEventListener = function (type, listener, options) {
      if (typeof type === 'string' && blocked.has(type.toLowerCase())) return;
      return origDocAdd.call(this, type, listener, options);
    };
    const origWinAdd = window.addEventListener;
    window.addEventListener = function (type, listener, options) {
      if (typeof type === 'string' && blocked.has(type.toLowerCase())) return;
      return origWinAdd.call(this, type, listener, options);
    };
  } catch (_) {}

  try {
    if (!window.__advHubKeepAliveHeartbeat) {
      window.__advHubKeepAliveHeartbeat = window.setInterval(() => {
        try {
          const target = document.body || document.documentElement;
          if (target) {
            target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: false, clientX: 2, clientY: 2 }));
          }
        } catch (_) {}
      }, 35000);
    }
  } catch (_) {}
})();
`;

function getUrlPathKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return rawUrl;
  }
}

function parseTitleUnreadCount(title: string): number {
  const m = /^\s*[\(\[](\d{1,3})[\)\]]/.exec(title);
  return m ? Number(m[1]) : 0;
}

function isOAuthPopup(url: string, features?: string): boolean {
  const lower = url.toLowerCase();
  if (
    lower.includes('accounts.google.com') ||
    lower.includes('login.microsoftonline.com') ||
    lower.includes('login.live.com') ||
    lower.includes('auth0.com') ||
    lower.includes('okta.com') ||
    lower.includes('/oauth') ||
    lower.includes('oauth2') ||
    lower.includes('/saml')
  ) {
    return true;
  }
  if (features) {
    const wMatch = /width=(\d+)/i.exec(features);
    if (wMatch && Number(wMatch[1]) > 0 && Number(wMatch[1]) <= 680) {
      return true;
    }
  }
  return false;
}

const NOTIFICATION_HOOK_SCRIPT = `
(() => {
  if (window.__advHubNotifPatched) return;
  window.__advHubNotifPatched = true;
  const NativeNotification = window.Notification;
  if (!NativeNotification) return;
  function PatchedNotification(title, options) {
    try {
      window.dispatchEvent(new CustomEvent('__adv_hub_notif__', {
        detail: { title: String(title || ''), body: String((options && options.body) || '') }
      }));
    } catch (_) {}
    try {
      return new NativeNotification(title, options);
    } catch (_) {
      return {};
    }
  }
  PatchedNotification.prototype = NativeNotification.prototype;
  Object.defineProperty(PatchedNotification, 'permission', {
    get: () => 'granted',
    configurable: true
  });
  PatchedNotification.requestPermission = (cb) => {
    if (typeof cb === 'function') cb('granted');
    return Promise.resolve('granted');
  };
  try { window.Notification = PatchedNotification; } catch (_) {}
})();
`;

const DOM_MONITOR_SCRIPT = `
(() => {
  try {
    const host = (location.hostname || '').toLowerCase();
    const path = (location.pathname || '').toLowerCase();
    const isNetmon = host.includes('netmon') || path.includes('/overview');
    const isWhatsApp = host.includes('web.whatsapp.com');

    const normalizeKey = (txt) => {
      return String(txt || '')
        .replace(/\\b\\d{1,2}:\\d{2}(:\\d{2})?\\b/g, '')
        .replace(/\\b\\d+\\s*(y|yr|yrs|mo|d|day|days|h|hr|hrs|hs|m|min|mins|s|sec|secs|seg)\\b/gi, '')
        .replace(/\\b(ago|hace|just now|ahora)\\b/gi, '')
        .replace(/\\s+/g, ' ')
        .trim()
        .slice(0, 140);
    };

    const isVisible = (el) => {
      if (!el) return false;
      if (el.offsetParent === null) {
        const st0 = window.getComputedStyle(el);
        if (st0.position !== 'fixed' && st0.position !== 'sticky') return false;
        if (st0.display === 'none' || st0.visibility === 'hidden' || st0.opacity === '0') return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const alertItems = [];
    const seenAlertKeys = new Set();

    // 1. NetMon / Dashboard "Alerts" widget detector (targeted selectors first to avoid full DOM reflow)
    if (isNetmon) {
      const alertContainers = new Set();
      document.querySelectorAll('table[id*="alert" i], table[class*="alert" i], [id*="alert" i] table, [data-type*="alert" i]').forEach((tbl) => {
        if (isVisible(tbl)) alertContainers.add(tbl);
      });

      const headingNodes = document.querySelectorAll('h1,h2,h3,h4,h5,.panel-title,.card-title,.box-title,.widget-title,th,[class*="title" i],[class*="header" i]');
      for (const el of headingNodes) {
        if (el.children.length > 3) continue;
        const t = (el.textContent || '').trim();
        if (!t || t.length > 42) continue;
        if (/^(active\\s+)?alerts?(\\s*\\(\\d+\\))?$|^alertas?(\\s*\\(\\d+\\))?$/i.test(t) || (/\\balerts?\\b/i.test(t) && t.length <= 24)) {
          const container =
            el.closest('.panel, .card, .box, .widget, .grid-stack-item, [class*="widget" i], [class*="panel" i], [class*="card" i], section') ||
            el.parentElement?.parentElement;
          if (container && isVisible(container)) {
            alertContainers.add(container);
          }
        }
      }

      for (const container of alertContainers) {
        const rows = container.querySelectorAll('tbody tr, .list-group-item, [class*="alert-row" i], [class*="alert-item" i]');
        rows.forEach((row) => {
          const raw = (row.textContent || '').replace(/\\s+/g, ' ').trim();
          if (!raw || raw.length < 4) return;
          if (/no\\s+(active\\s+)?alerts?|sin\\s+alertas|no\\s+data|no\\s+results|ningun|loading|cargando/i.test(raw)) return;
          if (!isVisible(row)) return;
          const key = normalizeKey(raw);
          if (key && !seenAlertKeys.has(key)) {
            seenAlertKeys.add(key);
            alertItems.push({ key, label: raw.slice(0, 95) });
          }
        });
      }
    }

    // 2. Notification badges across WhatsApp, Wispro, NetMon, Ordy, Suricata (single combined DOM query)
    let badgeSum = 0;
    const countedEls = new Set();

    if (isWhatsApp) {
      document.querySelectorAll('span[aria-label*="no le" i], span[aria-label*="unread" i], [data-testid="icon-unread-count"]').forEach((el) => {
        if (countedEls.has(el)) return;
        const txt = (el.textContent || '').trim();
        const m = /^(\\d{1,3})\\+?$/.exec(txt);
        if (m && isVisible(el)) {
          countedEls.add(el);
          badgeSum += Number(m[1]);
        }
      });
    } else {
      const combinedBadgeSelector = [
        '.ant-badge-count',
        '.MuiBadge-badge',
        '.el-badge__content',
        '.p-badge',
        '[class*="notif" i] [class*="badge" i]',
        '[class*="notif" i] [class*="count" i]',
        '[aria-label*="notif" i] [class*="badge" i]',
        '[aria-label*="alert" i] [class*="badge" i]',
        '[data-testid*="notif" i]',
        '[class*="unread" i][class*="badge" i]',
        '.navbar .badge',
        'header .badge',
        '.navbar .label-danger',
        '.navbar .label-warning',
        'header .badge-danger',
        'nav .badge-danger',
        'aside .badge-danger',
        '.navbar .badge-danger',
        '[class*="notif" i] .badge-danger',
        '[aria-label*="notif" i] .badge-danger',
        'header .bg-danger.badge',
        'nav .bg-danger.badge',
        'aside .bg-danger.badge',
        '.navbar .bg-danger.badge',
        '[class*="notif" i] .bg-danger.badge',
        '[aria-label*="notif" i] .bg-danger.badge',
        'header .badge.bg-red-500',
        'nav .badge.bg-red-500',
        'aside .badge.bg-red-500',
        '.navbar .badge.bg-red-500',
        '[class*="notif" i] .badge.bg-red-500',
        '[aria-label*="notif" i] .badge.bg-red-500',
        'header .badge.bg-red-600',
        'nav .badge.bg-red-600',
        'aside .badge.bg-red-600',
        '.navbar .badge.bg-red-600',
        '[class*="notif" i] .badge.bg-red-600',
        '[aria-label*="notif" i] .badge.bg-red-600'
      ].join(',');
      document.querySelectorAll(combinedBadgeSelector).forEach((el) => {
        if (countedEls.has(el)) return;
        const txt = (el.textContent || '').trim();
        const m = /^(\\d{1,3})\\+?$/.exec(txt);
        if (m) {
          const n = Number(m[1]);
          if (n > 0 && n < 500 && isVisible(el)) {
            countedEls.add(el);
            badgeSum += n;
          }
        }
      });
    }

    // 3. Live toasts / alert banners
    const toasts = [];
    const seenToasts = new Set();
    if (!isWhatsApp) {
      document.querySelectorAll('[role="alert"], .Toastify__toast, .ant-notification-notice, .noty_body, .toast.show, .swal2-title').forEach((el) => {
        if (!isVisible(el)) return;
        const raw = (el.textContent || '').replace(/\\s+/g, ' ').trim();
        if (!raw || raw.length < 4 || raw.length > 220) return;
        if (/cargando|loading|actualiz|updated|updating|sincroniz|synced|guardado|saved|copiado|copied|reconectando|reconnecting|conectado|connected/i.test(raw)) return;
        const key = normalizeKey(raw);
        if (key && !seenToasts.has(key)) {
          seenToasts.add(key);
          toasts.push({ key, label: raw.slice(0, 95) });
        }
      });
    }

    return {
      isNetmon,
      isWhatsApp,
      urlPath: host + path,
      alertItems: alertItems.slice(0, 60),
      badgeSum,
      toasts: toasts.slice(0, 10),
    };
  } catch (e) {
    return null;
  }
})();
`;

export class ViewManager {
  private mainWindow: BrowserWindow;
  private views = new Map<string, ManagedView>();
  private quickWebs: WebAppItem[] = [];
  private subTabsByParent = new Map<string, SubTabItem[]>();
  private activeSubTabByParent = new Map<string, string>();
  private initializedSessions = new Set<string>();
  private layout: ViewportLayout = { visible: true, left: null, right: null };
  private pollTimer: NodeJS.Timeout | null = null;
  private isPolling = false;
  private lastPlatformNotifAt = new Map<string, number>();
  private recentPlatformKeys = new Map<string, number>();
  private recentNativeKeys = new Map<string, number>();
  private getConfig: () => AppConfig;
  private getWindowSlots?: () => ViewWindowSlot[];
  private broadcastToWorkspaces?: (channel: string, payload: unknown) => void;
  private onLaunchTool: (req: LaunchToolRequest) => LaunchToolResult;
  private onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
  private onOpenGoogleWorkspace?: (url: string, label?: string) => void;
  private onToast: (toast: AppToastEvent) => void;
  private onShortcut: (action: string, sourceWindow?: BrowserWindow) => void;
  private onTrustCert: (webId: string) => void;
  private onFaviconDetected?: (webId: string, faviconUrl: string) => void;
  private onFindResult: (result: FindResultEvent) => void;
  private onNotification: (ev: WebNotificationEvent) => void;
  private onQuickWebsChanged: (webs: WebAppItem[]) => void;
  private onSubTabsChanged: (snapshot: SubTabsSnapshot) => void;

  constructor(opts: {
    mainWindow: BrowserWindow;
    getConfig: () => AppConfig;
    getWindowSlots?: () => ViewWindowSlot[];
    broadcastToWorkspaces?: (channel: string, payload: unknown) => void;
    onLaunchTool: (req: LaunchToolRequest) => LaunchToolResult;
    onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
    onOpenGoogleWorkspace?: (url: string, label?: string) => void;
    onToast: (toast: AppToastEvent) => void;
    onShortcut: (action: string, sourceWindow?: BrowserWindow) => void;
    onTrustCert: (webId: string) => void;
    onFaviconDetected?: (webId: string, faviconUrl: string) => void;
    onFindResult: (result: FindResultEvent) => void;
    onNotification: (ev: WebNotificationEvent) => void;
    onQuickWebsChanged: (webs: WebAppItem[]) => void;
    onSubTabsChanged: (snapshot: SubTabsSnapshot) => void;
  }) {
    this.mainWindow = opts.mainWindow;
    this.getConfig = opts.getConfig;
    this.getWindowSlots = opts.getWindowSlots;
    this.broadcastToWorkspaces = opts.broadcastToWorkspaces;
    this.onLaunchTool = opts.onLaunchTool;
    this.onOpenQuickWeb = opts.onOpenQuickWeb;
    this.onOpenGoogleWorkspace = opts.onOpenGoogleWorkspace;
    this.onToast = opts.onToast;
    this.onShortcut = opts.onShortcut;
    this.onTrustCert = opts.onTrustCert;
    this.onFaviconDetected = opts.onFaviconDetected;
    this.onFindResult = opts.onFindResult;
    this.onNotification = opts.onNotification;
    this.onQuickWebsChanged = opts.onQuickWebsChanged;
    this.onSubTabsChanged = opts.onSubTabsChanged;

    this.startPolling();
  }

  private startPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      this.pollAllViewsForNotifications().catch(() => {});
    }, 8000);
  }

  public preloadBackgroundWebs(): void {
    const cfg = this.getConfig();
    for (const web of cfg.webs) {
      if (web.useNativeBrowser) continue;
      if (shouldPreloadInBackground(web) && !this.views.has(web.id)) {
        this.ensureView(web.id);
      }
    }
  }

  public getQuickWebs(): WebAppItem[] {
    return [...this.quickWebs];
  }

  public getSubTabsSnapshot(): SubTabsSnapshot {
    const tabsByParent: Record<string, SubTabItem[]> = {};
    const activeByParent: Record<string, string> = {};
    for (const [parentId, list] of this.subTabsByParent.entries()) {
      if (list.length > 0) tabsByParent[parentId] = [...list];
    }
    for (const [parentId, activeId] of this.activeSubTabByParent.entries()) {
      activeByParent[parentId] = activeId;
    }
    return { tabsByParent, activeByParent };
  }

  private emitSubTabs(): void {
    this.onSubTabsChanged(this.getSubTabsSnapshot());
  }

  public resolveEffectiveWebId(itemId: string | null | undefined): string | null {
    if (!itemId) return null;
    if (this.views.has(itemId) && this.views.get(itemId)!.isSubTab) {
      return itemId;
    }
    const activeSub = this.activeSubTabByParent.get(itemId);
    if (activeSub && (activeSub === itemId || this.findSubTab(activeSub))) {
      return activeSub;
    }
    return this.isWebId(itemId) ? itemId : null;
  }

  private findSubTab(subTabId: string): SubTabItem | undefined {
    for (const list of this.subTabsByParent.values()) {
      const found = list.find((t) => t.id === subTabId);
      if (found) return found;
    }
    return undefined;
  }

  public openSubTab(parentWebId: string, url?: string): SubTabItem | null {
    const parentWeb = this.getWebConfig(parentWebId);
    if (!parentWeb) return null;

    const targetUrl = (url || parentWeb.url).trim();
    const id = `sub-${parentWebId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const tab: SubTabItem = {
      id,
      parentWebId,
      title: parentWeb.name,
      url: targetUrl,
    };

    const existing = this.subTabsByParent.get(parentWebId) ?? [];
    this.subTabsByParent.set(parentWebId, [...existing, tab]);
    this.activeSubTabByParent.set(parentWebId, id);

    this.ensureSubTabView(tab, parentWeb);
    this.emitSubTabs();
    this.applyLayout();
    return tab;
  }

  public selectSubTab(parentWebId: string, tabId: string): void {
    if (tabId === parentWebId) {
      this.activeSubTabByParent.set(parentWebId, parentWebId);
      this.ensureView(parentWebId);
    } else {
      const tab = (this.subTabsByParent.get(parentWebId) ?? []).find((t) => t.id === tabId);
      if (!tab) return;
      this.activeSubTabByParent.set(parentWebId, tabId);
      const parentWeb = this.getWebConfig(parentWebId);
      if (parentWeb) this.ensureSubTabView(tab, parentWeb);
    }
    this.emitSubTabs();
    this.applyLayout();
  }

  public closeSubTab(parentWebId: string, tabId: string): void {
    const list = this.subTabsByParent.get(parentWebId) ?? [];
    const idx = list.findIndex((t) => t.id === tabId);
    if (idx === -1) return;

    const nextList = list.filter((t) => t.id !== tabId);
    this.subTabsByParent.set(parentWebId, nextList);
    this.destroyView(tabId);

    if (this.activeSubTabByParent.get(parentWebId) === tabId) {
      const nextActive = nextList[idx - 1]?.id ?? nextList[0]?.id ?? parentWebId;
      this.activeSubTabByParent.set(parentWebId, nextActive);
    }
    this.emitSubTabs();
    this.applyLayout();
  }

  public createQuickWeb(address: string, protocol: 'http' | 'https' = 'http'): WebAppItem {
    const cleaned = address.trim();
    const hasProto = /^https?:\/\//i.test(cleaned);
    const url = hasProto ? cleaned : `${protocol}://${cleaned}`;
    let display = cleaned.replace(/^https?:\/\//i, '');
    if (display.length > 26) display = `${display.slice(0, 26)}…`;

    const existing = this.quickWebs.find((w) => w.url.toLowerCase() === url.toLowerCase());
    if (existing) return existing;

    const lang = this.getConfig().language;
    const item: WebAppItem = {
      id: `qweb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: display || tr(lang, 'Web rápida', 'Quick web'),
      subtitle: tr(lang, 'Conexión rápida Web', 'Quick Web Connection'),
      url,
      color: '#0891b2',
      icon: 'globe',
      isolatedSession: false,
      ignoreCertErrors: true,
      notificationsEnabled: false,
      isTemporary: true,
    };

    this.quickWebs = [item, ...this.quickWebs];
    this.onQuickWebsChanged(this.getQuickWebs());
    this.ensureView(item.id);
    return item;
  }

  public removeQuickWeb(webId: string): boolean {
    const existed = this.quickWebs.some((w) => w.id === webId);
    if (!existed) return false;
    this.quickWebs = this.quickWebs.filter((w) => w.id !== webId);
    // Destroy any subtabs of this quick web
    for (const st of this.subTabsByParent.get(webId) ?? []) {
      this.destroyView(st.id);
    }
    this.subTabsByParent.delete(webId);
    this.activeSubTabByParent.delete(webId);
    this.destroyView(webId);
    this.onQuickWebsChanged(this.getQuickWebs());
    this.emitSubTabs();
    return true;
  }

  public getWebConfig(webId: string): WebAppItem | undefined {
    const direct = this.getConfig().webs.find((w) => w.id === webId) || this.quickWebs.find((w) => w.id === webId);
    if (direct) return direct;
    const sub = this.findSubTab(webId);
    if (sub) {
      const parent = this.getWebConfig(sub.parentWebId);
      if (parent) {
        return { ...parent, id: sub.id, name: sub.title, url: sub.url };
      }
    }
    return undefined;
  }

  public isWebId(itemId: string | null | undefined): boolean {
    if (!itemId) return false;
    return Boolean(this.getWebConfig(itemId));
  }

  private sendToRenderer(channel: string, payload: unknown): void {
    if (this.broadcastToWorkspaces) {
      this.broadcastToWorkspaces(channel, payload);
      return;
    }
    if (!this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, payload);
    }
  }

  private emitState(entry: ManagedView): void {
    this.sendToRenderer('web:state-updated', { ...entry.state });
  }

  private resolveAllWindowSlots(): ViewWindowSlot[] {
    if (this.getWindowSlots) {
      return this.getWindowSlots();
    }
    const cfg = this.getConfig();
    const rightParentId =
      cfg.splitEnabled && cfg.splitRightWebId && cfg.splitRightWebId !== cfg.activeWebId ? cfg.splitRightWebId : null;
    return [
      {
        windowId: 'main',
        browserWindow: this.mainWindow,
        layout: this.layout,
        leftItemId: cfg.activeWebId,
        rightItemId: rightParentId,
      },
    ];
  }

  private isParentWebCurrentlyVisible(parentWebId: string): boolean {
    for (const slot of this.resolveAllWindowSlots()) {
      if (slot.browserWindow.isDestroyed() || slot.browserWindow.isMinimized() || !slot.layout.visible) continue;
      if (slot.leftItemId === parentWebId || slot.rightItemId === parentWebId) return true;
    }
    return false;
  }

  private triggerNotification(
    entry: ManagedView,
    title: string,
    body?: string,
    incrementBy = 1,
    forceEvenIfVisible = false,
  ): void {
    const parentWeb = this.getConfig().webs.find((w) => w.id === entry.parentWebId);
    if (!parentWeb || parentWeb.notificationsEnabled === false) return;

    const visible = this.isParentWebCurrentlyVisible(parentWeb.id);
    const hostFocused = !entry.hostWindow.isDestroyed() && entry.hostWindow.isFocused();

    if (visible && hostFocused && !forceEvenIfVisible) {
      return;
    }

    const parentEntry = this.views.get(parentWeb.id) || entry;
    parentEntry.state.unreadCount = Math.min(99, (parentEntry.state.unreadCount || 0) + Math.max(1, incrementBy));
    parentEntry.state.lastNotificationText = body || title;
    this.emitState(parentEntry);

    if (!hostFocused && !entry.hostWindow.isDestroyed()) {
      entry.hostWindow.flashFrame(true);
    }

    this.onNotification({
      webId: parentWeb.id,
      webName: parentWeb.name,
      title,
      body,
      unreadCount: parentEntry.state.unreadCount,
      timestamp: Date.now(),
    });
  }

  public clearNotifications(webId: string): void {
    const entry = this.views.get(webId);
    if (!entry) return;
    const parentEntry = this.views.get(entry.parentWebId) || entry;
    if (parentEntry.state.unreadCount > 0 || parentEntry.state.lastNotificationText) {
      parentEntry.state.unreadCount = 0;
      parentEntry.state.lastNotificationText = undefined;
      this.emitState(parentEntry);
    }
  }

  public handlePlatformNotification(senderWebContentsId: number, payload: PlatformNotificationPayload): void {
    if (!payload || (payload.platform !== 'suricata' && payload.platform !== 'ordy')) return;
    for (const entry of this.views.values()) {
      if (!entry.view.webContents.isDestroyed() && entry.view.webContents.id === senderWebContentsId) {
        const parentWeb = this.getConfig().webs.find((w) => w.id === entry.parentWebId);
        if (!parentWeb || parentWeb.notificationsEnabled === false) return;

        const now = Date.now();
        const isOrdy = payload.platform === 'ordy';
        // Limpieza ocasional del mapa de deduplicación (conservar entradas de Ordy hasta 6 min)
        if (this.recentPlatformKeys.size > 120) {
          for (const [k, ts] of this.recentPlatformKeys.entries()) {
            const maxAge = k.includes('|ordy|') ? 360_000 : 20_000;
            if (now - ts > maxAge) this.recentPlatformKeys.delete(k);
          }
        }

        const dedupTtl = isOrdy ? 300_000 : 6000;
        const dedupKey = `${parentWeb.id}|${payload.platform}|${payload.section || ''}|${(payload.body || payload.title || '').slice(0, 70)}`;
        const prevTs = this.recentPlatformKeys.get(dedupKey);
        if (prevTs && now - prevTs < dedupTtl) return;

        if (isOrdy) {
          const lastOrdyAt = this.lastPlatformNotifAt.get(parentWeb.id) || 0;
          if (lastOrdyAt > 0 && now - lastOrdyAt < 60_000) return;
        }

        const visible = this.isParentWebCurrentlyVisible(parentWeb.id);
        const hostFocused = !entry.hostWindow.isDestroyed() && entry.hostWindow.isFocused();
        if ((payload.inOpenView || isOrdy) && visible && hostFocused) {
          this.recentPlatformKeys.set(dedupKey, now);
          return;
        }

        this.recentPlatformKeys.set(dedupKey, now);
        this.lastPlatformNotifAt.set(parentWeb.id, now);
        const lang = this.getConfig().language;
        const fallbackTitle =
          payload.platform === 'suricata'
            ? tr(lang, `Nuevo mensaje en ${parentWeb.name}`, `New message in ${parentWeb.name}`)
            : payload.section
              ? `${parentWeb.name} · ${payload.section}`
              : tr(lang, `Modificación en ${parentWeb.name}`, `Update in ${parentWeb.name}`);
        const resolvedTitle = isOrdy
          ? (payload.section ? `${parentWeb.name} · ${payload.section}` : fallbackTitle)
          : (payload.title || fallbackTitle);

        this.triggerNotification(
          entry,
          resolvedTitle,
          payload.body || payload.section || tr(lang, 'Nueva actividad detectada', 'New activity detected'),
          payload.count || 1,
          !isOrdy,
        );
        return;
      }
    }
  }

  public handleNativeNotification(senderWebContentsId: number, title: string, body: string): void {
    for (const entry of this.views.values()) {
      if (!entry.view.webContents.isDestroyed() && entry.view.webContents.id === senderWebContentsId) {
        const parentWeb = this.getConfig().webs.find((w) => w.id === entry.parentWebId);
        if (!parentWeb || parentWeb.notificationsEnabled === false) return;

        const now = Date.now();
        if (this.recentNativeKeys.size > 100) {
          for (const [k, ts] of this.recentNativeKeys.entries()) {
            if (now - ts > 120_000) this.recentNativeKeys.delete(k);
          }
        }
        const dedupKey = `${parentWeb.id}|${(title || '').slice(0, 80)}|${(body || '').slice(0, 120)}`;
        const prevTs = this.recentNativeKeys.get(dedupKey);
        if (prevTs && now - prevTs < 60_000) return;

        const isOrdy =
          detectNotifierPlatform(parentWeb.id, entry.view.webContents.getURL() || parentWeb.url, parentWeb.name) === 'ordy';
        if (isOrdy) {
          const lastOrdyAt = this.lastPlatformNotifAt.get(parentWeb.id) || 0;
          if (lastOrdyAt > 0 && now - lastOrdyAt < 60_000) return;
          const visible = this.isParentWebCurrentlyVisible(parentWeb.id);
          const hostFocused = !entry.hostWindow.isDestroyed() && entry.hostWindow.isFocused();
          if (visible && hostFocused) {
            this.recentNativeKeys.set(dedupKey, now);
            return;
          }
          this.lastPlatformNotifAt.set(parentWeb.id, now);
        }

        this.recentNativeKeys.set(dedupKey, now);
        this.triggerNotification(
          entry,
          title || parentWeb.name,
          body || tr(this.getConfig().language, 'Nueva notificación', 'New notification'),
          1,
          !isOrdy,
        );
        return;
      }
    }
  }

  private async pollAllViewsForNotifications(): Promise<void> {
    if (this.mainWindow.isDestroyed() || this.isPolling) return;
    this.isPolling = true;

    try {
      const cfg = this.getConfig();
      for (const entry of this.views.values()) {
        if (entry.isSubTab) continue; // monitor main view of each permanent platform
        const web = cfg.webs.find((w) => w.id === entry.parentWebId);
        if (!web || web.notificationsEnabled === false || web.isTemporary) continue;
        if (entry.state.loading || entry.state.error) continue;

        const wc = entry.view.webContents;
        if (wc.isDestroyed()) continue;

        // Ordy/OpeTec uses its dedicated semantic notifier + native Notification bridge
        const isOrdyPlatform = detectNotifierPlatform(web.id, wc.getURL() || web.url, web.name) === 'ordy';

        // Skip redundant DOM polling on focused visible non-NetMon views to save CPU/reflows
        const isNetmon = isNetmonWeb(web);
        const hostFocused = !entry.hostWindow.isDestroyed() && entry.hostWindow.isFocused();
        if (!isNetmon && entry.isVisible && hostFocused && entry.baseline.settled) {
          continue;
        }
        if (isOrdyPlatform) {
          continue;
        }

      try {
        const snap = (await wc.executeJavaScript(DOM_MONITOR_SCRIPT, false)) as {
          isNetmon: boolean;
          isWhatsApp: boolean;
          urlPath: string;
          alertItems: Array<{ key: string; label: string }>;
          badgeSum: number;
          toasts: Array<{ key: string; label: string }>;
        } | null;

        if (!snap) continue;

        const b = entry.baseline;
        if (b.urlPath !== snap.urlPath) {
          b.urlPath = snap.urlPath;
          b.settled = false;
          b.alertKeys = new Set(snap.alertItems.map((a) => a.key));
          b.badgeSum = snap.badgeSum;
          b.badgeDipStrikes = 0;
          b.toastKeys = new Set(snap.toasts.map((t) => t.key));
          continue;
        }

        if (!b.settled) {
          for (const a of snap.alertItems) b.alertKeys.add(a.key);
          b.badgeSum = Math.max(b.badgeSum, snap.badgeSum);
          b.badgeDipStrikes = 0;
          for (const t of snap.toasts) b.toastKeys.add(t.key);
          b.settled = true;
          continue;
        }

        const lang = this.getConfig().language;
        // 1. NetMon Alerts items
        if (snap.isNetmon && snap.alertItems.length > 0) {
          const newAlerts = snap.alertItems.filter((a) => !b.alertKeys.has(a.key));
          if (newAlerts.length > 0) {
            for (const a of newAlerts) b.alertKeys.add(a.key);
            const summary =
              newAlerts.length === 1
                ? newAlerts[0].label
                : tr(
                    lang,
                    `${newAlerts.length} alertas nuevas (${newAlerts[0].label})`,
                    `${newAlerts.length} new alerts (${newAlerts[0].label})`,
                  );
            this.triggerNotification(
              entry,
              tr(lang, `Alerta en ${web.name}`, `Alert in ${web.name}`),
              summary,
              newAlerts.length,
              true,
            );
          }
          const currentKeys = new Set(snap.alertItems.map((a) => a.key));
          for (const oldKey of Array.from(b.alertKeys)) {
            if (!currentKeys.has(oldKey)) b.alertKeys.delete(oldKey);
          }
        }

        // 2. Unread / Notification badge counts (WhatsApp, Wispro, Suricata, NetMon)
        if (snap.badgeSum > b.badgeSum) {
          const diff = snap.badgeSum - b.badgeSum;
          b.badgeSum = snap.badgeSum;
          b.badgeDipStrikes = 0;
          // Evitar doble aviso si el detector interpretado de Suricata ya notificó hace < 6s
          const lastInterp = this.lastPlatformNotifAt.get(web.id) || 0;
          if (Date.now() - lastInterp >= 6000) {
            const label = snap.isWhatsApp
              ? diff === 1
                ? tr(lang, '1 mensaje nuevo en WhatsApp', '1 new WhatsApp message')
                : tr(lang, `${diff} mensajes nuevos en WhatsApp`, `${diff} new WhatsApp messages`)
              : diff === 1
                ? tr(lang, '1 notificación nueva', '1 new notification')
                : tr(lang, `${diff} notificaciones nuevas`, `${diff} new notifications`);
            this.triggerNotification(
              entry,
              tr(lang, `Novedad en ${web.name}`, `Update in ${web.name}`),
              label,
              diff,
              snap.isNetmon,
            );
          }
        } else if (snap.badgeSum < b.badgeSum) {
          // Require 2 consecutive lower polls before lowering baseline (avoids N -> 0 -> N reload phantoms)
          b.badgeDipStrikes += 1;
          if (b.badgeDipStrikes >= 2) {
            b.badgeSum = snap.badgeSum;
            b.badgeDipStrikes = 0;
          }
        } else {
          b.badgeDipStrikes = 0;
        }

        // 3. Live toasts on inactive tabs
        const newToasts = snap.toasts.filter((t) => !b.toastKeys.has(t.key));
        if (newToasts.length > 0) {
          for (const t of newToasts) b.toastKeys.add(t.key);
          if (!this.isParentWebCurrentlyVisible(entry.parentWebId) || !this.mainWindow.isFocused()) {
            this.triggerNotification(
              entry,
              tr(lang, `Aviso en ${web.name}`, `Notice in ${web.name}`),
              newToasts[0].label,
              1,
              false,
            );
          }
        }
        const currentToastKeys = new Set(snap.toasts.map((t) => t.key));
        for (const oldToast of Array.from(b.toastKeys)) {
          if (!currentToastKeys.has(oldToast)) b.toastKeys.delete(oldToast);
        }
      } catch {
        // Ignore transient navigation execution errors
      }
      }
    } finally {
      this.isPolling = false;
    }
  }

  private setupSession(partition: string): Session {
    const ses = session.fromPartition(partition);
    if (this.initializedSessions.has(partition)) {
      return ses;
    }
    this.initializedSessions.add(partition);
    ses.setUserAgent(STANDARD_CHROME_UA);

    ses.setPermissionRequestHandler((_webContents, permission, callback) => {
      if (
        permission === 'notifications' ||
        permission === 'clipboard-read' ||
        permission === 'clipboard-sanitized-write' ||
        permission === 'media'
      ) {
        callback(true);
      } else {
        callback(false);
      }
    });

    ses.on('will-download', (_event, item) => {
      const filename = item.getFilename();
      const toastId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const lang = this.getConfig().language;

      this.onToast({
        id: toastId,
        type: 'info',
        title: tr(lang, 'Descargando archivo', 'Downloading file'),
        message: filename,
      });

      item.once('done', (_doneEvent, state) => {
        const curLang = this.getConfig().language;
        if (state === 'completed') {
          this.onToast({
            id: `${toastId}-done`,
            type: 'success',
            title: tr(curLang, 'Descarga completada', 'Download complete'),
            message: filename,
            actionLabel: tr(curLang, 'Mostrar carpeta', 'Show folder'),
            actionType: 'show-in-folder',
            actionPayload: item.getSavePath(),
          });
        } else if (state !== 'cancelled') {
          this.onToast({
            id: `${toastId}-err`,
            type: 'error',
            title: tr(curLang, 'Error en descarga', 'Download failed'),
            message: filename,
          });
        }
      });
    });

    return ses;
  }

  public getAllStates(): Record<string, WebRuntimeState> {
    const out: Record<string, WebRuntimeState> = {};
    const allWebs = [...this.getConfig().webs, ...this.quickWebs];
    for (const web of allWebs) {
      const existing = this.views.get(web.id);
      out[web.id] = existing
        ? { ...existing.state }
        : {
            id: web.id,
            loaded: false,
            loading: false,
            url: web.url,
            title: web.name,
            canGoBack: false,
            canGoForward: false,
            zoomFactor: 1,
            unreadCount: 0,
            error: null,
          };
    }
    for (const [id, entry] of this.views.entries()) {
      if (entry.isSubTab) out[id] = { ...entry.state };
    }
    return out;
  }

  public ensureView(webId: string): ManagedView | null {
    const existing = this.views.get(webId);
    if (existing) return existing;

    const sub = this.findSubTab(webId);
    if (sub) {
      const parent = this.getWebConfig(sub.parentWebId);
      return parent ? this.ensureSubTabView(sub, parent) : null;
    }

    const web = this.getWebConfig(webId);
    if (!web || web.useNativeBrowser) return null;
    return this.createManagedView(web.id, web.id, false, web);
  }

  private ensureSubTabView(tab: SubTabItem, parentWeb: WebAppItem): ManagedView {
    const existing = this.views.get(tab.id);
    if (existing) return existing;
    return this.createManagedView(tab.id, parentWeb.id, true, {
      ...parentWeb,
      id: tab.id,
      name: tab.title,
      url: tab.url,
    });
  }

  private getDefaultInitialRect(): LayoutRect {
    const refRect = this.layout.left;
    if (refRect && refRect.width > 10 && refRect.height > 10) {
      return {
        x: Math.round(refRect.x),
        y: Math.round(refRect.y),
        width: Math.max(400, Math.round(refRect.width)),
        height: Math.max(300, Math.round(refRect.height)),
      };
    }
    return { x: 0, y: 0, width: 1280, height: 800 };
  }

  private rectsEqual(a: LayoutRect | null | undefined, b: LayoutRect | null | undefined): boolean {
    if (!a || !b) return false;
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  }

  private clearRepaintTimer(entry: ManagedView): void {
    if (entry.repaintTimer) {
      clearTimeout(entry.repaintTimer);
      entry.repaintTimer = undefined;
    }
    entry.pendingRestoreRect = null;
  }

  private getTargetPlacementForView(viewId: string): { browserWindow: BrowserWindow; rect: LayoutRect } | null {
    const entry = this.views.get(viewId);
    if (!entry || entry.state.error) return null;

    const isValidRect = (r: LayoutRect | null): r is LayoutRect => Boolean(r && r.width > 10 && r.height > 10);

    for (const slot of this.resolveAllWindowSlots()) {
      if (slot.browserWindow.isDestroyed() || !slot.layout.visible) continue;
      const leftEffective = this.resolveEffectiveWebId(slot.leftItemId);
      const rightParent =
        slot.rightItemId && slot.rightItemId !== slot.leftItemId ? slot.rightItemId : null;
      const rightEffective = this.resolveEffectiveWebId(rightParent);

      let raw: LayoutRect | null = null;
      if (viewId === leftEffective && isValidRect(slot.layout.left)) {
        raw = slot.layout.left;
      } else if (viewId === rightEffective && rightEffective !== leftEffective && isValidRect(slot.layout.right)) {
        raw = slot.layout.right;
      }

      if (raw) {
        return {
          browserWindow: slot.browserWindow,
          rect: {
            x: Math.round(raw.x),
            y: Math.round(raw.y),
            width: Math.round(raw.width),
            height: Math.round(raw.height),
          },
        };
      }
    }
    return null;
  }

  private getTargetRectForView(viewId: string): LayoutRect | null {
    return this.getTargetPlacementForView(viewId)?.rect ?? null;
  }

  private ensureViewHostWindow(entry: ManagedView, targetWindow: BrowserWindow): boolean {
    if (targetWindow.isDestroyed() || entry.hostWindow === targetWindow) return false;
    try {
      if (!entry.hostWindow.isDestroyed()) {
        entry.hostWindow.contentView.removeChildView(entry.view);
      }
    } catch {
      // ignore if already detached
    }
    try {
      targetWindow.contentView.addChildView(entry.view);
      entry.hostWindow = targetWindow;
      entry.needsSurfaceSync = true;
      entry.lastBounds = null;
      return true;
    } catch {
      return false;
    }
  }

  public evacuateWindow(closingWin: BrowserWindow): void {
    if (this.mainWindow.isDestroyed()) return;
    for (const entry of this.views.values()) {
      if (entry.hostWindow === closingWin) {
        this.clearRepaintTimer(entry);
        try {
          if (!closingWin.isDestroyed()) {
            closingWin.contentView.removeChildView(entry.view);
          }
        } catch {
          // ignore
        }
        try {
          this.mainWindow.contentView.addChildView(entry.view);
          entry.hostWindow = this.mainWindow;
          entry.view.setVisible(false);
          entry.isVisible = false;
          entry.needsSurfaceSync = true;
          entry.lastBounds = null;
        } catch {
          // ignore
        }
      }
    }
  }

  private scheduleSurfaceSync(entry: ManagedView, targetRect: LayoutRect, forceBoundsNudge: boolean): void {
    this.clearRepaintTimer(entry);
    const wc = entry.view.webContents;
    if (wc.isDestroyed()) return;

    try {
      wc.invalidate();
    } catch {
      // ignore
    }

    if (!forceBoundsNudge) return;

    // 1px single-frame bounds nudge forces views::View::SetBoundsRect to allocate
    // a new LocalSurfaceId and synchronize visual properties with Chromium's Viz
    // compositor / Windows DirectComposition, recovering from evicted or blank surfaces.
    const altHeight =
      entry.lastBounds && entry.lastBounds.height === Math.max(12, targetRect.height - 1)
        ? targetRect.height + 1
        : Math.max(12, targetRect.height - 1);
    const nudgedRect: LayoutRect = {
      x: targetRect.x,
      y: targetRect.y,
      width: targetRect.width,
      height: altHeight,
    };

    entry.pendingRestoreRect = targetRect;
    entry.view.setBounds(nudgedRect);
    entry.lastBounds = nudgedRect;

    entry.repaintTimer = setTimeout(() => {
      entry.repaintTimer = undefined;
      entry.pendingRestoreRect = null;
      if (entry.hostWindow.isDestroyed() || entry.view.webContents.isDestroyed()) return;
      if (!entry.isVisible) return;

      const latestRect = this.getTargetRectForView(entry.webId) || targetRect;
      entry.view.setBounds(latestRect);
      entry.lastBounds = latestRect;
      try {
        entry.view.webContents.invalidate();
      } catch {
        // ignore
      }
    }, 24);
  }

  public refreshVisibleViews(forceBoundsNudge = true, onlyWindow?: BrowserWindow): void {
    if (this.mainWindow.isDestroyed()) return;

    for (const [id, entry] of this.views.entries()) {
      if (!entry.isVisible || entry.view.webContents.isDestroyed()) continue;
      if (onlyWindow && entry.hostWindow !== onlyWindow) continue;
      const targetRect = this.getTargetRectForView(id);
      if (!targetRect) continue;
      entry.view.setVisible(true);
      entry.needsSurfaceSync = false;
      this.scheduleSurfaceSync(entry, targetRect, forceBoundsNudge);
    }

    const winToInvalidate = onlyWindow || this.mainWindow;
    try {
      if (!winToInvalidate.isDestroyed() && !winToInvalidate.webContents.isDestroyed()) {
        winToInvalidate.webContents.invalidate();
      }
    } catch {
      // ignore
    }
  }

  private createManagedView(
    viewId: string,
    parentWebId: string,
    isSubTab: boolean,
    web: WebAppItem,
  ): ManagedView {
    const partition = web.isolatedSession ? `persist:advantun-web-${parentWebId}` : 'persist:advantun-default';
    const ses = this.setupSession(partition);

    const isNetmon = isNetmonWeb(web);
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        preload: path.join(__dirname, 'webPreload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
        // Keep backgroundThrottling enabled (default) to avoid Electron's disable_hidden.patch
        // FrameEvictor desync (#42378 / #50250) that leaves hidden WebContentsViews blank white
        // while still running JS. Timers and WebSockets remain unthrottled via Chromium switches.
        backgroundThrottling: true,
      },
    });

    const initialRect = this.getDefaultInitialRect();
    this.mainWindow.contentView.addChildView(view);
    view.setBackgroundColor(getThemeBgHex(this.getConfig().theme));
    view.setBounds(initialRect);
    view.setVisible(false);

    const entry: ManagedView = {
      webId: viewId,
      parentWebId,
      isSubTab,
      view,
      hostWindow: this.mainWindow,
      partition,
      state: {
        id: viewId,
        loaded: true,
        loading: true,
        url: web.url,
        title: web.name,
        canGoBack: false,
        canGoForward: false,
        zoomFactor: 1,
        unreadCount: 0,
        isMuted: Boolean(web.muted),
        isAudible: false,
        autoReloadSeconds: web.autoReloadSeconds || 0,
        error: null,
      },
      baseline: {
        urlPath: getUrlPathKey(web.url),
        settled: false,
        alertKeys: new Set(),
        badgeSum: 0,
        badgeDipStrikes: 0,
        toastKeys: new Set(),
        lastTitleCount: 0,
        titleDipStrikes: 0,
      },
      isVisible: false,
      lastBounds: initialRect,
      needsSurfaceSync: true,
      pendingRestoreRect: null,
      crashRecoveryCount: 0,
      lastCrashAt: 0,
    };

    this.views.set(viewId, entry);

    const wc = view.webContents;
    wc.setUserAgent(STANDARD_CHROME_UA);
    if (web.muted) {
      try {
        wc.setAudioMuted(true);
      } catch {}
    }
    this.syncAutoReload(entry, web.autoReloadSeconds || 0);

    wc.on('media-started-playing', () => {
      entry.state.isAudible = true;
      this.emitState(entry);
    });
    wc.on('media-paused', () => {
      entry.state.isAudible = false;
      this.emitState(entry);
    });

    // INTERCEPT NEW WINDOWS / TARGET="_BLANK" / MIDDLE-CLICK -> INTERNAL SELECTABLE SUB-TABS!
    wc.setWindowOpenHandler(({ url, features }) => {
      if (!url || url === 'about:blank') return { action: 'deny' };
      if (/^(mailto|tel|ssh|winbox):/i.test(url)) {
        shell.openExternal(url).catch(() => {});
        return { action: 'deny' };
      }

      // Route Google Workspace links (Gmail, Sheets, Drive, Docs, Calendar, Meet) to real embedded Chrome
      // so the user stays signed in without Google's Electron WebView restriction
      if (this.onOpenGoogleWorkspace && isGoogleWorkspaceUrl(url) && !url.toLowerCase().includes('accounts.google.com')) {
        setImmediate(() => {
          this.onOpenGoogleWorkspace?.(url);
        });
        return { action: 'deny' };
      }

      // Keep OAuth / SSO login popups as child BrowserWindow so window.opener callbacks work cleanly
      if (isOAuthPopup(url, features)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 560,
            height: 700,
            autoHideMenuBar: true,
            backgroundColor: '#ffffff',
            webPreferences: {
              session: ses,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }

      // Open normal links / tickets (e.g. Suricata tickets!) as an INTERNAL selectable sub-tab!
      setImmediate(() => {
        this.openSubTab(parentWebId, url);
      });
      return { action: 'deny' };
    });

    wc.on('certificate-error', (event, url, _error, _certificate, callback) => {
      const parentCfg = this.getWebConfig(parentWebId);
      if (parentCfg?.ignoreCertErrors) {
        event.preventDefault();
        callback(true);
      } else {
        entry.lastCertErrorUrl = url;
        callback(false);
      }
    });

    const syncNavFlags = () => {
      if (wc.isDestroyed()) return;
      entry.state.canGoBack = wc.navigationHistory.canGoBack();
      entry.state.canGoForward = wc.navigationHistory.canGoForward();
      entry.state.url = wc.getURL() || entry.state.url;
      entry.state.zoomFactor = wc.getZoomFactor();
      if (isSubTab) {
        const list = this.subTabsByParent.get(parentWebId);
        const tab = list?.find((t) => t.id === viewId);
        if (tab && entry.state.url && tab.url !== entry.state.url) {
          tab.url = entry.state.url;
          this.emitSubTabs();
        }
      }
    };

    wc.on('did-start-loading', () => {
      entry.state.loading = true;
      entry.state.error = null;
      syncNavFlags();
      this.emitState(entry);
      this.applyLayout();
    });

    const injectRuntimeHooks = () => {
      if (wc.isDestroyed()) return;
      wc.executeJavaScript(NOTIFICATION_HOOK_SCRIPT, false).catch(() => {});
      // Inyectar detectores interpretados de SuricataCX y Ordy/OpeTec (chat de ticket / cambios semánticos)
      const parentCfg = this.getWebConfig(parentWebId);
      const notifierPlatform = detectNotifierPlatform(parentWebId, wc.getURL() || web.url, parentCfg?.name || web.name);
      if (notifierPlatform) {
        wc.executeJavaScript(getPlatformNotifierScript(notifierPlatform), false).catch(() => {});
      }
      // Only spoof Page Visibility on NetMon dashboards; WhatsApp/SuricataCX rely on real
      // visibilitychange & hasFocus() for virtualized list redraws and native notifications.
      if (isNetmon) {
        wc.executeJavaScript(ALWAYS_ACTIVE_HOOK_SCRIPT, false).catch(() => {});
      }
    };

    wc.on('dom-ready', () => {
      injectRuntimeHooks();
      const parentCfg = this.getWebConfig(parentWebId);
      if (parentCfg?.customCss && parentCfg.customCss.trim()) {
        wc.insertCSS(parentCfg.customCss).catch(() => {});
      }
    });

    wc.on('did-finish-load', () => {
      injectRuntimeHooks();
      if (entry.isVisible) {
        try {
          wc.invalidate();
        } catch {
          // ignore
        }
      } else {
        entry.needsSurfaceSync = true;
      }
    });

    wc.on('did-stop-loading', () => {
      entry.state.loading = false;
      syncNavFlags();
      this.emitState(entry);
      this.applyLayout();
    });

    wc.on('did-navigate', (_event, url) => {
      entry.state.url = url;
      entry.state.error = null;
      syncNavFlags();
      this.emitState(entry);

      if (
        /accounts\.google\.com\/.*(rejected|disallowed|unknownerror)/i.test(url) ||
        /support\.google\.com\/accounts\/answer\/7675428/i.test(url)
      ) {
        const lang = this.getConfig().language;
        this.onToast({
          id: `gws-blocked-${Date.now()}`,
          type: 'warning',
          title: tr(lang, 'Google bloquea el login en vistas embebidas', 'Google blocks sign-in in embedded views'),
          message: tr(
            lang,
            'JavaScript está activo, pero Google bloquea cuentas en WebView de Electron. Usá el navegador real integrado (Edge/Chrome/Brave) para iniciar sesión.',
            'JavaScript is enabled, but Google blocks Electron WebViews. Use the embedded real browser (Edge/Chrome/Brave) to sign in.',
          ),
          actionLabel: tr(lang, 'Abrir en navegador real', 'Open in real browser'),
          actionType: 'open-google-workspace',
          actionPayload: web.url,
        });
      }
    });

    wc.on('did-navigate-in-page', (_event, url) => {
      entry.state.url = url;
      syncNavFlags();
      this.emitState(entry);
      const parentCfg = this.getWebConfig(parentWebId);
      const notifierPlatform = detectNotifierPlatform(parentWebId, url || web.url, parentCfg?.name || web.name);
      if (notifierPlatform && !wc.isDestroyed()) {
        wc.executeJavaScript(getPlatformNotifierScript(notifierPlatform), false).catch(() => {});
      }
      if (isNetmon) {
        wc.executeJavaScript(ALWAYS_ACTIVE_HOOK_SCRIPT, false).catch(() => {});
      }
    });

    wc.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit' || this.mainWindow.isDestroyed()) return;

      const now = Date.now();
      if (now - entry.lastCrashAt > 60_000) {
        entry.crashRecoveryCount = 0;
      }
      entry.lastCrashAt = now;
      entry.crashRecoveryCount += 1;

      if (entry.crashRecoveryCount > 3) {
        entry.state.loading = false;
        entry.state.error = {
          code: -1,
          description: tr(
            this.getConfig().language,
            `El proceso de esta página se detuvo (${details.reason}). Haz clic en Reintentar para recargarla.`,
            `This page's process stopped (${details.reason}). Click Retry to reload it.`,
          ),
          validatedURL: entry.state.url || web.url,
        };
        this.emitState(entry);
        this.applyLayout();
        return;
      }

      const resumeUrl = entry.state.url || web.url;
      setTimeout(() => {
        if (this.mainWindow.isDestroyed()) return;
        if (!this.views.has(viewId)) return;
        this.destroyView(viewId);
        if (isSubTab) {
          const tab = this.findSubTab(viewId);
          const parent = this.getWebConfig(parentWebId);
          if (tab && parent) {
            this.ensureSubTabView({ ...tab, url: resumeUrl }, parent);
          }
        } else {
          const recreated = this.ensureView(viewId);
          if (recreated && resumeUrl && resumeUrl !== web.url) {
            recreated.view.webContents.loadURL(resumeUrl).catch(() => {});
          }
        }
        this.applyLayout();
      }, 1200);
    });

    wc.on('page-title-updated', (_event, title) => {
      if (!title) return;
      entry.state.title = title;
      if (isSubTab) {
        const list = this.subTabsByParent.get(parentWebId);
        const tab = list?.find((t) => t.id === viewId);
        if (tab) {
          tab.title = title;
          this.emitSubTabs();
        }
      } else {
        const count = parseTitleUnreadCount(title);
        if (count > entry.baseline.lastTitleCount && count > 0) {
          const diff = count - entry.baseline.lastTitleCount;
          entry.baseline.lastTitleCount = count;
          entry.baseline.titleDipStrikes = 0;
          const parentCfg = this.getWebConfig(parentWebId);
          const isOrdyTitle =
            detectNotifierPlatform(parentWebId, wc.getURL() || web.url, parentCfg?.name || web.name) === 'ordy';
          const now = Date.now();
          const lastOrdyAt = this.lastPlatformNotifAt.get(parentWebId) || 0;
          if (!(isOrdyTitle && lastOrdyAt > 0 && now - lastOrdyAt < 60_000)) {
            if (isOrdyTitle) this.lastPlatformNotifAt.set(parentWebId, now);
            const lang = this.getConfig().language;
            this.triggerNotification(
              entry,
              tr(lang, `Novedad en ${parentCfg?.name || web.name}`, `Update in ${parentCfg?.name || web.name}`),
              title,
              diff,
              false,
            );
          }
        } else if (count < entry.baseline.lastTitleCount) {
          // Require 2 consecutive lower title counts before lowering baseline (avoids reload flicker)
          entry.baseline.titleDipStrikes += 1;
          if (entry.baseline.titleDipStrikes >= 2) {
            entry.baseline.lastTitleCount = count;
            entry.baseline.titleDipStrikes = 0;
          }
        } else {
          entry.baseline.titleDipStrikes = 0;
        }
      }
      this.emitState(entry);
    });

    wc.on('page-favicon-updated', (_event, favicons) => {
      if (favicons && favicons.length > 0) {
        entry.state.favicon = favicons[0];
        if (isSubTab) {
          const list = this.subTabsByParent.get(parentWebId);
          const tab = list?.find((t) => t.id === viewId);
          if (tab) {
            tab.favicon = favicons[0];
            this.emitSubTabs();
          }
        } else {
          this.onFaviconDetected?.(parentWebId, favicons[0]);
        }
        this.emitState(entry);
      }
    });

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      const isCert = isCertErrorCode(errorCode) || Boolean(entry.lastCertErrorUrl && entry.lastCertErrorUrl === validatedURL);
      const lang = this.getConfig().language;
      entry.state.loading = false;
      entry.state.error = {
        code: errorCode,
        description: errorDescription || tr(lang, 'No se pudo cargar la página', 'Could not load the page'),
        validatedURL: validatedURL || web.url,
        isCertError: isCert,
      };
      this.emitState(entry);
      this.applyLayout();
    });

    wc.on('found-in-page', (_event, result) => {
      this.onFindResult({
        webId: viewId,
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches,
        finalUpdate: result.finalUpdate,
      });
    });

    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const ctrl = input.control || input.meta;

      if (input.key === 'F5') {
        event.preventDefault();
        if (ctrl || input.shift) wc.reloadIgnoringCache();
        else wc.reload();
        return;
      }

      if (ctrl && !input.alt) {
        const lower = input.key.toLowerCase();
        if (!input.shift && /^[1-9]$/.test(lower)) {
          event.preventDefault();
          this.onShortcut(`web-index:${Number(lower) - 1}`);
          return;
        }
        if (!input.shift && lower === 'k') {
          event.preventDefault();
          this.onShortcut('command-palette');
          return;
        }
        if (!input.shift && lower === 't') {
          event.preventDefault();
          this.openSubTab(parentWebId);
          return;
        }
        if (!input.shift && lower === 'w' && isSubTab) {
          event.preventDefault();
          this.closeSubTab(parentWebId, viewId);
          return;
        }
        if (input.key === 'Tab') {
          event.preventDefault();
          this.cycleSubTab(parentWebId, input.shift ? -1 : 1);
          return;
        }
        if (!input.shift && input.key === '\\') {
          event.preventDefault();
          this.onShortcut('toggle-split', entry.hostWindow);
          return;
        }
        if (input.shift && lower === 'm') {
          event.preventDefault();
          this.onShortcut('multi-screen', entry.hostWindow);
          return;
        }
        if (input.shift && lower === 'b') {
          event.preventDefault();
          this.onShortcut('toggle-sidebar', entry.hostWindow);
          return;
        }
        if (!input.shift && lower === 'f') {
          event.preventDefault();
          this.onShortcut('find', entry.hostWindow);
          return;
        }
        if (!input.shift && lower === 'r') {
          event.preventDefault();
          wc.reload();
          return;
        }
        if (input.shift && lower === 'r') {
          event.preventDefault();
          wc.reloadIgnoringCache();
          return;
        }
        if (input.key === '=' || input.key === '+') {
          event.preventDefault();
          this.setZoom(viewId, 'in');
          return;
        }
        if (input.key === '-') {
          event.preventDefault();
          this.setZoom(viewId, 'out');
          return;
        }
        if (input.key === '0') {
          event.preventDefault();
          this.setZoom(viewId, 'reset');
          return;
        }
      }
    });

    // Context menu: IP -> WinBox/PuTTY/Web + Open link in internal sub-tab!
    wc.on('context-menu', (_event, params) => {
      const cfg = this.getConfig();
      const lang = cfg.language;
      const template: MenuItemConstructorOptions[] = [];

      const detectedTarget =
        extractConnectableTarget(params.selectionText) ||
        (params.linkURL ? extractConnectableTarget(params.linkURL) : null);

      if (detectedTarget) {
        const connectTools = cfg.tools.filter((t) => t.kind === 'winbox4' || t.kind === 'winbox3' || t.kind === 'putty');
        for (const tool of connectTools) {
          if (tool.kind === 'putty') {
            template.push({
              label: tr(
                lang,
                `Conectar ${detectedTarget} en ${tool.name} (SSH)`,
                `Connect ${detectedTarget} in ${tool.name} (SSH)`,
              ),
              click: () => this.onLaunchTool({ toolId: tool.id, target: detectedTarget, protocol: 'ssh' }),
            });
            template.push({
              label: tr(
                lang,
                `Conectar ${detectedTarget} en ${tool.name} (Telnet)`,
                `Connect ${detectedTarget} in ${tool.name} (Telnet)`,
              ),
              click: () => this.onLaunchTool({ toolId: tool.id, target: detectedTarget, protocol: 'telnet' }),
            });
          } else {
            template.push({
              label: tr(
                lang,
                `Abrir ${detectedTarget} en ${tool.name}`,
                `Open ${detectedTarget} in ${tool.name}`,
              ),
              click: () => this.onLaunchTool({ toolId: tool.id, target: detectedTarget }),
            });
          }
        }
        template.push({
          label: tr(lang, `Abrir ${detectedTarget} en Web (HTTP)`, `Open ${detectedTarget} in Web (HTTP)`),
          click: () => this.onOpenQuickWeb(detectedTarget, 'http'),
        });
        template.push({
          label: tr(lang, `Abrir ${detectedTarget} en Web (HTTPS)`, `Open ${detectedTarget} in Web (HTTPS)`),
          click: () => this.onOpenQuickWeb(detectedTarget, 'https'),
        });
        template.push({
          label: tr(lang, `Ping a ${detectedTarget} (Tools)`, `Ping ${detectedTarget} (Tools)`),
          click: () => this.onShortcut(`open-tools:ping:${detectedTarget}`),
        });
        template.push({
          label: tr(lang, `Tracert a ${detectedTarget} (Tools)`, `Tracert ${detectedTarget} (Tools)`),
          click: () => this.onShortcut(`open-tools:tracert:${detectedTarget}`),
        });
        if (/^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/.test(detectedTarget)) {
          template.push({
            label: tr(
              lang,
              `Buscar fabricante MAC ${detectedTarget} (Tools)`,
              `Lookup MAC vendor ${detectedTarget} (Tools)`,
            ),
            click: () => this.onShortcut(`open-tools:macvendor:${detectedTarget}`),
          });
        } else {
          template.push({
            label: tr(lang, `Whois IP de ${detectedTarget} (Tools)`, `IP Whois for ${detectedTarget} (Tools)`),
            click: () => this.onShortcut(`open-tools:whois:${detectedTarget}`),
          });
          template.push({
            label: tr(
              lang,
              `Verificar Blacklist / Reputación de ${detectedTarget} (Tools)`,
              `Check Blacklist / Reputation for ${detectedTarget} (Tools)`,
            ),
            click: () => this.onShortcut(`open-tools:ipcheck:${detectedTarget}`),
          });
        }
        template.push({ type: 'separator' });
      }

      if (params.linkURL) {
        template.push({
          label: tr(lang, 'Abrir enlace en nueva pestaña aquí', 'Open link in new tab here'),
          click: () => this.openSubTab(parentWebId, params.linkURL),
        });
        if (this.onOpenGoogleWorkspace && isGoogleWorkspaceUrl(params.linkURL)) {
          template.push({
            label: tr(
              lang,
              'Abrir en Google Workspace (navegador integrado)',
              'Open in Google Workspace (embedded browser)',
            ),
            click: () => this.onOpenGoogleWorkspace?.(params.linkURL),
          });
        }
        template.push({
          label: tr(lang, 'Abrir enlace en navegador externo', 'Open link in external browser'),
          click: () => shell.openExternal(params.linkURL).catch(() => {}),
        });
        template.push({
          label: tr(lang, 'Copiar dirección del enlace', 'Copy link address'),
          click: () => clipboard.writeText(params.linkURL),
        });
        template.push({ type: 'separator' });
      }

      if (params.selectionText) {
        template.push({ label: tr(lang, 'Copiar', 'Copy'), role: 'copy' });
      }
      if (params.isEditable) {
        template.push({ label: tr(lang, 'Cortar', 'Cut'), role: 'cut' });
        template.push({ label: tr(lang, 'Pegar', 'Paste'), role: 'paste' });
        template.push({ label: tr(lang, 'Seleccionar todo', 'Select all'), role: 'selectAll' });
      }

      if (template.length > 0 && template[template.length - 1].type !== 'separator') {
        template.push({ type: 'separator' });
      }

      template.push(
        { label: tr(lang, 'Nueva pestaña aquí (Ctrl+T)', 'New tab here (Ctrl+T)'), click: () => this.openSubTab(parentWebId) },
        { type: 'separator' },
        { label: tr(lang, 'Atrás', 'Back'), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
        { label: tr(lang, 'Adelante', 'Forward'), enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
        { label: tr(lang, 'Recargar', 'Reload'), click: () => wc.reload() },
        { type: 'separator' },
        ...(this.onOpenGoogleWorkspace
          ? [
              {
                label: tr(
                  lang,
                  'Abrir esta página en Google Workspace (navegador integrado)',
                  'Open this page in Google Workspace (embedded browser)',
                ),
                click: () => this.onOpenGoogleWorkspace?.(wc.getURL() || web.url, web.name),
              },
            ]
          : []),
        {
          label: tr(lang, 'Abrir en navegador externo', 'Open in external browser'),
          click: () => shell.openExternal(wc.getURL() || web.url).catch(() => {}),
        },
        {
          label: tr(lang, 'Inspeccionar elemento', 'Inspect element'),
          click: () => wc.inspectElement(params.x, params.y),
        },
      );

      Menu.buildFromTemplate(template).popup({
        window: !entry.hostWindow.isDestroyed() ? entry.hostWindow : this.mainWindow,
      });
    });

    wc.loadURL(web.url).catch(() => {});
    this.emitState(entry);
    return entry;
  }

  private cycleSubTab(parentWebId: string, delta: number): void {
    const subs = this.subTabsByParent.get(parentWebId) ?? [];
    if (subs.length === 0) return;
    const ordered = [parentWebId, ...subs.map((s) => s.id)];
    const current = this.activeSubTabByParent.get(parentWebId) || parentWebId;
    const idx = Math.max(0, ordered.indexOf(current));
    const next = ordered[(idx + delta + ordered.length) % ordered.length];
    this.selectSubTab(parentWebId, next);
  }

  public async autofillCredentials(
    webId: string,
    username: string,
    password: string,
  ): Promise<VaultAutofillResult> {
    const lang = this.getConfig().language;
    const effectiveId = this.resolveEffectiveWebId(webId) || webId;
    const entry = this.views.get(effectiveId);
    if (!entry || entry.view.webContents.isDestroyed()) {
      return {
        ok: false,
        mode: 'none',
        error: tr(lang, 'La página web no está cargada.', 'The web page is not loaded.'),
      };
    }

    const script = `
      ((u, p) => {
        const hasU = Boolean(u);
        const hasP = Boolean(p);
        if (!hasU && !hasP) return { filledUser: false, filledPass: false, score: 0 };

        const isVis = (el) => {
          if (!el || el.disabled || el.readOnly) return false;
          const r = el.getBoundingClientRect();
          if (r.width < 12 || r.height < 10) return false;
          const st = getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
        };

        const collectInputs = (root, acc) => {
          if (!root || !root.querySelectorAll) return;
          const nodes = root.querySelectorAll('*');
          for (const el of nodes) {
            if (el.tagName === 'INPUT') {
              const t = (el.getAttribute('type') || el.type || 'text').toLowerCase();
              if (!['hidden','checkbox','radio','submit','button','image','reset','file','range','color','date','time','month','week'].includes(t)) {
                if (isVis(el)) acc.push(el);
              }
            }
            if (el.shadowRoot) collectInputs(el.shadowRoot, acc);
          }
        };

        const getLabelText = (el) => {
          const parts = [];
          if (el.id) {
            try {
              const lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
              if (lbl && lbl.textContent) parts.push(lbl.textContent);
            } catch {}
          }
          const wrapLbl = el.closest && el.closest('label');
          if (wrapLbl && wrapLbl.textContent) parts.push(wrapLbl.textContent);
          const ariaLb = el.getAttribute('aria-labelledby');
          if (ariaLb) {
            for (const id of ariaLb.split(/\\s+/)) {
              const node = document.getElementById(id);
              if (node && node.textContent) parts.push(node.textContent);
            }
          }
          // Table cell label (common in MikroTik WebFig, routers, OLTs, Ubiquiti, Hikvision)
          const td = el.closest && el.closest('td');
          if (td && td.previousElementSibling && td.previousElementSibling.textContent) {
            parts.push(td.previousElementSibling.textContent);
          }
          // Previous sibling text / label
          let prev = el.previousElementSibling;
          if (prev && prev.textContent && prev.textContent.trim().length < 60) {
            parts.push(prev.textContent);
          } else if (el.parentElement && el.parentElement.previousElementSibling) {
            const pText = (el.parentElement.previousElementSibling.textContent || '').trim();
            if (pText && pText.length < 60) parts.push(pText);
          }
          return parts.join(' ').replace(/\\s+/g, ' ').trim();
        };

        const getHint = (el) => {
          const attrs = [
            el.name || '',
            el.id || '',
            el.autocomplete || '',
            el.placeholder || '',
            el.getAttribute('aria-label') || '',
            el.title || '',
            el.getAttribute('data-testid') || '',
            el.getAttribute('data-name') || '',
            getLabelText(el),
          ];
          return attrs.join(' ').toLowerCase();
        };

        const rxPass = /(pass|pwd|clave|contrase|secret|pin\\b|token|codigo|código)/i;
        const rxUser = /(user|usr|uname|login|logon|email|e-mail|mail|correo|usuario|account|cuenta|ident|dni|cuit|admin|operador|nick|handle)/i;
        const rxAvoid = /(search|buscar|filter|filtrar|captch|otp|2fa|promo|coupon|cupon|phone|telefono|teléfono|chat|mensaje|message|comment|comentario|url\\b|host\\b|ssid|essid|bssid|wifi|wi-?fi|wlan|wireless|pppoe|snmp|vlan|channel|canal)/i;
        const rxAvoidPass = /(wifi|wi-?fi|wlan|wireless|ssid|essid|bssid|wpa2?|wpa3|wep|psk|pre-?shared|passphrase|network[_\\s-]?key|pppoe|snmp|community|tr-?069|api[_\\s-]?key|apikey|webhook|bot[_\\s-]?token|new[_\\s-]?pass|confirm[_\\s-]?pass|repeat[_\\s-]?pass|old[_\\s-]?pass|otp|2fa|totp|mfa|captcha)/i;

        const inputs = [];
        collectInputs(document, inputs);
        if (inputs.length === 0) return { filledUser: false, filledPass: false, score: 0 };

        const scored = inputs.map((el, idx) => {
          const t = (el.getAttribute('type') || el.type || 'text').toLowerCase();
          const ac = (el.autocomplete || '').toLowerCase();
          const hint = getHint(el);
          let passScore = 0;
          if (t === 'password') passScore += 140;
          if (ac.includes('password')) passScore += 100;
          if (rxPass.test(hint)) passScore += 75;
          if (ac.includes('new-password') || ac.includes('one-time-code')) passScore -= 180;
          if (rxAvoidPass.test(hint)) passScore -= 180;
          if (t === 'search' || t === 'email') passScore -= 100;

          let userScore = 0;
          if (t === 'email' || ac === 'email' || ac === 'username') userScore += 110;
          if (rxUser.test(hint)) userScore += 85;
          if (rxAvoid.test(hint) || t === 'search') userScore -= 120;
          if (t === 'password' || passScore >= 100) userScore -= 180;

          return { el, idx, t, hint, passScore, userScore };
        });

        let passCand = null;
        for (const item of scored) {
          if (item.passScore >= 75 && (!passCand || item.passScore > passCand.passScore)) {
            passCand = item;
          }
        }

        let userCand = null;
        for (const item of scored) {
          if (item === passCand) continue;
          if (item.userScore >= 40 && (!userCand || item.userScore > userCand.userScore)) {
            userCand = item;
          }
        }

        // If a password input exists, the visible text-like input immediately preceding it is almost always Username
        if (!userCand && passCand) {
          const sameForm = passCand.el.form;
          for (let i = passCand.idx - 1; i >= 0; i--) {
            const c = scored[i];
            if (c.t === 'password' || c.userScore < 0) continue;
            if (sameForm && c.el.form && c.el.form !== sameForm) continue;
            if (c.t === 'text' || c.t === 'email' || c.t === 'tel' || c.t === 'number') {
              userCand = c;
              break;
            }
          }
        }

        // Focused element support for single-field profiles (user-only or pass-only)
        let activeEl = document.activeElement;
        while (activeEl && activeEl.shadowRoot && activeEl.shadowRoot.activeElement) {
          activeEl = activeEl.shadowRoot.activeElement;
        }
        const activeMatch = scored.find((s) => s.el === activeEl) || null;

        if (hasU && !hasP) {
          if (activeMatch && activeMatch.t !== 'password' && activeMatch.userScore >= 0) {
            userCand = activeMatch;
          } else if (!userCand && activeMatch && activeMatch.t !== 'password') {
            userCand = activeMatch;
          } else if (!userCand) {
            const firstSafe = scored.find((s) => s.t !== 'password' && s.t !== 'search' && s.userScore >= 0);
            if (firstSafe) userCand = firstSafe;
          }
        } else if (!hasU && hasP) {
          if (!passCand && activeMatch) {
            passCand = activeMatch;
          }
        }

        const setNative = (el, val) => {
          try { el.focus(); } catch {}
          const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) setter.call(el, val);
          else el.value = val;
          try {
            el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: val }));
          } catch {
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
          el.dispatchEvent(new Event('change', { bubbles: true }));
          const prevShadow = el.style.boxShadow;
          const prevTransition = el.style.transition;
          el.style.transition = 'box-shadow 0.2s ease';
          el.style.boxShadow = '0 0 0 2px #10b981';
          setTimeout(() => {
            el.style.boxShadow = prevShadow;
            el.style.transition = prevTransition;
          }, 700);
        };

        let filledUser = false;
        let filledPass = false;
        if (hasU && userCand) {
          setNative(userCand.el, u);
          filledUser = true;
        }
        if (hasP && passCand) {
          setNative(passCand.el, p);
          filledPass = true;
        }
        const score = (filledUser ? 1 : 0) + (filledPass ? 1 : 0) + (passCand && passCand.t === 'password' ? 2 : 0);
        return { filledUser, filledPass, score };
      })(${JSON.stringify(username || '')}, ${JSON.stringify(password || '')});
    `;

    try {
      const frames = entry.view.webContents.mainFrame?.framesInSubtree ?? [];
      const targets = frames.length > 0 ? frames : [entry.view.webContents.mainFrame].filter(Boolean);

      let filledUser = false;
      let filledPass = false;

      for (const frame of targets) {
        try {
          const res = (await frame.executeJavaScript(script, true)) as {
            filledUser?: boolean;
            filledPass?: boolean;
          } | null;
          if (res?.filledUser) filledUser = true;
          if (res?.filledPass) filledPass = true;
          if ((username ? filledUser : true) && (password ? filledPass : true)) {
            break;
          }
        } catch {
          // ignore sandboxed/detached frame execution error
        }
      }

      if (filledUser || filledPass) {
        return {
          ok: true,
          filledUser,
          filledPass,
          mode: 'web',
          targetLabel: entry.state.title || entry.state.url,
        };
      }
      return {
        ok: false,
        mode: 'none',
        error: tr(
          lang,
          'No se encontró un campo de usuario o contraseña visible en esta página.',
          'No visible username or password field was found on this page.',
        ),
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'none',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public updateLayout(layout: ViewportLayout): void {
    this.layout = layout;
    this.applyLayout();
  }

  public getLastLayout(): ViewportLayout {
    return this.layout;
  }

  public applyLayout(): void {
    if (this.mainWindow.isDestroyed()) return;

    const slots = this.resolveAllWindowSlots();
    for (const slot of slots) {
      if (slot.browserWindow.isDestroyed()) continue;
      const leftId = this.resolveEffectiveWebId(slot.leftItemId);
      const rightParentId =
        slot.rightItemId && slot.rightItemId !== slot.leftItemId ? slot.rightItemId : null;
      const rightId = this.resolveEffectiveWebId(rightParentId);
      if (leftId) this.ensureView(leftId);
      if (rightId && rightId !== leftId) this.ensureView(rightId);
    }

    const toShow: Array<{ entry: ManagedView; browserWindow: BrowserWindow; targetRect: LayoutRect }> = [];

    // Pass 1: Hide all inactive views FIRST so no hidden view overlaps a newly visible one
    for (const [id, entry] of this.views.entries()) {
      const placement = this.getTargetPlacementForView(id);
      if (placement) {
        toShow.push({ entry, browserWindow: placement.browserWindow, targetRect: placement.rect });
        continue;
      }

      this.clearRepaintTimer(entry);
      const parentWeb = this.getWebConfig(entry.parentWebId);
      if (parentWeb && shouldPreloadInBackground(parentWeb) && !entry.view.webContents.isDestroyed()) {
        const curBounds = entry.view.getBounds();
        if (curBounds.width < 400 || curBounds.height < 300) {
          const refRect = this.getDefaultInitialRect();
          entry.view.setBounds(refRect);
          entry.lastBounds = refRect;
        }
      }

      if (entry.isVisible) {
        entry.view.setVisible(false);
        entry.isVisible = false;
        entry.needsSurfaceSync = true;
      }
    }

    // Pass 2: Reveal active views on their assigned hostWindow and guarantee a fresh compositor frame
    for (const { entry, browserWindow, targetRect } of toShow) {
      const reparented = this.ensureViewHostWindow(entry, browserWindow);
      const becomingVisible = !entry.isVisible || reparented;
      const sameBounds = this.rectsEqual(entry.lastBounds, targetRect);

      if (becomingVisible) {
        try {
          browserWindow.contentView.addChildView(entry.view);
        } catch {
          // ignore if already attached
        }
        entry.view.setVisible(true);
        entry.isVisible = true;

        const shouldNudge = sameBounds || entry.needsSurfaceSync || reparented;
        entry.needsSurfaceSync = false;

        if (shouldNudge) {
          this.scheduleSurfaceSync(entry, targetRect, true);
        } else {
          this.clearRepaintTimer(entry);
          entry.view.setBounds(targetRect);
          entry.lastBounds = targetRect;
          this.scheduleSurfaceSync(entry, targetRect, false);
        }
      } else if (entry.repaintTimer && this.rectsEqual(entry.pendingRestoreRect, targetRect)) {
        // Keep the active 1-frame surface sync timer running until it restores targetRect
        continue;
      } else if (!sameBounds) {
        this.clearRepaintTimer(entry);
        entry.view.setBounds(targetRect);
        entry.lastBounds = targetRect;
      } else if (entry.needsSurfaceSync) {
        entry.needsSurfaceSync = false;
        this.scheduleSurfaceSync(entry, targetRect, true);
      }
    }
  }

  public syncWithConfig(cfg: AppConfig): void {
    const validParents = new Set([...cfg.webs.map((w) => w.id), ...this.quickWebs.map((w) => w.id)]);
    for (const [id, entry] of Array.from(this.views.entries())) {
      if (!validParents.has(entry.parentWebId)) {
        this.destroyView(id);
        continue;
      }
      const parentWeb = this.getWebConfig(entry.parentWebId);
      if (parentWeb) {
        if (parentWeb.useNativeBrowser) {
          this.destroyView(id);
          continue;
        }
        const expectedPartition = parentWeb.isolatedSession
          ? `persist:advantun-web-${parentWeb.id}`
          : 'persist:advantun-default';
        if (entry.partition !== expectedPartition) {
          this.destroyView(id);
        } else {
          entry.view.setBackgroundColor(getThemeBgHex(cfg.theme));
          const shouldMute = Boolean(parentWeb.muted);
          if (!entry.view.webContents.isDestroyed()) {
            try {
              entry.view.webContents.setAudioMuted(shouldMute);
            } catch {}
          }
          const nextAutoReload = entry.isSubTab ? 0 : (parentWeb.autoReloadSeconds || 0);
          if (entry.state.isMuted !== shouldMute || entry.state.autoReloadSeconds !== nextAutoReload) {
            entry.state.isMuted = shouldMute;
            entry.state.autoReloadSeconds = nextAutoReload;
            this.emitState(entry);
          }
          this.syncAutoReload(entry, nextAutoReload);
        }
      }
    }
    this.preloadBackgroundWebs();
    this.applyLayout();
  }

  public destroyView(webId: string): void {
    const entry = this.views.get(webId);
    if (!entry) return;

    this.clearRepaintTimer(entry);
    if (entry.autoReloadTimer) {
      clearInterval(entry.autoReloadTimer);
      entry.autoReloadTimer = undefined;
    }
    this.views.delete(webId);
    try {
      if (!entry.hostWindow.isDestroyed()) {
        entry.hostWindow.contentView.removeChildView(entry.view);
      }
    } catch {}
    try {
      if (!entry.view.webContents.isDestroyed()) {
        entry.view.webContents.close();
      }
    } catch {}

    const web = this.getWebConfig(webId);
    if (web && !web.isTemporary && !entry.isSubTab) {
      this.sendToRenderer('web:state-updated', {
        id: web.id,
        loaded: false,
        loading: false,
        url: web.url,
        title: web.name,
        canGoBack: false,
        canGoForward: false,
        zoomFactor: 1,
        unreadCount: 0,
        error: null,
      } satisfies WebRuntimeState);
    } else {
      this.sendToRenderer('web:state-removed', webId);
    }
  }

  private syncAutoReload(entry: ManagedView, seconds: number): void {
    const clean = seconds && seconds >= 15 ? Math.round(seconds) : 0;
    if (entry.autoReloadSec === clean && (clean === 0 ? !entry.autoReloadTimer : Boolean(entry.autoReloadTimer))) {
      return;
    }
    if (entry.autoReloadTimer) {
      clearInterval(entry.autoReloadTimer);
      entry.autoReloadTimer = undefined;
    }
    entry.autoReloadSec = clean;
    entry.state.autoReloadSeconds = clean;
    if (clean > 0 && !entry.isSubTab) {
      entry.autoReloadTimer = setInterval(() => {
        if (entry.view.webContents.isDestroyed()) return;
        if (entry.state.loading) return;
        try {
          entry.view.webContents.reload();
        } catch {}
      }, clean * 1000);
    }
  }

  public getActiveViewCount(): number {
    return this.views.size;
  }

  public hibernateInactiveWebs(): number {
    const cfg = this.getConfig();
    const activeIds = new Set<string>();
    if (cfg.activeWebId) activeIds.add(cfg.activeWebId);
    if (cfg.splitEnabled && cfg.splitRightWebId) activeIds.add(cfg.splitRightWebId);
    for (const slot of this.getWindowSlots?.() ?? []) {
      if (slot.leftItemId) activeIds.add(slot.leftItemId);
      if (slot.rightItemId) activeIds.add(slot.rightItemId);
    }
    let count = 0;
    for (const web of cfg.webs) {
      if (activeIds.has(web.id)) continue;
      if (isNetmonWeb(web) || web.keepAliveInBackground) continue;
      if (!this.views.has(web.id)) continue;
      for (const st of this.subTabsByParent.get(web.id) ?? []) {
        this.destroyView(st.id);
      }
      this.subTabsByParent.delete(web.id);
      this.activeSubTabByParent.delete(web.id);
      this.destroyView(web.id);
      count++;
    }
    if (count > 0) this.emitSubTabs();
    return count;
  }

  public reloadAllWebs(): number {
    let count = 0;
    for (const entry of this.views.values()) {
      if (entry.isSubTab) continue;
      if (entry.view.webContents.isDestroyed()) continue;
      try {
        entry.view.webContents.reload();
        count++;
      } catch {}
    }
    return count;
  }

  public navigateTo(webId: string, rawInput: string): void {
    const trimmed = (rawInput || '').trim();
    if (!trimmed) return;
    const effectiveId = this.resolveEffectiveWebId(webId) || webId;
    const entry = this.ensureView(effectiveId);
    if (!entry || entry.view.webContents.isDestroyed()) return;

    let targetUrl = trimmed;
    if (/^https?:\/\//i.test(trimmed)) {
      targetUrl = trimmed;
    } else if (
      !/\s/.test(trimmed) &&
      (/^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?(\/.*)?$/.test(trimmed) ||
        /^localhost(:\d{1,5})?(\/.*)?$/i.test(trimmed) ||
        /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d{1,5})?(\/.*)?$/.test(trimmed))
    ) {
      targetUrl = /^(\d{1,3}\.){3}\d{1,3}|^localhost/i.test(trimmed) ? `http://${trimmed}` : `https://${trimmed}`;
    } else {
      targetUrl = `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    }

    entry.state.error = null;
    entry.needsSurfaceSync = true;
    this.emitState(entry);
    this.applyLayout();
    entry.view.webContents.loadURL(targetUrl).catch(() => {});
  }

  public async clearAllCache(): Promise<number> {
    const partitions = new Set<string>(['persist:advantun-default']);
    for (const w of this.getConfig().webs) {
      if (w.isolatedSession) partitions.add(`persist:advantun-web-${w.id}`);
    }
    for (const entry of this.views.values()) {
      if (entry.partition) partitions.add(entry.partition);
    }
    let cleared = 0;
    for (const part of partitions) {
      try {
        const ses = session.fromPartition(part);
        await ses.clearCache();
        try {
          await ses.clearCodeCaches({});
        } catch {}
        cleared++;
      } catch {}
    }
    try {
      await session.defaultSession.clearCache();
    } catch {}
    return cleared;
  }

  public performAction(
    webId: string,
    action: 'back' | 'forward' | 'reload' | 'hard-reload' | 'stop' | 'home' | 'hibernate' | 'open-external' | 'devtools' | 'trust-cert' | 'toggle-mute' | 'copy-url',
  ): void {
    const effectiveId = action === 'hibernate' ? webId : this.resolveEffectiveWebId(webId) || webId;
    const web = this.getWebConfig(effectiveId);
    if (!web) return;

    if (action === 'hibernate') {
      if (isNetmonWeb(web)) {
        const lang = this.getConfig().language;
        this.onToast({
          id: `netmon-keepalive-${Date.now()}`,
          type: 'info',
          title: tr(lang, 'NetMon activo en segundo plano', 'NetMon active in background'),
          message: tr(
            lang,
            'NetMon se mantiene corriendo continuamente para no perder monitoreo ni alertas.',
            'NetMon stays running continuously so monitoring and alerts are never missed.',
          ),
        });
        return;
      }
      // Hibernate parent + any subtabs
      for (const st of this.subTabsByParent.get(webId) ?? []) {
        this.destroyView(st.id);
      }
      this.subTabsByParent.delete(webId);
      this.activeSubTabByParent.delete(webId);
      this.destroyView(webId);
      this.emitSubTabs();
      return;
    }

    if (action === 'trust-cert') {
      const parentId = this.views.get(effectiveId)?.parentWebId || effectiveId;
      this.onTrustCert(parentId);
      const existing = this.views.get(effectiveId);
      if (existing) {
        existing.state.error = null;
        existing.lastCertErrorUrl = undefined;
        existing.view.webContents.loadURL(existing.state.url || web.url).catch(() => {});
        this.emitState(existing);
        this.applyLayout();
      }
      return;
    }

    if (action === 'open-external') {
      const existing = this.views.get(effectiveId);
      shell.openExternal(existing?.state.url || web.url).catch(() => {});
      return;
    }

    if (action === 'copy-url') {
      const existing = this.views.get(effectiveId);
      const urlToCopy = existing?.state.url || web.url;
      if (urlToCopy) {
        clipboard.writeText(urlToCopy);
        const lang = this.getConfig().language;
        this.onToast({
          id: `copy-url-${Date.now()}`,
          type: 'success',
          title: tr(lang, 'URL copiada', 'URL copied'),
          message: urlToCopy,
        });
      }
      return;
    }

    if (action === 'toggle-mute') {
      const existing = this.views.get(effectiveId);
      if (existing && !existing.view.webContents.isDestroyed()) {
        const nextMuted = !existing.view.webContents.isAudioMuted();
        existing.view.webContents.setAudioMuted(nextMuted);
        existing.state.isMuted = nextMuted;
        this.emitState(existing);
      }
      return;
    }

    const entry = this.ensureView(effectiveId);
    if (!entry) return;
    const wc = entry.view.webContents;
    if (wc.isDestroyed()) return;

    switch (action) {
      case 'back':
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        break;
      case 'forward':
        if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
        break;
      case 'reload':
        entry.state.error = null;
        entry.needsSurfaceSync = true;
        this.emitState(entry);
        this.applyLayout();
        if (!wc.getURL() || wc.getURL() === 'about:blank') wc.loadURL(web.url).catch(() => {});
        else wc.reload();
        break;
      case 'hard-reload':
        entry.state.error = null;
        entry.needsSurfaceSync = true;
        this.emitState(entry);
        this.applyLayout();
        wc.reloadIgnoringCache();
        break;
      case 'stop':
        wc.stop();
        break;
      case 'home':
        entry.state.error = null;
        entry.needsSurfaceSync = true;
        this.emitState(entry);
        this.applyLayout();
        wc.loadURL(web.url).catch(() => {});
        break;
      case 'devtools':
        if (wc.isDevToolsOpened()) wc.closeDevTools();
        else wc.openDevTools({ mode: 'detach' });
        break;
    }
  }

  public setZoom(webId: string, action: 'in' | 'out' | 'reset'): number {
    const effectiveId = this.resolveEffectiveWebId(webId) || webId;
    const entry = this.views.get(effectiveId);
    if (!entry || entry.view.webContents.isDestroyed()) return 1;
    const wc = entry.view.webContents;
    let next = wc.getZoomFactor();
    if (action === 'in') next = Math.min(2.0, Math.round((next + 0.1) * 10) / 10);
    else if (action === 'out') next = Math.max(0.5, Math.round((next - 0.1) * 10) / 10);
    else next = 1;

    wc.setZoomFactor(next);
    entry.state.zoomFactor = next;
    this.emitState(entry);
    return next;
  }

  public findInWeb(webId: string, text: string, options?: { forward?: boolean; findNext?: boolean }): void {
    const effectiveId = this.resolveEffectiveWebId(webId) || webId;
    const entry = this.views.get(effectiveId);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    if (!text) {
      entry.view.webContents.stopFindInPage('clearSelection');
      return;
    }
    entry.view.webContents.findInPage(text, {
      forward: options?.forward ?? true,
      findNext: options?.findNext ?? false,
    });
  }

  public stopFindInWeb(webId: string): void {
    const effectiveId = this.resolveEffectiveWebId(webId) || webId;
    const entry = this.views.get(effectiveId);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    entry.view.webContents.stopFindInPage('clearSelection');
  }

  public async captureActiveViewJpeg(): Promise<string | null> {
    const cfg = this.getConfig();
    const targetParent =
      cfg.splitEnabled && cfg.focusedPane === 'right' && cfg.splitRightWebId
        ? cfg.splitRightWebId
        : cfg.activeWebId;
    const effectiveId = this.resolveEffectiveWebId(targetParent);
    if (!effectiveId) return null;
    const entry = this.views.get(effectiveId);
    if (!entry || entry.view.webContents.isDestroyed()) return null;
    try {
      let img = await entry.view.webContents.capturePage();
      if (img.isEmpty()) return null;
      const sz = img.getSize();
      if (sz.width > 1440) {
        img = img.resize({ width: 1440, quality: 'better' });
      }
      return img.toJPEG(82).toString('base64');
    } catch {
      return null;
    }
  }

  public destroyAll(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const id of Array.from(this.views.keys())) {
      this.destroyView(id);
    }
  }
}
