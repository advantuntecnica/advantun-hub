import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeftRight, ExternalLink, Loader2, MonitorUp, RotateCw, X } from 'lucide-react';
import { getThemeFullName, normalizeLanguage, tr } from '../shared/i18n';
import {
  GOOGLE_HUB_ITEM_ID,
  GOOGLE_WORKSPACE_TOOL_ID,
  LOCAL_DRIVE_ITEM_ID,
  TOOLS_ITEM_ID,
  isDarkTheme,
  type ActivityHistoryItem,
  type AppConfig,
  type AppTheme,
  type AppToastEvent,
  type AppUpdateState,
  type CredentialSavePromptEvent,
  type EmbeddedSession,
  type FeedbackState,
  type FindResultEvent,
  type GoogleHubTab,
  type GoogleOAuthStatus,
  type LayoutRect,
  type LocalToolItem,
  type MultiScreenSnapshot,
  type NetMonMonitorState,
  type NetToolTab,
  type PlatformViewMode,
  type ShiftNoteItem,
  type SubTabsSnapshot,
  type UiEffectsLevel,
  type VaultEntrySummary,
  type ViewportLayout,
  type WebAppItem,
  type WebRuntimeState,
} from '../shared/types';
import { FindBar } from './components/FindBar';
import { IconGlyph } from './components/IconGlyph';
import { PaneErrorView } from './components/PaneErrorView';
import type { SettingsTab, VaultSettingsSubTab } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StatusBar } from './components/StatusBar';
import { TabBar } from './components/TabBar';
import { TopBar } from './components/TopBar';
import { I18nProvider } from './utils/i18n';
import { applyCustomThemeCssVars } from './utils/customTheme';
import { netToolsStore } from './utils/netToolsStore';
import { playNotificationSound } from './utils/sound';

