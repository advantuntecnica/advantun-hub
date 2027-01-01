import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeftRight, ExternalLink, Loader2, MonitorUp, RotateCw, X } from 'lucide-react';
import { getThemeFullName, normalizeLanguage, tr } from '../../shared/i18n';
import {
  GOOGLE_HUB_ITEM_ID,
  GOOGLE_WORKSPACE_TOOL_ID,
  TOOLS_ITEM_ID,
  isDarkTheme,
  type AppConfig,
  type AppTheme,
  type AppToastEvent,
  type EmbeddedSession,
  type FindResultEvent,
  type GoogleOAuthStatus,
  type LayoutRect,
  type LocalToolItem,
  type MultiScreenSnapshot,
  type NetToolTab,
  type SubTabsSnapshot,
  type VaultEntrySummary,
  type ViewportLayout,
  type WebAppItem,
  type WebRuntimeState,
} from '../../shared/types';
import { I18nProvider } from '../utils/i18n';
import { applyCustomThemeCssVars } from '../utils/customTheme';
import { netToolsStore } from '../utils/netToolsStore';
import { FindBar } from './FindBar';
import { IconGlyph } from './IconGlyph';
import { PaneErrorView } from './PaneErrorView';
import type { SettingsTab, VaultSettingsSubTab } from './SettingsView';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { TabBar } from './TabBar';
import { TopBar } from './TopBar';

const CommandPalette = lazy(() => import('./CommandPalette').then((m) => ({ default: m.CommandPalette })));
const GoogleHubView = lazy(() => import('./GoogleHubView').then((m) => ({ default: m.GoogleHubView })));
const MultiScreenModal = lazy(() => import('./MultiScreenModal').then((m) => ({ default: m.MultiScreenModal })));
const NetToolsView = lazy(() => import('./NetToolsView').then((m) => ({ default: m.NetToolsView })));
const SettingsView = lazy(() => import('./SettingsView').then((m) => ({ default: m.SettingsView })));

const THEME_CYCLE: AppTheme[] = ['win95', 'win95-dark', 'dark', 'light', 'custom'];

function rectFromElement(el: HTMLElement | null): LayoutRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 4 || r.height <= 4) return null;
  return {
    x: Math.round(r.x),
    y: Math.round(r.y),
    width: Math.round(r.width),
    height: Math.round(r.height),
  };
}

