import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Columns2,
  Copy,
  ExternalLink,
  FolderTree,
  Globe,
  KeyRound,
  LayoutGrid,
  LayoutList,
  MonitorDown,
  MonitorUp,
  Moon,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCw,
  Rows3,
  Search,
  Settings,
  Star,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { getGoogleAppLabel } from '../../shared/i18n';
import {
  PLATFORM_CATEGORIES,
  getPlatformCategoryLabel,
  inferPlatformCategory,
} from '../../shared/platforms';
import {
  GOOGLE_HUB_ITEM_ID,
  GOOGLE_WORKSPACE_APPS,
  GOOGLE_WORKSPACE_TOOL_ID,
  LOCAL_DRIVE_ITEM_ID,
  OUTLOOK_TOOL_ID,
  TOOLS_ITEM_ID,
  type EmbeddedSession,
  type GoogleHubTab,
  type GoogleOAuthStatus,
  type LocalToolItem,
  type PlatformCategory,
  type PlatformViewMode,
  type SidebarPosition,
  type SubTabItem,
  type WebAppItem,
  type WebRuntimeState,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { IconGlyph } from './IconGlyph';

interface SidebarProps {
  collapsed: boolean;
  position?: SidebarPosition;
  onChangePosition?: (pos: SidebarPosition) => void;
  experimentalLayout?: boolean;
  webs: WebAppItem[];
  quickWebs: WebAppItem[];
  subTabsByParent: Record<string, SubTabItem[]>;
  embeddedSessions: EmbeddedSession[];
  tools: LocalToolItem[];
  webStates: Record<string, WebRuntimeState>;
  googleBrowserLabel: string;
  googleApiStatus?: GoogleOAuthStatus | null;
  activeItemId: string | null;
  splitEnabled: boolean;
  splitRightItemId: string | null;
  windowBadgeByItem: Record<string, string>;
  showingSettings: boolean;
  toolsRunningCount: number;
  platformViewMode?: PlatformViewMode;
  platformGroupByCategory?: boolean;
  onChangePlatformViewMode?: (mode: PlatformViewMode) => void;
  onTogglePlatformGroupByCategory?: () => void;
  onUpdateWebItem?: (webId: string, patch: Partial<WebAppItem>) => void;
  onOpenWebSubTab?: (webId: string) => void;
  onCopyWebUrl?: (webId: string) => void;
  onOpenWebExternal?: (webId: string) => void;
  onToggleToolInPlatforms?: (toolId: string) => void;
  onSelectItem: (itemId: string) => void;
  onOpenTools: (prefillTarget?: string) => void;
  onOpenInSplit: (itemId: string) => void;
  onSendToScreen: (itemId: string) => void;
  onDockFromScreen: (itemId: string) => void;
  onReloadWeb: (webId: string) => void;
  onHibernateWeb: (webId: string) => void;
  onCloseQuickWeb: (webId: string) => void;
  onLaunchTool: (toolId: string, target?: string, protocol?: 'ssh' | 'telnet', external?: boolean) => void;
  onConfigureToolDir?: (tool: LocalToolItem) => void;
  onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
  onOpenGoogleWorkspace: (url?: string, label?: string, pane?: 'left' | 'right', external?: boolean, newTab?: boolean) => void;
  onOpenNativeOutlook?: (pane?: 'left' | 'right', external?: boolean) => void;
  onOpenLocalDrive?: (pane?: 'left' | 'right') => void;
  onOpenGoogleHub?: (tab?: GoogleHubTab, pane?: 'left' | 'right') => void;
  onCloseAllGoogle: () => void;
  onDetachEmbedded: (sessionId: string) => void;
  onCloseEmbedded: (sessionId: string) => void;
  onOpenSettings: (tab?: 'webs' | 'tools' | 'hosts' | 'vault' | 'companion' | 'general') => void;
  onOpenPalette: () => void;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  collapsed,
  position = 'left',
  onChangePosition,
  experimentalLayout = false,
  webs,
  quickWebs,
  subTabsByParent,
  embeddedSessions,
  tools,
  webStates,
  googleBrowserLabel,
  googleApiStatus,
  activeItemId,
  splitEnabled,
  splitRightItemId,
  windowBadgeByItem,
  showingSettings,
  toolsRunningCount,
  platformViewMode = 'cards',
  platformGroupByCategory = false,
  onChangePlatformViewMode,
  onTogglePlatformGroupByCategory,
  onUpdateWebItem,
  onOpenWebSubTab,
  onCopyWebUrl,
  onOpenWebExternal,
  onToggleToolInPlatforms,
  onSelectItem,
  onOpenTools,
  onOpenInSplit,
  onSendToScreen,
  onDockFromScreen,
  onReloadWeb,
  onHibernateWeb,
  onCloseQuickWeb,
  onLaunchTool,
  onConfigureToolDir,
  onOpenQuickWeb,
  onOpenGoogleWorkspace,
  onOpenNativeOutlook,
  onOpenLocalDrive,
  onOpenGoogleHub,
  onCloseAllGoogle,
  onDetachEmbedded,
  onCloseEmbedded,
  onOpenSettings,
  onOpenPalette,
}) => {
  const { lang, L } = useI18n();
  const [quickIp, setQuickIp] = useState('');
  const [brokenFavicons, setBrokenFavicons] = useState<Record<string, boolean>>({});
  const [showPlatformSearch, setShowPlatformSearch] = useState(false);
  const [platformQuery, setPlatformQuery] = useState('');
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [collapsedToolGroups, setCollapsedToolGroups] = useState<Record<string, boolean>>({});
  const [contextMenu, setContextMenu] = useState<{ webId: string; x: number; y: number } | null>(null);
  const [toolContextMenu, setToolContextMenu] = useState<{ toolId: string; x: number; y: number } | null>(null);
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!contextMenu && !toolContextMenu) return;
    const close = () => {
      setContextMenu(null);
      setToolContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu, toolContextMenu]);

  const handleSpotlightMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
    e.currentTarget.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = (await window.hubAPI.readClipboardText()).trim();
      if (!text) return;
      const ipMatch = text.match(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/);
      const urlMatch = text.match(/https?:\/\/[^\s]+/i);
      const macMatch = text.match(/\b(?:[0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}\b/);
      const picked = urlMatch?.[0] || ipMatch?.[0] || macMatch?.[0] || text.split(/\s+/)[0].slice(0, 120);
      if (picked) setQuickIp(picked);
    } catch {}
  };

  const cyclePlatformViewMode = () => {
    if (!onChangePlatformViewMode) return;
    const order: PlatformViewMode[] = ['cards', 'compact', 'grid'];
    const next = order[(order.indexOf(platformViewMode) + 1) % order.length];
    onChangePlatformViewMode(next);
  };

  const openWebContextMenu = (e: React.MouseEvent, webId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setToolContextMenu(null);
    const menuH = 350;
    const x = collapsed ? 4 : 8;
    const y = Math.min(e.clientY, Math.max(44, window.innerHeight - menuH - 34));
    setContextMenu({ webId, x, y });
  };

  const openToolContextMenu = (e: React.MouseEvent, toolId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    const menuH = 290;
    const x = collapsed ? 4 : 8;
    const y = Math.min(e.clientY, Math.max(44, window.innerHeight - menuH - 34));
    setToolContextMenu({ toolId, x, y });
  };

  const sortedFilteredWebs = useMemo(() => {
    const q = platformQuery.trim().toLowerCase();
    const indexed = webs.map((w, originalIdx) => ({ web: w, originalIdx }));
    const filtered = q
      ? indexed.filter(({ web }) => {
          const catLabel = getPlatformCategoryLabel(inferPlatformCategory(web), lang).toLowerCase();
          return (
            web.name.toLowerCase().includes(q) ||
            (web.subtitle || '').toLowerCase().includes(q) ||
            web.url.toLowerCase().includes(q) ||
            catLabel.includes(q)
          );
        })
      : indexed;
    return [...filtered].sort((a, b) => {
      const pinDiff = (b.web.pinned ? 1 : 0) - (a.web.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return a.originalIdx - b.originalIdx;
    });
  }, [webs, platformQuery, lang]);

  const groupedWebs = useMemo(() => {
    if (!platformGroupByCategory) return null;
    const map = new Map<PlatformCategory, Array<{ web: WebAppItem; originalIdx: number }>>();
    for (const item of sortedFilteredWebs) {
      const cat = inferPlatformCategory(item.web);
      const bucket = map.get(cat) ?? [];
      bucket.push(item);
      map.set(cat, bucket);
    }
    return PLATFORM_CATEGORIES.filter((c) => (map.get(c.id)?.length || 0) > 0).map((c) => ({
      meta: c,
      items: map.get(c.id)!,
    }));
  }, [platformGroupByCategory, sortedFilteredWebs]);

  const contextWeb = contextMenu ? webs.find((w) => w.id === contextMenu.webId) ?? null : null;

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
    };
  }, []);

  const handleItemClick = (
    e: React.MouseEvent,
    itemId: string,
    onSingle: () => void,
  ) => {
    const isInOtherWindow = Boolean(windowBadgeByItem[itemId]);
    if (!isInOtherWindow) {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      onSingle();
      return;
    }
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    if (e.detail >= 2) return;
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onSingle();
    }, 240);
  };

  const handleItemDoubleClick = (itemId: string) => {
    if (!windowBadgeByItem[itemId]) return;
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onDockFromScreen(itemId);
  };

  const winbox4 = tools.find((t) => t.kind === 'winbox4');
  const winbox3 = tools.find((t) => t.kind === 'winbox3');
  const putty = tools.find((t) => t.kind === 'putty');
  const anydesk = tools.find((t) => t.kind === 'anydesk');
  const platformTools = useMemo(() => tools.filter((t) => Boolean(t.showInPlatforms)), [tools]);
  const launchpadTools = useMemo(() => tools.filter((t) => !t.showInPlatforms), [tools]);
  const googleSessions = embeddedSessions.filter((s) => s.toolId === GOOGLE_WORKSPACE_TOOL_ID);
  const googleSession = googleSessions.find((s) => s.id === activeItemId || s.id === splitRightItemId) ?? googleSessions[0] ?? null;
  const otherEmbeddedSessions = embeddedSessions.filter((s) => s.toolId !== GOOGLE_WORKSPACE_TOOL_ID);

  const mapGoogleAppToNativeTab = (appId: string): GoogleHubTab | null => {
    if (appId === 'gmail') return 'gmail';
    if (appId === 'drive') return 'drive';
    if (appId === 'calendar') return 'calendar';
    if (appId === 'sheets') return 'sheets';
    return null;
  };
  const gmailUnread = googleApiStatus?.unreadGmailCount || 0;
  const isGoogleHubConnected = Boolean(googleApiStatus?.connected);
  const isGoogleHubExpired = Boolean(googleApiStatus?.needsReconnect);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = quickIp.trim();
    if (!target) return;
    if (/^https?:\/\//i.test(target)) {
      onOpenQuickWeb(target);
      return;
    }
    // IPv4 / localhost (optional port/path) -> open directly via HTTP
    if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/.*)?$/i.test(target) || /^localhost(?::\d{1,5})?(?:\/.*)?$/i.test(target)) {
      onOpenQuickWeb(target, 'http');
      return;
    }
    // Domain / URL without spaces (e.g. mikrotik.com or docs.google.com/...)
    if (!/\s/.test(target) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:/?#].*)?$/i.test(target)) {
      onOpenQuickWeb(`https://${target}`, 'https');
      return;
    }
    // Default: web search on Google
    onOpenQuickWeb(`https://www.google.com/search?q=${encodeURIComponent(target)}`, 'https');
  };

  const hasOpenSessions = otherEmbeddedSessions.length > 0 || quickWebs.length > 0;
  const isHorizontal = position === 'top' || position === 'bottom';
  const nextPosition: SidebarPosition =
    position === 'left' ? 'right' : position === 'right' ? 'top' : position === 'top' ? 'bottom' : 'left';

  if (isHorizontal) {
    const borderClass = position === 'top' ? 'border-b' : 'border-t';
    return (
      <aside
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
        className={`shrink-0 w-full h-[46px] px-2.5 flex items-center gap-2 select-none overflow-x-auto ${borderClass}`}
      >
        {/* Quick Search / URL / IP */}
        <form onSubmit={handleQuickSubmit} className="flex items-center gap-1 shrink-0 w-[210px]">
          <div className="exp-omnibar flex-1 h-[28px] px-2 flex items-center gap-1">
            <input
              type="text"
              value={quickIp}
              onChange={(e) => setQuickIp(e.target.value)}
              placeholder={L('Buscar en web, URL o IP...', 'Web search, URL or IP...')}
              className="w-full bg-transparent text-[11px] font-mono outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {quickIp && (
              <button type="button" onClick={() => setQuickIp('')} className="opacity-60 hover:opacity-100">
                <X size={11} />
              </button>
            )}
          </div>
        </form>

        <div className="h-5 w-px bg-[var(--border-subtle)] shrink-0" />

        {/* Platforms strip */}
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto py-1">
          {webs.map((w) => {
            const active = !showingSettings && (activeItemId === w.id || (splitEnabled && splitRightItemId === w.id));
            const st = webStates[w.id];
            const unread = st?.unreadCount || 0;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => onSelectItem(w.id)}
                title={w.name}
                className={`h-[30px] px-2.5 rounded-md text-[11.5px] font-medium flex items-center gap-1.5 shrink-0 border transition-colors ${
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--text-on-active)] border-[var(--accent)]/40 font-semibold'
                    : 'border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                }`}
              >
                <IconGlyph icon={w.icon} favicon={w.favicon} color={w.color} size={13} />
                <span className="max-w-[115px] truncate">{w.name}</span>
                {unread > 0 && (
                  <span className="text-[9.5px] font-mono px-1 rounded-full bg-rose-500 text-white leading-tight">
                    {unread}
                  </span>
                )}
              </button>
            );
          })}
          {quickWebs.map((qw) => {
            const active = !showingSettings && (activeItemId === qw.id || (splitEnabled && splitRightItemId === qw.id));
            return (
              <div
                key={qw.id}
                className={`h-[30px] pl-2 pr-1 rounded-md text-[11px] flex items-center gap-1 shrink-0 border ${
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--text-on-active)] border-[var(--accent)]/40 font-semibold'
                    : 'border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectItem(qw.id)}
                  className="flex items-center gap-1 max-w-[110px] truncate"
                >
                  <Globe size={12} className="text-sky-400 shrink-0" />
                  <span className="truncate">{qw.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCloseQuickWeb(qw.id)}
                  className="opacity-60 hover:opacity-100 p-0.5"
                >
                  <X size={10} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="h-5 w-px bg-[var(--border-subtle)] shrink-0" />

        {/* Right actions: .exe Apps Popup (left of Tools), NetTools, Google Hub, Settings */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const menuY = position === 'top' ? Math.round(r.bottom + 2) : Math.round(r.top - 2);
              void window.hubAPI.toolsShowPopupMenu(Math.round(r.left), menuY);
            }}
            title={L('Herramientas locales (.exe) y sesiones abiertas', 'Local tools (.exe) and open sessions')}
            className={`exp-btn h-[28px] px-2 text-[11px] flex items-center gap-1 ${
              otherEmbeddedSessions.length > 0 ? 'exp-btn-active' : ''
            }`}
          >
            <ChevronDown size={11} className={position === 'bottom' ? 'rotate-180 opacity-80' : 'opacity-80'} />
            <span>{L('Apps .exe', '.exe Apps')}</span>
            {otherEmbeddedSessions.length > 0 && (
              <span className="text-[9.5px] font-mono px-1 rounded-full bg-emerald-500 text-white leading-tight">
                {otherEmbeddedSessions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenTools()}
            title={L('Herramientas de Red', 'Network Tools')}
            className={`exp-btn h-[28px] px-2 text-[11px] flex items-center gap-1 ${
              !showingSettings && activeItemId === TOOLS_ITEM_ID ? 'exp-btn-active' : ''
            }`}
          >
            <Wrench size={12} />
            <span className="hidden lg:inline">Tools</span>
          </button>
          {onOpenGoogleHub && (
            <button
              type="button"
              onClick={() => onOpenGoogleHub('gmail')}
              title="Google Hub"
              className={`exp-btn h-[28px] px-2 text-[11px] flex items-center gap-1 ${
                !showingSettings && activeItemId === GOOGLE_HUB_ITEM_ID ? 'exp-btn-active' : ''
              }`}
            >
              <Globe size={12} className="text-sky-400" />
              <span className="hidden lg:inline">Google</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenSettings('general')}
            title={L('Configuración', 'Settings')}
            className={`exp-btn h-[28px] w-[28px] flex items-center justify-center ${
              showingSettings ? 'exp-btn-active' : ''
            }`}
          >
            <Settings size={13} />
          </button>
        </div>
      </aside>
    );
  }

  if (experimentalLayout) {
    const isGoogleLeft =
      !showingSettings && (activeItemId === GOOGLE_HUB_ITEM_ID || Boolean(googleSession && activeItemId === googleSession.id));
    const isGoogleRight =
      !showingSettings &&
      splitEnabled &&
      (splitRightItemId === GOOGLE_HUB_ITEM_ID || Boolean(googleSession && splitRightItemId === googleSession.id));
    const isGoogleActive = isGoogleLeft || isGoogleRight;
    const googleOtherBadge = windowBadgeByItem[GOOGLE_HUB_ITEM_ID] || (googleSession ? windowBadgeByItem[googleSession.id] : undefined);

    const isToolsLeft = !showingSettings && activeItemId === TOOLS_ITEM_ID;
    const isToolsRight = !showingSettings && splitEnabled && splitRightItemId === TOOLS_ITEM_ID;
    const isToolsActive = isToolsLeft || isToolsRight;
    const toolsOtherBadge = windowBadgeByItem[TOOLS_ITEM_ID];

    return (
      <aside
        className={`exp-sidebar shrink-0 h-full flex flex-col select-none ${
          collapsed ? 'w-[56px]' : 'w-[236px]'
        } ${position === 'right' ? '!border-r-0 border-l border-[var(--border-subtle)]' : ''}`}
      >
        {/* TOP QUICK CONNECT IP (when expanded) */}
        {!collapsed && (
          <div className="shrink-0 p-2 pb-1.5 border-b border-[var(--border-subtle)] space-y-1.5">
            <form onSubmit={handleQuickSubmit} className="flex items-center gap-1">
              <div className="exp-omnibar flex-1 h-[27px] px-2 flex items-center gap-1.5">
                <input
                  type="text"
                  value={quickIp}
                  onChange={(e) => setQuickIp(e.target.value)}
                  placeholder={L('Buscar en web, URL o IP...', 'Web search, URL or IP...')}
                  className="w-full bg-transparent text-[11px] font-mono outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                {quickIp ? (
                  <button
                    type="button"
                    onClick={() => setQuickIp('')}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    title={L('Pegar IP o URL desde el portapapeles', 'Paste IP or URL from clipboard')}
                    className="opacity-55 hover:opacity-100 cursor-pointer transition-opacity"
                  >
                    <ClipboardPaste size={11} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenPalette}
                title={L('Equipos favoritos e historial (Ctrl+K)', 'Favorite hosts & history (Ctrl+K)')}
                className="exp-btn-surface h-[27px] w-[27px] flex items-center justify-center shrink-0"
              >
                <Star size={12} className="text-amber-500" />
              </button>
            </form>

            <div className="flex items-center gap-1">
              {winbox4 && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(winbox4.id, quickIp.trim())}
                  title={L(`Abrir en ${winbox4.name}`, `Open in ${winbox4.name}`)}
                  className="exp-btn-surface flex-1 h-[21px] text-[10px] font-semibold"
                >
                  WB4
                </button>
              )}
              {winbox3 && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(winbox3.id, quickIp.trim())}
                  title={L(`Abrir en ${winbox3.name}`, `Open in ${winbox3.name}`)}
                  className="exp-btn-surface flex-1 h-[21px] text-[10px] font-semibold"
                >
                  WB3
                </button>
              )}
              {putty && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(putty.id, quickIp.trim(), 'ssh')}
                  title={L(`Conectar SSH en ${putty.name}`, `Connect SSH in ${putty.name}`)}
                  className="exp-btn-surface flex-1 h-[21px] text-[10px] font-semibold"
                >
                  SSH
                </button>
              )}
              {anydesk && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(anydesk.id, quickIp.trim())}
                  title={L(`Conectar por ${anydesk.name} (ID/Alias)`, `Connect via ${anydesk.name} (ID/Alias)`)}
                  className="exp-btn-surface flex-1 h-[21px] text-[10px] font-semibold"
                >
                  AD
                </button>
              )}
              <button
                type="button"
                disabled={!quickIp.trim()}
                onClick={() => onOpenQuickWeb(quickIp.trim(), 'http')}
                title={L('Abrir dirección IP en pestaña Web', 'Open IP address in Web tab')}
                className="exp-btn-surface flex-1 h-[21px] text-[10px] font-semibold"
              >
                Web
              </button>
            </div>
          </div>
        )}

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-3">
          {/* 1. PLATAFORMAS WEB */}
          <div>
            {!collapsed && (
              <div className="px-1 mb-1.5 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {L('Plataformas', 'Platforms')}
                  </span>
                  <span className="text-[9px] font-semibold px-1.5 py-[0.5px] rounded-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                    {webs.length + platformTools.length}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {onChangePosition && (
                    <button
                      type="button"
                      onClick={() => onChangePosition(nextPosition)}
                      title={L(
                        'Mover ubicación de la barra (Izquierda / Derecha / Arriba / Abajo)',
                        'Move sidebar position (Left / Right / Top / Bottom)',
                      )}
                      className="exp-btn w-5 h-5 flex items-center justify-center"
                    >
                      <Rows3 size={10.5} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowPlatformSearch((v) => {
                        if (v) setPlatformQuery('');
                        return !v;
                      });
                    }}
                    title={L('Filtrar plataformas', 'Filter platforms')}
                    className={`exp-btn w-5 h-5 flex items-center justify-center ${
                      showPlatformSearch || platformQuery ? 'exp-btn-active' : ''
                    }`}
                  >
                    <Search size={10.5} />
                  </button>
                  {onTogglePlatformGroupByCategory && (
                    <button
                      type="button"
                      onClick={onTogglePlatformGroupByCategory}
                      title={
                        platformGroupByCategory
                          ? L('Vista plana (sin grupos)', 'Flat list (ungrouped)')
                          : L('Agrupar por categoría', 'Group by category')
                      }
                      className={`exp-btn w-5 h-5 flex items-center justify-center ${
                        platformGroupByCategory ? 'exp-btn-active' : ''
                      }`}
                    >
                      <FolderTree size={10.5} />
                    </button>
                  )}
                  {onChangePlatformViewMode && (
                    <button
                      type="button"
                      onClick={cyclePlatformViewMode}
                      title={
                        platformViewMode === 'cards'
                          ? L('Vista: Tarjetas (clic para Compacto)', 'View: Cards (click for Compact)')
                          : platformViewMode === 'compact'
                            ? L('Vista: Compacta (clic para Grilla)', 'View: Compact (click for Grid)')
                            : L('Vista: Grilla (clic para Tarjetas)', 'View: Grid (click for Cards)')
                      }
                      className="exp-btn w-5 h-5 flex items-center justify-center"
                    >
                      {platformViewMode === 'cards' ? (
                        <LayoutList size={10.5} />
                      ) : platformViewMode === 'compact' ? (
                        <Rows3 size={10.5} />
                      ) : (
                        <LayoutGrid size={10.5} />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenSettings('webs')}
                    title={L('Agregar o editar plataformas', 'Add or edit platforms')}
                    className="exp-btn w-5 h-5 flex items-center justify-center"
                  >
                    <Plus size={11} />
                  </button>
                </div>
              </div>
            )}

            {!collapsed && showPlatformSearch && (
              <div className="mb-1.5 px-0.5 fx-pop-in">
                <div className="exp-omnibar h-[24px] px-2 flex items-center gap-1.5">
                  <Search size={10.5} className="opacity-55 shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={platformQuery}
                    onChange={(e) => setPlatformQuery(e.target.value)}
                    placeholder={L('Buscar plataforma o categoría...', 'Filter platform or category...')}
                    className="w-full bg-transparent text-[10.5px] outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                  {platformQuery && (
                    <button
                      type="button"
                      onClick={() => setPlatformQuery('')}
                      className="opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {(() => {
              const renderPlatformItem = (web: WebAppItem, idx: number) => {
                const state = webStates[web.id];
                const isLeft = !showingSettings && activeItemId === web.id;
                const isRight = !showingSettings && splitEnabled && splitRightItemId === web.id;
                const isActive = isLeft || isRight;
                const isLoaded = Boolean(state?.loaded);
                const isLoading = Boolean(state?.loading);
                const isMuted = Boolean(state?.isMuted ?? web.muted);
                const isAudible = Boolean(state?.isAudible);
                const autoReloadSec = state?.autoReloadSeconds ?? web.autoReloadSeconds ?? 0;
                const isNetmon = web.id === 'netmon' || web.url.toLowerCase().includes('netmon.advantun.com');
                const unread = state?.unreadCount || 0;
                const extraTabs = subTabsByParent[web.id]?.length || 0;
                const faviconSrc = state?.favicon || web.faviconDataUrl;
                const showFavicon = Boolean(faviconSrc && !brokenFavicons[web.id]);
                const otherWindowBadge = windowBadgeByItem[web.id];
                const otherWindowHint = otherWindowBadge
                  ? `\n${L(
                      `Abierta en ${otherWindowBadge} · Doble clic para traer a esta ventana`,
                      `Open in ${otherWindowBadge} · Double-click to bring to this window`,
                    )}`
                  : '';
                const subtitleText =
                  unread > 0 && state?.lastNotificationText
                    ? state.lastNotificationText
                    : web.subtitle || web.url.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');

                const tooltipText = collapsed
                  ? `${web.name}${
                      unread > 0
                        ? L(
                            ` (${unread} novedad${unread > 1 ? 'es' : ''})`,
                            ` (${unread} update${unread > 1 ? 's' : ''})`,
                          )
                        : ''
                    } (Ctrl+${idx + 1})${otherWindowHint}`
                  : `${web.name} · ${web.url}${
                      state?.lastNotificationText
                        ? `\n${L('Última alerta', 'Last alert')}: ${state.lastNotificationText}`
                        : ''
                    }\n${L('Clic derecho para opciones', 'Right-click for options')} (Ctrl+${idx + 1})${otherWindowHint}`;

                const spotStyle = {
                  '--spot-color': `${web.color}2e`,
                  '--item-glow': `${web.color}44`,
                } as React.CSSProperties;

                // GRID MODE (when expanded & platformViewMode === 'grid')
                if (!collapsed && platformViewMode === 'grid') {
                  return (
                    <div
                      key={web.id}
                      className="group relative"
                      onContextMenu={(e) => openWebContextMenu(e, web.id)}
                    >
                      <button
                        type="button"
                        onMouseMove={handleSpotlightMove}
                        onClick={(e) => handleItemClick(e, web.id, () => onSelectItem(web.id))}
                        onDoubleClick={() => handleItemDoubleClick(web.id)}
                        title={tooltipText}
                        style={spotStyle}
                        className={`fx-spotlight exp-tool-tile w-full h-[64px] px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 relative text-center ${
                          isActive ? 'exp-card-active' : ''
                        }`}
                      >
                        {web.pinned && (
                          <Pin
                            size={8.5}
                            className="absolute top-1 left-1 text-amber-400 opacity-85"
                          />
                        )}
                        {autoReloadSec > 0 && (
                          <span
                            title={L(`Auto-recarga cada ${autoReloadSec}s`, `Auto-reload every ${autoReloadSec}s`)}
                            className="absolute top-1 right-1 text-[7.5px] font-bold px-1 rounded bg-sky-500/20 text-sky-400"
                          >
                            {autoReloadSec >= 60 ? `${Math.round(autoReloadSec / 60)}m` : `${autoReloadSec}s`}
                          </span>
                        )}
                        <div
                          className="platform-icon-badge w-7 h-7 flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: isActive ? 'rgba(255,255,255,0.18)' : `${web.color}1c`,
                            border: `1px solid ${isActive ? 'rgba(255,255,255,0.28)' : `${web.color}38`}`,
                          }}
                        >
                          {showFavicon ? (
                            <img
                              src={faviconSrc}
                              alt=""
                              onError={() => setBrokenFavicons((prev) => ({ ...prev, [web.id]: true }))}
                              className="w-4 h-4 object-contain rounded-sm"
                            />
                          ) : (
                            <IconGlyph
                              name={web.icon}
                              size={15}
                              style={{ color: isActive ? 'var(--text-on-active)' : web.color }}
                            />
                          )}
                          {unread > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center border border-white leading-none animate-pulse">
                              {unread > 9 ? '9+' : unread}
                            </span>
                          )}
                          {!unread && (isLoading || isLoaded) && (
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-[7px] h-[7px] rounded-full border border-black/30 ${
                                isLoading
                                  ? 'bg-amber-400 animate-pulse'
                                  : state?.error
                                    ? 'bg-red-500'
                                    : 'bg-emerald-500 fx-live-dot'
                              }`}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-center gap-1 w-full min-w-0 px-0.5">
                          <span className={`text-[10.5px] leading-tight truncate ${isActive || unread > 0 ? 'font-bold' : 'font-medium'}`}>
                            {web.name}
                          </span>
                          {isMuted && <VolumeX size={9} className="text-red-400 shrink-0" />}
                        </div>
                      </button>
                    </div>
                  );
                }

                // CARDS or COMPACT MODE
                const isCards = !collapsed && platformViewMode === 'cards';
                return (
                  <div
                    key={web.id}
                    className="group relative"
                    onContextMenu={(e) => openWebContextMenu(e, web.id)}
                  >
                    <button
                      type="button"
                      onMouseMove={handleSpotlightMove}
                      onClick={(e) => handleItemClick(e, web.id, () => onSelectItem(web.id))}
                      onDoubleClick={() => handleItemDoubleClick(web.id)}
                      title={tooltipText}
                      style={spotStyle}
                      className={`fx-spotlight exp-card w-full flex items-center text-left relative cursor-pointer ${
                        isActive ? 'exp-card-active' : ''
                      } ${
                        collapsed
                          ? 'justify-center h-[36px] px-0'
                          : isCards
                            ? 'gap-2.5 px-2 py-[7px]'
                            : 'gap-2 px-2 py-[5px]'
                      }`}
                    >
                      {isActive && !collapsed && (
                        <span
                          className="fx-active-pill absolute left-0.5 top-1.5 bottom-1.5 w-[3px] rounded-full"
                          style={{
                            backgroundColor: web.color,
                            boxShadow: `0 0 8px ${web.color}`,
                          }}
                        />
                      )}

                      <div
                        className={`platform-icon-badge flex items-center justify-center shrink-0 ${
                          isCards ? 'w-7 h-7' : 'w-5 h-5'
                        }`}
                        style={
                          isCards || collapsed
                            ? {
                                backgroundColor: isActive ? 'rgba(255,255,255,0.18)' : `${web.color}1a`,
                                border: `1px solid ${isActive ? 'rgba(255,255,255,0.28)' : `${web.color}36`}`,
                              }
                            : undefined
                        }
                      >
                        {showFavicon ? (
                          <img
                            src={faviconSrc}
                            alt=""
                            onError={() => setBrokenFavicons((prev) => ({ ...prev, [web.id]: true }))}
                            className={isCards ? 'w-4 h-4 object-contain rounded-sm' : 'w-3.5 h-3.5 object-contain rounded-sm'}
                          />
                        ) : (
                          <IconGlyph
                            name={web.icon}
                            size={isCards ? 15 : 14}
                            style={{ color: isActive ? 'var(--text-on-active)' : web.color }}
                          />
                        )}

                        {unread > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center border border-white leading-none animate-pulse">
                            {unread > 9 ? '9+' : unread}
                          </span>
                        )}

                        {!unread && (isLoading || isLoaded) && (
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-[7px] h-[7px] rounded-full border border-black/30 ${
                              isLoading
                                ? 'bg-amber-400 animate-pulse'
                                : state?.error
                                  ? 'bg-red-500'
                                  : 'bg-emerald-500 fx-live-dot'
                            }`}
                          />
                        )}
                      </div>

                      {!collapsed && (
                        <>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              {web.pinned && (
                                <Pin size={9.5} className="text-amber-400 shrink-0" />
                              )}
                              <span className={`text-[12px] leading-tight truncate ${isActive || unread > 0 ? 'font-semibold' : 'font-medium'}`}>
                                {web.name}
                              </span>
                              {web.useNativeBrowser && (
                                <span className="text-[8px] px-1 rounded font-bold shrink-0 bg-blue-600/90 text-white">
                                  {googleBrowserLabel.toUpperCase()}
                                </span>
                              )}
                              {isNetmon && isLoaded && !isActive && (
                                <span className="text-[8px] px-1 rounded font-bold shrink-0 bg-emerald-600/90 text-white">
                                  LIVE
                                </span>
                              )}
                              {isMuted && (
                                <VolumeX
                                  size={10}
                                  className="text-red-400 shrink-0"
                                  aria-label={L('Silenciada', 'Muted')}
                                />
                              )}
                              {!isMuted && isAudible && (
                                <Volume2 size={10} className="text-emerald-400 shrink-0 animate-pulse" />
                              )}
                              {autoReloadSec > 0 && (
                                <span
                                  title={L(`Auto-recarga cada ${autoReloadSec}s`, `Auto-reload every ${autoReloadSec}s`)}
                                  className="text-[8px] px-1 rounded font-bold shrink-0 bg-sky-500/20 text-sky-400"
                                >
                                  ↻{autoReloadSec >= 60 ? `${Math.round(autoReloadSec / 60)}m` : `${autoReloadSec}s`}
                                </span>
                              )}
                              {extraTabs > 0 && (
                                <span
                                  className="text-[9px] px-1 rounded font-bold shrink-0"
                                  style={{
                                    backgroundColor: isActive ? 'rgba(255,255,255,0.22)' : 'var(--bg-tab-inactive)',
                                    color: isActive ? '#ffffff' : 'var(--text-primary)',
                                  }}
                                >
                                  {extraTabs + 1}
                                </span>
                              )}
                              {splitEnabled && isLeft && (
                                <span className="text-[8.5px] font-bold px-1 rounded bg-yellow-300 text-black shrink-0">
                                  {L('IZQ', 'L')}
                                </span>
                              )}
                              {splitEnabled && isRight && (
                                <span className="text-[8.5px] font-bold px-1 rounded bg-emerald-300 text-black shrink-0">
                                  {L('DER', 'R')}
                                </span>
                              )}
                              {otherWindowBadge && (
                                <span className="text-[8.5px] font-bold px-1 rounded bg-emerald-600 text-white shrink-0">
                                  {otherWindowBadge}
                                </span>
                              )}
                            </div>
                            {(isCards || (unread > 0 && state?.lastNotificationText)) && (
                              <div
                                className="text-[10px] leading-tight truncate mt-[1px]"
                                style={{
                                  color:
                                    unread > 0 && state?.lastNotificationText
                                      ? isActive
                                        ? '#fde047'
                                        : '#dc2626'
                                      : isActive
                                        ? 'rgba(255,255,255,0.75)'
                                        : 'var(--text-muted)',
                                }}
                              >
                                {subtitleText}
                              </div>
                            )}
                          </div>

                          {idx < 9 && (
                            <span
                              className="text-[9.5px] font-mono transition-opacity duration-150 group-hover:opacity-0 shrink-0"
                              style={{ opacity: isActive ? 0.8 : 0.4 }}
                            >
                              ^{idx + 1}
                            </span>
                          )}
                        </>
                      )}
                    </button>

                    {!collapsed && (
                      <div
                        className="fx-hover-tray fx-glass-panel absolute right-1 top-1/2 flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--border-subtle)] z-10 shadow-md"
                        style={{ backgroundColor: 'var(--bg-surface)' }}
                      >
                        {otherWindowBadge ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDockFromScreen(web.id);
                            }}
                            title={L('Traer a esta ventana (o doble clic)', 'Bring to this window (or double-click)')}
                            className="exp-btn w-[19px] h-[19px] flex items-center justify-center text-emerald-500"
                          >
                            <MonitorDown size={10} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSendToScreen(web.id);
                            }}
                            title={L('Enviar a otra pantalla', 'Send to another monitor')}
                            className="exp-btn w-[19px] h-[19px] flex items-center justify-center"
                          >
                            <MonitorUp size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenInSplit(web.id);
                          }}
                          title={L('Abrir en panel derecho (Vista dividida)', 'Open in right pane (Split view)')}
                          className="exp-btn w-[19px] h-[19px] flex items-center justify-center"
                        >
                          <Columns2 size={10} />
                        </button>
                        {isLoaded && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onReloadWeb(web.id);
                            }}
                            title={L('Recargar', 'Reload')}
                            className="exp-btn w-[19px] h-[19px] flex items-center justify-center"
                          >
                            <RotateCw size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => openWebContextMenu(e, web.id)}
                          title={L('Más opciones (clic derecho)', 'More options (right-click)')}
                          className="exp-btn w-[19px] h-[19px] flex items-center justify-center"
                        >
                          <MoreHorizontal size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              };

              if (!collapsed && groupedWebs) {
                return (
                  <div className="space-y-2">
                    {groupedWebs.map(({ meta, items }) => {
                      const isCatCollapsed = Boolean(collapsedCats[meta.id]);
                      return (
                        <div key={meta.id}>
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedCats((prev) => ({ ...prev, [meta.id]: !prev[meta.id] }))
                            }
                            className="w-full px-1 py-0.5 mb-0.5 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                          >
                            {isCatCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="truncate">{getPlatformCategoryLabel(meta.id, lang)}</span>
                            <span className="ml-auto opacity-60">{items.length}</span>
                          </button>
                          {!isCatCollapsed && (
                            <div
                              className={
                                platformViewMode === 'grid'
                                  ? 'grid grid-cols-2 gap-1.5'
                                  : 'space-y-0.5'
                              }
                            >
                              {items.map(({ web, originalIdx }) => renderPlatformItem(web, originalIdx))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {groupedWebs.length === 0 && (
                      <div className="px-2 py-3 text-center text-[11px] text-[var(--text-muted)]">
                        {L('Sin coincidencias', 'No matches')}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div
                  className={
                    !collapsed && platformViewMode === 'grid'
                      ? 'grid grid-cols-2 gap-1.5'
                      : 'space-y-0.5'
                  }
                >
                  {sortedFilteredWebs.map(({ web, originalIdx }) => renderPlatformItem(web, originalIdx))}
                  {sortedFilteredWebs.length === 0 && platformTools.length === 0 && !collapsed && (
                    <div className="col-span-2 px-2 py-3 text-center text-[11px] text-[var(--text-muted)]">
                      {L('Sin coincidencias', 'No matches')}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* .EXE APPS PINNED TO PLATFORMS SECTION (e.g. WhatsApp Desktop alongside WhatsApp Web) */}
            {platformTools.length > 0 && (
              <div className={`mt-1 ${!collapsed && platformViewMode === 'grid' ? 'grid grid-cols-2 gap-1.5' : 'space-y-0.5'}`}>
                {platformTools
                  .filter((t) => {
                    const q = platformQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      t.name.toLowerCase().includes(q) ||
                      (t.subtitle || '').toLowerCase().includes(q) ||
                      'exe'.includes(q)
                    );
                  })
                  .map((tool) => {
                    const missing = tool.exists === false || !tool.path;
                    const isDude = tool.kind === 'thedude';
                    const toolSessions = embeddedSessions.filter((s) => s.toolId === tool.id && s.status !== 'failed');
                    const primarySession = toolSessions[0] ?? null;
                    const isActive = Boolean(
                      primarySession &&
                        !showingSettings &&
                        (activeItemId === primarySession.id || (splitEnabled && splitRightItemId === primarySession.id)),
                    );
                    const isCards = !collapsed && platformViewMode === 'cards';

                    return (
                      <div
                        key={`plat-tool-${tool.id}`}
                        className="group relative"
                        onContextMenu={(e) => openToolContextMenu(e, tool.id)}
                      >
                        <button
                          type="button"
                          onMouseMove={handleSpotlightMove}
                          onClick={(e) => {
                            if (missing) {
                              onOpenSettings('tools');
                              return;
                            }
                            if (!isDude && (e.ctrlKey || e.metaKey)) {
                              onLaunchTool(tool.id, undefined, undefined, e.shiftKey);
                              return;
                            }
                            if (primarySession && !e.shiftKey) {
                              handleItemClick(e, primarySession.id, () => onSelectItem(primarySession.id));
                              return;
                            }
                            onLaunchTool(tool.id, undefined, undefined, e.shiftKey);
                          }}
                          title={`${tool.name} (.EXE)${tool.subtitle ? ` — ${tool.subtitle}` : ''}\n${L('Clic derecho para opciones', 'Right-click for options')}`}
                          style={{
                            '--spot-color': `${tool.color}2e`,
                            '--item-glow': `${tool.color}44`,
                          } as React.CSSProperties}
                          className={`fx-spotlight exp-card w-full flex items-center text-left relative cursor-pointer ${
                            isActive ? 'exp-card-active' : ''
                          } ${
                            collapsed
                              ? 'justify-center h-[36px] px-0'
                              : platformViewMode === 'grid'
                                ? 'flex-col justify-center h-[64px] px-1.5 py-1.5 gap-1 text-center'
                                : isCards
                                  ? 'gap-2.5 px-2 py-[7px]'
                                  : 'gap-2 px-2 py-[5px]'
                          }`}
                        >
                          <div
                            className={`platform-icon-badge flex items-center justify-center shrink-0 ${
                              isCards || platformViewMode === 'grid' ? 'w-7 h-7' : 'w-5 h-5'
                            }`}
                            style={{
                              backgroundColor: isActive ? 'rgba(255,255,255,0.18)' : `${tool.color}1a`,
                              border: `1px solid ${isActive ? 'rgba(255,255,255,0.28)' : `${tool.color}36`}`,
                            }}
                          >
                            <IconGlyph
                              name={tool.icon}
                              size={isCards || platformViewMode === 'grid' ? 15 : 13}
                              style={{ color: isActive ? 'var(--text-on-active)' : tool.color }}
                            />
                            {primarySession && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-[7px] h-[7px] rounded-full bg-emerald-500 border border-black/30 fx-live-dot" />
                            )}
                          </div>

                          {!collapsed && (
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <span className={`text-[12px] leading-tight truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
                                  {tool.name}
                                </span>
                                <span className="text-[8px] px-1 rounded font-bold shrink-0 bg-violet-600/85 text-white">
                                  EXE
                                </span>
                                {toolSessions.length > 1 && (
                                  <span className="text-[8.5px] font-mono font-bold px-1 rounded bg-white/20 shrink-0">
                                    {toolSessions.length}
                                  </span>
                                )}
                              </div>
                              {isCards && (
                                <div className="text-[10px] leading-tight truncate mt-[1px] text-[var(--text-muted)]">
                                  {tool.subtitle || L('Aplicación .exe integrada', 'Embedded .exe app')}
                                </div>
                              )}
                            </div>
                          )}
                        </button>

                        {!collapsed && primarySession && (
                          <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 z-10">
                            {!isDude && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onLaunchTool(tool.id);
                                }}
                                title={L(`Abrir otra instancia de ${tool.name}`, `Open another ${tool.name} instance`)}
                                className="hidden group-hover:flex h-[19px] w-[19px] rounded bg-sky-600 hover:bg-sky-500 text-white items-center justify-center cursor-pointer"
                              >
                                <Plus size={10} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                for (const s of toolSessions) onCloseEmbedded(s.id);
                              }}
                              title={L(`Cerrar ${tool.name}`, `Close ${tool.name}`)}
                              className="h-[19px] px-1 rounded bg-red-600 hover:bg-red-700 text-white text-[9px] font-bold flex items-center justify-center cursor-pointer"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* 2. GOOGLE WORKSPACE COMPACT DOCK */}
          <div>
            {!collapsed && (
              <div className="px-1 mb-1 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    if (googleSession) {
                      handleItemClick(e, googleSession.id, () => onSelectItem(googleSession.id));
                    } else {
                      onOpenGoogleWorkspace(GOOGLE_WORKSPACE_APPS[0].url, GOOGLE_WORKSPACE_APPS[0].shortName);
                    }
                  }}
                  onDoubleClick={() => {
                    if (googleSession) handleItemDoubleClick(googleSession.id);
                  }}
                  className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                >
                  <span>Google</span>
                  {googleSessions.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )}
                  {splitEnabled && isGoogleLeft && (
                    <span className="text-[8px] font-bold px-1 rounded bg-yellow-300 text-black">{L('IZQ', 'L')}</span>
                  )}
                  {splitEnabled && isGoogleRight && (
                    <span className="text-[8px] font-bold px-1 rounded bg-emerald-300 text-black">{L('DER', 'R')}</span>
                  )}
                  {googleOtherBadge && (
                    <span className="text-[8px] font-bold px-1 rounded bg-emerald-600 text-white">
                      {googleOtherBadge}
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-0.5">
                  {googleSession && googleOtherBadge ? (
                    <button
                      type="button"
                      onClick={() => onDockFromScreen(googleSession.id)}
                      title={L('Traer Google a esta ventana', 'Bring Google to this window')}
                      className="exp-btn w-4 h-4 flex items-center justify-center text-emerald-500"
                    >
                      <MonitorDown size={10} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSendToScreen(googleSession ? googleSession.id : GOOGLE_WORKSPACE_TOOL_ID)}
                      title={L('Abrir Google en otra pantalla', 'Open Google on another monitor')}
                      className="exp-btn w-4 h-4 flex items-center justify-center"
                    >
                      <MonitorUp size={10} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (googleSession) onOpenInSplit(googleSession.id);
                      else onOpenGoogleWorkspace(GOOGLE_WORKSPACE_APPS[0].url, GOOGLE_WORKSPACE_APPS[0].shortName, 'right');
                    }}
                    title={L('Abrir Google en panel derecho', 'Open Google in right pane')}
                    className="exp-btn w-4 h-4 flex items-center justify-center"
                  >
                    <Columns2 size={10} />
                  </button>
                  {googleSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={onCloseAllGoogle}
                      title={L('Cerrar Google y detener procesos', 'Close Google and stop processes')}
                      className="exp-btn w-4 h-4 flex items-center justify-center hover:!bg-red-600 hover:!text-white"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className={collapsed ? 'space-y-1' : 'grid grid-cols-4 gap-1'}>
              {GOOGLE_WORKSPACE_APPS.map((gApp) => {
                const gLbl = getGoogleAppLabel(gApp, lang);
                const isDriveNativeActive =
                  gApp.id === 'drive' &&
                  !showingSettings &&
                  (activeItemId === LOCAL_DRIVE_ITEM_ID || (splitEnabled && splitRightItemId === LOCAL_DRIVE_ITEM_ID));
                const isOutlookActive =
                  gApp.id === 'gmail' &&
                  embeddedSessions.some(
                    (s) =>
                      s.toolId === OUTLOOK_TOOL_ID &&
                      !showingSettings &&
                      (activeItemId === s.id || (splitEnabled && splitRightItemId === s.id)),
                  );
                const tooltip =
                  gApp.id === 'gmail'
                    ? L('Abrir Gmail en Outlook nativo de Windows (Shift+clic: externo)', 'Open Gmail in native Windows Outlook (Shift+click: external)')
                    : gApp.id === 'drive'
                      ? L('Abrir Google Drive nativo (archivos sincronizados en tu PC)', 'Open native Google Drive (synced files on your PC)')
                      : L(
                          `Abrir ${gLbl.name} (${googleBrowserLabel} integrado · Shift+clic: externo)`,
                          `Open ${gLbl.name} (embedded ${googleBrowserLabel} · Shift+click: external)`,
                        );
                return (
                  <button
                    key={gApp.id}
                    type="button"
                    onClick={(e) => {
                      if (gApp.id === 'gmail' && onOpenNativeOutlook) {
                        onOpenNativeOutlook(undefined, e.shiftKey);
                      } else if (gApp.id === 'drive' && onOpenLocalDrive) {
                        onOpenLocalDrive();
                      } else {
                        onOpenGoogleWorkspace(gApp.url, gLbl.shortName, undefined, e.shiftKey);
                      }
                    }}
                    title={tooltip}
                    className={`exp-tool-tile relative flex flex-col items-center justify-center gap-0.5 ${
                      collapsed ? 'w-full h-[28px]' : 'h-[36px] px-0.5'
                    } ${isDriveNativeActive || isOutlookActive ? 'exp-card-active' : ''}`}
                  >
                    <IconGlyph
                      name={gApp.icon}
                      size={13}
                      style={{ color: isDriveNativeActive || isOutlookActive ? 'var(--text-on-active)' : gApp.color }}
                    />
                    {gApp.id === 'gmail' && gmailUnread > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-red-600 text-white text-[8px] font-bold flex items-center justify-center">
                        {gmailUnread > 99 ? '99+' : gmailUnread}
                      </span>
                    )}
                    {!collapsed && (
                      <span className="text-[8.5px] leading-none truncate w-full text-center opacity-85">
                        {gLbl.shortName.slice(0, 8)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. OPEN SESSIONS (EMBEDDED APPS & QUICK WEBS) */}
          {hasOpenSessions && (
            <div>
              {!collapsed && (
                <div className="px-1 mb-1 flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {L('Abiertas', 'Open')} ({otherEmbeddedSessions.length + quickWebs.length})
                  </span>
                  {otherEmbeddedSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        for (const s of otherEmbeddedSessions) onCloseEmbedded(s.id);
                      }}
                      title={L('Detener y cerrar todas las apps .exe abiertas', 'Stop and close all running .exe apps')}
                      className="px-1.5 py-[1px] rounded bg-red-600 hover:bg-red-700 text-white text-[9px] font-bold cursor-pointer"
                    >
                      {L('Cerrar .exe', 'Close .exe')}
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-1">
                {(() => {
                  // Group open .exe sessions by toolId so multi-instance WinBox / PuTTY are neatly organized
                  const groupOrder: string[] = [];
                  const byTool = new Map<string, EmbeddedSession[]>();
                  for (const s of otherEmbeddedSessions) {
                    if (!byTool.has(s.toolId)) {
                      groupOrder.push(s.toolId);
                      byTool.set(s.toolId, []);
                    }
                    byTool.get(s.toolId)!.push(s);
                  }

                  const renderSessionRow = (session: EmbeddedSession, indexInGroup?: number) => {
                    const isLeft = !showingSettings && activeItemId === session.id;
                    const isRight = !showingSettings && splitEnabled && splitRightItemId === session.id;
                    const isActive = isLeft || isRight;
                    const otherBadge = windowBadgeByItem[session.id];

                    return (
                      <div key={session.id} className="group relative">
                        <button
                          onClick={(e) => handleItemClick(e, session.id, () => onSelectItem(session.id))}
                          onDoubleClick={() => handleItemDoubleClick(session.id)}
                          onContextMenu={(e) => openToolContextMenu(e, session.toolId)}
                          title={`${session.title} (${L('integrada', 'embedded')})`}
                          className={`exp-card w-full flex items-center text-left relative cursor-pointer ${
                            isActive ? 'exp-card-active' : ''
                          } ${collapsed ? 'justify-center h-[30px] px-0' : indexInGroup !== undefined ? 'gap-1.5 pl-4 pr-2 py-[4px]' : 'gap-2 px-2 py-[5px]'}`}
                        >
                          {indexInGroup !== undefined && !collapsed ? (
                            <span
                              className="text-[9px] font-mono font-bold px-1 rounded shrink-0"
                              style={{
                                backgroundColor: isActive ? 'rgba(255,255,255,0.2)' : `${session.color}22`,
                                color: isActive ? '#ffffff' : session.color,
                              }}
                            >
                              #{indexInGroup + 1}
                            </span>
                          ) : (
                            <IconGlyph
                              name={session.icon}
                              size={13}
                              style={{ color: isActive ? 'var(--text-on-active)' : session.color }}
                              className="shrink-0"
                            />
                          )}
                          {!collapsed && (
                            <div className="min-w-0 flex-1 flex items-center gap-1 pr-10">
                              <span className={`text-[11px] truncate ${isActive ? 'font-semibold' : ''}`}>
                                {session.title}
                              </span>
                              {otherBadge && (
                                <span className="text-[8.5px] font-bold px-1 rounded bg-emerald-600 text-white shrink-0">
                                  {otherBadge}
                                </span>
                              )}
                            </div>
                          )}
                        </button>

                        {!collapsed && (
                          <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 z-10">
                            <div
                              className="hidden group-hover:flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--border-subtle)] shadow-sm"
                              style={{ backgroundColor: 'var(--bg-surface)' }}
                            >
                              {otherBadge ? (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDockFromScreen(session.id);
                                  }}
                                  title={L('Traer a esta ventana', 'Bring to this window')}
                                  className="exp-btn w-[18px] h-[18px] flex items-center justify-center text-emerald-500"
                                >
                                  <MonitorDown size={10} />
                                </button>
                              ) : (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSendToScreen(session.id);
                                  }}
                                  title={L('Enviar a otra pantalla', 'Send to another monitor')}
                                  className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                                >
                                  <MonitorUp size={10} />
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenInSplit(session.id);
                                }}
                                title={L('Abrir en panel derecho', 'Open in right pane')}
                                className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                              >
                                <Columns2 size={10} />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDetachEmbedded(session.id);
                                }}
                                title={L('Desacoplar', 'Detach')}
                                className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                              >
                                <ExternalLink size={10} />
                              </button>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseEmbedded(session.id);
                              }}
                              title={L(`Detener y cerrar ${session.title}`, `Stop and close ${session.title}`)}
                              className="h-[19px] px-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-[9.5px] font-bold flex items-center gap-0.5 cursor-pointer"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  };

                  return groupOrder.map((tid) => {
                    const list = byTool.get(tid)!;
                    const toolObj = tools.find((t) => t.id === tid);
                    const isSingleOnly = toolObj?.kind === 'thedude';
                    if (collapsed || list.length <= 1) {
                      return list.map((s) => renderSessionRow(s));
                    }
                    const isGroupCollapsed = Boolean(collapsedToolGroups[tid]);
                    const head = list[0];
                    return (
                      <div
                        key={`grp-${tid}`}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60 p-0.5 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-1 px-1.5 py-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedToolGroups((prev) => ({ ...prev, [tid]: !prev[tid] }))
                            }
                            onContextMenu={(e) => openToolContextMenu(e, tid)}
                            className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer text-[10.5px] font-semibold text-[var(--text-primary)]"
                          >
                            {isGroupCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
                            <IconGlyph name={head.icon} size={11} style={{ color: head.color }} className="shrink-0" />
                            <span className="truncate">{toolObj?.name || head.toolName}</span>
                            <span
                              className="text-[9px] font-mono font-bold px-1 rounded-full shrink-0"
                              style={{ backgroundColor: `${head.color}26`, color: head.color }}
                            >
                              {list.length}
                            </span>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {!isSingleOnly && (
                              <button
                                type="button"
                                onClick={() => onLaunchTool(tid)}
                                title={L(`Abrir otra instancia de ${toolObj?.name || head.toolName}`, `Open another ${toolObj?.name || head.toolName} instance`)}
                                className="exp-btn w-[17px] h-[17px] flex items-center justify-center"
                              >
                                <Plus size={10} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                for (const s of list) onCloseEmbedded(s.id);
                              }}
                              title={L(`Cerrar todas (${list.length})`, `Close all (${list.length})`)}
                              className="h-[17px] px-1 rounded bg-red-600/85 hover:bg-red-600 text-white text-[9px] font-bold flex items-center justify-center cursor-pointer"
                            >
                              <X size={9.5} />
                            </button>
                          </div>
                        </div>
                        {!isGroupCollapsed && (
                          <div className="space-y-0.5">
                            {list.map((s, idx) => renderSessionRow(s, idx))}
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}

                {quickWebs.map((qweb) => {
                  const isLeft = !showingSettings && activeItemId === qweb.id;
                  const isRight = !showingSettings && splitEnabled && splitRightItemId === qweb.id;
                  const isActive = isLeft || isRight;
                  const otherBadge = windowBadgeByItem[qweb.id];

                  return (
                    <div key={qweb.id} className="group relative">
                      <button
                        onClick={(e) => handleItemClick(e, qweb.id, () => onSelectItem(qweb.id))}
                        onDoubleClick={() => handleItemDoubleClick(qweb.id)}
                        title={qweb.url}
                        className={`exp-card w-full flex items-center text-left relative cursor-pointer ${
                          isActive ? 'exp-card-active' : ''
                        } ${collapsed ? 'justify-center h-[30px] px-0' : 'gap-2 px-2 py-[5px]'}`}
                      >
                        <Globe size={13} className="shrink-0" style={{ color: isActive ? 'var(--text-on-active)' : qweb.color }} />
                        {!collapsed && (
                          <div className="min-w-0 flex-1 flex items-center gap-1 pr-9">
                            <span className={`text-[11.5px] truncate ${isActive ? 'font-semibold' : ''}`}>
                              {qweb.name}
                            </span>
                            {otherBadge && (
                              <span className="text-[8.5px] font-bold px-1 rounded bg-emerald-600 text-white shrink-0">
                                {otherBadge}
                              </span>
                            )}
                          </div>
                        )}
                      </button>

                      {!collapsed && (
                        <div
                          className="absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--border-subtle)] z-10 shadow-sm"
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                        >
                          {otherBadge ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDockFromScreen(qweb.id);
                              }}
                              title={L('Traer a esta ventana', 'Bring to this window')}
                              className="exp-btn w-[18px] h-[18px] flex items-center justify-center text-emerald-500"
                            >
                              <MonitorDown size={10} />
                            </button>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onSendToScreen(qweb.id);
                              }}
                              title={L('Enviar a otra pantalla', 'Send to another monitor')}
                              className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                            >
                              <MonitorUp size={10} />
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenInSplit(qweb.id);
                            }}
                            title={L('Abrir en panel derecho', 'Open in right pane')}
                            className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                          >
                            <Columns2 size={10} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onCloseQuickWeb(qweb.id);
                            }}
                            title={L('Cerrar', 'Close')}
                            className="exp-btn w-[18px] h-[18px] flex items-center justify-center hover:!bg-red-600 hover:!text-white"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. NET TOOLS & LOCAL .EXE LAUNCHPAD */}
          <div className="space-y-2">
            {!collapsed && (
              <div className="px-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {L('Herramientas', 'Tools & Apps')}
                </span>
                <button
                  onClick={() => onOpenSettings('tools')}
                  title={L('Configurar rutas .exe', 'Configure .exe paths')}
                  className="exp-btn w-5 h-5 flex items-center justify-center"
                >
                  <Plus size={11} />
                </button>
              </div>
            )}

            {/* NetTools Featured Card */}
            <div className="group relative">
              <button
                type="button"
                onClick={(e) => handleItemClick(e, TOOLS_ITEM_ID, () => onOpenTools(quickIp.trim() || undefined))}
                onDoubleClick={() => handleItemDoubleClick(TOOLS_ITEM_ID)}
                title={L('Tools: Ping, Tracert, IP Scan, Whois, MAC, DNS (Ctrl+Shift+T)', 'Tools: Ping, Tracert, IP Scan, Whois, MAC, DNS (Ctrl+Shift+T)')}
                className={`exp-tool-tile w-full flex items-center text-left ${
                  isToolsActive ? 'exp-card-active' : ''
                } ${collapsed ? 'justify-center h-[34px] px-0' : 'gap-2 px-2.5 py-[7px]'}`}
              >
                <span className="relative shrink-0" style={{ color: isToolsActive ? 'var(--text-on-active)' : '#0284c7' }}>
                  <Wrench size={14} />
                  {toolsRunningCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-[7px] h-[7px] rounded-full bg-emerald-500 border border-white animate-pulse" />
                  )}
                </span>
                {!collapsed && (
                  <div className="min-w-0 flex-1 flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-bold leading-tight flex items-center gap-1">
                        <span>NetTools</span>
                        {splitEnabled && isToolsLeft && (
                          <span className="text-[8px] font-bold px-1 rounded bg-yellow-300 text-black">{L('IZQ', 'L')}</span>
                        )}
                        {splitEnabled && isToolsRight && (
                          <span className="text-[8px] font-bold px-1 rounded bg-emerald-300 text-black">{L('DER', 'R')}</span>
                        )}
                        {toolsOtherBadge && (
                          <span className="text-[8px] font-bold px-1 rounded bg-emerald-600 text-white">
                            {toolsOtherBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-[9.5px] truncate opacity-70">Ping · IPScan · Whois · Speedtest</div>
                    </div>
                    {toolsRunningCount > 0 && (
                      <span className="px-1.5 py-[1px] rounded-full text-[9px] font-bold bg-emerald-600 text-white shrink-0 group-hover:opacity-0">
                        {toolsRunningCount}
                      </span>
                    )}
                  </div>
                )}
              </button>

              {!collapsed && (
                <div
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--border-subtle)] z-10 shadow-sm"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  {toolsOtherBadge ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDockFromScreen(TOOLS_ITEM_ID);
                      }}
                      title={L('Traer Tools a esta ventana', 'Bring Tools to this window')}
                      className="exp-btn w-[18px] h-[18px] flex items-center justify-center text-emerald-500"
                    >
                      <MonitorDown size={10} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendToScreen(TOOLS_ITEM_ID);
                      }}
                      title={L('Abrir Tools en otra pantalla', 'Open Tools on another monitor')}
                      className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                    >
                      <MonitorUp size={10} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenInSplit(TOOLS_ITEM_ID);
                    }}
                    title={L('Abrir Tools en panel derecho', 'Open Tools in right pane')}
                    className="exp-btn w-[18px] h-[18px] flex items-center justify-center"
                  >
                    <Columns2 size={10} />
                  </button>
                </div>
              )}
            </div>

            {/* 2-Column .EXE Launchpad Grid */}
            <div className={collapsed ? 'space-y-1' : 'grid grid-cols-2 gap-1.5'}>
              {launchpadTools.map((tool) => {
                const missing = tool.exists === false || !tool.path;
                const isDude = tool.kind === 'thedude';
                const toolSessions = embeddedSessions.filter((s) => s.toolId === tool.id && s.status !== 'failed');
                const primarySession = toolSessions[0] ?? null;
                const runningSingleSession = isDude ? primarySession : null;
                const runningOtherBadge = primarySession ? windowBadgeByItem[primarySession.id] : undefined;
                const shortLabel = tool.name.replace(' (Última)', ' v4').replace(' (Legacy)', ' v3');

                return (
                  <div
                    key={tool.id}
                    className="group relative"
                    onContextMenu={(e) => openToolContextMenu(e, tool.id)}
                  >
                    <button
                      onClick={(e) => {
                        if (missing) {
                          if (isDude && onConfigureToolDir) {
                            onConfigureToolDir(tool);
                          } else {
                            onOpenSettings('tools');
                          }
                          return;
                        }
                        // Ctrl+Click on multi-instance tools (WinBox / PuTTY) opens another parallel instance!
                        if (!isDude && (e.ctrlKey || e.metaKey)) {
                          onLaunchTool(tool.id, undefined, undefined, e.shiftKey);
                          return;
                        }
                        if (primarySession && !e.shiftKey) {
                          handleItemClick(e, primarySession.id, () => onSelectItem(primarySession.id));
                          return;
                        }
                        onLaunchTool(tool.id, undefined, undefined, e.shiftKey);
                      }}
                      onDoubleClick={() => {
                        if (primarySession) {
                          handleItemDoubleClick(primarySession.id);
                        }
                      }}
                      title={
                        missing
                          ? L(`${tool.name} — Falta ruta. Clic para configurar.`, `${tool.name} — Missing path. Click to configure.`)
                          : primarySession
                            ? isDude
                              ? L(
                                  `${tool.name} activo (instancia única) · Clic derecho para opciones`,
                                  `${tool.name} running (single instance) · Right-click for options`,
                                )
                              : L(
                                  `${tool.name} (${toolSessions.length} abierta${toolSessions.length > 1 ? 's' : ''}) · Clic: enfocar · + o Ctrl+clic: nueva instancia · Clic derecho: opciones`,
                                  `${tool.name} (${toolSessions.length} open) · Click: focus · + or Ctrl+click: new instance · Right-click: options`,
                                )
                            : L(
                                `Abrir ${tool.name} · Clic derecho para más opciones (Shift+clic: externa)`,
                                `Open ${tool.name} · Right-click for options (Shift+click: external)`,
                              )
                      }
                      className={`exp-tool-tile w-full flex items-center text-left ${
                        primarySession ? 'exp-btn-active' : ''
                      } ${collapsed ? 'justify-center h-[30px] px-0' : 'gap-1.5 px-2 h-[32px]'}`}
                    >
                      <span className="relative shrink-0" style={{ color: tool.color }}>
                        <IconGlyph name={tool.icon} size={13} />
                        {missing && <AlertTriangle size={8} className="absolute -top-1 -right-1 text-amber-500" />}
                      </span>
                      {!collapsed && (
                        <div className={`min-w-0 flex-1 flex items-center justify-between gap-1 ${primarySession ? 'pr-4' : ''}`}>
                          <span className="text-[11px] font-medium truncate">{shortLabel}</span>
                          {primarySession && toolSessions.length > 1 ? (
                            <span className="text-[9px] font-mono font-bold px-1 rounded bg-white/20 shrink-0 group-hover:opacity-0">
                              {toolSessions.length}
                            </span>
                          ) : !primarySession ? (
                            <span
                              className={`w-[6px] h-[6px] rounded-full shrink-0 group-hover:opacity-0 ${
                                missing ? 'bg-amber-400' : 'bg-emerald-500'
                              }`}
                            />
                          ) : null}
                        </div>
                      )}
                    </button>

                    {!collapsed && primarySession && (
                      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 z-10">
                        {!isDude && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onLaunchTool(tool.id);
                            }}
                            title={L(`Abrir otra instancia de ${tool.name}`, `Open another ${tool.name} instance`)}
                            className="hidden group-hover:flex h-[19px] w-[19px] rounded bg-sky-600 hover:bg-sky-500 text-white items-center justify-center cursor-pointer shadow-sm"
                          >
                            <Plus size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            for (const s of toolSessions) onCloseEmbedded(s.id);
                          }}
                          title={L(`Detener y cerrar ${tool.name} (${toolSessions.length})`, `Stop and close ${tool.name} (${toolSessions.length})`)}
                          className="h-[19px] px-1 rounded bg-red-600 hover:bg-red-700 text-white text-[9px] font-bold flex items-center justify-center gap-0.5 cursor-pointer shadow-sm"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    )}

                    {!collapsed && !missing && !primarySession && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onLaunchTool(tool.id, undefined, undefined, true);
                        }}
                        title={L(`Abrir ${tool.name} en ventana externa`, `Open ${tool.name} in external window`)}
                        className="exp-btn-surface absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex w-[18px] h-[18px] items-center justify-center"
                      >
                        <ExternalLink size={9.5} />
                      </button>
                    )}
                    {!collapsed && runningOtherBadge && (
                      <span className="pointer-events-none absolute -top-1 -right-1 text-[8px] font-bold px-1 rounded bg-emerald-600 text-white">
                        {runningOtherBadge}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CLEAN FOOTER */}
        <div className="shrink-0 p-2 border-t border-[var(--border-subtle)] flex items-center gap-1.5">
          <button
            onClick={() => onOpenSettings('webs')}
            title={L('Configuración general', 'General settings')}
            className={`exp-btn-surface flex-1 h-[28px] flex items-center justify-center gap-1.5 text-[11.5px] font-medium ${
              showingSettings ? 'exp-btn-active' : ''
            }`}
          >
            <Settings size={13} />
            {!collapsed && <span>{L('Ajustes', 'Settings')}</span>}
          </button>

          {!collapsed && (
            <button
              onClick={() => onOpenSettings('vault')}
              title={L('Perfiles de contraseñas y Google', 'Password profiles & Google')}
              className="exp-btn-surface h-[28px] px-2.5 flex items-center justify-center gap-1 text-[11.5px] font-medium"
            >
              <KeyRound size={12} />
              <span>{L('Claves', 'Vault')}</span>
            </button>
          )}
        </div>

        {/* Platform Right-Click Context Menu (stays within Sidebar width so native WebContentsView never covers it) */}
        {contextMenu && contextWeb && (() => {
          const st = webStates[contextWeb.id];
          const isLoaded = Boolean(st?.loaded);
          const isMuted = Boolean(st?.isMuted ?? contextWeb.muted);
          const autoReloadSec = st?.autoReloadSeconds ?? contextWeb.autoReloadSeconds ?? 0;
          const otherBadge = windowBadgeByItem[contextWeb.id];
          const reloadPresets = [0, 30, 60, 300, 900];
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                left: contextMenu.x,
                top: contextMenu.y,
                width: 218,
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
              className="fx-pop-in fx-glass-panel fixed z-50 rounded-xl border shadow-2xl p-1.5 text-[11.5px] text-[var(--text-primary)] space-y-0.5"
            >
              <div className="px-2 py-1 flex items-center gap-2 border-b border-[var(--border-subtle)] mb-1">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: contextWeb.color }}
                />
                <span className="font-semibold truncate flex-1">{contextWeb.name}</span>
                <button
                  type="button"
                  onClick={() => setContextMenu(null)}
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X size={11} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onOpenInSplit(contextWeb.id);
                  setContextMenu(null);
                }}
                className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
              >
                <Columns2 size={12} className="opacity-75" />
                <span>{L('Abrir en panel derecho', 'Open in right pane')}</span>
              </button>

              {otherBadge ? (
                <button
                  type="button"
                  onClick={() => {
                    onDockFromScreen(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left text-emerald-500 cursor-pointer"
                >
                  <MonitorDown size={12} />
                  <span>{L('Traer a esta ventana', 'Bring to this window')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSendToScreen(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <MonitorUp size={12} className="opacity-75" />
                  <span>{L('Enviar a otra pantalla', 'Send to another monitor')}</span>
                </button>
              )}

              {onOpenWebSubTab && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenWebSubTab(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Plus size={12} className="opacity-75" />
                  <span>{L('Nueva sub-pestaña', 'New sub-tab')}</span>
                </button>
              )}

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              {onUpdateWebItem && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateWebItem(contextWeb.id, { useNativeBrowser: !contextWeb.useNativeBrowser });
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Globe size={12} className={contextWeb.useNativeBrowser ? 'text-blue-400' : 'opacity-75'} />
                  <span className="truncate">
                    {contextWeb.useNativeBrowser
                      ? L('Usar vista integrada (Electron)', 'Use built-in view (Electron)')
                      : L(`Usar ${googleBrowserLabel} real (Google SSO)`, `Use real ${googleBrowserLabel} (Google SSO)`)}
                  </span>
                </button>
              )}

              {onUpdateWebItem && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateWebItem(contextWeb.id, { pinned: !contextWeb.pinned });
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  {contextWeb.pinned ? (
                    <>
                      <PinOff size={12} className="text-amber-400" />
                      <span>{L('Quitar de favoritos', 'Unpin favorite')}</span>
                    </>
                  ) : (
                    <>
                      <Pin size={12} className="text-amber-400" />
                      <span>{L('Fijar arriba (Favorita)', 'Pin to top (Favorite)')}</span>
                    </>
                  )}
                </button>
              )}

              {onUpdateWebItem && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateWebItem(contextWeb.id, { muted: !isMuted });
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  {isMuted ? (
                    <>
                      <Volume2 size={12} className="text-emerald-400" />
                      <span>{L('Activar audio', 'Unmute audio')}</span>
                    </>
                  ) : (
                    <>
                      <VolumeX size={12} className="text-red-400" />
                      <span>{L('Silenciar plataforma', 'Mute platform')}</span>
                    </>
                  )}
                </button>
              )}

              {onUpdateWebItem && (
                <div className="px-2 py-1.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-secondary)]">
                    <RefreshCw size={11} className="text-sky-400" />
                    <span>{L('Auto-recarga', 'Auto-reload')}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {reloadPresets.map((sec) => {
                      const active = autoReloadSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            onUpdateWebItem(contextWeb.id, { autoReloadSeconds: sec });
                            setContextMenu(null);
                          }}
                          className={`h-[20px] rounded text-[9.5px] font-semibold cursor-pointer border ${
                            active
                              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                              : 'bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {sec === 0 ? 'Off' : sec >= 60 ? `${sec / 60}m` : `${sec}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              {isLoaded && (
                <button
                  type="button"
                  onClick={() => {
                    onReloadWeb(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <RotateCw size={12} className="opacity-75" />
                  <span>{L('Recargar ahora', 'Reload now')}</span>
                </button>
              )}

              {onCopyWebUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onCopyWebUrl(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Copy size={12} className="opacity-75" />
                  <span>{L('Copiar URL', 'Copy URL')}</span>
                </button>
              )}

              {onOpenWebExternal && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenWebExternal(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <ExternalLink size={12} className="opacity-75" />
                  <span>{L('Abrir en navegador externo', 'Open in external browser')}</span>
                </button>
              )}

              {isLoaded && (
                <button
                  type="button"
                  onClick={() => {
                    onHibernateWeb(contextWeb.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-amber-500/15 text-amber-400 flex items-center gap-2 text-left cursor-pointer"
                >
                  <Moon size={12} />
                  <span>{L('Hibernar (liberar RAM)', 'Hibernate (free RAM)')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onOpenSettings('webs');
                  setContextMenu(null);
                }}
                className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
              >
                <Settings size={12} className="opacity-75" />
                <span>{L('Configurar plataformas', 'Configure platforms')}</span>
              </button>
            </div>
          );
        })()}

        {/* .EXE Tool Right-Click Context Menu (WinBox / PuTTY multi-instance + The Dude single-instance) */}
        {toolContextMenu && (() => {
          const tool = tools.find((t) => t.id === toolContextMenu.toolId);
          if (!tool) return null;
          const isDude = tool.kind === 'thedude';
          const missing = tool.exists === false || !tool.path;
          const running = embeddedSessions.filter((s) => s.toolId === tool.id && s.status !== 'failed');
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                left: toolContextMenu.x,
                top: toolContextMenu.y,
                width: 222,
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
              className="fx-pop-in fx-glass-panel fixed z-50 rounded-xl border shadow-2xl p-1.5 text-[11.5px] text-[var(--text-primary)] space-y-0.5"
            >
              <div className="px-2 py-1 flex items-center gap-2 border-b border-[var(--border-subtle)] mb-1">
                <IconGlyph name={tool.icon} size={12} style={{ color: tool.color }} className="shrink-0" />
                <span className="font-semibold truncate flex-1">{tool.name}</span>
                {running.length > 0 && (
                  <span
                    className="text-[9.5px] font-mono font-bold px-1.5 rounded-full"
                    style={{ backgroundColor: `${tool.color}26`, color: tool.color }}
                  >
                    {running.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setToolContextMenu(null)}
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X size={11} />
                </button>
              </div>

              {!missing && (!isDude || running.length === 0) && (
                <button
                  type="button"
                  onClick={() => {
                    onLaunchTool(tool.id);
                    setToolContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left text-sky-400 font-medium cursor-pointer"
                >
                  <Plus size={12} />
                  <span>
                    {running.length > 0 && !isDude
                      ? L('Abrir nueva instancia', 'Open new instance')
                      : L(`Abrir ${tool.name}`, `Open ${tool.name}`)}
                  </span>
                </button>
              )}

              {!missing && (
                <button
                  type="button"
                  onClick={() => {
                    onLaunchTool(tool.id, undefined, undefined, true);
                    setToolContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <ExternalLink size={12} className="opacity-75" />
                  <span>{L('Abrir en ventana externa', 'Open in external window')}</span>
                </button>
              )}

              {running.length > 0 && (
                <>
                  <div className="my-1 border-t border-[var(--border-subtle)]" />
                  <div className="px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {L('Instancias abiertas', 'Open instances')} ({running.length})
                  </div>
                  <div className="max-h-[120px] overflow-y-auto space-y-0.5">
                    {running.map((sess, idx) => (
                      <div key={sess.id} className="flex items-center gap-1 px-1 py-0.5 rounded hover:bg-[var(--bg-hover)]">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectItem(sess.id);
                            setToolContextMenu(null);
                          }}
                          className="flex-1 min-w-0 text-left text-[11px] truncate px-1 cursor-pointer"
                        >
                          <span className="font-mono text-[9.5px] opacity-60 mr-1">#{idx + 1}</span>
                          {sess.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenInSplit(sess.id);
                            setToolContextMenu(null);
                          }}
                          title={L('Abrir en panel derecho', 'Open in right pane')}
                          className="exp-btn w-5 h-5 flex items-center justify-center shrink-0"
                        >
                          <Columns2 size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onCloseEmbedded(sess.id);
                            if (running.length <= 1) setToolContextMenu(null);
                          }}
                          title={L('Cerrar esta instancia', 'Close this instance')}
                          className="w-5 h-5 rounded bg-red-600/85 hover:bg-red-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      for (const s of running) onCloseEmbedded(s.id);
                      setToolContextMenu(null);
                    }}
                    className="w-full mt-1 px-2 py-1.5 rounded-md bg-red-600/15 hover:bg-red-600 text-red-400 hover:text-white flex items-center gap-2 text-left font-semibold cursor-pointer transition-colors"
                  >
                    <X size={12} />
                    <span>
                      {running.length > 1
                        ? L(`Cerrar todas (${running.length})`, `Close all (${running.length})`)
                        : L(`Cerrar ${tool.name}`, `Close ${tool.name}`)}
                    </span>
                  </button>
                </>
              )}

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              {onToggleToolInPlatforms && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleToolInPlatforms(tool.id);
                    setToolContextMenu(null);
                  }}
                  className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Pin size={12} className={tool.showInPlatforms ? 'text-amber-400' : 'opacity-75'} />
                  <span>
                    {tool.showInPlatforms
                      ? L('Mover a Herramientas .EXE', 'Move to .EXE Tools')
                      : L('Mostrar en Plataformas (arriba)', 'Show in Platforms (top)')}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isDude && onConfigureToolDir) {
                    onConfigureToolDir(tool);
                  } else {
                    onOpenSettings('tools');
                  }
                  setToolContextMenu(null);
                }}
                className="w-full px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left cursor-pointer"
              >
                <Settings size={12} className="opacity-75" />
                <span>{L('Configurar ruta .exe', 'Configure .exe path')}</span>
              </button>
            </div>
          );
        })()}
      </aside>
    );
  }

  return (
    <aside
      className={`shrink-0 h-full flex flex-col border-r ${collapsed ? 'w-[54px]' : 'w-[228px]'}`}
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--bevel-mid-dark)',
        boxShadow: 'inset -1px 0 0 var(--bevel-light)',
      }}
    >
      {/* Scrollable WinBox Menu Body */}
      <div className="flex-1 overflow-y-auto px-1.5 py-2 space-y-2.5">
        {/* SECTION 1: PLATAFORMAS WEB */}
        <div>
          {!collapsed && (
            <div className="px-1 mb-1 flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                {L('Plataformas Web', 'Web Platforms')}
              </span>
              <button
                onClick={() => onOpenSettings('webs')}
                title={L('Agregar o editar webs', 'Add or edit webs')}
                className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
              >
                <Plus size={11} />
              </button>
            </div>
          )}

          <div className={collapsed ? 'space-y-1' : 'win-sunken p-0.5 space-y-[1px]'}>
            {webs.map((web, idx) => {
              const state = webStates[web.id];
              const isLeft = !showingSettings && activeItemId === web.id;
              const isRight = !showingSettings && splitEnabled && splitRightItemId === web.id;
              const isActive = isLeft || isRight;
              const isLoaded = Boolean(state?.loaded);
              const isLoading = Boolean(state?.loading);
              const isNetmon = web.id === 'netmon' || web.url.toLowerCase().includes('netmon.advantun.com');
              const unread = state?.unreadCount || 0;
              const extraTabs = subTabsByParent[web.id]?.length || 0;
              const faviconSrc = state?.favicon || web.faviconDataUrl;
              const showFavicon = Boolean(faviconSrc && !brokenFavicons[web.id]);

              const otherWindowBadge = windowBadgeByItem[web.id];
              const otherWindowHint = otherWindowBadge
                ? `\n${L(
                    `Abierta en ${otherWindowBadge} · Doble clic para traer a esta ventana`,
                    `Open in ${otherWindowBadge} · Double-click to bring to this window`,
                  )}`
                : '';

              return (
                <div key={web.id} className="group relative">
                  <button
                    onClick={(e) => handleItemClick(e, web.id, () => onSelectItem(web.id))}
                    onDoubleClick={() => handleItemDoubleClick(web.id)}
                    title={
                      collapsed
                        ? `${web.name}${
                            unread > 0
                              ? L(
                                  ` (${unread} novedad${unread > 1 ? 'es' : ''})`,
                                  ` (${unread} update${unread > 1 ? 's' : ''})`,
                                )
                              : ''
                          } (Ctrl+${idx + 1})${otherWindowHint}`
                        : `${web.url}${
                            state?.lastNotificationText
                              ? `\n${L('Última alerta', 'Last alert')}: ${state.lastNotificationText}`
                              : ''
                          } (Ctrl+${idx + 1})${otherWindowHint}`
                    }
                    className={`w-full flex items-center text-left relative cursor-pointer ${
                      collapsed ? 'win-toolbar-btn justify-center h-[32px] px-0' : 'gap-2 px-1.5 py-[5px]'
                    }`}
                    style={{
                      backgroundColor: isActive ? 'var(--bg-active)' : undefined,
                      color: isActive ? 'var(--text-on-active)' : 'var(--text-primary)',
                    }}
                  >
                    {!isActive && !collapsed && (
                      <span className="absolute inset-0 opacity-0 group-hover:opacity-100 pointer-events-none bg-[var(--bg-hover)]" />
                    )}

                    {/* Icon / Favicon + Unread Notification Badge */}
                    <div className="relative w-5 h-5 flex items-center justify-center shrink-0">
                      {showFavicon ? (
                        <img
                          src={faviconSrc}
                          alt=""
                          onError={() => setBrokenFavicons((prev) => ({ ...prev, [web.id]: true }))}
                          className="w-4 h-4 object-contain"
                        />
                      ) : (
                        <IconGlyph
                          name={web.icon}
                          size={15}
                          style={{ color: isActive ? 'var(--text-on-active)' : web.color }}
                        />
                      )}

                      {unread > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-0.5 bg-red-600 text-white text-[9px] font-bold flex items-center justify-center border border-white leading-none animate-pulse">
                          {unread > 9 ? '9+' : unread}
                        </span>
                      )}

                      {!unread && (isLoading || isLoaded) && (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-[7px] h-[7px] border border-black/40 ${
                            isLoading ? 'bg-amber-400 animate-pulse' : state?.error ? 'bg-red-500' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                    </div>

                    {!collapsed && (
                      <>
                        <div className="min-w-0 flex-1 relative z-[1]">
                          <div className="flex items-center gap-1">
                            <span className={`text-[12px] truncate ${isActive || unread > 0 ? 'font-bold' : ''}`}>
                              {web.name}
                            </span>
                            {web.useNativeBrowser && (
                              <span
                                className="text-[8.5px] px-1 font-bold shrink-0 bg-blue-600/90 text-white"
                                title={L(
                                  `Se abre en ${googleBrowserLabel} real integrado`,
                                  `Opens in embedded real ${googleBrowserLabel}`,
                                )}
                              >
                                {googleBrowserLabel.toUpperCase()}
                              </span>
                            )}
                            {isNetmon && isLoaded && !isActive && (
                              <span
                                className="text-[8.5px] px-1 font-bold shrink-0 bg-emerald-600/90 text-white"
                                title={L(
                                  'NetMon corriendo continuamente en segundo plano',
                                  'NetMon running continuously in background',
                                )}
                              >
                                LIVE
                              </span>
                            )}
                            {extraTabs > 0 && (
                              <span
                                className="text-[9.5px] px-1 font-bold shrink-0"
                                style={{
                                  backgroundColor: isActive ? 'rgba(255,255,255,0.22)' : 'var(--bg-tab-inactive)',
                                  color: isActive ? '#ffffff' : 'var(--text-primary)',
                                }}
                                title={L(`${extraTabs + 1} pestañas abiertas`, `${extraTabs + 1} open tabs`)}
                              >
                                {extraTabs + 1}
                              </span>
                            )}
                            {splitEnabled && isLeft && (
                              <span className="text-[9px] font-bold px-1 bg-yellow-300 text-black shrink-0">
                                {L('IZQ', 'L')}
                              </span>
                            )}
                            {splitEnabled && isRight && (
                              <span className="text-[9px] font-bold px-1 bg-emerald-300 text-black shrink-0">
                                {L('DER', 'R')}
                              </span>
                            )}
                            {windowBadgeByItem[web.id] && (
                              <span
                                className="text-[8.5px] font-bold px-1 bg-emerald-600 text-white shrink-0"
                                title={L(
                                  `Abierta en ${windowBadgeByItem[web.id]} · Doble clic para traer a esta ventana`,
                                  `Open in ${windowBadgeByItem[web.id]} · Double-click to bring to this window`,
                                )}
                              >
                                {windowBadgeByItem[web.id]}
                              </span>
                            )}
                          </div>
                          {unread > 0 && state?.lastNotificationText && (
                            <div
                              className="text-[10px] truncate"
                              style={{ color: isActive ? '#fde047' : '#dc2626' }}
                            >
                              {state.lastNotificationText}
                            </div>
                          )}
                        </div>

                        {idx < 9 && (
                          <span
                            className="text-[10px] group-hover:opacity-0 shrink-0 relative z-[1]"
                            style={{ opacity: isActive ? 0.8 : 0.55 }}
                          >
                            ^{idx + 1}
                          </span>
                        )}
                      </>
                    )}
                  </button>

                  {/* Hover actions */}
                  {!collapsed && (
                    <div className="win-raised absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 p-0.5 z-10">
                      {windowBadgeByItem[web.id] ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDockFromScreen(web.id);
                          }}
                          title={L('Traer a esta ventana (o doble clic)', 'Bring to this window (or double-click)')}
                          className="win-toolbar-btn w-4 h-4 flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                        >
                          <MonitorDown size={10} />
                        </button>
                      ) : (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSendToScreen(web.id);
                          }}
                          title={L('Abrir en otra pantalla (Multipantalla)', 'Open on another monitor (Multi-Screen)')}
                          className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                        >
                          <MonitorUp size={10} />
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInSplit(web.id);
                        }}
                        title={L('Abrir en panel derecho (Dividir)', 'Open in right pane (Split)')}
                        className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                      >
                        <Columns2 size={10} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onReloadWeb(web.id);
                        }}
                        title={L('Recargar', 'Reload')}
                        className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                      >
                        <RotateCw size={10} />
                      </button>
                      {isLoaded && !isActive && !isNetmon && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onHibernateWeb(web.id);
                          }}
                          title={L('Hibernar (liberar RAM)', 'Hibernate (free RAM)')}
                          className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                        >
                          <Moon size={10} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 1.5: GOOGLE WORKSPACE (VERTICAL LIST: GMAIL, PLANILLAS, CALENDARIO, DOCS, DRIVE) */}
        {(() => {
          const isGoogleLeft = Boolean(
            !showingSettings && (activeItemId === GOOGLE_HUB_ITEM_ID || googleSessions.some((s) => s.id === activeItemId)),
          );
          const isGoogleRight = Boolean(
            !showingSettings &&
              splitEnabled &&
              (splitRightItemId === GOOGLE_HUB_ITEM_ID || googleSessions.some((s) => s.id === splitRightItemId)),
          );
          const isGoogleActive = isGoogleLeft || isGoogleRight;

          const googleOtherBadge =
            windowBadgeByItem[GOOGLE_HUB_ITEM_ID] || (googleSession ? windowBadgeByItem[googleSession.id] : undefined);

          return (
            <div>
              {!collapsed && (
                <div className="px-1 mb-1 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      if (googleSession) {
                        handleItemClick(e, googleSession.id, () => onSelectItem(googleSession.id));
                      } else {
                        onOpenGoogleWorkspace(GOOGLE_WORKSPACE_APPS[0].url, GOOGLE_WORKSPACE_APPS[0].shortName);
                      }
                    }}
                    onDoubleClick={() => {
                      if (googleSession) handleItemDoubleClick(googleSession.id);
                    }}
                    title={
                      googleOtherBadge
                        ? L(
                            `Google Workspace está abierto en ${googleOtherBadge} · Doble clic para traer a esta ventana`,
                            `Google Workspace is open in ${googleOtherBadge} · Double-click to bring to this window`,
                          )
                        : L(
                            `Google Workspace integrado (${googleBrowserLabel})`,
                            `Embedded Google Workspace (${googleBrowserLabel})`,
                          )
                    }
                    className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                  >
                    <span>Google</span>
                    {splitEnabled && isGoogleLeft && (
                      <span className="text-[8.5px] font-bold px-1 bg-yellow-300 text-black">{L('IZQ', 'L')}</span>
                    )}
                    {splitEnabled && isGoogleRight && (
                      <span className="text-[8.5px] font-bold px-1 bg-emerald-300 text-black">{L('DER', 'R')}</span>
                    )}
                    {googleOtherBadge && (
                      <span
                        className="text-[8.5px] font-bold px-1 bg-emerald-600 text-white"
                        title={L(
                          `Abierta en ${googleOtherBadge} · Doble clic para traer a esta ventana`,
                          `Open in ${googleOtherBadge} · Double-click to bring to this window`,
                        )}
                      >
                        {googleOtherBadge}
                      </span>
                    )}
                  </button>
                  <div className="flex items-center gap-0.5">
                    <span
                      className={`text-[9px] px-1 font-bold ${
                        googleSessions.length > 0 ? 'bg-emerald-600 text-white' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {googleBrowserLabel}
                    </span>
                    {googleSession && googleOtherBadge ? (
                      <button
                        type="button"
                        onClick={() => onDockFromScreen(googleSession.id)}
                        title={L('Traer Google a esta ventana (o doble clic)', 'Bring Google to this window (or double-click)')}
                        className="win-toolbar-btn w-4 h-4 flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                      >
                        <MonitorDown size={10} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSendToScreen(googleSession ? googleSession.id : GOOGLE_WORKSPACE_TOOL_ID)}
                        title={L('Abrir Google en otra pantalla (Multipantalla)', 'Open Google on another monitor (Multi-Screen)')}
                        className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                      >
                        <MonitorUp size={10} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (googleSession) onOpenInSplit(googleSession.id);
                        else onOpenGoogleWorkspace(GOOGLE_WORKSPACE_APPS[0].url, GOOGLE_WORKSPACE_APPS[0].shortName, 'right');
                      }}
                      title={L('Abrir Google en panel derecho (Vista dividida)', 'Open Google in right pane (Split view)')}
                      className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                    >
                      <Columns2 size={10} />
                    </button>
                    {googleSessions.length > 0 && (
                      <button
                        type="button"
                        onClick={onCloseAllGoogle}
                        title={L(
                          'Cerrar Google y detener todos los procesos en segundo plano',
                          'Close Google and stop all background processes',
                        )}
                        className="win-toolbar-btn w-4 h-4 flex items-center justify-center hover:!bg-red-700 hover:!text-white"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className={collapsed ? 'space-y-1' : 'win-sunken p-0.5 space-y-[1px]'}>
                {GOOGLE_WORKSPACE_APPS.map((gApp) => {
                  const gLbl = getGoogleAppLabel(gApp, lang);
                  return (
                    <div key={gApp.id} className="group relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          onOpenGoogleWorkspace(gApp.url, gLbl.shortName, undefined, e.shiftKey);
                        }}
                        title={L(
                          `Abrir ${gLbl.name} en ${googleBrowserLabel} integrado (si ya está abierta, activa esa pestaña · Shift+clic: externo)`,
                          `Open ${gLbl.name} in embedded ${googleBrowserLabel} (switches to existing tab if open · Shift+click: external)`,
                        )}
                        className={`w-full flex items-center text-left relative cursor-pointer ${
                          collapsed ? 'win-toolbar-btn justify-center h-[28px] px-0' : 'gap-2 px-1.5 py-[4px]'
                        }`}
                        style={{
                          color: 'var(--text-primary)',
                        }}
                      >
                        {!collapsed && (
                          <span className="absolute inset-0 opacity-0 group-hover:opacity-100 pointer-events-none bg-[var(--bg-hover)]" />
                        )}
                        <div className="relative w-5 h-5 flex items-center justify-center shrink-0 z-[1]">
                          <IconGlyph name={gApp.icon} size={14} style={{ color: gApp.color }} />
                          {isGoogleActive && gApp.id === 'gmail' && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-[6px] h-[6px] bg-emerald-500 border border-black/40" />
                          )}
                        </div>
                        {!collapsed && (
                          <span className="text-[12px] truncate flex-1 relative z-[1]">{gLbl.name}</span>
                        )}
                        {!collapsed && gApp.id === 'gmail' && gmailUnread > 0 && (
                          <span className="relative z-[1] px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[9px] font-bold">
                            {gmailUnread > 99 ? '99+' : gmailUnread}
                          </span>
                        )}
                      </button>

                      {!collapsed && (
                        <div className="win-raised absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 p-0.5 z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenGoogleWorkspace(gApp.url, gLbl.shortName, 'right');
                            }}
                            title={L(
                              `Abrir ${gLbl.name} en panel derecho (Vista dividida)`,
                              `Open ${gLbl.name} in right pane (Split view)`,
                            )}
                            className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                          >
                            <Columns2 size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenGoogleWorkspace(gApp.url, gLbl.shortName, undefined, true);
                            }}
                            title={L(`Abrir ${gLbl.name} en ventana externa`, `Open ${gLbl.name} in external window`)}
                            className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                          >
                            <ExternalLink size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* SECTION 2: ACTIVE EMBEDDED .EXE & QUICK WEBS */}
        {hasOpenSessions && (
          <div>
            {!collapsed && (
              <div className="px-1 mb-1 flex items-center justify-between">
                <span className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  {L('Abiertas', 'Open')} ({otherEmbeddedSessions.length + quickWebs.length})
                </span>
              </div>
            )}

            <div className={collapsed ? 'space-y-1' : 'win-sunken p-0.5 space-y-[1px]'}>
              {otherEmbeddedSessions.map((session) => {
                const isLeft = !showingSettings && activeItemId === session.id;
                const isRight = !showingSettings && splitEnabled && splitRightItemId === session.id;
                const isActive = isLeft || isRight;
                const otherBadge = windowBadgeByItem[session.id];

                return (
                  <div key={session.id} className="group relative">
                    <button
                      onClick={(e) => handleItemClick(e, session.id, () => onSelectItem(session.id))}
                      onDoubleClick={() => handleItemDoubleClick(session.id)}
                      title={`${session.title} (${L('integrada', 'embedded')})${
                        otherBadge
                          ? `\n${L(
                              `Abierta en ${otherBadge} · Doble clic para traer a esta ventana`,
                              `Open in ${otherBadge} · Double-click to bring to this window`,
                            )}`
                          : ''
                      }`}
                      className={`w-full flex items-center text-left relative cursor-pointer ${
                        collapsed ? 'win-toolbar-btn justify-center h-[30px] px-0' : 'gap-1.5 px-1.5 py-[4px]'
                      }`}
                      style={{
                        backgroundColor: isActive ? 'var(--bg-active)' : undefined,
                        color: isActive ? 'var(--text-on-active)' : 'var(--text-primary)',
                      }}
                    >
                      <IconGlyph
                        name={session.icon}
                        size={13}
                        style={{ color: isActive ? 'var(--text-on-active)' : session.color }}
                        className="shrink-0"
                      />
                      {!collapsed && (
                        <div className="min-w-0 flex-1 flex items-center gap-1 pr-10">
                          <span className={`text-[11.5px] truncate ${isActive ? 'font-bold' : ''}`}>
                            {session.title}
                          </span>
                          {otherBadge && (
                            <span
                              className="text-[8.5px] font-bold px-1 bg-emerald-600 text-white shrink-0"
                              title={L(
                                `Abierta en ${otherBadge} · Doble clic para traer a esta ventana`,
                                `Open in ${otherBadge} · Double-click to bring to this window`,
                              )}
                            >
                              {otherBadge}
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    {!collapsed && (
                      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 z-10">
                        <div className="win-raised hidden group-hover:flex items-center gap-0.5 p-0.5">
                          {otherBadge ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDockFromScreen(session.id);
                              }}
                              title={L('Traer a esta ventana (o doble clic)', 'Bring to this window (or double-click)')}
                              className="win-toolbar-btn w-4 h-4 flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                            >
                              <MonitorDown size={10} />
                            </button>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onSendToScreen(session.id);
                              }}
                              title={L('Enviar a otra pantalla', 'Send to another monitor')}
                              className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                            >
                              <MonitorUp size={10} />
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenInSplit(session.id);
                            }}
                            title={L('Abrir en panel derecho', 'Open in right pane')}
                            className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                          >
                            <Columns2 size={10} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDetachEmbedded(session.id);
                            }}
                            title={L('Desacoplar a ventana aparte', 'Detach to standalone window')}
                            className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                          >
                            <ExternalLink size={10} />
                          </button>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseEmbedded(session.id);
                          }}
                          title={L(`Cerrar ${session.title}`, `Close ${session.title}`)}
                          className="win-toolbar-btn w-[18px] h-[18px] flex items-center justify-center text-red-600 dark:text-red-400 hover:!bg-red-700 hover:!text-white cursor-pointer"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {quickWebs.map((qweb) => {
                const isLeft = !showingSettings && activeItemId === qweb.id;
                const isRight = !showingSettings && splitEnabled && splitRightItemId === qweb.id;
                const isActive = isLeft || isRight;
                const otherBadge = windowBadgeByItem[qweb.id];

                return (
                  <div key={qweb.id} className="group relative">
                    <button
                      onClick={(e) => handleItemClick(e, qweb.id, () => onSelectItem(qweb.id))}
                      onDoubleClick={() => handleItemDoubleClick(qweb.id)}
                      title={`${qweb.url}${
                        otherBadge
                          ? `\n${L(
                              `Abierta en ${otherBadge} · Doble clic para traer a esta ventana`,
                              `Open in ${otherBadge} · Double-click to bring to this window`,
                            )}`
                          : ''
                      }`}
                      className={`w-full flex items-center text-left relative cursor-pointer ${
                        collapsed ? 'win-toolbar-btn justify-center h-[30px] px-0' : 'gap-1.5 px-1.5 py-[4px]'
                      }`}
                      style={{
                        backgroundColor: isActive ? 'var(--bg-active)' : undefined,
                        color: isActive ? 'var(--text-on-active)' : 'var(--text-primary)',
                      }}
                    >
                      <Globe size={13} className="shrink-0" style={{ color: isActive ? 'var(--text-on-active)' : qweb.color }} />
                      {!collapsed && (
                        <div className="min-w-0 flex-1 flex items-center gap-1 pr-9">
                          <span className={`text-[11.5px] truncate ${isActive ? 'font-bold' : ''}`}>
                            {qweb.name}
                          </span>
                          {otherBadge && (
                            <span
                              className="text-[8.5px] font-bold px-1 bg-emerald-600 text-white shrink-0"
                              title={L(
                                `Abierta en ${otherBadge} · Doble clic para traer a esta ventana`,
                                `Open in ${otherBadge} · Double-click to bring to this window`,
                              )}
                            >
                              {otherBadge}
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    {!collapsed && (
                      <div className="win-raised absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 p-0.5 z-10">
                        {otherBadge ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDockFromScreen(qweb.id);
                            }}
                            title={L('Traer a esta ventana (o doble clic)', 'Bring to this window (or double-click)')}
                            className="win-toolbar-btn w-4 h-4 flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                          >
                            <MonitorDown size={10} />
                          </button>
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onSendToScreen(qweb.id);
                            }}
                            title={L('Enviar a otra pantalla', 'Send to another monitor')}
                            className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                          >
                            <MonitorUp size={10} />
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenInSplit(qweb.id);
                          }}
                          title={L('Abrir en panel derecho', 'Open in right pane')}
                          className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
                        >
                          <Columns2 size={10} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseQuickWeb(qweb.id);
                          }}
                          title={L('Cerrar', 'Close')}
                          className="win-toolbar-btn w-4 h-4 flex items-center justify-center hover:!bg-red-700 hover:!text-white"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SECTION 3: HERRAMIENTAS .EXE */}
        <div>
          {!collapsed && (
            <div className="px-1 mb-1 flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                {L('Herramientas .EXE', '.EXE Tools')}
              </span>
              <button
                onClick={() => onOpenSettings('tools')}
                title={L('Configurar o agregar .exe', 'Configure or add .exe')}
                className="win-toolbar-btn w-4 h-4 flex items-center justify-center"
              >
                <Plus size={11} />
              </button>
            </div>
          )}

          <div className="space-y-1">
            {tools.map((tool) => {
              const missing = !tool.exists;
              const isDude = tool.kind === 'thedude';
              const toolSessions = embeddedSessions.filter((s) => s.toolId === tool.id && s.status !== 'failed');
              const primarySession = toolSessions[0] ?? null;
              const runningOtherBadge = primarySession ? windowBadgeByItem[primarySession.id] : undefined;
              return (
                <div key={tool.id} className="group relative">
                  <button
                    onClick={(e) => {
                      if (missing) {
                        if (isDude && onConfigureToolDir) {
                          onConfigureToolDir(tool);
                        } else {
                          onOpenSettings('tools');
                        }
                      } else if (primarySession && !e.shiftKey) {
                        handleItemClick(e, primarySession.id, () => onSelectItem(primarySession.id));
                      } else {
                        onLaunchTool(tool.id, undefined, undefined, e.shiftKey);
                      }
                    }}
                    onDoubleClick={() => {
                      if (primarySession) handleItemDoubleClick(primarySession.id);
                    }}
                    title={
                      missing
                        ? isDude
                          ? L(
                              `${tool.name} — No encontrado. Clic para seleccionar el directorio de instalación.`,
                              `${tool.name} — Not found. Click to select installation directory.`,
                            )
                          : L(
                              `${tool.name} — Falta ruta. Clic para configurar.`,
                              `${tool.name} — Missing path. Click to configure.`,
                            )
                        : primarySession && runningOtherBadge
                          ? L(
                              `${tool.name} está abierto en ${runningOtherBadge} · Doble clic para traer a esta ventana`,
                              `${tool.name} is open in ${runningOtherBadge} · Double-click to bring to this window`,
                            )
                          : primarySession
                            ? L(
                                `${tool.name} está abierto (${toolSessions.length}) — clic para volver a la instancia · X para cerrar`,
                                `${tool.name} is open (${toolSessions.length}) — click to focus · X to close`,
                              )
                            : L(
                                `Abrir ${tool.name} integrada (Shift+clic para abrir externa)`,
                                `Open ${tool.name} embedded (Shift+click for external)`,
                              )
                    }
                    className={`win-btn w-full flex items-center text-left ${
                      primarySession ? 'win-btn-pressed font-bold' : ''
                    } ${collapsed ? 'justify-center h-[30px] px-0' : 'gap-2 px-2 py-[5px]'}`}
                  >
                    <span className="relative shrink-0" style={{ color: tool.color }}>
                      <IconGlyph name={tool.icon} size={14} />
                      {missing && <AlertTriangle size={9} className="absolute -top-1 -right-1 text-amber-500" />}
                    </span>
                    {!collapsed && (
                      <div className={`min-w-0 flex-1 flex items-center justify-between gap-1 ${primarySession ? 'pr-5' : ''}`}>
                        <span className="text-[11.5px] font-medium truncate">{tool.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {runningOtherBadge && (
                            <span className="text-[8.5px] font-bold px-1 bg-emerald-600 text-white">
                              {runningOtherBadge}
                            </span>
                          )}
                          {primarySession && (
                            <span className="text-[8.5px] font-bold px-1 bg-indigo-600 text-white">
                              {toolSessions.length > 1 ? `×${toolSessions.length}` : L('ACTIVO', 'ACTIVE')}
                            </span>
                          )}
                          {!primarySession && (
                            <span
                              className={`w-[7px] h-[7px] border border-black/40 group-hover:opacity-0 ${
                                missing ? 'bg-amber-400' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </button>

                  {!collapsed && primarySession && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        for (const s of toolSessions) onCloseEmbedded(s.id);
                      }}
                      title={L(`Cerrar ${tool.name} (${toolSessions.length})`, `Close ${tool.name} (${toolSessions.length})`)}
                      className="win-btn absolute right-1 top-1/2 -translate-y-1/2 w-[19px] h-[19px] flex items-center justify-center text-red-600 dark:text-red-400 hover:!bg-red-700 hover:!text-white cursor-pointer z-10"
                    >
                      <X size={10} />
                    </button>
                  )}

                  {!collapsed && !missing && !primarySession && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunchTool(tool.id, undefined, undefined, true);
                      }}
                      title={L(`Abrir ${tool.name} en ventana externa`, `Open ${tool.name} in external window`)}
                      className="win-btn absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex w-[19px] h-[19px] items-center justify-center"
                    >
                      <ExternalLink size={10} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 4: CONEXION RAPIDA IP (CLASSIC WIN95 GROUPBOX) */}
        {!collapsed && (
          <fieldset className="win-groupbox px-2 pb-2 pt-1 space-y-1.5">
            <legend className="px-1 text-[10.5px] font-bold text-[var(--text-primary)] flex items-center gap-1">
              <span>{L('Conexión rápida', 'Quick Connect')}</span>
              <button
                type="button"
                onClick={onOpenPalette}
                title={L('Equipos favoritos e historial (Ctrl+K)', 'Favorite hosts & history (Ctrl+K)')}
                className="win-toolbar-btn p-0.5 inline-flex items-center"
              >
                <Star size={10} className="text-amber-600" />
              </button>
            </legend>

            <form onSubmit={handleQuickSubmit}>
              <input
                type="text"
                value={quickIp}
                onChange={(e) => setQuickIp(e.target.value)}
                placeholder={L('Buscar en web, URL o IP...', 'Web search, URL or IP...')}
                className="win-sunken w-full h-[24px] px-1.5 text-[11.5px] font-mono outline-none text-[var(--text-primary)]"
              />
            </form>

            <div className="flex items-center gap-1">
              {winbox4 && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(winbox4.id, quickIp.trim())}
                  title={L(`Abrir en ${winbox4.name}`, `Open in ${winbox4.name}`)}
                  className="win-btn flex-1 h-[22px] text-[10.5px] font-bold"
                >
                  WB4
                </button>
              )}
              {winbox3 && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(winbox3.id, quickIp.trim())}
                  title={L(`Abrir en ${winbox3.name}`, `Open in ${winbox3.name}`)}
                  className="win-btn flex-1 h-[22px] text-[10.5px] font-bold"
                >
                  WB3
                </button>
              )}
              {putty && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(putty.id, quickIp.trim(), 'ssh')}
                  title={L(`Conectar SSH en ${putty.name}`, `Connect SSH in ${putty.name}`)}
                  className="win-btn flex-1 h-[22px] text-[10.5px] font-bold"
                >
                  SSH
                </button>
              )}
              {anydesk && (
                <button
                  type="button"
                  disabled={!quickIp.trim()}
                  onClick={() => onLaunchTool(anydesk.id, quickIp.trim())}
                  title={L(`Conectar por ${anydesk.name} (ID/Alias)`, `Connect via ${anydesk.name} (ID/Alias)`)}
                  className="win-btn flex-1 h-[22px] text-[10.5px] font-bold"
                >
                  AD
                </button>
              )}
              <button
                type="button"
                disabled={!quickIp.trim()}
                onClick={() => onOpenQuickWeb(quickIp.trim(), 'http')}
                title={L('Abrir dirección IP en pestaña Web', 'Open IP address in Web tab')}
                className="win-btn flex-1 h-[22px] text-[10.5px] font-bold"
              >
                Web
              </button>
            </div>
          </fieldset>
        )}

        {/* SECTION 5: TOOLS (PING / TRACERT / IP SCAN / DNS) */}
        {(() => {
          const isToolsLeft = !showingSettings && activeItemId === TOOLS_ITEM_ID;
          const isToolsRight = !showingSettings && splitEnabled && splitRightItemId === TOOLS_ITEM_ID;
          const isToolsActive = isToolsLeft || isToolsRight;
          const toolsOtherBadge = windowBadgeByItem[TOOLS_ITEM_ID];
          const toolsOtherHint = toolsOtherBadge
            ? `\n${L(
                `Abierta en ${toolsOtherBadge} · Doble clic para traer a esta ventana`,
                `Open in ${toolsOtherBadge} · Double-click to bring to this window`,
              )}`
            : '';

          return (
            <div className="group relative">
              <button
                type="button"
                onClick={(e) => handleItemClick(e, TOOLS_ITEM_ID, () => onOpenTools(quickIp.trim() || undefined))}
                onDoubleClick={() => handleItemDoubleClick(TOOLS_ITEM_ID)}
                title={
                  collapsed
                    ? `${L('Tools: Ping, Tracert, IP Scan, Puertos/DNS', 'Tools: Ping, Tracert, IP Scan, Ports/DNS')}${
                        toolsRunningCount > 0 ? L(` (${toolsRunningCount} en ejecución)`, ` (${toolsRunningCount} running)`) : ''
                      } (Ctrl+Shift+T)${toolsOtherHint}`
                    : `${L(
                        'Herramientas de red integradas: Ping, Tracert, IP Scan (Angry IP) y Puertos/DNS (Ctrl+Shift+T)',
                        'Built-in network tools: Ping, Tracert, IP Scan (Angry IP), and Ports/DNS (Ctrl+Shift+T)',
                      )}${toolsOtherHint}`
                }
                className={`win-btn w-full flex items-center text-left ${
                  isToolsActive ? 'win-btn-pressed font-bold' : ''
                } ${collapsed ? 'justify-center h-[32px] px-0' : 'gap-2 px-2 py-[6px]'}`}
                style={
                  isToolsActive
                    ? {
                        backgroundColor: 'var(--bg-active)',
                        color: 'var(--text-on-active)',
                      }
                    : undefined
                }
              >
                <span className="relative shrink-0" style={{ color: isToolsActive ? 'var(--text-on-active)' : '#0284c7' }}>
                  <Wrench size={14} />
                  {toolsRunningCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-[7px] h-[7px] rounded-full bg-emerald-500 border border-white animate-pulse" />
                  )}
                </span>

                {!collapsed && (
                  <div className="min-w-0 flex-1 flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold leading-tight flex items-center gap-1">
                        <span>Tools</span>
                        {splitEnabled && isToolsLeft && (
                          <span className="text-[8.5px] font-bold px-1 bg-yellow-300 text-black shrink-0">
                            {L('IZQ', 'L')}
                          </span>
                        )}
                        {splitEnabled && isToolsRight && (
                          <span className="text-[8.5px] font-bold px-1 bg-emerald-300 text-black shrink-0">
                            {L('DER', 'R')}
                          </span>
                        )}
                        {windowBadgeByItem[TOOLS_ITEM_ID] && (
                          <span className="text-[8.5px] font-bold px-1 bg-emerald-600 text-white shrink-0">
                            {windowBadgeByItem[TOOLS_ITEM_ID]}
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[9.5px] truncate"
                        style={{ opacity: isToolsActive ? 0.85 : 0.7 }}
                      >
                        Ping · IPScan · Whois · MAC
                      </div>
                    </div>

                    {toolsRunningCount > 0 && (
                      <span className="px-1 py-[1px] text-[9px] font-bold bg-emerald-600 text-white shrink-0 group-hover:opacity-0">
                        {toolsRunningCount} ON
                      </span>
                    )}
                  </div>
                )}
              </button>

              {!collapsed && (
                <div className="absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5">
                  {windowBadgeByItem[TOOLS_ITEM_ID] ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDockFromScreen(TOOLS_ITEM_ID);
                      }}
                      title={L('Traer Tools a esta ventana (o doble clic)', 'Bring Tools to this window (or double-click)')}
                      className="win-btn w-[20px] h-[20px] flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                    >
                      <MonitorDown size={11} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendToScreen(TOOLS_ITEM_ID);
                      }}
                      title={L('Abrir Tools en otra pantalla', 'Open Tools on another monitor')}
                      className="win-btn w-[20px] h-[20px] flex items-center justify-center"
                    >
                      <MonitorUp size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenInSplit(TOOLS_ITEM_ID);
                    }}
                    title={L('Abrir Tools en panel derecho (Vista dividida)', 'Open Tools in right pane (Split view)')}
                    className="win-btn w-[20px] h-[20px] flex items-center justify-center"
                  >
                    <Columns2 size={11} />
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Footer WinBox Buttons */}
      <div className="shrink-0 p-1.5 border-t flex items-center gap-1" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
        <button
          onClick={() => onOpenSettings('webs')}
          title={L('Configuración general', 'General settings')}
          className={`win-btn flex-1 h-[26px] flex items-center justify-center gap-1.5 text-[11.5px] ${
            showingSettings ? 'win-btn-pressed font-bold' : ''
          }`}
        >
          <Settings size={13} />
          {!collapsed && <span>{L('Ajustes', 'Settings')}</span>}
        </button>

        {!collapsed && (
          <button
            onClick={() => onOpenSettings('vault')}
            title={L('Perfiles de contraseñas y Google', 'Password profiles & Google')}
            className="win-btn h-[26px] px-2 flex items-center justify-center gap-1 text-[11.5px]"
          >
            <KeyRound size={12} />
            <span>{L('Claves', 'Vault')}</span>
          </button>
        )}
      </div>
    </aside>
  );
});