const CommandPalette = lazy(() => import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })));
const GoogleHubView = lazy(() => import('./components/GoogleHubView').then((m) => ({ default: m.GoogleHubView })));
const LocalDriveView = lazy(() => import('./components/LocalDriveView').then((m) => ({ default: m.LocalDriveView })));
const MultiScreenModal = lazy(() => import('./components/MultiScreenModal').then((m) => ({ default: m.MultiScreenModal })));
const NetToolsView = lazy(() => import('./components/NetToolsView').then((m) => ({ default: m.NetToolsView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const ShiftNotesDrawer = lazy(() => import('./components/ShiftNotesDrawer').then((m) => ({ default: m.ShiftNotesDrawer })));
const ActivityHistoryDrawer = lazy(() => import('./components/ActivityHistoryDrawer').then((m) => ({ default: m.ActivityHistoryDrawer })));
const FeedbackDrawer = lazy(() => import('./components/FeedbackDrawer').then((m) => ({ default: m.FeedbackDrawer })));
const CredentialSaveBar = lazy(() => import('./components/CredentialSaveBar').then((m) => ({ default: m.CredentialSaveBar })));

function sameRect(a: LayoutRect | null, b: LayoutRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const THEME_CYCLE: AppTheme[] = [
  'win95',
  'win95-dark',
  'dark',
  'light',
  'custom',
];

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

export const App: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [webStates, setWebStates] = useState<Record<string, WebRuntimeState>>({});
  const [quickWebs, setQuickWebs] = useState<WebAppItem[]>([]);
  const [subTabs, setSubTabs] = useState<SubTabsSnapshot>({ tabsByParent: {}, activeByParent: {} });
  const [embeddedSessions, setEmbeddedSessions] = useState<EmbeddedSession[]>([]);
  const [googleBrowserLabel, setGoogleBrowserLabel] = useState('Edge');
  const [matchingVaultEntries, setMatchingVaultEntries] = useState<VaultEntrySummary[]>([]);
  const [customVaultCount, setCustomVaultCount] = useState(0);
  const [vaultPopupOpen, setVaultPopupOpen] = useState(false);
  const [vaultRefreshTick, setVaultRefreshTick] = useState(0);
  const [isMaximized, setIsMaximized] = useState(false);
  const [multiScreen, setMultiScreen] = useState<MultiScreenSnapshot>({ displays: [], windows: [] });

  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('webs');
  const [vaultSettingsSubTab, setVaultSettingsSubTab] = useState<VaultSettingsSubTab>('custom');
  const [showPalette, setShowPalette] = useState(false);
  const [showMultiScreen, setShowMultiScreen] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackState, setFeedbackState] = useState<FeedbackState | null>(null);
  const [credentialPrompt, setCredentialPrompt] = useState<CredentialSavePromptEvent | null>(null);
  const [showNetmonMonitor, setShowNetmonMonitor] = useState(false);
  const [netmonState, setNetmonState] = useState<NetMonMonitorState | null>(null);
  const [showRemindersPopup, setShowRemindersPopup] = useState(false);
  const [remindersNowTick, setRemindersNowTick] = useState(() => Date.now());

  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<FindResultEvent | null>(null);

  const [toast, setToast] = useState<AppToastEvent | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [dragRatio, setDragRatio] = useState<number>(0.5);
  const [googleApiStatus, setGoogleApiStatus] = useState<GoogleOAuthStatus | null>(null);
  const [updateState, setUpdateState] = useState<AppUpdateState | null>(null);
  const [googleHubTab, setGoogleHubTab] = useState<GoogleHubTab>('gmail');
  const [googleHubTabKey, setGoogleHubTabKey] = useState(0);

  // Primitive selector subscription: App ONLY re-renders when runningCount changes, never on every ping/scan tick!
  const toolsRunningCount = useSyncExternalStore(netToolsStore.subscribe, netToolsStore.getRunningCount);

  useEffect(() => {
    netToolsStore.ensureInitialized();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setRemindersNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const configRef = useRef<AppConfig | null>(null);
  configRef.current = config;

  const viewportRef = useRef<HTMLDivElement>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const lastLayoutRef = useRef<ViewportLayout | null>(null);
  const layoutRafRef = useRef<number | null>(null);

  const showToast = useCallback((nextToast: AppToastEvent) => {
    setToast(nextToast);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    const duration = nextToast.actionLabel || nextToast.type === 'error' || nextToast.type === 'warning' ? 8500 : 4800;
    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === nextToast.id ? null : current));
    }, duration);
  }, []);

  useEffect(() => {
    let mounted = true;

    Promise.all([
      window.hubAPI.getConfig(),
      window.hubAPI.getWebStates(),
      window.hubAPI.getQuickWebs(),
      window.hubAPI.getSubTabs(),
      window.hubAPI.getEmbeddedSessions(),
      window.hubAPI.isWindowMaximized(),
      window.hubAPI.customVaultList(),
      window.hubAPI.multiGetState(),
      window.hubAPI.googleApiGetStatus(),
      window.hubAPI.updaterGetState(),
      window.hubAPI.netmonGetState(),
      window.hubAPI.feedbackGetState(),
    ]).then(([cfg, states, qWebs, stSnap, emb, max, customEntries, multiSnap, gStatus, updState, nmState, fbState]) => {
      if (!mounted) return;
      setConfig(cfg);
      setDragRatio(cfg.splitRatio || 0.5);
      setWebStates(states);
      setQuickWebs(qWebs);
      setSubTabs(stSnap);
      setEmbeddedSessions(emb);
      setIsMaximized(max);
      setCustomVaultCount(customEntries.length);
      setMultiScreen(multiSnap);
      setGoogleApiStatus(gStatus);
      setUpdateState(updState);
      setNetmonState(nmState);
      setFeedbackState(fbState);
    });

    const unsubWeb = window.hubAPI.onWebStateUpdated((state) => {
      setWebStates((prev) => ({ ...prev, [state.id]: state }));
    });
    const unsubRemoved = window.hubAPI.onWebStateRemoved((webId) => {
      setWebStates((prev) => {
        const copy = { ...prev };
        delete copy[webId];
        return copy;
      });
    });
    const unsubQuick = window.hubAPI.onQuickWebsUpdated(setQuickWebs);
    const unsubSubTabs = window.hubAPI.onSubTabsUpdated(setSubTabs);
    const unsubEmb = window.hubAPI.onEmbeddedSessionsUpdated(setEmbeddedSessions);
    const unsubNotif = window.hubAPI.onWebNotification(() => {
      const cfg = configRef.current;
      if (cfg?.notificationSoundEnabled !== false) {
        playNotificationSound(
          cfg?.notificationSoundStyle || 'crystal-chime',
          cfg?.notificationVolume ?? 85,
        );
      }
    });
    const unsubCfg = window.hubAPI.onConfigUpdated((nextCfg) => {
      setConfig(nextCfg);
      setDragRatio(nextCfg.splitRatio || 0.5);
    });
    const unsubMax = window.hubAPI.onWindowMaximizedChange(setIsMaximized);
    const unsubToast = window.hubAPI.onToast(showToast);
    const unsubFind = window.hubAPI.onFindResult(setFindResult);
    const unsubVault = window.hubAPI.onVaultUpdated(() => {
      setVaultRefreshTick((n) => n + 1);
    });
    const unsubCustomVault = window.hubAPI.onCustomVaultUpdated((entries) => {
      setCustomVaultCount(entries.length);
    });
    const unsubVaultPopup = window.hubAPI.onVaultPopupStateChange(setVaultPopupOpen);
    const unsubCredPrompt = window.hubAPI.onCredentialSavePrompt(setCredentialPrompt);
    const unsubMulti = window.hubAPI.onMultiScreenUpdated(setMultiScreen);
    const unsubGoogleApi = window.hubAPI.onGoogleApiStatusUpdated(setGoogleApiStatus);
    const unsubUpdater = window.hubAPI.onUpdateStateChanged(setUpdateState);
    const unsubFeedback = window.hubAPI.onFeedbackStateChanged(setFeedbackState);
    const unsubNetmon = window.hubAPI.onNetmonStateUpdated(setNetmonState);
    const unsubNetmonPopup = window.hubAPI.onNetmonPopupStateChange(setShowNetmonMonitor);
    const unsubRemindersPopup = window.hubAPI.onRemindersPopupStateChange(setShowRemindersPopup);
    const unsubReminderDue = window.hubAPI.onReminderDue(() => {
      setRemindersNowTick(Date.now());
      const cfg = configRef.current;
      if (cfg?.notificationSoundEnabled !== false) {
        playNotificationSound(
          cfg?.notificationSoundStyle || 'crystal-chime',
          cfg?.notificationVolume ?? 85,
        );
      }
    });

    return () => {
      mounted = false;
      unsubWeb();
      unsubRemoved();
      unsubQuick();
      unsubSubTabs();
      unsubEmb();
      unsubNotif();
      unsubCfg();
      unsubMax();
      unsubToast();
      unsubFind();
      unsubVault();
      unsubCustomVault();
      unsubVaultPopup();
      unsubCredPrompt();
      unsubMulti();
      unsubGoogleApi();
      unsubUpdater();
      unsubFeedback();
      unsubNetmon();
      unsubNetmonPopup();
      unsubRemindersPopup();
      unsubReminderDue();
    };
  }, [showToast]);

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

  // Apply theme CSS class & language attribute cleanly
  useEffect(() => {
    if (!config) return;
    const html = document.documentElement;
    for (const t of THEME_CYCLE) html.classList.remove(`theme-${t}`);
    html.classList.remove('dark');
    html.classList.add(`theme-${config.theme}`);
    html.classList.add('ui-experimental');
    html.classList.remove('fx-full', 'fx-reduced', 'fx-off');
    html.classList.add(`fx-${config.uiEffects || 'full'}`);
    html.lang = normalizeLanguage(config.language);
    applyCustomThemeCssVars(config.theme, config.customTheme, config.uiRadiusPx);
    if (isDarkTheme(config.theme, config.customTheme)) {
      html.classList.add('dark');
    }
  }, [config]);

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

  const focusedItemId = useMemo(() => {
    if (!config) return null;
    if (config.splitEnabled && config.focusedPane === 'right' && config.splitRightWebId) {
      return config.splitRightWebId;
    }
    return config.activeWebId;
  }, [config]);

  const focusedWeb = useMemo(
    () => allWebs.find((w) => w.id === focusedItemId) ?? null,
    [allWebs, focusedItemId],
  );
  const focusedEffectiveWebId = focusedWeb ? resolveActiveTabId(focusedWeb.id) : null;
  const focusedEmbedded = useMemo(
    () => embeddedSessions.find((s) => s.id === focusedItemId) ?? null,
    [embeddedSessions, focusedItemId],
  );
  const focusedIsTools = focusedItemId === TOOLS_ITEM_ID;
  const focusedIsGoogleHub = focusedItemId === GOOGLE_HUB_ITEM_ID;
  const focusedIsLocalDrive = focusedItemId === LOCAL_DRIVE_ITEM_ID;
  const focusedState = focusedEffectiveWebId ? webStates[focusedEffectiveWebId] ?? null : null;

  const activeUrlForVault = focusedState?.url || focusedWeb?.url || '';
  useEffect(() => {
    if (!activeUrlForVault || focusedEmbedded || focusedIsTools || focusedIsGoogleHub || focusedIsLocalDrive) {
      setMatchingVaultEntries([]);
      return;
    }
    let alive = true;
    window.hubAPI
      .vaultFindForUrl(activeUrlForVault)
      .then((matches) => {
        if (alive) setMatchingVaultEntries(matches);
      })
      .catch(() => {
        if (alive) setMatchingVaultEntries([]);
      });
    return () => {
      alive = false;
    };
  }, [activeUrlForVault, focusedEmbedded, focusedIsTools, vaultRefreshTick]);

  const leftWeb = useMemo(
    () => allWebs.find((w) => w.id === config?.activeWebId) ?? null,
    [allWebs, config?.activeWebId],
  );
  const leftEffectiveWebId = leftWeb ? resolveActiveTabId(leftWeb.id) : null;
  const leftEmbedded = useMemo(
    () => embeddedSessions.find((s) => s.id === config?.activeWebId) ?? null,
    [embeddedSessions, config?.activeWebId],
  );
  const leftIsTools = config?.activeWebId === TOOLS_ITEM_ID;
  const leftIsGoogleHub = config?.activeWebId === GOOGLE_HUB_ITEM_ID;
  const leftIsLocalDrive = config?.activeWebId === LOCAL_DRIVE_ITEM_ID;

  const rightItemId =
    config?.splitEnabled && config.splitRightWebId && config.splitRightWebId !== config.activeWebId
      ? config.splitRightWebId
      : null;

  const rightWeb = useMemo(() => allWebs.find((w) => w.id === rightItemId) ?? null, [allWebs, rightItemId]);
  const rightEffectiveWebId = rightWeb ? resolveActiveTabId(rightWeb.id) : null;
  const rightEmbedded = useMemo(
    () => embeddedSessions.find((s) => s.id === rightItemId) ?? null,
    [embeddedSessions, rightItemId],
  );
  const rightIsTools = rightItemId === TOOLS_ITEM_ID;
  const rightIsGoogleHub = rightItemId === GOOGLE_HUB_ITEM_ID;
  const rightIsLocalDrive = rightItemId === LOCAL_DRIVE_ITEM_ID;

  const hasRightPane = Boolean(config?.splitEnabled && (rightWeb || rightEmbedded || rightIsTools || rightIsGoogleHub || rightIsLocalDrive));
  const leftState = leftEffectiveWebId ? webStates[leftEffectiveWebId] ?? null : null;
  const rightState = rightEffectiveWebId ? webStates[rightEffectiveWebId] ?? null : null;

  const extraWindowCount = useMemo(
    () => multiScreen.windows.filter((w) => !w.isMain).length,
    [multiScreen.windows],
  );

  const windowBadgeByItem = useMemo(() => {
    const map: Record<string, string> = {};
    for (const w of multiScreen.windows) {
      if (w.isMain) continue;
      for (const itemId of w.items) {
        map[itemId] = `V${w.index}`;
      }
    }
    return map;
  }, [multiScreen.windows]);

  const overlayActive =
    showSettings ||
    showPalette ||
    showMultiScreen ||
    isDraggingSplit;

  // Global shortcuts Ctrl+Shift+N (Shift Notes), Ctrl+Shift+H (Activity History), Ctrl+Shift+L (Reminders) & Escape to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setShowPalette(false);
        setShowMultiScreen(false);
        setShowHistory(false);
        setShowFeedback(false);
        window.hubAPI.netmonPopupClose();
        window.hubAPI.remindersPopupClose();
        setShowNotes((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setShowPalette(false);
        setShowMultiScreen(false);
        setShowNotes(false);
        setShowFeedback(false);
        window.hubAPI.netmonPopupClose();
        window.hubAPI.remindersPopupClose();
        setShowHistory((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setShowPalette(false);
        setShowMultiScreen(false);
        setShowNotes(false);
        setShowHistory(false);
        setShowFeedback(false);
        void window.hubAPI.remindersPopupToggle();
      } else if (e.key === 'Escape') {
        if (showNotes) setShowNotes(false);
        if (showHistory) setShowHistory(false);
        if (showFeedback) setShowFeedback(false);
        if (showNetmonMonitor) window.hubAPI.netmonPopupClose();
        if (showRemindersPopup) window.hubAPI.remindersPopupClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNotes, showHistory, showFeedback, showNetmonMonitor, showRemindersPopup]);

  const syncLayout = useCallback(() => {
    if (!config) return;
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
    window.hubAPI.updateLayout(next);
  }, [config, overlayActive, hasRightPane]);

  const scheduleSyncLayout = useCallback(() => {
    if (layoutRafRef.current !== null) return;
    layoutRafRef.current = window.requestAnimationFrame(() => {
      layoutRafRef.current = null;
      syncLayout();
    });
  }, [syncLayout]);

  useEffect(() => {
    syncLayout();
    const raf = window.requestAnimationFrame(syncLayout);

    const observer = new ResizeObserver(scheduleSyncLayout);

    if (viewportRef.current) observer.observe(viewportRef.current);
    if (leftPaneRef.current) observer.observe(leftPaneRef.current);
    if (rightPaneRef.current) observer.observe(rightPaneRef.current);

    window.addEventListener('resize', scheduleSyncLayout);
    return () => {
      window.cancelAnimationFrame(raf);
      if (layoutRafRef.current !== null) {
        window.cancelAnimationFrame(layoutRafRef.current);
        layoutRafRef.current = null;
      }
      observer.disconnect();
      window.removeEventListener('resize', scheduleSyncLayout);
    };
  }, [
    syncLayout,
    scheduleSyncLayout,
    showFind,
    showNotes,
    showHistory,
    showFeedback,
    credentialPrompt,
    config?.sidebarCollapsed,
    config?.sidebarPosition,
    config?.splitEnabled,
    config?.uiZoom,
    config?.experimentalLayout,
    dragRatio,
    leftEmbedded,
    rightEmbedded,
    leftIsTools,
    rightIsTools,
    leftWeb,
    rightWeb,
    subTabs,
  ]);

  const saveConfig = useCallback(async (partial: Partial<AppConfig>) => {
    const next = await window.hubAPI.saveConfig(partial);
    setConfig(next);
  }, []);

  const recordActivity = useCallback(
    (entry: Omit<ActivityHistoryItem, 'id' | 'timestamp'>) => {
      const cfg = configRef.current;
      if (!cfg) return;
      const prev = Array.isArray(cfg.activityHistory) ? cfg.activityHistory : [];
      const dedupeKey = `${entry.kind}:${entry.itemId || ''}:${entry.toolId || ''}:${entry.url || ''}:${entry.action || 'opened'}`;
      const filtered = prev.filter(
        (x) =>
          `${x.kind}:${x.itemId || ''}:${x.toolId || ''}:${x.url || ''}:${x.action || 'opened'}` !== dedupeKey,
      );
      const nextItem: ActivityHistoryItem = {
        ...entry,
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      };
      void saveConfig({ activityHistory: [nextItem, ...filtered].slice(0, 20) });
    },
    [saveConfig],
  );

  const handleToggleToolInPlatforms = useCallback(
    async (toolId: string) => {
      const cfg = configRef.current;
      if (!cfg) return;
      const nextTools = cfg.tools.map((t) =>
        t.id === toolId ? { ...t, showInPlatforms: !t.showInPlatforms } : t,
      );
      await saveConfig({ tools: nextTools });
    },
    [saveConfig],
  );

  const handleClearCache = useCallback(async () => {
    await window.hubAPI.clearWebCache();
  }, []);

  const handleUpdateWebItem = useCallback(
    async (webId: string, patch: Partial<WebAppItem>) => {
      const cfg = configRef.current;
      if (!cfg) return;
      const nextWebs = cfg.webs.map((w) => (w.id === webId ? { ...w, ...patch } : w));
      await saveConfig({ webs: nextWebs });
    },
    [saveConfig],
  );

  const handleHibernateInactive = useCallback(async () => {
    const res = await window.hubAPI.hibernateInactiveWebs();
    const lang = normalizeLanguage(configRef.current?.language);
    showToast({
      id: `hibernate-inactive-${Date.now()}`,
      type: res.count > 0 ? 'success' : 'info',
      title:
        res.count > 0
          ? tr(lang, `${res.count} plataforma${res.count > 1 ? 's' : ''} hibernada${res.count > 1 ? 's' : ''}`, `${res.count} platform${res.count > 1 ? 's' : ''} hibernated`)
          : tr(lang, 'Sin plataformas inactivas para hibernar', 'No inactive platforms to hibernate'),
      message:
        res.count > 0
          ? tr(lang, 'Se liberó memoria RAM manteniendo activas las vistas abiertas y en 2do plano.', 'RAM freed while keeping visible and background-monitored tabs active.')
          : undefined,
    });
  }, [showToast]);

  const handleReloadAllWebs = useCallback(async () => {
    const res = await window.hubAPI.reloadAllWebs();
    const lang = normalizeLanguage(configRef.current?.language);
    showToast({
      id: `reload-all-${Date.now()}`,
      type: 'info',
      title: tr(lang, `Recargando ${res.count} plataforma${res.count !== 1 ? 's' : ''}`, `Reloading ${res.count} platform${res.count !== 1 ? 's' : ''}`),
    });
  }, [showToast]);

  const handleCycleUiEffects = useCallback(() => {
    const cur = configRef.current?.uiEffects || 'full';
    const order: UiEffectsLevel[] = ['full', 'reduced', 'off'];
    const next = order[(order.indexOf(cur) + 1) % order.length];
    void saveConfig({ uiEffects: next });
    const lang = normalizeLanguage(configRef.current?.language);
    const label =
      next === 'full'
        ? tr(lang, 'Suaves (Completo)', 'Smooth (Full)')
        : next === 'reduced'
          ? tr(lang, 'Reducidos', 'Reduced')
          : tr(lang, 'Desactivados', 'Off');
    showToast({
      id: `fx-${Date.now()}`,
      type: 'info',
      title: tr(lang, `Efectos de interfaz: ${label}`, `UI Effects: ${label}`),
    });
  }, [saveConfig, showToast]);

  const handleToggleFocusedWebMute = useCallback(() => {
    if (!focusedWeb || !focusedEffectiveWebId) return;
    if (focusedWeb.isTemporary) {
      void window.hubAPI.webAction(focusedEffectiveWebId, 'toggle-mute');
    } else {
      const nextMuted = !(focusedState?.isMuted ?? focusedWeb.muted);
      void handleUpdateWebItem(focusedWeb.id, { muted: nextMuted });
    }
  }, [focusedWeb, focusedEffectiveWebId, focusedState?.isMuted, handleUpdateWebItem]);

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

  const handleSelectItem = useCallback(async (itemId: string) => {
    setShowSettings(false);
    setShowPalette(false);
    setShowMultiScreen(false);
    await window.hubAPI.activateItem(itemId);
  }, []);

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
      if (target) {
        netToolsStore.jumpAndRun(tab, target);
      } else {
        netToolsStore.setActiveTab(tab);
      }
      await handleSelectItem(TOOLS_ITEM_ID);
    },
    [handleSelectItem],
  );

  const handleOpenInSplit = useCallback(async (itemId: string) => {
    setShowSettings(false);
    setShowPalette(false);
    setShowMultiScreen(false);
    await window.hubAPI.setSplitState(true, itemId);
  }, []);

  const handleSendToScreen = useCallback(async (itemId: string) => {
    setShowSettings(false);
    setShowPalette(false);
    setShowMultiScreen(false);
    await window.hubAPI.multiOpenItemInNewWindow(itemId);
  }, []);

  const handleDockFromScreen = useCallback(async (itemId: string) => {
    setShowSettings(false);
    setShowPalette(false);
    setShowMultiScreen(false);
    await window.hubAPI.multiDockItemToMain(itemId);
  }, []);

  const handleToggleSplit = useCallback(async () => {
    if (!config) return;
    const lang = normalizeLanguage(config.language);
    if (allWebs.length + embeddedSessions.length < 2) {
      showToast({
        id: `split-info-${Date.now()}`,
        type: 'info',
        title: tr(lang, 'Vista dividida', 'Split view'),
        message: tr(
          lang,
          'Necesitas al menos 2 plataformas o apps abiertas para dividir la pantalla.',
          'You need at least 2 platforms or open apps to split the screen.',
        ),
      });
      return;
    }
    setShowSettings(false);
    await window.hubAPI.setSplitState(!config.splitEnabled);
  }, [config, allWebs.length, embeddedSessions.length, showToast]);

  const handleSwapSplit = useCallback(async () => {
    if (!config || !config.splitEnabled || !config.activeWebId || !config.splitRightWebId) return;
    await saveConfig({
      activeWebId: config.splitRightWebId,
      splitRightWebId: config.activeWebId,
    });
  }, [config, saveConfig]);

  const handleLaunchTool = useCallback(
    (toolId: string, target?: string, protocol?: 'ssh' | 'telnet', external?: boolean) => {
      const hadOverlay = showSettings || showPalette;
      setShowSettings(false);
      setShowPalette(false);
      const run = () => {
        window.hubAPI.launchTool({ toolId, target, protocol, external }).catch(() => {});
      };
      if (hadOverlay) {
        // Wait 2 frames so leftPaneRef mounts and reports exact bounds before spawning embedded .exe
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(run);
        });
      } else {
        run();
      }
    },
    [showSettings, showPalette],
  );

  const handleOpenQuickWeb = useCallback((address: string, protocol: 'http' | 'https' = 'http') => {
    setShowSettings(false);
    setShowPalette(false);
    window.hubAPI.openQuickWeb(address, protocol).catch(() => {});
  }, []);

  const handleOpenGoogleWorkspace = useCallback(
    (url?: string, label?: string, pane?: 'left' | 'right', external?: boolean, newTab?: boolean) => {
      const hadOverlay = showSettings || showPalette;
      setShowSettings(false);
      setShowPalette(false);
      const launch = () => {
        window.hubAPI.openGoogleWorkspace({ url, label, pane, external, newTab }).catch(() => {});
      };
      if (hadOverlay) {
        // Wait 2 frames so leftPaneRef/rightPaneRef mounts and reports its real bounds before spawning browser
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(launch);
        });
      } else {
        launch();
      }
    },
    [showSettings, showPalette],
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

  useEffect(() => {
    const unsubSettings = window.hubAPI.onNetmonOpenSettings(() => {
      handleOpenSettings('monitor');
    });
    const unsubUrl = window.hubAPI.onNetmonOpenUrl((url) => {
      if (url) handleOpenQuickWeb(url, 'https');
    });
    return () => {
      unsubSettings();
      unsubUrl();
    };
  }, [handleOpenSettings, handleOpenQuickWeb]);

  const handleCloseFind = useCallback(() => {
    setShowFind(false);
    setFindQuery('');
    setFindResult(null);
    if (focusedEffectiveWebId) {
      window.hubAPI.stopFindInWeb(focusedEffectiveWebId);
    }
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
        const rawTab = action.split(':')[1] || 'companion';
        if (rawTab === 'vault-custom') {
          handleOpenSettings('vault', 'custom');
        } else if (rawTab === 'vault-csv') {
          handleOpenSettings('vault', 'csv');
        } else {
          handleOpenSettings(rawTab as SettingsTab);
        }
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
        handleToggleSplit();
        return;
      }
      if (action === 'toggle-sidebar') {
        saveConfig({ sidebarCollapsed: !config.sidebarCollapsed });
        return;
      }
      if (action === 'find') {
        if (!showSettings && !showPalette && focusedWeb) {
          setShowFind(true);
        }
      }
    },
    [config, focusedWeb, handleOpenSettings, handleOpenToolsTab, handleSelectItem, handleToggleSplit, saveConfig, showSettings, showPalette],
  );

  useEffect(() => window.hubAPI.onShortcut(handleShortcut), [handleShortcut]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!config) return;
      const ctrl = e.ctrlKey || e.metaKey;

      if (e.key === 'Escape') {
        if (showMultiScreen) {
          e.preventDefault();
          setShowMultiScreen(false);
          return;
        }
        if (showPalette) {
          e.preventDefault();
          setShowPalette(false);
          return;
        }
        if (showFind) {
          e.preventDefault();
          handleCloseFind();
          return;
        }
        if (showSettings) {
          e.preventDefault();
          setShowSettings(false);
          return;
        }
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
  }, [config, focusedEmbedded, focusedWeb, focusedEffectiveWebId, handleCloseFind, handleOpenTools, handleShortcut, showFind, showMultiScreen, showPalette, showSettings]);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const container = viewportRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawRatio = (e.clientX - rect.left) / rect.width;
      setDragRatio(Math.max(0.25, Math.min(0.75, rawRatio)));
    };
    const onUp = () => {
      setIsDraggingSplit(false);
      saveConfig({ splitRatio: dragRatio });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingSplit, dragRatio, saveConfig]);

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
      } else if (t.actionType === 'start-app-update') {
        void window.hubAPI.updaterDownload();
      } else if (t.actionType === 'install-app-update') {
        void window.hubAPI.updaterInstallAndRestart();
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
        {
          id: `host-${Date.now()}`,
          label: address,
          address,
          toolId: preferred,
        },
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

  if (!config) {
    return (
      <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: 'var(--bg-app)' }}>
        <Loader2 size={22} className="animate-spin" />
      </div>
    );
  }

  const lang = normalizeLanguage(config.language);
  const L = (es: string, en: string) => tr(lang, es, en);
  const loadedCount = config.webs.filter((w) => webStates[w.id]?.loaded).length;
  const isDarkSurface = isDarkTheme(config.theme);
  const optionStyle = {
    backgroundColor: isDarkSurface ? '#1f2124' : '#ffffff',
    color: isDarkSurface ? '#e8eaed' : '#000000',
  };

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

    // When status === 'ready', the live DWM-owned PuTTY/WinBox window floats cleanly over this rect.
    // Never show a spinner here; clicking brings the embedded window straight to front!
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
        style={{ backgroundColor: 'var(--bg-app)' }}
      >
        {/* TOP BAR (Title Bar + WinBox Toolbar) */}
        <TopBar
          activeWeb={focusedWeb}
          activeEmbedded={focusedEmbedded}
          activeTools={focusedIsTools}
          activeState={focusedState}
          matchingVaultEntries={matchingVaultEntries}
          vaultCount={customVaultCount}
          vaultPopupOpen={vaultPopupOpen}
          extraWindowCount={extraWindowCount}
          showingMultiScreen={showMultiScreen}
          sidebarCollapsed={config.sidebarCollapsed}
          splitEnabled={config.splitEnabled}
          soundEnabled={config.notificationSoundEnabled}
          companionEnabled={config.companionEnabled !== false}
          companionCharacter={config.companionCharacter || 'clippy'}
          theme={config.theme}
          uiZoom={config.uiZoom ?? 1}
          isMaximized={isMaximized}
          showingSettings={showSettings}
          experimentalLayout={true}
          onToggleSidebar={() => saveConfig({ sidebarCollapsed: !config.sidebarCollapsed })}
          onBack={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'back')}
          onForward={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'forward')}
          onReload={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'reload')}
          onStop={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'stop')}
          onHome={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'home')}
          onOpenExternal={() => focusedEffectiveWebId && window.hubAPI.webAction(focusedEffectiveWebId, 'open-external')}
          onToggleFind={() => (showFind ? handleCloseFind() : focusedWeb && setShowFind(true))}
          onToggleSplit={handleToggleSplit}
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
          onCloseEmbedded={(id) => {
            const sess = embeddedSessions.find((s) => s.id === id);
            if (sess) {
              recordActivity({
                kind: 'tool',
                title: sess.title,
                subtitle: sess.toolName,
                toolId: sess.toolId,
                target: sess.target,
                color: sess.color,
                icon: sess.icon,
                action: 'closed',
              });
            }
            window.hubAPI.closeEmbeddedSession(id);
          }}
          onPinQuickWeb={(id) => window.hubAPI.pinQuickWeb(id)}
          onCloseQuickWeb={(id) => window.hubAPI.closeQuickWeb(id)}
          onSelectToolsTab={(tab) => netToolsStore.setActiveTab(tab)}
          onOpenGoogleTab={(url, label) => handleOpenGoogleWorkspace(url, label)}
          onCloseAllGoogle={handleCloseAllGoogle}
          onToggleWebMute={handleToggleFocusedWebMute}
          onToggleNotes={() => {
            setShowPalette(false);
            setShowMultiScreen(false);
            setShowHistory(false);
            setShowFeedback(false);
            setShowNotes((prev) => !prev);
          }}
          showingNotes={showNotes}
          notesCount={config.shiftNotes?.length || 0}
          updateState={updateState}
          onDownloadUpdate={() => void window.hubAPI.updaterDownload()}
          onInstallUpdate={() => void window.hubAPI.updaterInstallAndRestart()}
          onNavigateUrl={(urlOrQuery) => {
            if (focusedEffectiveWebId) {
              void window.hubAPI.navigateWeb(focusedEffectiveWebId, urlOrQuery);
            }
          }}
          onClearCache={handleClearCache}
          onToggleHistory={() => {
            setShowPalette(false);
            setShowMultiScreen(false);
            setShowNotes(false);
            setShowFeedback(false);
            setShowHistory((prev) => !prev);
          }}
          showingHistory={showHistory}
          historyCount={config.activityHistory?.length || 0}
          onToggleFeedback={() => {
            setShowPalette(false);
            setShowMultiScreen(false);
            setShowNotes(false);
            setShowHistory(false);
            setShowFeedback((prev) => !prev);
          }}
          showingFeedback={showFeedback}
          feedbackUnreadCount={feedbackState?.unreadCount || 0}
          feedbackAdminEnabled={Boolean(feedbackState?.adminEnabled)}
        />

      {/* MIDDLE: WINBOX SIDEBAR + WORKSPACE */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden ${
          (config.sidebarPosition || 'left') === 'right'
            ? 'flex-row-reverse'
            : (config.sidebarPosition || 'left') === 'top'
              ? 'flex-col'
              : (config.sidebarPosition || 'left') === 'bottom'
                ? 'flex-col-reverse'
                : 'flex-row'
        }`}
      >
        <Sidebar
          collapsed={config.sidebarCollapsed}
          position={config.sidebarPosition || 'left'}
          onChangePosition={(pos) => saveConfig({ sidebarPosition: pos })}
          experimentalLayout={true}
          webs={config.webs}
          quickWebs={quickWebs}
          subTabsByParent={subTabs.tabsByParent}
          embeddedSessions={embeddedSessions}
          tools={config.tools}
          webStates={webStates}
          googleBrowserLabel={googleBrowserLabel}
          googleApiStatus={googleApiStatus}
          activeItemId={config.activeWebId}
          splitEnabled={config.splitEnabled}
          splitRightItemId={config.splitRightWebId}
          windowBadgeByItem={windowBadgeByItem}
          showingSettings={showSettings}
          toolsRunningCount={toolsRunningCount}
          platformViewMode={config.platformViewMode || 'cards'}
          platformGroupByCategory={Boolean(config.platformGroupByCategory)}
          onChangePlatformViewMode={(mode: PlatformViewMode) => saveConfig({ platformViewMode: mode })}
          onTogglePlatformGroupByCategory={() =>
            saveConfig({ platformGroupByCategory: !config.platformGroupByCategory })
          }
          onUpdateWebItem={handleUpdateWebItem}
          onOpenWebSubTab={(webId) => {
            void handleSelectItem(webId);
            void window.hubAPI.openSubTab(webId);
          }}
          onCopyWebUrl={(webId) => void window.hubAPI.webAction(webId, 'copy-url')}
          onOpenWebExternal={(webId) => void window.hubAPI.webAction(webId, 'open-external')}
          onToggleToolInPlatforms={handleToggleToolInPlatforms}
          onSelectItem={(itemId) => {
            const w = allWebs.find((x) => x.id === itemId);
            if (w) {
              recordActivity({
                kind: w.isTemporary ? 'quickweb' : 'web',
                title: w.name,
                subtitle: webStates[w.id]?.url || w.url,
                itemId: w.id,
                url: webStates[w.id]?.url || w.url,
                color: w.color,
                icon: w.icon,
                action: 'opened',
              });
            } else if (itemId === TOOLS_ITEM_ID) {
              recordActivity({
                kind: 'nettools',
                title: 'NetTools',
                subtitle: 'Ping · IPScan · Whois · Speedtest',
                itemId: TOOLS_ITEM_ID,
                color: '#0284c7',
                icon: 'wrench',
                action: 'opened',
              });
            } else if (itemId === GOOGLE_HUB_ITEM_ID) {
              recordActivity({
                kind: 'google',
                title: 'Google Hub',
                subtitle: 'Gmail · Drive · Calendar · Sheets',
                itemId: GOOGLE_HUB_ITEM_ID,
                color: '#ea4335',
                icon: 'mail',
                action: 'opened',
              });
            }
            void handleSelectItem(itemId);
          }}
          onOpenTools={handleOpenTools}
          onOpenInSplit={handleOpenInSplit}
          onSendToScreen={handleSendToScreen}
          onDockFromScreen={handleDockFromScreen}
          onReloadWeb={(id) => window.hubAPI.webAction(id, 'reload')}
          onHibernateWeb={(id) => window.hubAPI.webAction(id, 'hibernate')}
          onCloseQuickWeb={(id) => {
            const qw = quickWebs.find((x) => x.id === id);
            if (qw) {
              recordActivity({
                kind: 'quickweb',
                title: qw.name,
                subtitle: webStates[qw.id]?.url || qw.url,
                url: webStates[qw.id]?.url || qw.url,
                color: qw.color,
                icon: 'globe',
                action: 'closed',
              });
            }
            window.hubAPI.closeQuickWeb(id);
          }}
          onLaunchTool={(toolId, target, protocol, external) => {
            const t = config.tools.find((x) => x.id === toolId);
            if (t) {
              recordActivity({
                kind: 'tool',
                title: target ? `${t.name} — ${target}` : t.name,
                subtitle: t.subtitle || t.path,
                toolId: t.id,
                target,
                color: t.color,
                icon: t.icon,
                action: 'opened',
              });
            }
            handleLaunchTool(toolId, target, protocol, external);
          }}
          onConfigureToolDir={handleConfigureToolDir}
          onOpenQuickWeb={handleOpenQuickWeb}
          onOpenGoogleWorkspace={handleOpenGoogleWorkspace}
          onOpenNativeOutlook={(pane, external) => {
            setShowSettings(false);
            setShowPalette(false);
            setShowMultiScreen(false);
            recordActivity({
              kind: 'tool',
              title: 'Outlook (Gmail)',
              subtitle: L('Correo nativo de Windows', 'Native Windows Mail'),
              color: '#ea4335',
              icon: 'mail',
              action: 'opened',
            });
            void window.hubAPI.openNativeOutlook(pane, external);
          }}
          onOpenLocalDrive={(pane) => {
            setShowSettings(false);
            setShowPalette(false);
            setShowMultiScreen(false);
            recordActivity({
              kind: 'google',
              title: 'Google Drive (Nativo)',
              subtitle: L('Archivos locales sincronizados', 'Local synced files'),
              itemId: LOCAL_DRIVE_ITEM_ID,
              color: '#1a73e8',
              icon: 'folder',
              action: 'opened',
            });
            if (pane === 'right') {
              void window.hubAPI.setSplitState(true, LOCAL_DRIVE_ITEM_ID);
            } else {
              void handleSelectItem(LOCAL_DRIVE_ITEM_ID);
            }
          }}
          onOpenGoogleHub={(tab?: GoogleHubTab, pane?: 'left' | 'right') => {
            if (tab) {
              setGoogleHubTab(tab);
              setGoogleHubTabKey((k) => k + 1);
            }
            setShowSettings(false);
            setShowPalette(false);
            setShowMultiScreen(false);
            if (pane === 'right') {
              void window.hubAPI.setSplitState(true, GOOGLE_HUB_ITEM_ID);
            } else {
              void handleSelectItem(GOOGLE_HUB_ITEM_ID);
            }
          }}
          onCloseAllGoogle={handleCloseAllGoogle}
          onDetachEmbedded={(id) => window.hubAPI.detachEmbeddedSession(id)}
          onCloseEmbedded={(id) => {
            const sess = embeddedSessions.find((s) => s.id === id);
            if (sess) {
              recordActivity({
                kind: 'tool',
                title: sess.title,
                subtitle: sess.toolName,
                toolId: sess.toolId,
                target: sess.target,
                color: sess.color,
                icon: sess.icon,
                action: 'closed',
              });
            }
            window.hubAPI.closeEmbeddedSession(id);
          }}
          onOpenSettings={handleOpenSettings}
          onOpenPalette={() => setShowPalette(true)}
        />

        {/* MAIN CONTENT AREA + DOCKED RIGHT DRAWERS (keeps background web page visible!) */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-row overflow-hidden">
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
          {credentialPrompt && !overlayActive && (
            <Suspense fallback={null}>
              <CredentialSaveBar
                prompt={credentialPrompt}
                onDismiss={() => setCredentialPrompt(null)}
                onSaved={(msg) => {
                  setCredentialPrompt(null);
                  showToast({
                    id: `cred-saved-${Date.now()}`,
                    type: 'success',
                    title: L('Credencial guardada', 'Credential saved'),
                    message: msg,
                  });
                }}
              />
            </Suspense>
          )}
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

          {showMultiScreen ? (
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center">
                  <Loader2 size={20} className="animate-spin" />
                </div>
              }
            >
              <MultiScreenModal
                snapshot={multiScreen}
                theme={config.theme}
                webs={config.webs}
                quickWebs={quickWebs}
                embeddedSessions={embeddedSessions}
                onClose={() => setShowMultiScreen(false)}
                onApplyPreset={async (preset, secId, thirdId) => {
                  const next = await window.hubAPI.multiApplyPreset(preset, secId, thirdId);
                  setMultiScreen(next);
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
                onOpenNotes={() => setShowNotes(true)}
                onHibernateInactive={handleHibernateInactive}
                onReloadAllWebs={handleReloadAllWebs}
                onCycleTheme={handleCycleTheme}
                onCycleUiEffects={handleCycleUiEffects}
                onToggleSplit={handleToggleSplit}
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
                updateState={updateState}
                onCheckUpdates={() => void window.hubAPI.updaterCheck(true)}
                onDownloadUpdate={() => void window.hubAPI.updaterDownload()}
                onInstallUpdate={() => void window.hubAPI.updaterInstallAndRestart()}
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
                {hasRightPane && (leftWeb || leftEmbedded || leftIsTools || leftIsGoogleHub || leftIsLocalDrive) && (
                  <div
                    onClick={() => window.hubAPI.setFocusedPane('left')}
                    className="h-[24px] shrink-0 px-1.5 flex items-center justify-between gap-2 cursor-pointer"
                    style={{
                      background: config.focusedPane === 'left' ? 'var(--titlebar-bg)' : 'var(--bg-tab-inactive)',
                      color: config.focusedPane === 'left' ? 'var(--titlebar-text)' : 'var(--text-secondary)',
                    }}
                  >
                    <select
                      value={leftIsTools ? TOOLS_ITEM_ID : leftIsGoogleHub ? GOOGLE_HUB_ITEM_ID : leftIsLocalDrive ? LOCAL_DRIVE_ITEM_ID : (leftWeb || leftEmbedded)!.id}
                      onChange={(e) => window.hubAPI.activateItem(e.target.value, 'left')}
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
                      <option value={GOOGLE_HUB_ITEM_ID} style={optionStyle}>
                        [Google] Gmail / Drive / Sheets
                      </option>
                      <option value={LOCAL_DRIVE_ITEM_ID} style={optionStyle}>
                        [Drive Nativo] Archivos de Google Drive
                      </option>
                      <option value={TOOLS_ITEM_ID} style={optionStyle}>
                        [Tools] Ping / Tracert / IP Scan
                      </option>
                    </select>
                    <div className="flex items-center gap-0.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const targetId = leftIsTools
                            ? TOOLS_ITEM_ID
                            : leftIsGoogleHub
                              ? GOOGLE_HUB_ITEM_ID
                              : (leftWeb || leftEmbedded)?.id;
                          if (targetId) void handleSendToScreen(targetId);
                        }}
                        title={L('Sacar a otra pantalla (Multipantalla)', 'Pop out to another monitor (Multi-Screen)')}
                        className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                      >
                        <MonitorUp size={10} />
                      </button>
                      {leftEffectiveWebId ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            window.hubAPI.webAction(leftEffectiveWebId, 'reload');
                          }}
                          title={L('Recargar panel izquierdo', 'Reload left pane')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <RotateCw size={10} />
                        </button>
                      ) : leftEmbedded ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            window.hubAPI.detachEmbeddedSession(leftEmbedded.id);
                          }}
                          title={L('Desacoplar', 'Detach')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <ExternalLink size={10} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}

                {/* INTERNAL MULTI-TAB STRIP FOR LEFT WEB */}
                {leftWeb && leftEffectiveWebId && (
                  <TabBar
                    parentWeb={leftWeb}
                    mainState={webStates[leftWeb.id] ?? null}
                    subTabs={subTabs.tabsByParent[leftWeb.id] ?? []}
                    activeTabId={leftEffectiveWebId}
                    webStates={webStates}
                    experimentalLayout={true}
                    onSelectTab={(tabId) => {
                      window.hubAPI.setFocusedPane('left');
                      window.hubAPI.selectSubTab(leftWeb.id, tabId);
                    }}
                    onOpenNewTab={() => {
                      window.hubAPI.setFocusedPane('left');
                      window.hubAPI.openSubTab(leftWeb.id);
                    }}
                    onCloseTab={(tabId) => {
                      const stTab = (subTabs.tabsByParent[leftWeb.id] ?? []).find((t) => t.id === tabId);
                      const stState = webStates[tabId];
                      if (stTab || stState) {
                        recordActivity({
                          kind: 'subtab',
                          title: stState?.title || stTab?.title || leftWeb.name,
                          subtitle: stState?.url || stTab?.url || leftWeb.url,
                          parentWebId: leftWeb.id,
                          url: stState?.url || stTab?.url || leftWeb.url,
                          color: leftWeb.color,
                          icon: leftWeb.icon,
                          action: 'closed',
                        });
                      }
                      window.hubAPI.closeSubTab(leftWeb.id, tabId);
                    }}
                  />
                )}

                <div
                  ref={leftPaneRef}
                  onMouseDown={() => hasRightPane && config.focusedPane !== 'left' && window.hubAPI.setFocusedPane('left')}
                  className="win-sunken flex-1 min-h-0 relative overflow-hidden"
                >
                  {isDraggingSplit && (leftWeb || leftEmbedded || leftIsTools) ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5">
                      <IconGlyph
                        name={leftIsTools ? 'wrench' : (leftWeb || leftEmbedded)!.icon}
                        size={26}
                        style={{ color: leftIsTools ? '#0284c7' : (leftWeb || leftEmbedded)!.color }}
                      />
                      <div className="text-xs font-bold">
                        {leftIsTools ? 'Tools (Ping / Tracert / IP Scan)' : leftWeb ? leftWeb.name : leftEmbedded?.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">{Math.round(dragRatio * 100)}%</div>
                    </div>
                  ) : leftIsLocalDrive ? (
                    <Suspense
                      fallback={
                        <div className="w-full h-full flex items-center justify-center">
                          <Loader2 size={20} className="animate-spin" />
                        </div>
                      }
                    >
                      <LocalDriveView
                        onNotifyCopy={(label) =>
                          showToast({ id: `copy-${Date.now()}`, type: 'info', title: L('Ruta copiada', 'Path copied'), message: label })
                        }
                      />
                    </Suspense>
                  ) : leftIsGoogleHub ? (
                    <Suspense
                      fallback={
                        <div className="w-full h-full flex items-center justify-center">
                          <Loader2 size={20} className="animate-spin" />
                        </div>
                      }
                    >
                      <GoogleHubView
                        theme={config.theme}
                        initialTab={googleHubTab}
                        tabRequestKey={googleHubTabKey}
                        status={googleApiStatus}
                        onStatusRefresh={() => void window.hubAPI.googleApiGetStatus().then(setGoogleApiStatus)}
                      />
                    </Suspense>
                  ) : leftIsTools ? (
                    <Suspense
                      fallback={
                        <div className="w-full h-full flex items-center justify-center">
                          <Loader2 size={20} className="animate-spin" />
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
                      <Loader2 size={20} className="animate-spin" style={{ color: leftWeb.color }} />
                      <span className="text-xs">{L(`Cargando ${leftWeb.name}...`, `Loading ${leftWeb.name}...`)}</span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* DRAGGABLE CLASSIC SPLIT DIVIDER */}
              {hasRightPane && (
                <div
                  onMouseDown={() => setIsDraggingSplit(true)}
                  title={L('Arrastra para ajustar los paneles', 'Drag to resize panes')}
                  className="win-raised w-[6px] shrink-0 cursor-col-resize flex items-center justify-center"
                >
                  <div className="w-[2px] h-10 bg-[var(--bevel-mid-dark)]" />
                </div>
              )}

              {/* RIGHT PANE */}
              {hasRightPane && (rightWeb || rightEmbedded || rightIsTools || rightIsGoogleHub || rightIsLocalDrive) && (
                <div className="flex-1 flex flex-col min-w-0 h-full">
                  <div
                    onClick={() => window.hubAPI.setFocusedPane('right')}
                    className="h-[24px] shrink-0 px-1.5 flex items-center justify-between gap-2 cursor-pointer"
                    style={{
                      background: config.focusedPane === 'right' ? 'var(--titlebar-bg)' : 'var(--bg-tab-inactive)',
                      color: config.focusedPane === 'right' ? 'var(--titlebar-text)' : 'var(--text-secondary)',
                    }}
                  >
                    <select
                      value={rightIsTools ? TOOLS_ITEM_ID : rightIsGoogleHub ? GOOGLE_HUB_ITEM_ID : rightIsLocalDrive ? LOCAL_DRIVE_ITEM_ID : (rightWeb || rightEmbedded)!.id}
                      onChange={(e) => window.hubAPI.activateItem(e.target.value, 'right')}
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
                      <option value={GOOGLE_HUB_ITEM_ID} style={optionStyle}>
                        [Google] Gmail / Drive / Sheets
                      </option>
                      <option value={LOCAL_DRIVE_ITEM_ID} style={optionStyle}>
                        [Drive Nativo] Archivos de Google Drive
                      </option>
                      <option value={TOOLS_ITEM_ID} style={optionStyle}>
                        [Tools] Ping / Tracert / IP Scan
                      </option>
                    </select>
                    <div className="flex items-center gap-0.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const targetId = rightIsTools
                            ? TOOLS_ITEM_ID
                            : rightIsGoogleHub
                              ? GOOGLE_HUB_ITEM_ID
                              : (rightWeb || rightEmbedded)?.id;
                          if (targetId) void handleSendToScreen(targetId);
                        }}
                        title={L('Sacar a otra pantalla (Multipantalla)', 'Pop out to another monitor (Multi-Screen)')}
                        className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                      >
                        <MonitorUp size={10} />
                      </button>
                      {rightEffectiveWebId ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            window.hubAPI.webAction(rightEffectiveWebId, 'reload');
                          }}
                          title={L('Recargar panel derecho', 'Reload right pane')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <RotateCw size={10} />
                        </button>
                      ) : rightEmbedded ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            window.hubAPI.detachEmbeddedSession(rightEmbedded.id);
                          }}
                          title={L('Desacoplar', 'Detach')}
                          className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                        >
                          <ExternalLink size={10} />
                        </button>
                      ) : null}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSwapSplit();
                        }}
                        title={L('Intercambiar paneles', 'Swap panes')}
                        className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                      >
                        <ArrowLeftRight size={10} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          window.hubAPI.setSplitState(false);
                        }}
                        title={L('Cerrar vista dividida', 'Close split view')}
                        className="win-btn w-[18px] h-[17px] flex items-center justify-center"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  </div>

                  {/* INTERNAL MULTI-TAB STRIP FOR RIGHT WEB */}
                  {rightWeb && rightEffectiveWebId && (
                    <TabBar
                      parentWeb={rightWeb}
                      mainState={webStates[rightWeb.id] ?? null}
                      subTabs={subTabs.tabsByParent[rightWeb.id] ?? []}
                      activeTabId={rightEffectiveWebId}
                      webStates={webStates}
                      experimentalLayout={true}
                      onSelectTab={(tabId) => {
                        window.hubAPI.setFocusedPane('right');
                        window.hubAPI.selectSubTab(rightWeb.id, tabId);
                      }}
                      onOpenNewTab={() => {
                        window.hubAPI.setFocusedPane('right');
                        window.hubAPI.openSubTab(rightWeb.id);
                      }}
                      onCloseTab={(tabId) => {
                        const stTab = (subTabs.tabsByParent[rightWeb.id] ?? []).find((t) => t.id === tabId);
                        const stState = webStates[tabId];
                        if (stTab || stState) {
                          recordActivity({
                            kind: 'subtab',
                            title: stState?.title || stTab?.title || rightWeb.name,
                            subtitle: stState?.url || stTab?.url || rightWeb.url,
                            parentWebId: rightWeb.id,
                            url: stState?.url || stTab?.url || rightWeb.url,
                            color: rightWeb.color,
                            icon: rightWeb.icon,
                            action: 'closed',
                          });
                        }
                        window.hubAPI.closeSubTab(rightWeb.id, tabId);
                      }}
                    />
                  )}

                  <div
                    ref={rightPaneRef}
                    onMouseDown={() => config.focusedPane !== 'right' && window.hubAPI.setFocusedPane('right')}
                    className="win-sunken flex-1 min-h-0 relative overflow-hidden"
                  >
                    {isDraggingSplit ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5">
                        <IconGlyph
                          name={rightIsTools ? 'wrench' : (rightWeb || rightEmbedded)!.icon}
                          size={26}
                          style={{ color: rightIsTools ? '#0284c7' : (rightWeb || rightEmbedded)!.color }}
                        />
                        <div className="text-xs font-bold">
                          {rightIsTools ? 'Tools (Ping / Tracert / IP Scan)' : rightWeb ? rightWeb.name : rightEmbedded?.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {Math.round((1 - dragRatio) * 100)}%
                        </div>
                      </div>
                    ) : rightIsLocalDrive ? (
                      <Suspense
                        fallback={
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 size={20} className="animate-spin" />
                          </div>
                        }
                      >
                        <LocalDriveView
                          onNotifyCopy={(label) =>
                            showToast({ id: `copy-${Date.now()}`, type: 'info', title: L('Ruta copiada', 'Path copied'), message: label })
                          }
                        />
                      </Suspense>
                    ) : rightIsGoogleHub ? (
                      <Suspense
                        fallback={
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 size={20} className="animate-spin" />
                          </div>
                        }
                      >
                        <GoogleHubView
                          theme={config.theme}
                          initialTab={googleHubTab}
                          tabRequestKey={googleHubTabKey}
                          status={googleApiStatus}
                          onStatusRefresh={() => void window.hubAPI.googleApiGetStatus().then(setGoogleApiStatus)}
                        />
                      </Suspense>
                    ) : rightIsTools ? (
                      <Suspense
                        fallback={
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 size={20} className="animate-spin" />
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
                        <Loader2 size={20} className="animate-spin" style={{ color: rightWeb.color }} />
                        <span className="text-xs">{L(`Cargando ${rightWeb.name}...`, `Loading ${rightWeb.name}...`)}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {showNotes && (
          <Suspense fallback={null}>
            <ShiftNotesDrawer
              notes={config.shiftNotes || []}
              tools={config.tools}
              onSaveNotes={(nextNotes: ShiftNoteItem[]) => void saveConfig({ shiftNotes: nextNotes })}
              onLaunchTool={(id, t, p) => handleLaunchTool(id, t, p)}
              onOpenQuickWeb={handleOpenQuickWeb}
              onOpenToolsTab={handleOpenToolsTab}
              onClose={() => setShowNotes(false)}
            />
          </Suspense>
        )}

        {showHistory && (
          <Suspense fallback={null}>
            <ActivityHistoryDrawer
              items={config.activityHistory || []}
              onReopen={(item) => {
                if (item.kind === 'web' && item.itemId) {
                  void handleSelectItem(item.itemId);
                } else if (item.kind === 'subtab' && item.parentWebId && item.url) {
                  void handleSelectItem(item.parentWebId);
                  void window.hubAPI.openSubTab(item.parentWebId, item.url);
                } else if (item.kind === 'quickweb' && item.url) {
                  void handleOpenQuickWeb(item.url);
                } else if (item.kind === 'tool' && item.toolId) {
                  handleLaunchTool(item.toolId, item.target);
                } else if (item.kind === 'nettools') {
                  handleOpenTools();
                } else if (item.kind === 'google') {
                  void handleSelectItem(item.itemId || GOOGLE_HUB_ITEM_ID);
                }
              }}
              onClear={() => void saveConfig({ activityHistory: [] })}
              onClose={() => setShowHistory(false)}
            />
          </Suspense>
        )}

        {showFeedback && feedbackState && (
          <Suspense fallback={null}>
            <FeedbackDrawer
              state={feedbackState}
              onStateChange={setFeedbackState}
              onClose={() => setShowFeedback(false)}
            />
          </Suspense>
        )}
        </div>
      </div>

      {/* CLASSIC WIN95 RECESSED STATUS BAR */}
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
        experimentalLayout={Boolean(config.experimentalLayout)}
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
        uiEffects={config.uiEffects || 'full'}
        onCycleUiEffects={handleCycleUiEffects}
        onHibernateInactive={handleHibernateInactive}
        appVersion={updateState?.currentVersion}
        onCheckUpdates={() => void window.hubAPI.updaterCheck(true)}
        netmonDeviceCount={config.netmonDevices?.length || 0}
        netmonAlertLevel={(() => {
          const devs = config.netmonDevices || [];
          if (devs.length === 0) return 'idle' as const;
          const snapById = new Map((netmonState?.devices || []).map((d) => [d.deviceId, d]));
          let level: 'ok' | 'warn' | 'crit' | 'idle' = 'idle';
          for (const d of devs) {
            const snap = snapById.get(d.id);
            if (!snap) continue;
            if (snap.status === 'down') return 'crit' as const;
            if (snap.needsLogin || snap.error) {
              level = 'warn';
              continue;
            }
            if (level === 'idle') level = 'ok';
            const en = new Set(d.enabledMetrics || []);
            const sel = new Set(d.selectedSensors || []);
            for (const s of snap.sensors) {
              if (en.size > 0 && !en.has(s.category)) continue;
              if (sel.size > 0 && !sel.has(s.id) && !sel.has(s.name)) continue;
              if (s.state === 'crit') return 'crit' as const;
              if (s.state === 'warn') level = 'warn';
            }
          }
          return level;
        })()}
        netmonOpen={showNetmonMonitor}
        onToggleNetmonMonitor={() => {
          void window.hubAPI.netmonPopupToggle();
        }}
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
        sidebarPosition={config.sidebarPosition || 'left'}
        onCycleSidebarPosition={() => {
          const cur = config.sidebarPosition || 'left';
          const next = cur === 'left' ? 'right' : cur === 'right' ? 'top' : cur === 'top' ? 'bottom' : 'left';
          void saveConfig({ sidebarPosition: next });
        }}
      />
    </div>
    </I18nProvider>
  );
};

export default App;