function sameRect(a: LayoutRect | null, b: LayoutRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

interface SecondaryWindowProps {
  windowId: string;
}

export const SecondaryWindow: React.FC<SecondaryWindowProps> = ({ windowId }) => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [multiSnap, setMultiSnap] = useState<MultiScreenSnapshot | null>(null);
  const [webStates, setWebStates] = useState<Record<string, WebRuntimeState>>({});
  const [quickWebs, setQuickWebs] = useState<WebAppItem[]>([]);
  const [subTabs, setSubTabs] = useState<SubTabsSnapshot>({ tabsByParent: {}, activeByParent: {} });
  const [embeddedSessions, setEmbeddedSessions] = useState<EmbeddedSession[]>([]);
  const [googleBrowserLabel, setGoogleBrowserLabel] = useState('Edge');
  const [customVaultCount, setCustomVaultCount] = useState(0);
  const [matchingCsvEntries, setMatchingCsvEntries] = useState<VaultEntrySummary[]>([]);
  const [vaultRefreshTick, setVaultRefreshTick] = useState(0);
  const [vaultPopupOpen, setVaultPopupOpen] = useState(false);

  // Estado local independiente por ventana (sidebar, modales, ajustes, búsqueda)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('webs');
  const [vaultSettingsSubTab, setVaultSettingsSubTab] = useState<VaultSettingsSubTab>('custom');
  const [showPalette, setShowPalette] = useState(false);
  const [showMultiScreen, setShowMultiScreen] = useState(false);

  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<FindResultEvent | null>(null);
  const [toast, setToast] = useState<AppToastEvent | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [showRemindersPopup, setShowRemindersPopup] = useState(false);
  const [remindersNowTick, setRemindersNowTick] = useState(() => Date.now());

  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [dragRatio, setDragRatio] = useState(0.5);
  const [googleApiStatus, setGoogleApiStatus] = useState<GoogleOAuthStatus | null>(null);

  const toolsRunningCount = useSyncExternalStore(netToolsStore.subscribe, netToolsStore.getRunningCount);

  const viewportRef = useRef<HTMLDivElement>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const lastLayoutRef = useRef<ViewportLayout | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    netToolsStore.ensureInitialized();
    void window.hubAPI.googleApiGetStatus().then(setGoogleApiStatus);
    const id = window.setInterval(() => setRemindersNowTick(Date.now()), 30_000);
    const unsubG = window.hubAPI.onGoogleApiStatusUpdated(setGoogleApiStatus);
    return () => {
      window.clearInterval(id);
      unsubG();
    };
  }, []);

  const showToast = useCallback((nextToast: AppToastEvent) => {
    setToast(nextToast);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const duration = nextToast.actionLabel || nextToast.type === 'error' || nextToast.type === 'warning' ? 8000 : 4500;
    toastTimerRef.current = window.setTimeout(() => {
      setToast((cur) => (cur?.id === nextToast.id ? null : cur));
    }, duration);
  }, []);

  useEffect(() => {
    let mounted = true;
    window.hubAPI.multiBootstrap().then((boot) => {
      if (!mounted) return;
      setConfig(boot.config);
      setMultiSnap(boot.multiSnap);
      const me = boot.multiSnap.windows.find((w) => w.id === windowId);
      if (me) setDragRatio(me.splitRatio || 0.5);
      setWebStates(boot.webStates);
      setQuickWebs(boot.quickWebs);
      setSubTabs(boot.subTabs);
      setEmbeddedSessions(boot.embeddedSessions);
      setCustomVaultCount(boot.customVaultCount);
      if (boot.googleBrowserLabel) setGoogleBrowserLabel(boot.googleBrowserLabel);
    });

    const unsubCfg = window.hubAPI.onConfigUpdated(setConfig);
    const unsubMulti = window.hubAPI.onMultiScreenUpdated((snap) => {
      setMultiSnap(snap);
      const me = snap.windows.find((w) => w.id === windowId);
      if (me) setDragRatio(me.splitRatio || 0.5);
    });
    const unsubWeb = window.hubAPI.onWebStateUpdated((st) => {
      setWebStates((prev) => ({ ...prev, [st.id]: st }));
    });
    const unsubRemoved = window.hubAPI.onWebStateRemoved((id) => {
      setWebStates((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    });
    const unsubQuick = window.hubAPI.onQuickWebsUpdated(setQuickWebs);
    const unsubSub = window.hubAPI.onSubTabsUpdated(setSubTabs);
    const unsubEmb = window.hubAPI.onEmbeddedSessionsUpdated(setEmbeddedSessions);
    const unsubFind = window.hubAPI.onFindResult(setFindResult);
    const unsubToast = window.hubAPI.onToast(showToast);
    const unsubVault = window.hubAPI.onVaultUpdated(() => setVaultRefreshTick((n) => n + 1));
    const unsubCustomVault = window.hubAPI.onCustomVaultUpdated((list) => setCustomVaultCount(list.length));
    const unsubPopup = window.hubAPI.onVaultPopupStateChange(setVaultPopupOpen);
    const unsubRemindersPopup = window.hubAPI.onRemindersPopupStateChange(setShowRemindersPopup);

    return () => {
      mounted = false;
      unsubCfg();
      unsubMulti();
      unsubWeb();
      unsubRemoved();
      unsubQuick();
      unsubSub();
      unsubEmb();
      unsubFind();
      unsubToast();
      unsubVault();
      unsubCustomVault();
      unsubPopup();
      unsubRemindersPopup();
    };
  }, [windowId, showToast]);

  const hasConfig = Boolean(config);
  useEffect(() => {
    if (!hasConfig) return;
    window.hubAPI
      .getGoogleBrowserInfo()
      .then((info) => {
        if (info.shortName) setGoogleBrowserLabel(info.shortName);
      })
      .catch(() => {});
  }, [hasConfig, config?.googleBrowserEngine]);

  useEffect(() => {
    if (!config) return;
    const html = document.documentElement;
    for (const t of THEME_CYCLE) html.classList.remove(`theme-${t}`);
    html.classList.remove('dark');
    html.classList.add(`theme-${config.theme}`);
    html.classList.add('ui-experimental');
    html.lang = normalizeLanguage(config.language);
    applyCustomThemeCssVars(config.theme, config.customTheme, config.uiRadiusPx);
    if (isDarkTheme(config.theme, config.customTheme)) html.classList.add('dark');
  }, [config]);

  const winState = useMemo(
    () => multiSnap?.windows.find((w) => w.id === windowId) ?? null,
    [multiSnap, windowId],
  );
  const allWebs = useMemo(() => [...(config?.webs ?? []), ...quickWebs], [config?.webs, quickWebs]);

  const resolveActiveTabId = useCallback(
    (parentWebId: string | null): string | null => {
      if (!parentWebId) return null;
      const selected = subTabs.activeByParent[parentWebId];
      if (!selected || selected === parentWebId) return parentWebId;
      const list = subTabs.tabsByParent[parentWebId] ?? [];
      return list.some((t) => t.id === selected) ? selected : parentWebId;
    },
    [subTabs],
  );

  const leftId = winState?.activeItemId ?? null;
  const rightId =
    winState?.splitEnabled && winState.splitRightItemId && winState.splitRightItemId !== leftId
      ? winState.splitRightItemId
      : null;

  const leftWeb = useMemo(() => allWebs.find((w) => w.id === leftId) ?? null, [allWebs, leftId]);
  const leftEffectiveWebId = leftWeb ? resolveActiveTabId(leftWeb.id) : null;
  const leftEmbedded = useMemo(() => embeddedSessions.find((s) => s.id === leftId) ?? null, [embeddedSessions, leftId]);
  const leftIsTools = leftId === TOOLS_ITEM_ID;
  const leftIsGoogleHub = leftId === GOOGLE_HUB_ITEM_ID;

  const rightWeb = useMemo(() => allWebs.find((w) => w.id === rightId) ?? null, [allWebs, rightId]);
  const rightEffectiveWebId = rightWeb ? resolveActiveTabId(rightWeb.id) : null;
  const rightEmbedded = useMemo(() => embeddedSessions.find((s) => s.id === rightId) ?? null, [embeddedSessions, rightId]);
  const rightIsTools = rightId === TOOLS_ITEM_ID;
  const rightIsGoogleHub = rightId === GOOGLE_HUB_ITEM_ID;

  const hasRightPane = Boolean(winState?.splitEnabled && (rightWeb || rightEmbedded || rightIsTools || rightIsGoogleHub));
  const leftState = leftEffectiveWebId ? webStates[leftEffectiveWebId] ?? null : null;
  const rightState = rightEffectiveWebId ? webStates[rightEffectiveWebId] ?? null : null;

  const focusedPane = winState?.focusedPane === 'right' && hasRightPane ? 'right' : 'left';
  const focusedWeb = focusedPane === 'right' ? rightWeb : leftWeb;
  const focusedEffectiveWebId = focusedPane === 'right' ? rightEffectiveWebId : leftEffectiveWebId;
  const focusedEmbedded = focusedPane === 'right' ? rightEmbedded : leftEmbedded;
  const focusedIsTools = focusedPane === 'right' ? rightIsTools : leftIsTools;
  const focusedState = focusedEffectiveWebId ? webStates[focusedEffectiveWebId] ?? null : null;

  const extraWindowCount = useMemo(
    () => (multiSnap?.windows ?? []).filter((w) => !w.isMain).length,
    [multiSnap],
  );

  // Badges y ventana dueña de ítems abiertos en OTRAS ventanas (incluye V1 principal y otras V2/V3)
  const otherWindowByItem = useMemo(() => {
    const map: Record<string, { windowId: string; badge: string }> = {};
    for (const w of multiSnap?.windows ?? []) {
      if (w.id === windowId) continue;
      if (w.isMain) {
        if (w.activeItemId) {
          map[w.activeItemId] = { windowId: 'main', badge: 'V1' };
        }
        if (w.splitEnabled && w.splitRightItemId) {
          map[w.splitRightItemId] = { windowId: 'main', badge: 'V1' };
        }
      } else {
        for (const itemId of w.items) {
          map[itemId] = { windowId: w.id, badge: `V${w.index}` };
        }
      }
    }
    return map;
  }, [multiSnap, windowId]);

  const windowBadgeByItem = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [itemId, info] of Object.entries(otherWindowByItem)) {
      map[itemId] = info.badge;
    }
    return map;
  }, [otherWindowByItem]);

  const activeUrlForCsv = focusedState?.url || focusedWeb?.url || '';
  useEffect(() => {
    if (!activeUrlForCsv || focusedEmbedded || focusedIsTools) {
      setMatchingCsvEntries([]);
      return;
    }
    let alive = true;
    window.hubAPI
      .vaultFindForUrl(activeUrlForCsv)
      .then((matches) => {
        if (alive) setMatchingCsvEntries(matches);
      })
      .catch(() => {
        if (alive) setMatchingCsvEntries([]);
      });
    return () => {
      alive = false;
    };
  }, [activeUrlForCsv, focusedEmbedded, focusedIsTools, vaultRefreshTick]);

  const overlayActive = showSettings || showPalette || showMultiScreen || isDraggingSplit;

  const sendLayoutNow = useCallback(() => {
    if (!config || !winState) return;
    const windowWidth = Math.round(window.innerWidth);
    const windowHeight = Math.round(window.innerHeight);
    const next: ViewportLayout = overlayActive
      ? { visible: false, left: null, right: null, windowWidth, windowHeight }
      : {
          visible: true,
          left: rectFromElement(leftPaneRef.current),
          right: hasRightPane ? rectFromElement(rightPaneRef.current) : null,
          windowWidth,
          windowHeight,
        };

    const prev = lastLayoutRef.current;
    if (
      prev &&
      prev.visible === next.visible &&
      prev.windowWidth === next.windowWidth &&
      prev.windowHeight === next.windowHeight &&
      sameRect(prev.left, next.left) &&
      sameRect(prev.right, next.right)
    ) {
      return;
    }
    lastLayoutRef.current = next;
    window.hubAPI.multiUpdateWindowLayout(windowId, next);
  }, [config, winState, overlayActive, hasRightPane, windowId]);

  const scheduleSyncLayout = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      sendLayoutNow();
    });
  }, [sendLayoutNow]);

  useEffect(() => {
    sendLayoutNow();
    const raf = window.requestAnimationFrame(sendLayoutNow);
    const observer = new ResizeObserver(scheduleSyncLayout);
    if (viewportRef.current) observer.observe(viewportRef.current);
    if (leftPaneRef.current) observer.observe(leftPaneRef.current);
    if (rightPaneRef.current) observer.observe(rightPaneRef.current);
    window.addEventListener('resize', scheduleSyncLayout);
    return () => {
      window.cancelAnimationFrame(raf);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      observer.disconnect();
      window.removeEventListener('resize', scheduleSyncLayout);
    };
  }, [
    sendLayoutNow,
    scheduleSyncLayout,
    showFind,
    sidebarCollapsed,
    hasRightPane,
    dragRatio,
    leftId,
    rightId,
    subTabs,
    config?.uiZoom,
    config?.experimentalLayout,
  ]);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const container = viewportRef.current;
      if (!container) return;
      const r = container.getBoundingClientRect();
      setDragRatio(Math.max(0.25, Math.min(0.75, (e.clientX - r.left) / r.width)));
    };
    const onUp = () => {
      setIsDraggingSplit(false);
      window.hubAPI.multiSetWindowSplitRatio(windowId, dragRatio);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingSplit, dragRatio, windowId]);

  const saveConfig = useCallback(async (partial: Partial<AppConfig>) => {
    const next = await window.hubAPI.saveConfig(partial);
    setConfig(next);
  }, []);

  const handleCycleTheme = useCallback(() => {
    if (!config) return;
    const lang = normalizeLanguage(config.language);
    const idx = THEME_CYCLE.indexOf(config.theme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    saveConfig({ theme: next });
    showToast({
      id: `theme-${Date.now()}`,
      type: 'info',
      title: tr(lang, 'Tema visual', 'Visual theme'),
      message: getThemeFullName(next, lang),
    });
  }, [config, saveConfig, showToast]);

  const handleChangeUiZoom = useCallback(
    (action: 'in' | 'out' | 'reset') => {
      if (!config) return;
      const cur = config.uiZoom ?? 1;
      const next =
        action === 'reset'
          ? 1
          : Math.round(Math.max(0.7, Math.min(1.5, cur + (action === 'in' ? 0.1 : -0.1))) * 100) / 100;
      if (next !== cur) {
        saveConfig({ uiZoom: next });
      }
    },
    [config, saveConfig],
  );

  const handleSelectItem = useCallback(
    async (itemId: string) => {
      setShowSettings(false);
      setShowPalette(false);
      setShowMultiScreen(false);
      const otherOwner = otherWindowByItem[itemId];
      if (otherOwner) {
        if (otherOwner.windowId === 'main') {
          window.hubAPI.multiFocusWindow('main');
        } else {
          await window.hubAPI.multiMoveItemToWindow(itemId, otherOwner.windowId);
        }
        return;
      }
      await window.hubAPI.multiSetWindowActive(windowId, itemId);
    },
    [windowId, otherWindowByItem],
  );

  const handleOpenTools = useCallback(
    async (prefillTarget?: string) => {
      if (prefillTarget) {
        netToolsStore.prefillTarget(prefillTarget);
      }
      await handleSelectItem(TOOLS_ITEM_ID);
    },
    [handleSelectItem],
  );

  const handleOpenToolsTab = useCallback(
    async (tab: NetToolTab, target?: string) => {
      if (target) netToolsStore.jumpAndRun(tab, target);
      else netToolsStore.setActiveTab(tab);
      await handleSelectItem(TOOLS_ITEM_ID);
    },
    [handleSelectItem],
  );

  const handleOpenInSplit = useCallback(
    async (itemId: string) => {
      setShowSettings(false);
      setShowPalette(false);
      setShowMultiScreen(false);
      await window.hubAPI.multiSetWindowSplit(windowId, true, itemId);
    },
    [windowId],
  );

  const handleSendToScreen = useCallback(async (itemId: string) => {
    setShowSettings(false);
    setShowPalette(false);
    setShowMultiScreen(false);
    await window.hubAPI.multiOpenItemInNewWindow(itemId);
  }, []);

  const handleDockFromScreen = useCallback(
    async (itemId: string) => {
      setShowSettings(false);
      setShowPalette(false);
      setShowMultiScreen(false);
      await window.hubAPI.multiMoveItemToWindow(itemId, windowId);
    },
    [windowId],
  );

  const handleLaunchTool = useCallback(
    (toolId: string, target?: string, protocol?: 'ssh' | 'telnet', external?: boolean) => {
      const hadOverlay = showSettings || showPalette || showMultiScreen;
      setShowSettings(false);
      setShowPalette(false);
      setShowMultiScreen(false);
      const run = () => {
        window.hubAPI.launchTool({ toolId, target, protocol, external }).catch(() => {});
      };
      if (hadOverlay) {
        window.requestAnimationFrame(() => window.requestAnimationFrame(run));
      } else {
        run();
      }
    },
    [showSettings, showPalette, showMultiScreen],
  );

  const handleConfigureToolDir = useCallback(
    async (tool: LocalToolItem) => {
      if (!config) return;
      const lang = normalizeLanguage(config.language);
      const res = await window.hubAPI.pickToolDirectory(tool.kind);
      if (res.canceled) return;
      if (res.ok && res.path) {
        const nextTools = config.tools.map((t) => (t.id === tool.id ? { ...t, path: res.path! } : t));
        await saveConfig({ tools: nextTools });
        showToast({
          id: `tool-dir-${Date.now()}`,
          type: 'success',
          title: tr(lang, `${tool.name} configurado`, `${tool.name} configured`),
          message: res.path,
        });
      } else {
        showToast({
          id: `tool-dir-err-${Date.now()}`,
          type: 'warning',
          title: tr(lang, `No se encontró ${tool.name}`, `${tool.name} not found`),
          message: res.error,
          actionLabel: tr(lang, 'Abrir Ajustes', 'Open Settings'),
          actionType: 'open-settings',
        });
      }
    },
    [config, saveConfig, showToast],
  );

  const handleOpenQuickWeb = useCallback((address: string, protocol: 'http' | 'https' = 'http') => {
    setShowSettings(false);
    setShowPalette(false);
    setShowMultiScreen(false);
    window.hubAPI.openQuickWeb(address, protocol).catch(() => {});
  }, []);

  const handleOpenGoogleWorkspace = useCallback(
    (url?: string, label?: string, pane?: 'left' | 'right', external?: boolean, newTab?: boolean) => {
      const hadOverlay = showSettings || showPalette || showMultiScreen;
      setShowSettings(false);
      setShowPalette(false);
      setShowMultiScreen(false);
      const launch = () => {
        window.hubAPI.openGoogleWorkspace({ url, label, pane, external, newTab }).catch(() => {});
      };
      if (hadOverlay) {
        window.requestAnimationFrame(() => window.requestAnimationFrame(launch));
      } else {
        launch();
      }
    },
    [showSettings, showPalette, showMultiScreen],
  );

  const handleCloseAllGoogle = useCallback(() => {
    window.hubAPI.closeAllGoogleWorkspace().catch(() => {});
  }, []);

  const handleOpenSettings = useCallback((tab: SettingsTab = 'webs', subTab?: VaultSettingsSubTab) => {
    setSettingsTab(tab);
    if (subTab) setVaultSettingsSubTab(subTab);
    setShowPalette(false);
    setShowMultiScreen(false);
    setShowFind(false);
    setShowSettings(true);
  }, []);

  const handleCloseFind = useCallback(() => {
    setShowFind(false);
    setFindQuery('');
    setFindResult(null);
    if (focusedEffectiveWebId) window.hubAPI.stopFindInWeb(focusedEffectiveWebId);
  }, [focusedEffectiveWebId]);

  const handleFindChange = useCallback(
    (val: string) => {
      setFindQuery(val);
      if (!focusedEffectiveWebId) return;
      if (!val) {
        setFindResult(null);
        window.hubAPI.stopFindInWeb(focusedEffectiveWebId);
      } else {
        window.hubAPI.findInWeb(focusedEffectiveWebId, val, { forward: true, findNext: false });
      }
    },
    [focusedEffectiveWebId],
  );

  const handleShortcut = useCallback(
    (action: string) => {
      if (!config) return;
      if (action.startsWith('web-index:')) {
        const idx = Number(action.split(':')[1]);
        const target = config.webs[idx];
        if (target) handleSelectItem(target.id);
        return;
      }
      if (action.startsWith('open-tools:')) {
        const parts = action.split(':');
        const tab = (parts[1] as NetToolTab) || 'ping';
        const target = parts.slice(2).join(':').trim();
        handleOpenToolsTab(tab, target || undefined);
        return;
      }
      if (action.startsWith('open-settings:')) {
        const rawTab = action.split(':')[1] || 'webs';
        if (rawTab === 'vault-custom') handleOpenSettings('vault', 'custom');
        else if (rawTab === 'vault-csv') handleOpenSettings('vault', 'csv');
        else handleOpenSettings(rawTab as SettingsTab);
        return;
      }
      if (action === 'command-palette') {
        setShowFind(false);
        setShowMultiScreen(false);
        setShowPalette((prev) => !prev);
        return;
      }
      if (action === 'multi-screen') {
        setShowFind(false);
        setShowPalette(false);
        setShowSettings(false);
        setShowMultiScreen((prev) => !prev);
        return;
      }
      if (action === 'toggle-split') {
        window.hubAPI.multiSetWindowSplit(windowId, !winState?.splitEnabled);
        return;
      }
      if (action === 'toggle-sidebar') {
        setSidebarCollapsed((prev) => !prev);
        return;
      }
      if (action === 'find') {
        if (!showSettings && !showPalette && focusedWeb) setShowFind(true);
      }
    },
    [config, focusedWeb, handleOpenSettings, handleOpenToolsTab, handleSelectItem, showPalette, showSettings, winState?.splitEnabled, windowId],
  );

  useEffect(() => window.hubAPI.onShortcut(handleShortcut), [handleShortcut]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!config) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        if (showMultiScreen) { e.preventDefault(); setShowMultiScreen(false); return; }
        if (showPalette) { e.preventDefault(); setShowPalette(false); return; }
        if (showFind) { e.preventDefault(); handleCloseFind(); return; }
        if (showSettings) { e.preventDefault(); setShowSettings(false); return; }
      }
      if (e.key === 'F5' && focusedEffectiveWebId && !showSettings) {
        e.preventDefault();
        window.hubAPI.webAction(focusedEffectiveWebId, e.shiftKey || ctrl ? 'hard-reload' : 'reload');
        return;
      }
      if (ctrl && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (!e.shiftKey && /^[1-9]$/.test(lower)) {
          e.preventDefault();
          handleShortcut(`web-index:${Number(lower) - 1}`);
        } else if (!e.shiftKey && lower === 'k') {
          e.preventDefault();
          handleShortcut('command-palette');
        } else if (e.shiftKey && lower === 't') {
          e.preventDefault();
          handleOpenTools();
        } else if (!e.shiftKey && lower === 't' && focusedWeb && !showSettings) {
          e.preventDefault();
          window.hubAPI.openSubTab(focusedWeb.id);
        } else if (
          !e.shiftKey &&
          lower === 'w' &&
          focusedWeb &&
          focusedEffectiveWebId &&
          focusedEffectiveWebId !== focusedWeb.id &&
          !showSettings
        ) {
          e.preventDefault();
          window.hubAPI.closeSubTab(focusedWeb.id, focusedEffectiveWebId);
        } else if (!e.shiftKey && e.key === '\\') {
          e.preventDefault();
          handleShortcut('toggle-split');
        } else if (e.shiftKey && lower === 'm') {
          e.preventDefault();
          handleShortcut('multi-screen');
        } else if (e.shiftKey && lower === 'b') {
          e.preventDefault();
          handleShortcut('toggle-sidebar');
        } else if (!e.shiftKey && lower === 'f') {
          e.preventDefault();
          handleShortcut('find');
        } else if (!e.shiftKey && lower === 'r' && focusedEffectiveWebId && !showSettings) {
          e.preventDefault();
          window.hubAPI.webAction(focusedEffectiveWebId, 'reload');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [config, focusedEffectiveWebId, focusedWeb, handleCloseFind, handleOpenTools, handleShortcut, showFind, showMultiScreen, showPalette, showSettings]);

  const handleToastAction = useCallback(
    (t: AppToastEvent) => {
      if (t.actionType === 'show-in-folder' && t.actionPayload) {
        window.hubAPI.showItemInFolder(t.actionPayload);
      } else if (t.actionType === 'open-path' && t.actionPayload) {
        window.hubAPI.openPath(t.actionPayload);
      } else if (t.actionType === 'open-settings') {
        handleOpenSettings('tools');
      } else if (t.actionType === 'focus-web' && t.actionPayload) {
        handleSelectItem(t.actionPayload);
      } else if (t.actionType === 'open-google-workspace') {
        handleOpenGoogleWorkspace(t.actionPayload);
      } else if (t.actionType === 'open-reminders') {
        void window.hubAPI.remindersPopupOpen();
      }
      setToast(null);
    },
    [handleOpenGoogleWorkspace, handleOpenSettings, handleSelectItem],
  );

  const handleSaveQuickHost = useCallback(
    async (address: string) => {
      if (!config) return;
      const preferred = /^https?:\/\//i.test(address) ? '__web__' : config.tools[0]?.id || 'winbox4';
      const next = [
        { id: `host-${Date.now()}`, label: address, address, toolId: preferred },
        ...config.savedHosts,
      ];
      await saveConfig({ savedHosts: next });
      const lang = normalizeLanguage(config.language);
      showToast({
        id: `host-saved-${Date.now()}`,
        type: 'success',
        title: tr(lang, 'Equipo guardado', 'Host saved'),
        message: tr(lang, `${address} se agregó a tus favoritos.`, `${address} was added to your favorites.`),
      });
    },
    [config, saveConfig, showToast],
  );

  if (!config || !winState) {
    return (
      <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: 'var(--bg-app)' }}>
        <Loader2 size={20} className="animate-spin" />
      </div>
    );
  }

  const lang = normalizeLanguage(config.language);
  const L = (es: string, en: string) => tr(lang, es, en);
  const loadedCount = config.webs.filter((w) => webStates[w.id]?.loaded).length;
  const isDark = isDarkTheme(config.theme);
  const optionStyle = {
    backgroundColor: isDark ? '#1f2124' : '#ffffff',
    color: isDark ? '#e8eaed' : '#000000',
  };

  const displays = multiSnap?.displays ?? [];
  const nextDisplay =
    displays.length > 1
      ? displays[(displays.findIndex((d) => d.id === winState.displayId) + 1) % displays.length]
      : null;

  const renderEmbeddedPlaceholder = (session: EmbeddedSession) => {
    if (session.status === 'failed') {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
          <IconGlyph name={session.icon} size={28} style={{ color: session.color }} />
          <div className="text-xs font-bold text-[var(--text-primary)]">
            {L(
              `No se pudo embeber ${session.toolName} dentro de la ventana`,
              `Could not embed ${session.toolName} inside the window`,
            )}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] max-w-sm">
            {session.error ||
              L('Puedes abrirla directamente como ventana independiente.', 'You can open it directly as a standalone window.')}
          </div>
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => {
                window.hubAPI.closeEmbeddedSession(session.id);
                if (session.toolId === GOOGLE_WORKSPACE_TOOL_ID) {
                  handleOpenGoogleWorkspace(session.target, undefined, undefined, true);
                } else {
                  handleLaunchTool(session.toolId, session.target, undefined, true);
                }
              }}
              className="win-btn h-7 px-3 text-xs font-bold flex items-center gap-1.5"
            >
              <ExternalLink size={12} />
              {L('Abrir en ventana externa', 'Open in external window')}
            </button>
            <button
              onClick={() => window.hubAPI.closeEmbeddedSession(session.id)}
              className="win-btn h-7 px-3 text-xs"
            >
              {L('Cerrar', 'Close')}
            </button>
          </div>
        </div>
      );
    }

    if (session.status === 'starting') {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
          <Loader2 size={20} className="animate-spin" style={{ color: session.color }} />
          <span className="text-xs font-medium">{L(`Iniciando ${session.title}...`, `Starting ${session.title}...`)}</span>
        </div>
      );
    }

    return (
      <div
        onClick={() => window.hubAPI.focusEmbeddedSession(session.id)}
        className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-muted)] cursor-pointer"
        style={{ backgroundColor: 'var(--bg-app)' }}
      >
        <IconGlyph name={session.icon} size={26} style={{ color: session.color }} />
        <span className="text-xs font-bold text-[var(--text-primary)]">{session.title}</span>
        <span className="text-[11px]">
          {L('Haz clic aquí para traer la ventana al frente', 'Click here to bring the window to front')}
        </span>
      </div>
    );
  };

  return (
    <I18nProvider language={lang}>
      <div
        className="win-window-frame relative z-[1] w-full h-full flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
      >
        {/* FULL INDEPENDENT TOP BAR */}
        <TopBar
          activeWeb={focusedWeb}
          activeEmbedded={focusedEmbedded}
          activeTools={focusedIsTools}
          activeState={focusedState}
          matchingVaultEntries={matchingCsvEntries}
          vaultCount={customVaultCount}
          vaultPopupOpen={vaultPopupOpen}
          extraWindowCount={extraWindowCount}
          showingMultiScreen={showMultiScreen}
          sidebarCollapsed={sidebarCollapsed}
          splitEnabled={winState.splitEnabled}
          soundEnabled={config.notificationSoundEnabled}
          companionEnabled={config.companionEnabled !== false}
          companionCharacter={config.companionCharacter || 'clippy'}
          theme={config.theme}
          uiZoom={config.uiZoom ?? 1}
          isMaximized={winState.isMaximized}
          showingSettings={showSettings}
          experimentalLayout={true}
          windowBadge={`V${winState.index} · P${winState.displayIndex}`}
          nextDisplayLabel={nextDisplay ? `P${nextDisplay.index}` : undefined}
          onMoveToNextDisplay={
            nextDisplay
              ? () => window.hubAPI.multiMoveWindowToDisplay(windowId, nextDisplay.id, true)
              : undefined
          }
          onDockWindow={() => window.hubAPI.multiCloseWindow(windowId)}
          onMinimizeWindow={() => window.hubAPI.multiWindowMinimize(windowId)}
          onToggleMaximizeWindow={() => window.hubAPI.multiWindowToggleMaximize(windowId)}
          onCloseWindow={() => window.hubAPI.multiCloseWindow(windowId)}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
          onBack={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'back')}
          onForward={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'forward')}
          onReload={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'reload')}
          onStop={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'stop')}
          onHome={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'home')}
          onOpenExternal={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'open-external')}
          onToggleFind={() => (showFind ? handleCloseFind() : focusedWeb && setShowFind(true))}
          onToggleSplit={() => window.hubAPI.multiSetWindowSplit(windowId, !winState.splitEnabled)}
          onOpenMultiScreen={() => {
            setShowPalette(false);
            setShowSettings(false);
            setShowFind(false);
            setShowMultiScreen((prev) => !prev);
          }}
          onToggleVaultPopup={(anchor) => window.hubAPI.vaultPopupToggle(anchor)}
          onToggleSound={() => saveConfig({ notificationSoundEnabled: !config.notificationSoundEnabled })}
          onToggleCompanion={() => saveConfig({ companionEnabled: config.companionEnabled === false })}
          onOpenPalette={() => {
            setShowMultiScreen(false);
            setShowPalette((prev) => !prev);
          }}
          onCycleTheme={handleCycleTheme}
          onChangeUiZoom={handleChangeUiZoom}
          onZoom={(action) => focusedEffectiveWebId && window.hubAPI.setWebZoom(focusedEffectiveWebId, action)}
          onCloseSettings={() => setShowSettings(false)}
          onAutofillEntry={(entryId) =>
            focusedEffectiveWebId && window.hubAPI.vaultAutofillWeb(focusedEffectiveWebId, entryId)
          }
          onOpenVaultSettings={() => handleOpenSettings('vault', 'csv')}
          onDetachEmbedded={(id) => window.hubAPI.detachEmbeddedSession(id)}
          onCloseEmbedded={(id) => window.hubAPI.closeEmbeddedSession(id)}
          onPinQuickWeb={(id) => window.hubAPI.pinQuickWeb(id)}
          onCloseQuickWeb={(id) => window.hubAPI.closeQuickWeb(id)}
          onSelectToolsTab={(tab) => netToolsStore.setActiveTab(tab)}
          onOpenGoogleTab={(url, label) => handleOpenGoogleWorkspace(url, label)}
          onCloseAllGoogle={handleCloseAllGoogle}
        />

        {/* MIDDLE: FULL SIDEBAR + INDEPENDENT WORKSPACE */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <Sidebar
            collapsed={sidebarCollapsed}
            experimentalLayout={true}
            webs={config.webs}
            quickWebs={quickWebs}
            subTabsByParent={subTabs.tabsByParent}
            embeddedSessions={embeddedSessions}
            tools={config.tools}
            webStates={webStates}
            googleBrowserLabel={googleBrowserLabel}
            activeItemId={leftId}
            splitEnabled={winState.splitEnabled}
            splitRightItemId={rightId}
            windowBadgeByItem={windowBadgeByItem}
            showingSettings={showSettings}
            toolsRunningCount={toolsRunningCount}
            onSelectItem={handleSelectItem}
            onOpenTools={handleOpenTools}
            onOpenInSplit={handleOpenInSplit}
            onSendToScreen={handleSendToScreen}
            onDockFromScreen={handleDockFromScreen}
            onReloadWeb={(id) => window.hubAPI.webAction(id, 'reload')}
            onHibernateWeb={(id) => window.hubAPI.webAction(id, 'hibernate')}
            onCloseQuickWeb={(id) => window.hubAPI.closeQuickWeb(id)}
            onLaunchTool={handleLaunchTool}
            onConfigureToolDir={handleConfigureToolDir}
            onOpenQuickWeb={handleOpenQuickWeb}
            onOpenGoogleWorkspace={handleOpenGoogleWorkspace}
            onCloseAllGoogle={handleCloseAllGoogle}
            onDetachEmbedded={(id) => window.hubAPI.detachEmbeddedSession(id)}
            onCloseEmbedded={(id) => window.hubAPI.closeEmbeddedSession(id)}
            onOpenSettings={handleOpenSettings}
            onOpenPalette={() => setShowPalette(true)}
          />

          <main className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
            {showFind && !overlayActive && focusedEffectiveWebId && (
              <FindBar
                query={findQuery}
                result={findResult}
                onChange={handleFindChange}
                onNext={() =>
                  window.hubAPI.findInWeb(focusedEffectiveWebId, findQuery, { forward: true, findNext: true })
                }
                onPrev={() =>
                  window.hubAPI.findInWeb(focusedEffectiveWebId, findQuery, { forward: false, findNext: true })
                }
                onClose={handleCloseFind}
              />
            )}

            {showMultiScreen && multiSnap ? (
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                }
              >
                <MultiScreenModal
                  snapshot={multiSnap}
                  theme={config.theme}
                  webs={config.webs}
                  quickWebs={quickWebs}
                  embeddedSessions={embeddedSessions}
                  onClose={() => setShowMultiScreen(false)}
                  onApplyPreset={async (preset, secId, thirdId) => {
                    const next = await window.hubAPI.multiApplyPreset(preset, secId, thirdId);
                    setMultiSnap(next);
                  }}
                  onOpenInNewWindow={async (itemId, opts) => {
                    await window.hubAPI.multiOpenItemInNewWindow(itemId, opts);
                  }}
                  onMoveItemToWindow={async (itemId, targetWindowId) => {
                    await window.hubAPI.multiMoveItemToWindow(itemId, targetWindowId);
                  }}
                  onDockItemToMain={async (itemId) => {
                    await window.hubAPI.multiDockItemToMain(itemId);
                  }}
                  onCloseWindow={async (winId) => {
                    await window.hubAPI.multiCloseWindow(winId);
                  }}
                  onFocusWindow={(winId) => window.hubAPI.multiFocusWindow(winId)}
                  onMoveWindowToDisplay={async (winId, displayId, maximize) => {
                    await window.hubAPI.multiMoveWindowToDisplay(winId, displayId, maximize);
                  }}
                />
              </Suspense>
            ) : showPalette ? (
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                }
              >
                <CommandPalette
                  webs={config.webs}
                  quickWebs={quickWebs}
                  embeddedSessions={embeddedSessions}
                  tools={config.tools}
                  savedHosts={config.savedHosts}
                  recentTargets={config.recentTargets}
                  googleBrowserLabel={googleBrowserLabel}
                  onClose={() => setShowPalette(false)}
                  onSelectItem={handleSelectItem}
                  onLaunchTool={(id, t, p) => handleLaunchTool(id, t, p)}
                  onOpenQuickWeb={handleOpenQuickWeb}
                  onOpenGoogleWorkspace={(url, label) => handleOpenGoogleWorkspace(url, label)}
                  onOpenToolsTab={handleOpenToolsTab}
                  onSaveHost={handleSaveQuickHost}
                />
              </Suspense>
            ) : showSettings ? (
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                }
              >
                <SettingsView
                  config={config}
                  initialTab={settingsTab}
                  initialVaultSubTab={vaultSettingsSubTab}
                  onSaveConfig={saveConfig}
                  onAutoDetectTools={async () => {
                    await window.hubAPI.autoDetectTools();
                    showToast({
                      id: `detect-${Date.now()}`,
                      type: 'success',
                      title: L('Auto-detección completada', 'Auto-detection complete'),
                      message: L(
                        'Se verificaron las rutas de PuTTY, WinBox y The Dude en tu equipo.',
                        'Checked PuTTY, WinBox, and The Dude paths on your PC.',
                      ),
                    });
                  }}
                  onResetDefaults={async () => {
                    const fresh = await window.hubAPI.resetDefaults();
                    setConfig(fresh);
                    const nextLang = normalizeLanguage(fresh.language);
                    showToast({
                      id: `reset-${Date.now()}`,
                      type: 'info',
                      title: tr(nextLang, 'Configuración restablecida', 'Settings reset'),
                      message: tr(
                        nextLang,
                        'Se restauraron las plataformas y herramientas iniciales.',
                        'Default platforms and tools were restored.',
                      ),
                    });
                  }}
                  onLaunchTool={handleLaunchTool}
                  onOpenQuickWeb={handleOpenQuickWeb}
                  onOpenGoogleWorkspace={handleOpenGoogleWorkspace}
                  onVaultChanged={() => setVaultRefreshTick((n) => n + 1)}
                  onClose={() => setShowSettings(false)}
                />
              </Suspense>
            ) : (
              <div ref={viewportRef} className="flex-1 min-h-0 flex overflow-hidden relative p-[2px] gap-[2px]">
                {/* LEFT PANE */}
                <div
                  className="flex flex-col min-w-0 h-full"
                  style={{ width: hasRightPane ? `${dragRatio * 100}%` : '100%' }}
                >
                  {hasRightPane && (leftWeb || leftEmbedded || leftIsTools) && (
                    <div
                      onClick={() => window.hubAPI.multiSetWindowFocusedPane(windowId, 'left')}
                      className="h-[24px] shrink-0 px-1.5 flex items-center justify-between gap-2 cursor-pointer"
                      style={{
                        background: focusedPane === 'left' ? 'var(--titlebar-bg)' : 'var(--bg-tab-inactive)',
                        color: focusedPane === 'left' ? 'var(--titlebar-text)' : 'var(--text-secondary)',
                      }}
                    >
                      <select
                        value={leftIsTools ? TOOLS_ITEM_ID : (leftWeb || leftEmbedded)!.id}
                        onChange={(e) => window.hubAPI.multiSetWindowActive(windowId, e.target.value, 'left')}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent text-[11px] font-bold outline-none cursor-pointer max-w-[220px]"
                      >
                        {allWebs.map((w) => (
                          <option key={w.id} value={w.id} style={optionStyle}>
                            {w.name}
                          </option>
                        ))}
                        {embeddedSessions.map((s) => (
                          <option key={s.id} value={s.id} style={optionStyle}>
                            [App] {s.title}
                          </option>
                        ))}
                        <option value={TOOLS_ITEM_ID} style={optionStyle}>
                          [Tools] Ping / Tracert / IP Scan
                        </option>
                      </select>
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const targetId = leftIsTools ? TOOLS_ITEM_ID : (leftWeb || leftEmbedded)?.id;
                            if (targetId) void handleSendToScreen(targetId);
                          }}
                          title={L('Sacar a otra pantalla (Multipantalla)', 'Pop out to another monitor (Multi-Screen)')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <MonitorUp size={10} />
                        </button>
                        {leftEffectiveWebId && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              window.hubAPI.webAction(leftEffectiveWebId, 'reload');
                            }}
                            className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                          >
                            <RotateCw size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {leftWeb && leftEffectiveWebId && (
                    <TabBar
                      parentWeb={leftWeb}
                      mainState={webStates[leftWeb.id] ?? null}
                      subTabs={subTabs.tabsByParent[leftWeb.id] ?? []}
                      activeTabId={leftEffectiveWebId}
                      webStates={webStates}
                      experimentalLayout={true}
                      onSelectTab={(tabId) => {
                        window.hubAPI.multiSetWindowFocusedPane(windowId, 'left');
                        window.hubAPI.selectSubTab(leftWeb.id, tabId);
                      }}
                      onOpenNewTab={() => {
                        window.hubAPI.multiSetWindowFocusedPane(windowId, 'left');
                        window.hubAPI.openSubTab(leftWeb.id);
                      }}
                      onCloseTab={(tabId) => window.hubAPI.closeSubTab(leftWeb.id, tabId)}
                    />
                  )}

                  <div
                    ref={leftPaneRef}
                    onMouseDown={() =>
                      hasRightPane && focusedPane !== 'left' && window.hubAPI.multiSetWindowFocusedPane(windowId, 'left')
                    }
                    className="win-sunken flex-1 min-h-0 relative overflow-hidden"
                  >
                    {isDraggingSplit ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs font-bold">
                        <span>{leftIsTools ? 'Tools' : leftWeb ? leftWeb.name : leftEmbedded?.title || ''}</span>
                        <span className="text-[11px] text-[var(--text-muted)]">{Math.round(dragRatio * 100)}%</span>
                      </div>
                    ) : leftIsGoogleHub ? (
                      <Suspense
                        fallback={
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 size={18} className="animate-spin" />
                          </div>
                        }
                      >
                        <GoogleHubView
                          theme={config.theme}
                          status={googleApiStatus}
                          onStatusRefresh={() => void window.hubAPI.googleApiGetStatus().then(setGoogleApiStatus)}
                        />
                      </Suspense>
                    ) : leftIsTools ? (
                      <Suspense
                        fallback={
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 size={18} className="animate-spin" />
                          </div>
                        }
                      >
                        <NetToolsView
                          theme={config.theme}
                          tools={config.tools}
                          onLaunchTool={handleLaunchTool}
                          onOpenQuickWeb={handleOpenQuickWeb}
                          onNotifyCopy={(label) =>
                            showToast({ id: `copy-${Date.now()}`, type: 'info', title: L('Copiado', 'Copied'), message: label })
                          }
                        />
                      </Suspense>
                    ) : leftEmbedded ? (
                      renderEmbeddedPlaceholder(leftEmbedded)
                    ) : leftWeb && leftEffectiveWebId && leftState?.error ? (
                      <PaneErrorView
                        web={leftWeb}
                        error={leftState.error}
                        onRetry={() => window.hubAPI.webAction(leftEffectiveWebId, 'reload')}
                        onOpenExternal={() => window.hubAPI.webAction(leftEffectiveWebId, 'open-external')}
                        onTrustCert={() => window.hubAPI.webAction(leftEffectiveWebId, 'trust-cert')}
                      />
                    ) : leftWeb && (!leftState || leftState.loading) ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                        <Loader2 size={18} className="animate-spin" style={{ color: leftWeb.color }} />
                        <span className="text-xs">{L(`Cargando ${leftWeb.name}...`, `Loading ${leftWeb.name}...`)}</span>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* DRAGGABLE SPLIT DIVIDER */}
                {hasRightPane && (
                  <div
                    onMouseDown={() => setIsDraggingSplit(true)}
                    title={L('Arrastra para ajustar paneles', 'Drag to resize panes')}
                    className="win-raised w-[6px] shrink-0 cursor-col-resize flex items-center justify-center"
                  >
                    <div className="w-[2px] h-10 bg-[var(--bevel-mid-dark)]" />
                  </div>
                )}

                {/* RIGHT PANE */}
                {hasRightPane && rightId && (
                  <div className="flex-1 flex flex-col min-w-0 h-full">
                    <div
                      onClick={() => window.hubAPI.multiSetWindowFocusedPane(windowId, 'right')}
                      className="h-[24px] shrink-0 px-1.5 flex items-center justify-between gap-2 cursor-pointer"
                      style={{
                        background: focusedPane === 'right' ? 'var(--titlebar-bg)' : 'var(--bg-tab-inactive)',
                        color: focusedPane === 'right' ? 'var(--titlebar-text)' : 'var(--text-secondary)',
                      }}
                    >
                      <select
                        value={rightId}
                        onChange={(e) => window.hubAPI.multiSetWindowActive(windowId, e.target.value, 'right')}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent text-[11px] font-bold outline-none cursor-pointer max-w-[220px]"
                      >
                        {allWebs.map((w) => (
                          <option key={w.id} value={w.id} style={optionStyle}>
                            {w.name}
                          </option>
                        ))}
                        {embeddedSessions.map((s) => (
                          <option key={s.id} value={s.id} style={optionStyle}>
                            [App] {s.title}
                          </option>
                        ))}
                        <option value={TOOLS_ITEM_ID} style={optionStyle}>
                          [Tools] Ping / Tracert / IP Scan
                        </option>
                      </select>
                      <div className="flex items-center gap-0.5">
                        {rightEffectiveWebId && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              window.hubAPI.webAction(rightEffectiveWebId, 'reload');
                            }}
                            className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                          >
                            <RotateCw size={10} />
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (leftId && rightId) {
                              window.hubAPI.multiSetWindowActive(windowId, rightId, 'left');
                            }
                          }}
                          title={L('Intercambiar paneles', 'Swap panes')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <ArrowLeftRight size={10} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            window.hubAPI.multiSetWindowSplit(windowId, false);
                          }}
                          title={L('Cerrar vista dividida', 'Close split view')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    </div>

                    {rightWeb && rightEffectiveWebId && (
                      <TabBar
                        parentWeb={rightWeb}
                        mainState={webStates[rightWeb.id] ?? null}
                        subTabs={subTabs.tabsByParent[rightWeb.id] ?? []}
                        activeTabId={rightEffectiveWebId}
                        webStates={webStates}
                        experimentalLayout={true}
                        onSelectTab={(tabId) => {
                          window.hubAPI.multiSetWindowFocusedPane(windowId, 'right');
                          window.hubAPI.selectSubTab(rightWeb.id, tabId);
                        }}
                        onOpenNewTab={() => {
                          window.hubAPI.multiSetWindowFocusedPane(windowId, 'right');
                          window.hubAPI.openSubTab(rightWeb.id);
                        }}
                        onCloseTab={(tabId) => window.hubAPI.closeSubTab(rightWeb.id, tabId)}
                      />
                    )}

                    <div
                      ref={rightPaneRef}
                      onMouseDown={() =>
                        focusedPane !== 'right' && window.hubAPI.multiSetWindowFocusedPane(windowId, 'right')
                      }
                      className="win-sunken flex-1 min-h-0 relative overflow-hidden"
                    >
                      {isDraggingSplit ? (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs font-bold">
                          <span>{rightIsTools ? 'Tools' : rightWeb ? rightWeb.name : rightEmbedded?.title || ''}</span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {Math.round((1 - dragRatio) * 100)}%
                          </span>
                        </div>
                      ) : rightIsGoogleHub ? (
                        <Suspense
                          fallback={
                            <div className="w-full h-full flex items-center justify-center">
                              <Loader2 size={18} className="animate-spin" />
                            </div>
                          }
                        >
                          <GoogleHubView
                            theme={config.theme}
                            status={googleApiStatus}
                            onStatusRefresh={() => void window.hubAPI.googleApiGetStatus().then(setGoogleApiStatus)}
                          />
                        </Suspense>
                      ) : rightIsTools ? (
                        <Suspense
                          fallback={
                            <div className="w-full h-full flex items-center justify-center">
                              <Loader2 size={18} className="animate-spin" />
                            </div>
                          }
                        >
                          <NetToolsView
                            theme={config.theme}
                            tools={config.tools}
                            onLaunchTool={handleLaunchTool}
                            onOpenQuickWeb={handleOpenQuickWeb}
                            onNotifyCopy={(label) =>
                              showToast({ id: `copy-${Date.now()}`, type: 'info', title: L('Copiado', 'Copied'), message: label })
                            }
                          />
                        </Suspense>
                      ) : rightEmbedded ? (
                        renderEmbeddedPlaceholder(rightEmbedded)
                      ) : rightWeb && rightEffectiveWebId && rightState?.error ? (
                        <PaneErrorView
                          web={rightWeb}
                          error={rightState.error}
                          onRetry={() => window.hubAPI.webAction(rightEffectiveWebId, 'reload')}
                          onOpenExternal={() => window.hubAPI.webAction(rightEffectiveWebId, 'open-external')}
                          onTrustCert={() => window.hubAPI.webAction(rightEffectiveWebId, 'trust-cert')}
                        />
                      ) : rightWeb && (!rightState || rightState.loading) ? (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                          <Loader2 size={18} className="animate-spin" style={{ color: rightWeb.color }} />
                          <span className="text-xs">{L(`Cargando ${rightWeb.name}...`, `Loading ${rightWeb.name}...`)}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>
        </div>

        {/* FULL STATUS BAR */}
        <StatusBar
          toast={toast}
          onDismissToast={() => setToast(null)}
          onToastAction={handleToastAction}
          activeUrl={
            focusedIsTools
              ? `${L('Tools — Diagnóstico de Red', 'Tools — Network Diagnostics')}${
                  toolsRunningCount > 0
                    ? L(
                        ` (${toolsRunningCount} proceso${toolsRunningCount > 1 ? 's' : ''} en ejecución)`,
                        ` (${toolsRunningCount} running task${toolsRunningCount > 1 ? 's' : ''})`,
                      )
                    : ''
                }`
              : focusedEmbedded
                ? `${focusedEmbedded.title} (${L('integrada', 'embedded')})`
                : focusedState?.url || focusedWeb?.url
          }
          loadedCount={loadedCount}
          totalWebs={config.webs.length}
          tools={config.tools}
          activeState={focusedState}
          onLaunchTool={(id) => handleLaunchTool(id)}
          onOpenDevTools={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'devtools')}
          experimentalLayout={true}
          theme={config.theme}
          soundEnabled={config.notificationSoundEnabled}
          companionEnabled={config.companionEnabled !== false}
          companionCharacter={config.companionCharacter || 'clippy'}
          uiZoom={config.uiZoom ?? 1}
          onCycleTheme={handleCycleTheme}
          onToggleSound={() => saveConfig({ notificationSoundEnabled: !config.notificationSoundEnabled })}
          onToggleCompanion={() => saveConfig({ companionEnabled: config.companionEnabled === false })}
          onChangeUiZoom={handleChangeUiZoom}
          onOpenAppearanceSettings={() => handleOpenSettings('general')}
          remindersPendingCount={(config.reminders || []).filter((r) => !r.completed).length}
          remindersDueCount={
            (config.reminders || []).filter(
              (r) => !r.completed && typeof r.dueAt === 'number' && Number.isFinite(r.dueAt) && r.dueAt <= remindersNowTick,
            ).length
          }
          remindersOpen={showRemindersPopup}
          onToggleReminders={() => {
            void window.hubAPI.remindersPopupToggle();
          }}
        />
      </div>
    </I18nProvider>
  );
};
