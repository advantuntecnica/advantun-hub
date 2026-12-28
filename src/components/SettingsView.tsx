import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  KeyRound,
  Keyboard,
  Languages,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Volume2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getCompanionList,
  getCompanionMeta,
  normalizeCompanionCharacter,
} from '../../shared/companions';
import { getGoogleAppLabel } from '../../shared/i18n';
import {
  PLATFORM_CATEGORIES,
  PLATFORM_PRESETS,
  getPlatformCategoryLabel,
  getPlatformCategoryMeta,
  inferPlatformCategory,
} from '../../shared/platforms';
import {
  DEFAULT_CUSTOM_THEME,
  GOOGLE_WORKSPACE_APPS,
  isDarkTheme,
  type AppConfig,
  type AppDataPathsInfo,
  type AppLanguage,
  type AppTheme,
  type AppUpdateState,
  type CompanionMood,
  type CompanionStatus,
  type CustomProfileSummary,
  type CustomThemeConfig,
  type GeminiModelOption,
  type GoogleBrowserEngine,
  type GoogleBrowserInfo,
  type LocalToolItem,
  type LocalToolKind,
  type NetMonDeviceConfig,
  type NetMonDeviceSnapshot,
  type NetMonMetricCategory,
  type NetMonThresholds,
  type NotificationSoundStyle,
  type PlatformCategory,
  type PlatformViewMode,
  type SavedHost,
  type UiEffectsLevel,
  type VaultEntrySummary,
  type VaultProfileType,
  type WebAppItem,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { CUSTOM_THEME_PRESETS } from '../utils/customTheme';
import { playNotificationSound } from '../utils/sound';
import { CompanionCharacter } from './CompanionCharacter';
import { COLOR_SWATCHES, ICON_OPTIONS, IconGlyph, getIconOptionLabel } from './IconGlyph';

export type SettingsTab = 'webs' | 'tools' | 'hosts' | 'vault' | 'monitor' | 'companion' | 'general';
export type VaultSettingsSubTab = 'custom' | 'csv';

interface SettingsViewProps {
  config: AppConfig;
  initialTab: SettingsTab;
  initialVaultSubTab?: VaultSettingsSubTab;
  onSaveConfig: (partial: Partial<AppConfig>) => Promise<void>;
  onAutoDetectTools: () => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onLaunchTool: (toolId: string, target?: string, protocol?: 'ssh' | 'telnet', external?: boolean) => void;
  onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
  onOpenGoogleWorkspace: (url?: string, label?: string, pane?: 'left' | 'right', external?: boolean) => void;
  onVaultChanged: () => void;
  updateState?: AppUpdateState | null;
  onCheckUpdates?: () => void;
  onDownloadUpdate?: () => void;
  onInstallUpdate?: () => void;
  onClose: () => void;
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  config,
  initialTab,
  initialVaultSubTab = 'custom',
  onSaveConfig,
  onAutoDetectTools,
  onResetDefaults,
  onLaunchTool,
  onOpenQuickWeb,
  onOpenGoogleWorkspace,
  onVaultChanged,
  updateState = null,
  onCheckUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onClose,
}) => {
  const { lang, L } = useI18n();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [vaultSubTab, setVaultSubTab] = useState<VaultSettingsSubTab>(initialVaultSubTab);

  // Sync tab when opened with a specific tab
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setVaultSubTab(initialVaultSubTab);
  }, [initialVaultSubTab]);

  // Web form state
  const [editingWebId, setEditingWebId] = useState<string | null>(null);
  const [webName, setWebName] = useState('');
  const [webSubtitle, setWebSubtitle] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const [webColor, setWebColor] = useState('#0ea5e9');
  const [webIcon, setWebIcon] = useState('globe');
  const [webIsolated, setWebIsolated] = useState(false);
  const [webIgnoreCert, setWebIgnoreCert] = useState(false);
  const [webNotifs, setWebNotifs] = useState(true);
  const [webBgKeepAlive, setWebBgKeepAlive] = useState(false);
  const [webUseNativeBrowser, setWebUseNativeBrowser] = useState(false);
  const [webCategory, setWebCategory] = useState<PlatformCategory>('otros');
  const [webPinned, setWebPinned] = useState(false);
  const [webMuted, setWebMuted] = useState(false);
  const [webAutoReload, setWebAutoReload] = useState<number>(0);

  // Tool form state
  const [editingToolId, setEditingToolId] = useState<string | null>(null);
  const [toolName, setToolName] = useState('');
  const [toolSubtitle, setToolSubtitle] = useState('');
  const [toolPath, setToolPath] = useState('');
  const [toolKind, setToolKind] = useState<LocalToolKind>('custom');
  const [toolArgs, setToolArgs] = useState('');
  const [toolColor, setToolColor] = useState('#3b82f6');
  const [toolIcon, setToolIcon] = useState('wrench');
  const [toolEmbed, setToolEmbed] = useState(true);
  const [toolShowInPlatforms, setToolShowInPlatforms] = useState(false);
  const [toolDirError, setToolDirError] = useState<string | null>(null);

  // Saved host form state
  const [hostLabel, setHostLabel] = useState('');
  const [hostAddress, setHostAddress] = useState('');
  const [hostToolId, setHostToolId] = useState(config.tools[0]?.id || 'winbox4');
  const [hostProtocol, setHostProtocol] = useState<'ssh' | 'telnet' | 'http' | 'https'>('ssh');
  const [hostNotes, setHostNotes] = useState('');

  // Independent Custom Profiles state (TopBar quick passwords — separate from CSV URL vault)
  const [customProfiles, setCustomProfiles] = useState<CustomProfileSummary[]>([]);
  const [customSearch, setCustomSearch] = useState('');
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customType, setCustomType] = useState<VaultProfileType>('both');
  const [customName, setCustomName] = useState('');
  const [customUser, setCustomUser] = useState('');
  const [customPass, setCustomPass] = useState('');
  const [customNote, setCustomNote] = useState('');

  // CSV / URL Vault & Google Browser state
  const [googleBrowserInfo, setGoogleBrowserInfo] = useState<GoogleBrowserInfo | null>(null);
  const [vaultEntries, setVaultEntries] = useState<VaultEntrySummary[]>([]);
  const [vaultSearch, setVaultSearch] = useState('');
  const [editingCredId, setEditingCredId] = useState<string | null>(null);
  const [credName, setCredName] = useState('');
  const [credUrl, setCredUrl] = useState('');
  const [credUser, setCredUser] = useState('');
  const [credPass, setCredPass] = useState('');
  const [credNote, setCredNote] = useState('');

  // NetMon Monitorización state
  const [netmonNewUrl, setNetmonNewUrl] = useState('');
  const [netmonNewName, setNetmonNewName] = useState('');
  const [netmonProbingId, setNetmonProbingId] = useState<string | null>(null);
  const [netmonProbed, setNetmonProbed] = useState<Record<string, NetMonDeviceSnapshot>>({});
  const [netmonFeedback, setNetmonFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const NETMON_METRIC_OPTIONS: Array<{ id: NetMonMetricCategory; labelEs: string; labelEn: string }> = [
    { id: 'temperature', labelEs: 'Temperaturas', labelEn: 'Temperatures' },
    { id: 'psu', labelEs: 'PSU / Fuentes', labelEn: 'PSU / Power' },
    { id: 'cpu', labelEs: 'Procesador (CPU)', labelEn: 'Processor (CPU)' },
    { id: 'memory', labelEs: 'Memoria', labelEn: 'Memory' },
    { id: 'voltage', labelEs: 'Voltaje', labelEn: 'Voltage' },
    { id: 'fans', labelEs: 'Ventiladores', labelEn: 'Fans' },
    { id: 'uptime', labelEs: 'Uptime', labelEn: 'Uptime' },
  ];

  const handleAddNetmonDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = netmonNewUrl.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://netmon.advantun.com/device/${raw.replace(/^\/+/, '')}`;
    const idMatch = normalized.match(/\/device\/(\d+)/i);
    const defaultName = idMatch ? `NetMon #${idMatch[1]}` : normalized.replace(/^https?:\/\//i, '').slice(0, 32);
    const newDev: NetMonDeviceConfig = {
      id: `netmon-${Date.now().toString(36)}`,
      name: netmonNewName.trim() || defaultName,
      url: normalized,
      enabledMetrics: ['temperature', 'psu', 'cpu', 'memory'],
      selectedSensors: [],
    };
    const nextList = [...(config.netmonDevices || []), newDev];
    await onSaveConfig({ netmonDevices: nextList });
    setNetmonNewUrl('');
    setNetmonNewName('');
    setNetmonFeedback({ ok: true, text: L(`Equipo "${newDev.name}" agregado. Escaneando sensores...`, `Device "${newDev.name}" added. Probing sensors...`) });
    void handleProbeNetmonDevice(newDev);
  };

  const handleRemoveNetmonDevice = async (devId: string) => {
    const nextList = (config.netmonDevices || []).filter((d) => d.id !== devId);
    await onSaveConfig({ netmonDevices: nextList });
  };

  const handleToggleNetmonMetric = async (devId: string, metric: NetMonMetricCategory) => {
    const nextList = (config.netmonDevices || []).map((d) => {
      if (d.id !== devId) return d;
      const has = d.enabledMetrics.includes(metric);
      const nextMetrics = has
        ? d.enabledMetrics.filter((m) => m !== metric)
        : [...d.enabledMetrics, metric];
      return { ...d, enabledMetrics: nextMetrics.length > 0 ? nextMetrics : [metric] };
    });
    await onSaveConfig({ netmonDevices: nextList });
  };

  const [netmonLastAnchorIdx, setNetmonLastAnchorIdx] = useState<Record<string, number>>({});
  const [netmonIntervalInput, setNetmonIntervalInput] = useState<string>(() =>
    String(config.netmonMonitorIntervalSec ?? (config.netmonMonitorIntervalMin ? config.netmonMonitorIntervalMin * 60 : 300)),
  );

  useEffect(() => {
    const sec = config.netmonMonitorIntervalSec ?? (config.netmonMonitorIntervalMin ? config.netmonMonitorIntervalMin * 60 : 300);
    setNetmonIntervalInput(String(sec));
  }, [config.netmonMonitorIntervalSec, config.netmonMonitorIntervalMin]);

  useEffect(() => {
    if (tab !== 'monitor') return;
    window.hubAPI
      .netmonGetState()
      .then((st) => {
        if (st?.devices?.length) {
          setNetmonProbed((prev) => {
            const next = { ...prev };
            for (const snap of st.devices) {
              if (!next[snap.deviceId]) next[snap.deviceId] = snap;
            }
            return next;
          });
        }
      })
      .catch(() => {});
  }, [tab]);

  const handleUpdateNetmonThreshold = async (
    devId: string,
    key: keyof NetMonThresholds,
    rawVal: string,
  ) => {
    const trimmed = rawVal.trim();
    const parsed = trimmed === '' ? undefined : Number(trimmed);
    const cleanVal = parsed !== undefined && Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
    const nextList = (config.netmonDevices || []).map((d) => {
      if (d.id !== devId) return d;
      const nextThresholds: NetMonThresholds = { ...(d.thresholds || {}) };
      if (cleanVal === undefined) {
        delete nextThresholds[key];
      } else {
        nextThresholds[key] = cleanVal;
      }
      return { ...d, thresholds: nextThresholds };
    });
    await onSaveConfig({ netmonDevices: nextList });
  };

  const handleNetmonSensorClick = async (
    e: React.MouseEvent,
    dev: NetMonDeviceConfig,
    sensors: NetMonDeviceSnapshot['sensors'],
    idx: number,
  ) => {
    e.preventDefault();
    const allIds = sensors.map((x) => x.id);
    const rawSel = dev.selectedSensors || [];
    const currentSelected = new Set<string>(
      rawSel.length === 0 ? allIds : rawSel.filter((id) => id !== '__none__'),
    );
    const clickedId = sensors[idx].id;
    const anchor = netmonLastAnchorIdx[dev.id];

    if (e.shiftKey && typeof anchor === 'number' && anchor >= 0 && anchor < sensors.length) {
      // SHIFT + Left Click: contiguous range selection like Windows Explorer
      const start = Math.min(anchor, idx);
      const end = Math.max(anchor, idx);
      for (let i = start; i <= end; i++) {
        currentSelected.add(sensors[i].id);
      }
    } else if (e.altKey) {
      // ALT + Left Click: alternated multi-select toggle
      if (currentSelected.has(clickedId)) currentSelected.delete(clickedId);
      else currentSelected.add(clickedId);
      setNetmonLastAnchorIdx((prev) => ({ ...prev, [dev.id]: idx }));
    } else {
      // Normal click: toggle individual item & set anchor
      if (currentSelected.has(clickedId)) currentSelected.delete(clickedId);
      else currentSelected.add(clickedId);
      setNetmonLastAnchorIdx((prev) => ({ ...prev, [dev.id]: idx }));
    }

    let nextSelected: string[];
    if (currentSelected.size === 0) {
      nextSelected = ['__none__'];
    } else if (currentSelected.size >= allIds.length) {
      nextSelected = [];
    } else {
      nextSelected = Array.from(currentSelected);
    }

    const nextList = (config.netmonDevices || []).map((d) =>
      d.id === dev.id ? { ...d, selectedSensors: nextSelected } : d,
    );
    await onSaveConfig({ netmonDevices: nextList });
  };

  const handleToggleAllNetmonSensors = async (dev: NetMonDeviceConfig, sensors: NetMonDeviceSnapshot['sensors']) => {
    const rawSel = dev.selectedSensors || [];
    const isAllSelected =
      rawSel.length === 0 || (rawSel.filter((id) => id !== '__none__').length >= sensors.length && sensors.length > 0);
    const nextSelected = isAllSelected ? ['__none__'] : [];
    const nextList = (config.netmonDevices || []).map((d) =>
      d.id === dev.id ? { ...d, selectedSensors: nextSelected } : d,
    );
    await onSaveConfig({ netmonDevices: nextList });
  };

  const handleProbeNetmonDevice = async (dev: NetMonDeviceConfig) => {
    setNetmonProbingId(dev.id);
    setNetmonFeedback(null);
    try {
      const snap = await window.hubAPI.netmonProbeDevice(dev.url);
      setNetmonProbed((prev) => ({ ...prev, [dev.id]: snap }));
      if (snap.needsLogin) {
        setNetmonFeedback({
          ok: false,
          text: L(
            'NetMon requiere iniciar sesión primero. Abrí NetMon en la barra lateral, iniciá sesión y volvé a escanear.',
            'NetMon requires login first. Open NetMon from the sidebar, sign in, and probe again.',
          ),
        });
      } else if (snap.error) {
        setNetmonFeedback({ ok: false, text: snap.error });
      } else {
        // Update friendly name if still default and server returned device name
        if (snap.name && (!dev.name || /^NetMon #\d+$/.test(dev.name))) {
          const nextList = (config.netmonDevices || []).map((d) =>
            d.id === dev.id ? { ...d, name: snap.name || d.name } : d,
          );
          await onSaveConfig({ netmonDevices: nextList });
        }
        setNetmonFeedback({
          ok: true,
          text: L(
            `Escaneo OK: ${snap.sensors.length} sensores detectados en ${snap.name || dev.name || dev.url}.`,
            `Probe OK: ${snap.sensors.length} sensors detected on ${snap.name || dev.name || dev.url}.`,
          ),
        });
      }
    } catch (err) {
      setNetmonFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setNetmonProbingId(null);
    }
  };

  // AI Companion (Clippy) state
  const [companionStatus, setCompanionStatus] = useState<CompanionStatus | null>(null);
  const [dataPaths, setDataPaths] = useState<AppDataPathsInfo | null>(null);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [availableModels, setAvailableModels] = useState<GeminiModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [previewMood, setPreviewMood] = useState<CompanionMood>('idle');
  const [testingApi, setTestingApi] = useState(false);
  const [apiTestFeedback, setApiTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadGeminiModels = async () => {
    setLoadingModels(true);
    setModelsError(null);
    try {
      const res = await window.hubAPI.companionListModels();
      if (res.ok && res.models.length > 0) {
        setAvailableModels(res.models);
        if (res.recommendedModel && !res.models.some((m) => m.id === config.companionModel)) {
          await onSaveConfig({ companionModel: res.recommendedModel });
        }
      } else {
        setAvailableModels([]);
        if (res.error) setModelsError(res.error);
      }
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    if (tab === 'vault' || tab === 'general') {
      window.hubAPI.getDataPaths().then(setDataPaths).catch(() => {});
    }
    if (tab === 'vault') {
      window.hubAPI.customVaultList().then(setCustomProfiles).catch(() => {});
      window.hubAPI.vaultList().then(setVaultEntries).catch(() => {});
      window.hubAPI.getGoogleBrowserInfo().then(setGoogleBrowserInfo).catch(() => {});
    }
    if (tab === 'companion') {
      window.hubAPI
        .companionGetStatus()
        .then((st) => {
          setCompanionStatus(st);
          if (st.hasApiKey) {
            void loadGeminiModels();
          }
        })
        .catch(() => {});
    }
  }, [tab, config.googleBrowserEngine, config.language]);

  const resetWebForm = () => {
    setEditingWebId(null);
    setWebName('');
    setWebSubtitle('');
    setWebUrl('');
    setWebColor('#0ea5e9');
    setWebIcon('globe');
    setWebIsolated(false);
    setWebIgnoreCert(false);
    setWebNotifs(true);
    setWebBgKeepAlive(false);
    setWebUseNativeBrowser(false);
    setWebCategory('otros');
    setWebPinned(false);
    setWebMuted(false);
    setWebAutoReload(0);
  };

  const startEditWeb = (web: WebAppItem) => {
    setEditingWebId(web.id);
    setWebName(web.name);
    setWebSubtitle(web.subtitle || '');
    setWebUrl(web.url);
    setWebColor(web.color);
    setWebIcon(web.icon || 'globe');
    setWebIsolated(Boolean(web.isolatedSession));
    setWebIgnoreCert(Boolean(web.ignoreCertErrors));
    setWebNotifs(web.notificationsEnabled !== false);
    setWebBgKeepAlive(Boolean(web.keepAliveInBackground));
    setWebUseNativeBrowser(Boolean(web.useNativeBrowser));
    setWebCategory(inferPlatformCategory(web));
    setWebPinned(Boolean(web.pinned));
    setWebMuted(Boolean(web.muted));
    setWebAutoReload(web.autoReloadSeconds || 0);
  };

  const handleSaveWeb = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = normalizeUrl(webUrl);
    if (!webName.trim() || !url) return;

    const existing = editingWebId ? config.webs.find((w) => w.id === editingWebId) : undefined;
    const item: WebAppItem = {
      ...(existing || {}),
      id: editingWebId || `web-${Date.now()}`,
      name: webName.trim(),
      subtitle: webSubtitle.trim() || undefined,
      url,
      color: webColor,
      icon: webIcon,
      isolatedSession: webIsolated,
      ignoreCertErrors: webIgnoreCert,
      notificationsEnabled: webNotifs,
      keepAliveInBackground: webBgKeepAlive,
      useNativeBrowser: webUseNativeBrowser,
      category: webCategory,
      pinned: webPinned,
      muted: webMuted,
      autoReloadSeconds: webAutoReload || 0,
    };

    const nextWebs = editingWebId
      ? config.webs.map((w) => (w.id === editingWebId ? item : w))
      : [...config.webs, item];

    await onSaveConfig({ webs: nextWebs });
    resetWebForm();
  };

  const handleAddPreset = async (presetId: string) => {
    const preset = PLATFORM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (config.webs.some((w) => w.id === preset.id || w.url.toLowerCase() === preset.url.toLowerCase())) {
      return;
    }
    const item: WebAppItem = {
      id: `${preset.id}-${Date.now().toString(36)}`,
      name: preset.name,
      subtitle: preset.subtitle,
      url: preset.url,
      color: preset.color,
      icon: preset.icon,
      category: preset.category,
      ignoreCertErrors: Boolean(preset.ignoreCertErrors),
      keepAliveInBackground: Boolean(preset.keepAliveInBackground),
      autoReloadSeconds: preset.autoReloadSeconds || 0,
      notificationsEnabled: true,
    };
    await onSaveConfig({ webs: [...config.webs, item] });
  };

  const moveWeb = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= config.webs.length) return;
    const copy = [...config.webs];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await onSaveConfig({ webs: copy });
  };

  const deleteWeb = async (id: string) => {
    if (config.webs.length <= 1) return;
    const nextWebs = config.webs.filter((w) => w.id !== id);
    await onSaveConfig({ webs: nextWebs });
    if (editingWebId === id) resetWebForm();
  };

  const resetToolForm = () => {
    setEditingToolId(null);
    setToolName('');
    setToolSubtitle('');
    setToolPath('');
    setToolKind('custom');
    setToolArgs('');
    setToolColor('#3b82f6');
    setToolIcon('wrench');
    setToolEmbed(true);
    setToolShowInPlatforms(false);
  };

  const startEditTool = (tool: LocalToolItem) => {
    setEditingToolId(tool.id);
    setToolName(tool.name);
    setToolSubtitle(tool.subtitle || '');
    setToolPath(tool.path);
    setToolKind(tool.kind);
    setToolArgs(tool.defaultArgs || '');
    setToolColor(tool.color);
    setToolIcon(tool.icon || 'wrench');
    setToolEmbed(tool.embedInApp !== false);
    setToolShowInPlatforms(Boolean(tool.showInPlatforms));
  };

  const handleBrowseExe = async () => {
    const picked = await window.hubAPI.pickExecutable();
    if (picked) {
      setToolPath(picked);
      if (!toolName.trim()) {
        const base = picked.split(/[\\/]/).pop()?.replace(/\.exe$/i, '') || '';
        setToolName(base);
      }
    }
  };

  const handleBrowseToolDirect = async (tool: LocalToolItem) => {
    setToolDirError(null);
    const picked = await window.hubAPI.pickExecutable();
    if (!picked) return;
    const nextTools = config.tools.map((t) => (t.id === tool.id ? { ...t, path: picked } : t));
    await onSaveConfig({ tools: nextTools });
  };

  const handleBrowseToolDir = async (tool: LocalToolItem) => {
    setToolDirError(null);
    const res = await window.hubAPI.pickToolDirectory(tool.kind);
    if (res.canceled) return;
    if (res.ok && res.path) {
      const nextTools = config.tools.map((t) => (t.id === tool.id ? { ...t, path: res.path! } : t));
      await onSaveConfig({ tools: nextTools });
    } else if (res.error) {
      setToolDirError(res.error);
    }
  };

  const toggleToolEmbed = async (tool: LocalToolItem) => {
    const nextTools = config.tools.map((t) =>
      t.id === tool.id ? { ...t, embedInApp: t.embedInApp === false } : t,
    );
    await onSaveConfig({ tools: nextTools });
  };

  const handleSaveTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toolName.trim()) return;

    const item: LocalToolItem = {
      id: editingToolId || `tool-${Date.now()}`,
      name: toolName.trim(),
      subtitle: toolSubtitle.trim() || undefined,
      path: toolPath.trim(),
      kind: toolKind,
      defaultArgs: toolArgs.trim() || undefined,
      color: toolColor,
      icon: toolIcon,
      embedInApp: toolEmbed,
      showInPlatforms: toolShowInPlatforms,
    };

    const nextTools = editingToolId
      ? config.tools.map((t) => (t.id === editingToolId ? item : t))
      : [...config.tools, item];

    await onSaveConfig({ tools: nextTools });
    resetToolForm();
  };

  const deleteTool = async (id: string) => {
    const nextTools = config.tools.filter((t) => t.id !== id);
    await onSaveConfig({ tools: nextTools });
    if (editingToolId === id) resetToolForm();
  };

  const handleAddHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostLabel.trim() || !hostAddress.trim()) return;
    const host: SavedHost = {
      id: `host-${Date.now()}`,
      label: hostLabel.trim(),
      address: hostAddress.trim(),
      toolId: hostToolId,
      protocol: hostProtocol,
      notes: hostNotes.trim() || undefined,
    };
    await onSaveConfig({ savedHosts: [host, ...config.savedHosts] });
    setHostLabel('');
    setHostAddress('');
    setHostNotes('');
  };

  const deleteHost = async (id: string) => {
    await onSaveConfig({ savedHosts: config.savedHosts.filter((h) => h.id !== id) });
  };

  const handleImportGoogleCsv = async () => {
    const res = await window.hubAPI.vaultImportGoogleCsv();
    if (res.ok) {
      const updated = await window.hubAPI.vaultList();
      setVaultEntries(updated);
      onVaultChanged();
    }
  };

  const resetCustomForm = () => {
    setEditingCustomId(null);
    setCustomType('both');
    setCustomName('');
    setCustomUser('');
    setCustomPass('');
    setCustomNote('');
  };

  const startEditCustom = (entry: CustomProfileSummary) => {
    setEditingCustomId(entry.id);
    setCustomType(entry.profileType || 'both');
    setCustomName(entry.name);
    setCustomUser(entry.username || '');
    setCustomPass('');
    setCustomNote(entry.note || '');
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const needsUser = customType === 'both' || customType === 'user';
    const needsPass = customType === 'both' || customType === 'pass';
    if (needsUser && !customUser.trim()) return;
    if (needsPass && !customPass && !editingCustomId) return;
    if (!customName.trim() && !customUser.trim()) return;

    const updated = await window.hubAPI.customVaultSave({
      id: editingCustomId || undefined,
      name: customName.trim() || customUser.trim() || L('Perfil', 'Profile'),
      username: needsUser ? customUser.trim() : '',
      password: needsPass ? customPass : '',
      clearPassword: !needsPass,
      profileType: customType,
      note: customNote.trim() || undefined,
    });
    setCustomProfiles(updated);
    resetCustomForm();
  };

  const handleDeleteCustom = async (id: string) => {
    const updated = await window.hubAPI.customVaultDelete(id);
    setCustomProfiles(updated);
    if (editingCustomId === id) resetCustomForm();
  };

  const filteredCustomProfiles = customProfiles.filter((e) => {
    const q = customSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.username.toLowerCase().includes(q) ||
      (e.note || '').toLowerCase().includes(q)
    );
  });

  const resetCredForm = () => {
    setEditingCredId(null);
    setCredName('');
    setCredUrl('');
    setCredUser('');
    setCredPass('');
    setCredNote('');
  };

  const startEditCred = (entry: VaultEntrySummary) => {
    setEditingCredId(entry.id);
    setCredName(entry.name);
    setCredUrl(entry.url || '');
    setCredUser(entry.username || '');
    setCredPass('');
    setCredNote(entry.note || '');
  };

  const handleSaveCred = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credUrl.trim()) return;
    if (!credUser.trim() && !credPass && !editingCredId) return;

    const updated = await window.hubAPI.vaultSave({
      id: editingCredId || undefined,
      name: credName.trim() || credUrl.trim() || credUser.trim() || L('Sitio', 'Site'),
      url: credUrl.trim(),
      username: credUser.trim(),
      password: credPass,
      profileType: 'both',
      note: credNote.trim() || undefined,
    });
    setVaultEntries(updated);
    onVaultChanged();
    resetCredForm();
  };

  const handleDeleteCred = async (id: string) => {
    const updated = await window.hubAPI.vaultDelete(id);
    setVaultEntries(updated);
    onVaultChanged();
    if (editingCredId === id) resetCredForm();
  };

  const filteredVault = vaultEntries.filter((e) => {
    const q = vaultSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.hostname.toLowerCase().includes(q) ||
      e.username.toLowerCase().includes(q) ||
      (e.note || '').toLowerCase().includes(q)
    );
  });

  const activeCompanionChar = normalizeCompanionCharacter(config.companionCharacter);
  const activeCompanionMeta = getCompanionMeta(activeCompanionChar, lang);
  const companionList = getCompanionList(lang);

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'webs', label: L('Plataformas Web', 'Web Platforms'), icon: <Globe size={15} /> },
    { id: 'tools', label: L('Herramientas .EXE', '.EXE Tools'), icon: <Wrench size={15} /> },
    { id: 'hosts', label: L('Equipos / IPs', 'Hosts / IPs'), icon: <Server size={15} /> },
    { id: 'vault', label: L('Contraseñas y Google', 'Passwords & Google'), icon: <KeyRound size={15} /> },
    { id: 'monitor', label: L('Monitorización', 'Monitoring'), icon: <Activity size={15} /> },
    { id: 'companion', label: L('Compañero IA', 'AI Companion'), icon: <Sparkles size={15} /> },
    { id: 'general', label: L('Idioma, Temas y Sonidos', 'Language, Themes & Sounds'), icon: <Bell size={15} /> },
  ];

  const activeTabMeta = tabs.find((t) => t.id === tab) || tabs[0];

  return (
    <div className="w-full h-full flex overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* Left vertical settings sidebar */}
      <aside
        className="w-[228px] shrink-0 h-full border-r flex flex-col justify-between p-3 gap-3 select-none"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="space-y-3 min-h-0 flex flex-col">
          <div className="px-2 pt-1 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <h1 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
              {L('Configuración', 'Settings')}
            </h1>
            <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5 leading-snug">
              {L('Advantun Hub · Opciones', 'Advantun Hub · Preferences')}
            </p>
          </div>

          <nav className="flex flex-col gap-1 overflow-y-auto pr-0.5">
            {tabs.map((t) => {
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-left text-xs transition-colors cursor-pointer ${
                    isActive
                      ? 'font-bold text-[var(--accent)]'
                      : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          boxShadow: 'inset 3px 0 0 var(--accent)',
                        }
                      : undefined
                  }
                >
                  <span className="shrink-0">{t.icon}</span>
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-9 px-3 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer shrink-0"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <X size={14} />
          {L('Volver al trabajo', 'Back to workspace')}
        </button>
      </aside>

      {/* Main settings content area */}
      <div className="flex-1 min-w-0 h-full overflow-y-auto p-6">
        <div className="max-w-4xl mx-auto space-y-5">
          {/* Active Section Header */}
          <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {activeTabMeta.icon}
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                  {activeTabMeta.label}
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {L(
                    'Los cambios se guardan automáticamente en tu equipo.',
                    'Changes are saved automatically on your computer.',
                  )}
                </p>
              </div>
            </div>
          </div>

        {/* TAB 1: WEBS */}
        {tab === 'webs' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-2.5">
              {config.webs.map((web, idx) => (
                <div
                  key={web.id}
                  className="rounded-xl border p-3.5 flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: editingWebId === web.id ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${web.color}1c`, color: web.color }}
                    >
                      <IconGlyph name={web.icon} size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-[var(--text-primary)] truncate">{web.name}</span>
                        {(() => {
                          const cat = inferPlatformCategory(web);
                          const catMeta = getPlatformCategoryMeta(cat);
                          return (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded font-medium"
                              style={{ backgroundColor: `${catMeta.color}20`, color: catMeta.color }}
                            >
                              {getPlatformCategoryLabel(cat, lang)}
                            </span>
                          );
                        })()}
                        {web.pinned && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400">
                            ★ {L('Fijada', 'Pinned')}
                          </span>
                        )}
                        {(web.autoReloadSeconds || 0) > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                            ↻ {web.autoReloadSeconds! >= 60 ? `${Math.round(web.autoReloadSeconds! / 60)}m` : `${web.autoReloadSeconds}s`}
                          </span>
                        )}
                        {web.muted && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400">
                            {L('Sin audio', 'Muted')}
                          </span>
                        )}
                        {web.notificationsEnabled !== false && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                            {L('Alertas ON', 'Alerts ON')}
                          </span>
                        )}
                        {web.keepAliveInBackground && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                            {L('2do plano', 'Background')}
                          </span>
                        )}
                        {web.useNativeBrowser && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400">
                            {L('Navegador real', 'Real browser')}
                          </span>
                        )}
                        {web.isolatedSession && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400">
                            {L('Aislada', 'Isolated')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">{web.url}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => moveWeb(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] disabled:opacity-25"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      onClick={() => moveWeb(idx, 1)}
                      disabled={idx === config.webs.length - 1}
                      className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] disabled:opacity-25"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      onClick={() => startEditWeb(web)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--accent)]"
                    >
                      {L('Editar', 'Edit')}
                    </button>
                    <button
                      onClick={() => deleteWeb(web.id)}
                      disabled={config.webs.length <= 1}
                      className="p-1.5 rounded hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400 disabled:opacity-25"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}

              {/* 1-Click Quick Platform Catalog */}
              <div
                className="rounded-xl border p-3.5 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[var(--accent)]" />
                      {L('Catálogo rápido de plataformas (1 clic)', 'Quick platform catalog (1 click)')}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {L(
                        'Agregá herramientas NOC, IA o comunicación preconfiguradas con ícono, color y categoría.',
                        'Add preconfigured NOC, AI or communication platforms with icon, color & category.',
                      )}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {PLATFORM_PRESETS.map((preset) => {
                    const already = config.webs.some(
                      (w) =>
                        w.name.toLowerCase() === preset.name.toLowerCase() ||
                        w.url.toLowerCase().replace(/\/+$/, '') === preset.url.toLowerCase().replace(/\/+$/, ''),
                    );
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={already}
                        onClick={() => handleAddPreset(preset.id)}
                        className="exp-tool-tile p-2 flex items-center gap-2 text-left disabled:opacity-45"
                      >
                        <span
                          className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${preset.color}20`, color: preset.color }}
                        >
                          <IconGlyph name={preset.icon} size={13} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold truncate">{preset.name}</div>
                          <div className="text-[9.5px] text-[var(--text-muted)] truncate">
                            {already ? L('Agregada', 'Added') : preset.subtitle}
                          </div>
                        </div>
                        {!already && <Plus size={12} className="opacity-65 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <form
              onSubmit={handleSaveWeb}
              className="lg:col-span-5 rounded-xl border p-4 space-y-3 h-fit"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {editingWebId ? L('Editar plataforma web', 'Edit web platform') : L('Agregar nueva web', 'Add new web')}
                </h2>
                {editingWebId && (
                  <button
                    type="button"
                    onClick={resetWebForm}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {L('Cancelar', 'Cancel')}
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    {L('Nombre', 'Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={webName}
                    onChange={(e) => setWebName(e.target.value)}
                    placeholder={L('Ej. Wispro / Grafana / Correo', 'e.g. Wispro / Grafana / Mail')}
                    className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    {L('Descripción corta', 'Short description')}
                  </label>
                  <input
                    type="text"
                    value={webSubtitle}
                    onChange={(e) => setWebSubtitle(e.target.value)}
                    placeholder={L('Ej. Gestión ISP', 'e.g. ISP Management')}
                    className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">URL</label>
                  <input
                    type="text"
                    required
                    value={webUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWebUrl(val);
                      if (
                        !editingWebId &&
                        /(mail|drive|docs|sheets|calendar|meet|accounts)\.google\.com/i.test(val)
                      ) {
                        setWebUseNativeBrowser(true);
                      }
                    }}
                    placeholder="https://netmon.advantun.com/overview"
                    className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                    {L('Color e ícono', 'Color & icon')}
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {COLOR_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setWebColor(c)}
                        className="w-6 h-6 rounded-full"
                        style={{
                          backgroundColor: c,
                          outline: webColor === c ? '2px solid var(--text-primary)' : 'none',
                          outlineOffset: 2,
                        }}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {ICON_OPTIONS.slice(0, 10).map((ic) => (
                      <button
                        key={ic.id}
                        type="button"
                        onClick={() => setWebIcon(ic.id)}
                        title={getIconOptionLabel(ic, lang)}
                        className="h-8 rounded-lg border flex items-center justify-center"
                        style={{
                          backgroundColor: webIcon === ic.id ? `${webColor}22` : 'var(--bg-surface-2)',
                          borderColor: webIcon === ic.id ? webColor : 'var(--border-subtle)',
                          color: webIcon === ic.id ? webColor : 'var(--text-secondary)',
                        }}
                      >
                        <IconGlyph name={ic.id} size={14} />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      {L('Categoría', 'Category')}
                    </label>
                    <select
                      value={webCategory}
                      onChange={(e) => setWebCategory(e.target.value as PlatformCategory)}
                      className="w-full h-8 px-2 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {PLATFORM_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {getPlatformCategoryLabel(c.id, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      {L('Auto-recarga', 'Auto-reload')}
                    </label>
                    <select
                      value={webAutoReload}
                      onChange={(e) => setWebAutoReload(Number(e.target.value))}
                      className="w-full h-8 px-2 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value={0}>{L('Desactivada', 'Off')}</option>
                      <option value={30}>{L('Cada 30 segundos', 'Every 30 seconds')}</option>
                      <option value={60}>{L('Cada 1 minuto', 'Every 1 minute')}</option>
                      <option value={300}>{L('Cada 5 minutos', 'Every 5 minutes')}</option>
                      <option value={900}>{L('Cada 15 minutos', 'Every 15 minutes')}</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-4 pt-0.5">
                  <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={webPinned}
                      onChange={(e) => setWebPinned(e.target.checked)}
                      className="rounded accent-[var(--accent)]"
                    />
                    <span>{L('Fijar arriba (Favorita)', 'Pin to top')}</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={webMuted}
                      onChange={(e) => setWebMuted(e.target.checked)}
                      className="rounded accent-[var(--accent)]"
                    />
                    <span>{L('Silenciar audio', 'Mute audio')}</span>
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={webNotifs}
                    onChange={(e) => setWebNotifs(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>
                    {L(
                      'Mostrar globo de notificación y sonido ante novedades',
                      'Show notification badge and sound for updates',
                    )}
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={webBgKeepAlive}
                    onChange={(e) => setWebBgKeepAlive(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>
                    {L(
                      'Cargar en segundo plano al abrir (ideal para alertas en vivo)',
                      'Preload in background on startup (ideal for live alerts)',
                    )}
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={webIsolated}
                    onChange={(e) => setWebIsolated(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>{L('Usar sesión aislada (cookies separadas)', 'Use isolated session (separate cookies)')}</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={webUseNativeBrowser}
                    onChange={(e) => setWebUseNativeBrowser(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>
                    {L(
                      'Usar navegador real integrado (Edge/Brave/Chrome — para Gmail, Planillas, Drive y Google SSO)',
                      'Use embedded real browser (Edge/Brave/Chrome — for Gmail, Sheets, Drive & Google SSO)',
                    )}
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={webIgnoreCert}
                    onChange={(e) => setWebIgnoreCert(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>
                    {L(
                      'Permitir certificados SSL internos / autofirmados',
                      'Allow internal / self-signed SSL certificates',
                    )}
                  </span>
                </label>
              </div>

              <button
                type="submit"
                className="w-full h-9 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5"
              >
                {editingWebId ? <Save size={14} /> : <Plus size={14} />}
                {editingWebId ? L('Guardar cambios', 'Save changes') : L('Agregar web', 'Add web')}
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: LOCAL .EXE TOOLS */}
        {tab === 'tools' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">
                {L(
                  'Por defecto, PuTTY, WinBox y The Dude se ejecutan integrados dentro de Advantun Hub. The Dude funciona en instancia única; si no se detecta automáticamente, configura su directorio de instalación.',
                  'By default, PuTTY, WinBox, and The Dude run embedded inside Advantun Hub. The Dude runs as a single instance; if not detected automatically, configure its installation directory.',
                )}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    setToolDirError(null);
                    const res = await window.hubAPI.detectWhatsAppTool();
                    if (!res.ok || !res.path) {
                      setToolDirError(
                        L(
                          'No se encontró WhatsApp instalado en esta PC (ni .exe clásico ni Microsoft Store).',
                          'WhatsApp installation was not found on this PC (neither classic .exe nor Microsoft Store).',
                        ),
                      );
                      return;
                    }
                    const existing = config.tools.find(
                      (t) => /whatsapp/i.test(t.id) || /whatsapp/i.test(t.name),
                    );
                    if (existing) {
                      const nextTools = config.tools.map((t) =>
                        t.id === existing.id
                          ? { ...t, path: res.path!, showInPlatforms: true }
                          : t,
                      );
                      onSaveConfig({ tools: nextTools });
                    } else {
                      const waTool: LocalToolItem = {
                        id: `whatsapp-${Date.now()}`,
                        name: 'WhatsApp',
                        subtitle: res.source || 'WhatsApp Desktop',
                        path: res.path,
                        kind: 'custom',
                        color: '#25d366',
                        icon: 'message',
                        embedInApp: true,
                        showInPlatforms: true,
                      };
                      onSaveConfig({ tools: [...config.tools, waTool] });
                    }
                  }}
                  title={L(
                    'Busca automáticamente WhatsApp.exe / Store en Windows 10 y Windows 11 y lo agrega a Plataformas',
                    'Automatically finds WhatsApp.exe / Store on Windows 10 & Windows 11 and adds it to Platforms',
                  )}
                  className="h-8 px-3 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)] text-emerald-400 flex items-center gap-1.5 shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Plus size={13} />
                  {L('Agregar WhatsApp (.exe)', 'Auto-add WhatsApp (.exe)')}
                </button>
                <button
                  onClick={onAutoDetectTools}
                  className="h-8 px-3 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--accent)] flex items-center gap-1.5 shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <RefreshCw size={13} />
                  {L('Auto-detectar', 'Auto-detect')}
                </button>
              </div>
            </div>

            {toolDirError && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-400 flex items-center justify-between gap-2">
                <span>{toolDirError}</span>
                <button type="button" onClick={() => setToolDirError(null)} className="opacity-70 hover:opacity-100">
                  <X size={13} />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-2.5">
                {config.tools.map((tool) => (
                  <div
                    key={tool.id}
                    className="rounded-xl border p-3.5 space-y-2.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: editingToolId === tool.id ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${tool.color}1c`, color: tool.color }}
                        >
                          <IconGlyph name={tool.icon} size={17} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-[var(--text-primary)] truncate">{tool.name}</span>
                            {tool.exists ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                                <CheckCircle2 size={10} /> {L('Listo', 'Ready')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400">
                                <AlertTriangle size={10} /> {L('Falta ruta', 'Missing path')}
                              </span>
                            )}
                            <button
                              onClick={() => toggleToolEmbed(tool)}
                              title={L(
                                'Cambiar entre ventana integrada dentro de la app o ventana aparte',
                                'Switch between embedded window inside app or standalone window',
                              )}
                              className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                                tool.embedInApp !== false
                                  ? 'bg-sky-500/15 text-sky-400'
                                  : 'bg-slate-500/15 text-[var(--text-muted)]'
                              }`}
                            >
                              {tool.embedInApp !== false
                                ? L('Integrada en app', 'Embedded in app')
                                : L('Ventana externa', 'External window')}
                            </button>
                            {tool.kind === 'thedude' && (
                              <span className="inline-flex items-center text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 font-medium">
                                {L('Instancia única', 'Single instance')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                            {tool.path || L('Sin ejecutable seleccionado', 'No executable selected')}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {tool.kind === 'thedude' && (
                          <button
                            onClick={() => handleBrowseToolDir(tool)}
                            title={L('Seleccionar carpeta de instalación de The Dude', 'Select The Dude installation directory')}
                            className="px-2 py-1 rounded-md text-xs hover:bg-[var(--bg-hover)] text-indigo-400 font-medium flex items-center gap-1"
                          >
                            <FolderOpen size={13} />
                            {L('Directorio', 'Folder')}
                          </button>
                        )}
                        <button
                          onClick={() => handleBrowseToolDirect(tool)}
                          className="px-2 py-1 rounded-md text-xs hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center gap-1"
                        >
                          <FolderOpen size={13} />
                          {L('Ruta', 'Path')}
                        </button>
                        <button
                          onClick={() => startEditTool(tool)}
                          className="px-2 py-1 rounded-md text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--accent)]"
                        >
                          {L('Editar', 'Edit')}
                        </button>
                        <button
                          onClick={() => onLaunchTool(tool.id)}
                          disabled={!tool.exists}
                          title={L('Probar lanzamiento', 'Test launch')}
                          className="p-1.5 rounded hover:bg-emerald-500/15 text-emerald-400 disabled:opacity-30"
                        >
                          <Play size={13} />
                        </button>
                        <button
                          onClick={() => deleteTool(tool.id)}
                          className="p-1.5 rounded hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleSaveTool}
                className="lg:col-span-5 rounded-xl border p-4 space-y-3 h-fit"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {editingToolId ? L('Editar herramienta .exe', 'Edit .exe tool') : L('Agregar herramienta .exe', 'Add .exe tool')}
                  </h2>
                  {editingToolId && (
                    <button
                      type="button"
                      onClick={resetToolForm}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {L('Cancelar', 'Cancel')}
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    {L('Nombre', 'Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={toolName}
                    onChange={(e) => setToolName(e.target.value)}
                    placeholder={L('Ej. WinBox v4 / PuTTY / The Dude / AnyDesk', 'e.g. WinBox v4 / PuTTY / The Dude / AnyDesk')}
                    className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    {L('Subtítulo', 'Subtitle')}
                  </label>
                  <input
                    type="text"
                    value={toolSubtitle}
                    onChange={(e) => setToolSubtitle(e.target.value)}
                    placeholder="SSH / Telnet"
                    className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    {L('Ruta del ejecutable (.exe)', 'Executable path (.exe)')}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={toolPath}
                      onChange={(e) => setToolPath(e.target.value)}
                      placeholder="C:\Program Files\PuTTY\putty.exe"
                      className="flex-1 h-9 px-2.5 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleBrowseExe}
                      className="h-9 px-3 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)] shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {L('Examinar', 'Browse')}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    {L('Modo de conexión rápida', 'Quick connect mode')}
                  </label>
                  <select
                    value={toolKind}
                    onChange={(e) => setToolKind(e.target.value as LocalToolKind)}
                    className="w-full h-9 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="winbox4">{L('WinBox v4 (pasa IP como argumento)', 'WinBox v4 (passes IP as argument)')}</option>
                    <option value="winbox3">{L('WinBox Legacy v3 (pasa IP como argumento)', 'WinBox Legacy v3 (passes IP as argument)')}</option>
                    <option value="putty">{L('PuTTY (pasa -ssh/-telnet y -P puerto)', 'PuTTY (passes -ssh/-telnet and -P port)')}</option>
                    <option value="thedude">{L('The Dude (instancia única · dude.exe)', 'The Dude (single instance · dude.exe)')}</option>
                    <option value="anydesk">{L('AnyDesk (escritorio remoto · pasa ID/alias)', 'AnyDesk (remote desktop · passes ID/alias)')}</option>
                    <option value="custom">{L('Aplicación personalizada (.exe)', 'Custom application (.exe)')}</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={toolEmbed}
                    onChange={(e) => setToolEmbed(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>{L('Ejecutar integrada dentro de Advantun Hub', 'Run embedded inside Advantun Hub')}</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={toolShowInPlatforms}
                    onChange={(e) => setToolShowInPlatforms(e.target.checked)}
                    className="rounded accent-[var(--accent)]"
                  />
                  <span>
                    {L(
                      'Mostrar en la lista de Plataformas (panel superior, ej. WhatsApp .exe)',
                      'Show in Platforms list (top sidebar, e.g. WhatsApp .exe)',
                    )}
                  </span>
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setToolColor(c)}
                      className="w-5 h-5 rounded-full"
                      style={{
                        backgroundColor: c,
                        outline: toolColor === c ? '2px solid var(--text-primary)' : 'none',
                        outlineOffset: 2,
                      }}
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  className="w-full h-9 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5"
                >
                  {editingToolId ? <Save size={14} /> : <Plus size={14} />}
                  {editingToolId ? L('Guardar herramienta', 'Save tool') : L('Agregar herramienta', 'Add tool')}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 3: SAVED HOSTS */}
        {tab === 'hosts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-2.5">
              {config.savedHosts.length === 0 ? (
                <div
                  className="rounded-xl border p-8 text-center text-xs text-[var(--text-muted)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {L(
                    'Todavía no guardaste equipos favoritos. Agrega tus routers, antenas, OLTs o paneles web para abrirlos en 1 clic o desde Ctrl+K.',
                    'You have no favorite hosts saved yet. Add your routers, antennas, OLTs, or web panels to open them in 1 click or via Ctrl+K.',
                  )}
                </div>
              ) : (
                config.savedHosts.map((host) => {
                  const isWeb = host.toolId === '__web__';
                  const tool = !isWeb ? config.tools.find((t) => t.id === host.toolId) || config.tools[0] : null;
                  return (
                    <div
                      key={host.id}
                      className="rounded-xl border p-3.5 flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--text-primary)] truncate">{host.label}</div>
                        <div className="text-xs font-mono text-[var(--accent)] truncate">
                          {host.address}
                          {host.notes && <span className="font-sans text-[var(--text-muted)]"> · {host.notes}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isWeb ? (
                          <button
                            onClick={() => onOpenQuickWeb(host.address, host.protocol === 'https' ? 'https' : 'http')}
                            className="h-8 px-3 rounded-lg text-xs font-medium bg-cyan-500/15 text-cyan-400 hover:opacity-90 flex items-center gap-1.5"
                          >
                            <Globe size={12} />
                            Web
                          </button>
                        ) : tool ? (
                          <button
                            onClick={() =>
                              onLaunchTool(tool.id, host.address, host.protocol === 'telnet' ? 'telnet' : 'ssh')
                            }
                            className="h-8 px-3 rounded-lg text-xs font-medium bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 flex items-center gap-1.5"
                          >
                            <Play size={12} />
                            {tool.name}
                          </button>
                        ) : null}
                        <button
                          onClick={() => deleteHost(host.id)}
                          className="p-1.5 rounded hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleAddHost}
              className="lg:col-span-5 rounded-xl border p-4 space-y-3 h-fit"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {L('Guardar equipo / IP favorita', 'Save favorite host / IP')}
              </h2>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {L('Nombre', 'Name')}
                </label>
                <input
                  type="text"
                  required
                  value={hostLabel}
                  onChange={(e) => setHostLabel(e.target.value)}
                  placeholder={L('Ej. Router Core / Panel Antena', 'e.g. Core Router / Antenna Panel')}
                  className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {L('IP / MAC / Host[:puerto]', 'IP / MAC / Host[:port]')}
                </label>
                <input
                  type="text"
                  required
                  value={hostAddress}
                  onChange={(e) => setHostAddress(e.target.value)}
                  placeholder={L('10.0.0.1 o 192.168.88.1:8291', '10.0.0.1 or 192.168.88.1:8291')}
                  className="w-full h-9 px-3 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {L('Herramienta preferida', 'Preferred tool')}
                </label>
                <select
                  value={hostToolId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setHostToolId(nextId);
                    if (nextId === '__web__') setHostProtocol('http');
                    else setHostProtocol('ssh');
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {config.tools.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                  <option value="__web__">{L('Web integrada (HTTP / HTTPS)', 'Embedded Web (HTTP / HTTPS)')}</option>
                </select>
              </div>
              {hostToolId === '__web__' && (
                <div className="flex gap-2">
                  {(['http', 'https'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setHostProtocol(p)}
                      className={`flex-1 h-8 rounded-lg border text-xs font-medium uppercase ${
                        hostProtocol === p ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                      }`}
                      style={{ borderColor: hostProtocol === p ? 'var(--accent)' : 'var(--border-subtle)' }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
              {config.tools.find((t) => t.id === hostToolId)?.kind === 'putty' && (
                <div className="flex gap-2">
                  {(['ssh', 'telnet'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setHostProtocol(p)}
                      className={`flex-1 h-8 rounded-lg border text-xs font-medium uppercase ${
                        hostProtocol === p ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                      }`}
                      style={{ borderColor: hostProtocol === p ? 'var(--accent)' : 'var(--border-subtle)' }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {L('Nota (opcional)', 'Note (optional)')}
                </label>
                <input
                  type="text"
                  value={hostNotes}
                  onChange={(e) => setHostNotes(e.target.value)}
                  placeholder={L('Ej. MikroTik CCR2116', 'e.g. MikroTik CCR2116')}
                  className="w-full h-9 px-3 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <button
                type="submit"
                className="w-full h-9 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5"
              >
                <Plus size={14} />
                {L('Guardar equipo', 'Save host')}
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: INDEPENDENT CUSTOM PROFILES + SEPARATE CSV URL VAULT & GOOGLE */}
        {tab === 'vault' && (
          <div className="space-y-4">
            {dataPaths && (
              <div
                className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
                    <span>
                      {L(
                        'Almacenamiento local cifrado (Windows DPAPI — nunca se sube a la nube)',
                        'Encrypted local storage (Windows DPAPI — never uploaded to the cloud)',
                      )}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate" title={dataPaths.userDataDir}>
                    {L('Carpeta de bóvedas:', 'Vault folder:')} {dataPaths.userDataDir}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void window.hubAPI.openPath(dataPaths.userDataDir)}
                  className="win-btn h-7 px-2.5 text-[11px] font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <FolderOpen size={12} />
                  <span>{L('Abrir carpeta', 'Open folder')}</span>
                </button>
              </div>
            )}

            {/* Sub-tab Switcher clearly separating Custom Profiles vs CSV URL Passwords */}
            <div className="win-raised p-1.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setVaultSubTab('custom')}
                className={`win-btn flex-1 min-w-[220px] h-[34px] px-3 text-xs flex items-center justify-center gap-2 ${
                  vaultSubTab === 'custom' ? 'win-btn-pressed font-bold' : ''
                }`}
                style={vaultSubTab === 'custom' ? { color: 'var(--accent)' } : undefined}
              >
                <KeyRound size={14} className="text-amber-500 shrink-0" />
                <span>{L('Contraseñas Personalizadas (Menú superior)', 'Custom Passwords (Top menu)')}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-black/15 shrink-0">{customProfiles.length}</span>
              </button>

              <button
                type="button"
                onClick={() => setVaultSubTab('csv')}
                className={`win-btn flex-1 min-w-[220px] h-[34px] px-3 text-xs flex items-center justify-center gap-2 ${
                  vaultSubTab === 'csv' ? 'win-btn-pressed font-bold' : ''
                }`}
                style={vaultSubTab === 'csv' ? { color: 'var(--accent)' } : undefined}
              >
                <Globe size={14} className="text-sky-500 shrink-0" />
                <span>{L('Navegador Web y Contraseñas (CSV opcional)', 'Web Browser & Passwords (CSV fallback)')}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-black/15 shrink-0">{vaultEntries.length}</span>
              </button>
            </div>

            {/* SUB-TAB A: INDEPENDENT CUSTOM PROFILES (TopBar Passwords Dropdown) */}
            {vaultSubTab === 'custom' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound size={16} className="text-amber-500" />
                      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                        {L('Perfiles Personalizados (Independientes del CSV)', 'Custom Profiles (Independent from CSV)')}
                      </h2>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L(
                        `${customProfiles.length} guardados · Menú Contraseñas arriba`,
                        `${customProfiles.length} saved · Top bar Passwords menu`,
                      )}
                    </span>
                  </div>

                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {L(
                      'Estas credenciales son completamente independientes de las contraseñas importadas por CSV. Úsalas desde el botón Contraseñas de la barra superior para copiar o autocompletar en cualquier web, WinBox o PuTTY.',
                      'These credentials are completely independent from CSV-imported passwords. Use them from the Passwords button in the top bar to copy or autofill in any web, WinBox, or PuTTY.',
                    )}
                  </p>

                  <div
                    className="h-9 px-3 rounded-lg border flex items-center gap-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <Search size={14} className="text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={customSearch}
                      onChange={(e) => setCustomSearch(e.target.value)}
                      placeholder={L(
                        `Buscar entre ${customProfiles.length} perfiles personalizados...`,
                        `Search across ${customProfiles.length} custom profiles...`,
                      )}
                      className="flex-1 bg-transparent text-xs outline-none text-[var(--text-primary)]"
                    />
                  </div>

                  <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
                    {filteredCustomProfiles.length === 0 ? (
                      <div
                        className="rounded-xl border p-8 text-center text-xs text-[var(--text-muted)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {customProfiles.length === 0
                          ? L(
                              'Todavía no agregaste perfiles personalizados. Crea aquí tus usuarios y contraseñas frecuentes (User + Pass, Solo User o Solo Pass) sin mezclarlos con tu CSV.',
                              'No custom profiles added yet. Create your frequent usernames and passwords here (User + Pass, User only, or Pass only) completely separate from your CSV.',
                            )
                          : L('No hay coincidencias con tu búsqueda.', 'No profiles match your search.')}
                      </div>
                    ) : (
                      filteredCustomProfiles.map((entry) => {
                        const badge =
                          entry.profileType === 'user'
                            ? { label: L('Solo User', 'User only'), cls: 'bg-violet-500/15 text-violet-400' }
                            : entry.profileType === 'pass'
                              ? { label: L('Solo Pass', 'Pass only'), cls: 'bg-amber-500/15 text-amber-400' }
                              : { label: 'User + Pass', cls: 'bg-sky-500/15 text-sky-400' };

                        return (
                          <div
                            key={entry.id}
                            className="rounded-xl border p-3 flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: editingCustomId === entry.id ? 'var(--accent)' : 'var(--border-subtle)',
                            }}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                  {entry.name}
                                </span>
                                <span className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                                {entry.hasUsername && <span className="font-mono">{entry.username}</span>}
                                {entry.hasUsername && entry.note && ' · '}
                                {entry.note && <span>{entry.note}</span>}
                                {!entry.hasUsername && !entry.note && (
                                  <span className="italic">{L('Contraseña cifrada', 'Encrypted password')}</span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {entry.hasUsername && (
                                <button
                                  onClick={() => window.hubAPI.customVaultCopyUsername(entry.id)}
                                  title={L('Copiar usuario', 'Copy username')}
                                  className="h-7 px-2 rounded-md border text-[11px] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center gap-1"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <User size={11} />
                                  User
                                </button>
                              )}
                              {entry.hasPassword && (
                                <button
                                  onClick={() => window.hubAPI.customVaultCopyPassword(entry.id)}
                                  title={L('Copiar contraseña', 'Copy password')}
                                  className="h-7 px-2 rounded-md border text-[11px] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center gap-1"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <Copy size={11} />
                                  Pass
                                </button>
                              )}
                              <button
                                onClick={() => startEditCustom(entry)}
                                className="px-2 py-1 rounded-md text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--accent)]"
                              >
                                {L('Editar', 'Edit')}
                              </button>
                              <button
                                onClick={() => handleDeleteCustom(entry.id)}
                                title={L('Eliminar perfil', 'Delete profile')}
                                className="p-1.5 rounded hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <form
                  onSubmit={handleSaveCustom}
                  className="lg:col-span-5 rounded-xl border p-4 space-y-2.5 h-fit"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {editingCustomId
                        ? L('Editar perfil personalizado', 'Edit custom profile')
                        : L('Agregar perfil personalizado', 'Add custom profile')}
                    </h2>
                    {editingCustomId && (
                      <button
                        type="button"
                        onClick={resetCustomForm}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {L('Cancelar', 'Cancel')}
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      {L('Tipo de perfil', 'Profile type')}
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['both', 'User + Pass'],
                          ['user', L('Solo User', 'User only')],
                          ['pass', L('Solo Pass', 'Pass only')],
                        ] as Array<[VaultProfileType, string]>
                      ).map(([tId, lbl]) => (
                        <button
                          key={tId}
                          type="button"
                          onClick={() => setCustomType(tId)}
                          className={`h-8 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            customType === tId
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                          style={{ borderColor: customType === tId ? 'var(--accent)' : 'var(--border-subtle)' }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      {L('Nombre del perfil', 'Profile name')}
                    </label>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={L('Ej. WinBox Core / OLT Huawei / SSH Admin', 'e.g. Core WinBox / Huawei OLT / SSH Admin')}
                      className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  {(customType === 'both' || customType === 'user') && (
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                        {L('Usuario / Email', 'Username / Email')}
                      </label>
                      <input
                        type="text"
                        required
                        value={customUser}
                        onChange={(e) => setCustomUser(e.target.value)}
                        placeholder={L('admin o tu@email.com', 'admin or you@email.com')}
                        className="w-full h-8 px-2.5 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  )}

                  {(customType === 'both' || customType === 'pass') && (
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                        {editingCustomId
                          ? L('Contraseña (dejar vacía para mantener actual)', 'Password (leave blank to keep current)')
                          : L('Contraseña', 'Password')}
                      </label>
                      <input
                        type="password"
                        required={!editingCustomId}
                        value={customPass}
                        onChange={(e) => setCustomPass(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-8 px-2.5 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      {L('Nota (opcional)', 'Note (optional)')}
                    </label>
                    <input
                      type="text"
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder={L('Ej. WinBox / PuTTY / Antenas', 'e.g. WinBox / PuTTY / Antennas')}
                      className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full h-9 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5 mt-1"
                  >
                    <Save size={13} />
                    {editingCustomId
                      ? L('Guardar cambios', 'Save changes')
                      : L('Guardar perfil cifrado en Windows', 'Save encrypted profile on Windows')}
                  </button>
                </form>
              </div>
            )}

            {/* SUB-TAB B: BROWSER-FIRST PASSWORDS + GOOGLE WORKSPACE (CSV as last-resort fallback) */}
            {vaultSubTab === 'csv' && (
              <div className="space-y-4">
                {/* PRIMARY: Direct Browser Password Manager & Google Sync */}
                <div
                  className="rounded-xl border p-4 space-y-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--accent)',
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <ShieldCheck size={17} className="text-emerald-400" />
                        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                          {L(
                            'Vincular contraseñas directo desde tu Navegador Web (Recomendado)',
                            'Link passwords directly via Web Browser (Recommended)',
                          )}
                        </h2>
                        {googleBrowserInfo && (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                              googleBrowserInfo.available
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {googleBrowserInfo.available
                              ? L(`${googleBrowserInfo.name} activo`, `${googleBrowserInfo.name} active`)
                              : L('Edge / Brave / Chrome no detectado', 'Edge / Brave / Chrome not detected')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {L(
                          'Iniciá sesión directamente en tu navegador certificado (Edge, Brave o Chrome) para sincronizar y autocompletar todas tus contraseñas de Google / navegador automáticamente, sin necesidad de exportar archivos.',
                          'Sign in directly in your certified browser (Edge, Brave, or Chrome) to sync and autofill all your Google / browser passwords automatically, without exporting files.',
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenGoogleWorkspace('https://passwords.google.com/', L('Gestor de Contraseñas', 'Password Manager'))}
                        disabled={googleBrowserInfo !== null && !googleBrowserInfo.available}
                        className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-45 flex items-center gap-2 cursor-pointer"
                      >
                        <KeyRound size={14} />
                        {L(`Vincular contraseñas (${googleBrowserInfo?.shortName || 'Edge'})`, `Link passwords (${googleBrowserInfo?.shortName || 'Edge'})`)}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenGoogleWorkspace('https://accounts.google.com/', L('Cuenta Google', 'Google Account'))}
                        disabled={googleBrowserInfo !== null && !googleBrowserInfo.available}
                        className="h-9 px-3 rounded-lg border text-xs font-semibold hover:bg-[var(--bg-hover)] text-[var(--text-primary)] disabled:opacity-45 flex items-center gap-1.5 cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <Globe size={13} />
                        {L('Cuenta Google', 'Google Account')}
                      </button>
                    </div>
                  </div>

                  {/* Browser Engine Selector */}
                  <div
                    className="rounded-lg border p-3 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {L(
                          'Navegador certificado para contraseñas y Google (Planillas, Docs y Webs)',
                          'Certified browser for passwords & Google (Sheets, Docs & Webs)',
                        )}
                      </span>
                      <span className="text-[10.5px] text-[var(--text-muted)]">
                        {L('Cada motor guarda su propia sesión y contraseñas persistentes', 'Each engine keeps its own persistent session & passwords')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {(
                        [
                          {
                            id: 'auto' as GoogleBrowserEngine,
                            title: L('Automático (Recomendado)', 'Automatic (Recommended)'),
                            subtitle: L('Prioriza Edge → Brave → Chrome', 'Prefers Edge → Brave → Chrome'),
                            installed: Boolean(googleBrowserInfo?.available),
                          },
                          {
                            id: 'edge' as GoogleBrowserEngine,
                            title: 'Microsoft Edge',
                            subtitle: L('Más liviano en Win11 · Eficiencia', 'Lightest on Win11 · Efficiency Mode'),
                            installed: Boolean(googleBrowserInfo?.installedBrowsers.some((b) => b.kind === 'edge')),
                          },
                          {
                            id: 'brave' as GoogleBrowserEngine,
                            title: 'Brave',
                            subtitle: L('Ligero · Bloquea rastreadores', 'Lightweight · Blocks trackers'),
                            installed: Boolean(googleBrowserInfo?.installedBrowsers.some((b) => b.kind === 'brave')),
                          },
                          {
                            id: 'chrome' as GoogleBrowserEngine,
                            title: 'Google Chrome',
                            subtitle: L('Clásico (más consumo de RAM)', 'Classic (higher RAM usage)'),
                            installed: Boolean(googleBrowserInfo?.installedBrowsers.some((b) => b.kind === 'chrome')),
                          },
                        ] as const
                      ).map((opt) => {
                        const selected = (config.googleBrowserEngine || 'auto') === opt.id;
                        const disabled = opt.id !== 'auto' && !opt.installed;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={disabled}
                            onClick={async () => {
                              await onSaveConfig({ googleBrowserEngine: opt.id });
                              const refreshed = await window.hubAPI.getGoogleBrowserInfo();
                              setGoogleBrowserInfo(refreshed);
                            }}
                            className="rounded-lg border p-2.5 text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            style={{
                              backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                              borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                            }}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className="text-xs font-semibold truncate"
                                style={{ color: selected ? 'var(--accent)' : 'var(--text-primary)' }}
                              >
                                {opt.title}
                              </span>
                              {opt.id !== 'auto' && (
                                <span
                                  className={`text-[9.5px] px-1.5 py-0.5 rounded shrink-0 ${
                                    opt.installed
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-slate-500/15 text-[var(--text-muted)]'
                                  }`}
                                >
                                  {opt.installed ? L('Listo', 'Ready') : 'No'}
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 leading-snug">
                              {opt.subtitle}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Google Workspace Launchers */}
                  <div
                    className="rounded-lg border p-3 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {L(
                          `Accesos rápidos vinculados (${googleBrowserInfo?.name || 'Microsoft Edge'})`,
                          `Linked quick shortcuts (${googleBrowserInfo?.name || 'Microsoft Edge'})`,
                        )}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {GOOGLE_WORKSPACE_APPS.map((gApp) => {
                        const gLbl = getGoogleAppLabel(gApp, lang);
                        return (
                          <button
                            key={gApp.id}
                            type="button"
                            onClick={() => onOpenGoogleWorkspace(gApp.url, gLbl.shortName)}
                            className="h-8 px-3 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <IconGlyph name={gApp.icon} size={13} style={{ color: gApp.color }} />
                            <span>{gLbl.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* SECONDARY / FALLBACK: Local URL Vault & CSV Import */}
                <div
                  className="rounded-xl border p-4 space-y-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <Upload size={14} className="text-amber-400" />
                        <span>
                          {L(
                            'Método alternativo (último recurso): Importar CSV y Bóveda local por URL',
                            'Fallback method (last resort): Import CSV & local URL Vault',
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {L(
                          'Solo si necesitás autocompletar contraseñas sin usar el navegador web vinculado arriba.',
                          'Only needed if you want URL autofill without using the linked web browser above.',
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => window.hubAPI.openGooglePasswordsExport()}
                        className="h-8 px-3 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center gap-1.5 cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <ExternalLink size={12} />
                        {L('Abrir Google Passwords', 'Open Google Passwords')}
                      </button>
                      <button
                        type="button"
                        onClick={handleImportGoogleCsv}
                        className="h-8 px-3 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-400 hover:bg-amber-500/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload size={12} />
                        {L('Importar CSV', 'Import CSV')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Globe size={15} className="text-sky-500" />
                          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                            {L('Bóveda local por URL', 'Local URL Vault')}
                          </h3>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {L(`${vaultEntries.length} sitios`, `${vaultEntries.length} sites`)}
                        </span>
                      </div>

                      <div
                        className="h-9 px-3 rounded-lg border flex items-center gap-2"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <Search size={14} className="text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={vaultSearch}
                          onChange={(e) => setVaultSearch(e.target.value)}
                          placeholder={L(
                            `Buscar entre ${vaultEntries.length} cuentas guardadas por URL...`,
                            `Search across ${vaultEntries.length} URL accounts...`,
                          )}
                          className="flex-1 bg-transparent text-xs outline-none text-[var(--text-primary)]"
                        />
                      </div>

                      <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                        {filteredVault.length === 0 ? (
                          <div
                            className="rounded-xl border p-6 text-center text-xs text-[var(--text-muted)]"
                            style={{
                              backgroundColor: 'var(--bg-surface-2)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {vaultEntries.length === 0
                              ? L(
                                  'No hay contraseñas CSV importadas. Podés usar directamente el navegador vinculado arriba o importar un CSV si lo necesitás.',
                                  'No CSV passwords imported. You can use the linked browser above directly or import a CSV as fallback.',
                                )
                              : L('No hay coincidencias con tu búsqueda.', 'No accounts match your search.')}
                          </div>
                        ) : (
                          filteredVault.map((entry) => (
                            <div
                              key={entry.id}
                              className="rounded-xl border p-3 flex items-center justify-between gap-2"
                              style={{
                                backgroundColor: 'var(--bg-surface-2)',
                                borderColor: editingCredId === entry.id ? 'var(--accent)' : 'var(--border-subtle)',
                              }}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                  {entry.name}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                                  {entry.hasUsername && <span className="font-mono">{entry.username}</span>}
                                  {entry.hasUsername && entry.hostname && ' · '}
                                  {entry.hostname && <span className="font-mono">{entry.hostname}</span>}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => startEditCred(entry)}
                                  className="px-2 py-1 rounded-md text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--accent)]"
                                >
                                  {L('Editar', 'Edit')}
                                </button>
                                <button
                                  onClick={() => handleDeleteCred(entry.id)}
                                  title={L('Eliminar cuenta CSV', 'Delete CSV account')}
                                  className="p-1.5 rounded hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <form
                      onSubmit={handleSaveCred}
                      className="lg:col-span-5 rounded-xl border p-3.5 space-y-2.5 h-fit"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                          {editingCredId
                            ? L('Editar credencial por URL', 'Edit URL credential')
                            : L('Agregar credencial por URL', 'Add URL credential')}
                        </h3>
                        {editingCredId && (
                          <button
                            type="button"
                            onClick={resetCredForm}
                            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {L('Cancelar', 'Cancel')}
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                          {L('Sitio / URL', 'Site / URL')}
                        </label>
                        <input
                          type="text"
                          required
                          value={credUrl}
                          onChange={(e) => setCredUrl(e.target.value)}
                          placeholder="https://cloud.wispro.co"
                          className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                          {L('Nombre', 'Name')}
                        </label>
                        <input
                          type="text"
                          value={credName}
                          onChange={(e) => setCredName(e.target.value)}
                          placeholder="Wispro / NetMon"
                          className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                          {L('Usuario / Email', 'Username / Email')}
                        </label>
                        <input
                          type="text"
                          value={credUser}
                          onChange={(e) => setCredUser(e.target.value)}
                          placeholder="tu@email.com"
                          className="w-full h-8 px-2.5 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                          {editingCredId
                            ? L('Contraseña (vacía para mantener actual)', 'Password (blank to keep current)')
                            : L('Contraseña', 'Password')}
                        </label>
                        <input
                          type="password"
                          required={!editingCredId}
                          value={credPass}
                          onChange={(e) => setCredPass(e.target.value)}
                          placeholder="••••••••"
                          className="w-full h-8 px-2.5 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        className="w-full h-8 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5 mt-1 cursor-pointer"
                      >
                        <Save size={13} />
                        {editingCredId ? L('Guardar cambios', 'Save changes') : L('Guardar cuenta por URL', 'Save URL account')}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4B: MONITORIZACIÓN NETMON */}
        {tab === 'monitor' && (
          <div className="space-y-4">
            {/* Interval & Global Refresh */}
            <div className="win-raised p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Activity size={15} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {L('Monitorización NetMon (netmon.advantun.com)', 'NetMon Monitoring (netmon.advantun.com)')}
                  </h3>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {L(
                    'Cargá los enlaces de equipos (ej. https://netmon.advantun.com/device/33) y elegí qué sensores ver en el desplegable inferior derecho "Monitorización".',
                    'Add device URLs (e.g. https://netmon.advantun.com/device/33) and choose which sensors to display in the bottom-right "Monitoring" drawer.',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {L('Consulta cada:', 'Poll every:')}
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={5}
                    max={86400}
                    value={netmonIntervalInput}
                    onChange={(e) => setNetmonIntervalInput(e.target.value)}
                    onBlur={() => {
                      const n = Math.max(5, Math.min(86400, Math.round(Number(netmonIntervalInput) || 300)));
                      setNetmonIntervalInput(String(n));
                      void onSaveConfig({ netmonMonitorIntervalSec: n });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const n = Math.max(5, Math.min(86400, Math.round(Number(netmonIntervalInput) || 300)));
                        setNetmonIntervalInput(String(n));
                        void onSaveConfig({ netmonMonitorIntervalSec: n });
                      }
                    }}
                    className="w-20 h-7 px-2 rounded border text-xs font-mono text-right outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <span className="text-xs font-mono font-bold text-[var(--text-secondary)]">s</span>
                </div>
                {[15, 30, 60, 300].map((secs) => {
                  const curSec =
                    config.netmonMonitorIntervalSec ??
                    (config.netmonMonitorIntervalMin ? config.netmonMonitorIntervalMin * 60 : 300);
                  return (
                    <button
                      key={secs}
                      type="button"
                      onClick={() => {
                        setNetmonIntervalInput(String(secs));
                        void onSaveConfig({ netmonMonitorIntervalSec: secs });
                      }}
                      className={`win-btn h-7 px-2 text-[11px] font-mono ${
                        curSec === secs ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                      }`}
                    >
                      {secs}s
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => void window.hubAPI.netmonRefreshNow()}
                  className="win-btn h-7 px-2.5 text-[11px] font-bold flex items-center gap-1"
                >
                  <RefreshCw size={11} />
                  {L('Actualizar ahora', 'Refresh now')}
                </button>
              </div>
            </div>

            {netmonFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                  netmonFeedback.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                }`}
              >
                <span>{netmonFeedback.text}</span>
                <button type="button" onClick={() => setNetmonFeedback(null)} className="opacity-70 hover:opacity-100">
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Add Device Form */}
            <form onSubmit={handleAddNetmonDevice} className="win-raised p-4 space-y-3">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                {L('Agregar dispositivo de NetMon', 'Add NetMon device')}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-6">
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    {L('URL del equipo (o número de ID)', 'Device URL (or ID number)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={netmonNewUrl}
                    onChange={(e) => setNetmonNewUrl(e.target.value)}
                    placeholder="https://netmon.advantun.com/device/33"
                    className="w-full h-8 px-2.5 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    {L('Nombre personalizado (opcional)', 'Custom name (optional)')}
                  </label>
                  <input
                    type="text"
                    value={netmonNewName}
                    onChange={(e) => setNetmonNewName(e.target.value)}
                    placeholder={L('Ej. Core BGP / OLT Nodo Norte', 'e.g. Core BGP / North OLT')}
                    className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="md:col-span-2 flex items-end">
                  <button
                    type="submit"
                    className="w-full h-8 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus size={13} />
                    {L('Agregar', 'Add')}
                  </button>
                </div>
              </div>
            </form>

            {/* Configured Devices List */}
            <div className="space-y-3">
              {(config.netmonDevices || []).length === 0 ? (
                <div className="win-sunken p-8 text-center text-xs text-[var(--text-muted)]">
                  {L(
                    'Todavía no agregaste ningún equipo de NetMon. Pegá arriba una URL como https://netmon.advantun.com/device/33 para empezar a monitorear temperaturas, PSU y CPU.',
                    'No NetMon devices configured yet. Paste a URL like https://netmon.advantun.com/device/33 above to start monitoring temperatures, PSU, and CPU.',
                  )}
                </div>
              ) : (
                (config.netmonDevices || []).map((dev) => {
                  const probed = netmonProbed[dev.id];
                  const isProbing = netmonProbingId === dev.id;
                  const selectedSet = new Set(dev.selectedSensors || []);
                  return (
                    <div key={dev.id} className="win-raised p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--text-primary)] truncate">{dev.name}</div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">{dev.url}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isProbing}
                            onClick={() => void handleProbeNetmonDevice(dev)}
                            className="win-btn h-7 px-2.5 text-[11px] font-semibold flex items-center gap-1.5"
                          >
                            <RefreshCw size={11} className={isProbing ? 'animate-spin' : ''} />
                            {isProbing
                              ? L('Escaneando...', 'Probing...')
                              : L('Escanear sensores', 'Probe sensors')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenQuickWeb(dev.url)}
                            className="win-btn h-7 px-2 text-[11px] flex items-center gap-1"
                            title={L('Abrir en NetMon', 'Open in NetMon')}
                          >
                            <ExternalLink size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveNetmonDevice(dev.id)}
                            className="win-btn h-7 px-2 text-[11px] text-red-400 hover:bg-red-500/15"
                            title={L('Eliminar equipo', 'Remove device')}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {/* Metric Categories */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          {L('Categorías a monitorear:', 'Categories to monitor:')}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {NETMON_METRIC_OPTIONS.map((m) => {
                            const active = dev.enabledMetrics.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => void handleToggleNetmonMetric(dev.id, m.id)}
                                className={`h-7 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                                }`}
                                style={{
                                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                                }}
                              >
                                {lang === 'en' ? m.labelEn : m.labelEs}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Alarm & Critical Thresholds (empty = automatic vendor manual defaults) */}
                      <div
                        className="rounded-lg border p-3 space-y-2"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                            {L('Umbrales de Alarma y Crítico (vacío = predeterminado según manual del equipo)', 'Alarm & Critical Thresholds (blank = auto from vendor manual)')}
                          </span>
                          {probed?.detectedProfileLabel && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                              {probed.hardwareModel ? `${probed.hardwareModel} · ` : ''}
                              {probed.detectedProfileLabel}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10.5px]">
                          {(
                            [
                              {
                                label: L('Temp (°C)', 'Temp (°C)'),
                                wKey: 'tempWarn' as const,
                                cKey: 'tempCrit' as const,
                                wDef: probed?.effectiveThresholds?.tempWarn ?? 65,
                                cDef: probed?.effectiveThresholds?.tempCrit ?? 75,
                              },
                              {
                                label: L('Consumo (W)', 'Power (W)'),
                                wKey: 'powerWarn' as const,
                                cKey: 'powerCrit' as const,
                                wDef: probed?.effectiveThresholds?.powerWarn ?? 400,
                                cDef: probed?.effectiveThresholds?.powerCrit ?? 600,
                              },
                              {
                                label: L('Fans mín (RPM)', 'Fans min (RPM)'),
                                wKey: 'fanMinWarn' as const,
                                cKey: 'fanMinCrit' as const,
                                wDef: probed?.effectiveThresholds?.fanMinWarn ?? 1500,
                                cDef: probed?.effectiveThresholds?.fanMinCrit ?? 600,
                              },
                              {
                                label: 'CPU (%)',
                                wKey: 'cpuWarn' as const,
                                cKey: 'cpuCrit' as const,
                                wDef: probed?.effectiveThresholds?.cpuWarn ?? 75,
                                cDef: probed?.effectiveThresholds?.cpuCrit ?? 90,
                              },
                              {
                                label: L('Memoria (%)', 'Memory (%)'),
                                wKey: 'memWarn' as const,
                                cKey: 'memCrit' as const,
                                wDef: probed?.effectiveThresholds?.memWarn ?? 80,
                                cDef: probed?.effectiveThresholds?.memCrit ?? 92,
                              },
                            ]
                          ).map((grp) => (
                            <div
                              key={grp.wKey}
                              className="rounded border p-1.5 space-y-1"
                              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                            >
                              <div className="font-semibold text-[var(--text-secondary)] truncate">{grp.label}</div>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  value={dev.thresholds?.[grp.wKey] ?? ''}
                                  onChange={(e) => void handleUpdateNetmonThreshold(dev.id, grp.wKey, e.target.value)}
                                  placeholder={`A:${grp.wDef}`}
                                  title={L(`Alarma (vacío = ${grp.wDef})`, `Warning (blank = ${grp.wDef})`)}
                                  className="w-full h-6 px-1.5 rounded border text-[10.5px] font-mono outline-none focus:border-amber-400"
                                  style={{
                                    backgroundColor: 'var(--bg-surface-2)',
                                    borderColor: 'var(--border-subtle)',
                                    color: 'var(--text-primary)',
                                  }}
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={dev.thresholds?.[grp.cKey] ?? ''}
                                  onChange={(e) => void handleUpdateNetmonThreshold(dev.id, grp.cKey, e.target.value)}
                                  placeholder={`C:${grp.cDef}`}
                                  title={L(`Crítico (vacío = ${grp.cDef})`, `Critical (blank = ${grp.cDef})`)}
                                  className="w-full h-6 px-1.5 rounded border text-[10.5px] font-mono outline-none focus:border-red-400"
                                  style={{
                                    backgroundColor: 'var(--bg-surface-2)',
                                    borderColor: 'var(--border-subtle)',
                                    color: 'var(--text-primary)',
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Specific Sensors Selector (Explorer-style SHIFT / ALT multi-select + Select/Deselect All) */}
                      {probed && probed.sensors.length > 0 && (() => {
                        const rawSel = dev.selectedSensors || [];
                        const activeIds = new Set<string>(
                          rawSel.length === 0
                            ? probed.sensors.map((x) => x.id)
                            : rawSel.filter((id) => id !== '__none__'),
                        );
                        const allSelected = activeIds.size >= probed.sensors.length;
                        return (
                          <div
                            className="rounded-lg border p-3 space-y-2 select-none"
                            style={{
                              backgroundColor: 'var(--bg-surface-2)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                                  {L(
                                    `Sensores detectados (${activeIds.size}/${probed.sensors.length} seleccionados)`,
                                    `Detected sensors (${activeIds.size}/${probed.sensors.length} selected)`,
                                  )}
                                </div>
                                <div className="text-[10px] text-[var(--text-muted)]">
                                  {L(
                                    'ALT + Clic izq: selección múltiple alternada · SHIFT + Clic izq: selección en rango',
                                    'ALT + Left click: alternated multi-select · SHIFT + Left click: range select',
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleToggleAllNetmonSensors(dev, probed.sensors)}
                                className="win-btn h-7 px-2.5 text-[11px] font-bold shrink-0"
                              >
                                {allSelected
                                  ? L('Anular todos', 'Deselect all')
                                  : L('Seleccionar todos', 'Select all')}
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                              {probed.sensors.map((s, idx) => {
                                const checked = activeIds.has(s.id);
                                return (
                                  <div
                                    key={s.id}
                                    onClick={(e) => void handleNetmonSensorClick(e, dev, probed.sensors, idx)}
                                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded border text-[11px] cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                                    style={{
                                      backgroundColor: checked ? 'var(--accent-soft)' : 'var(--bg-surface)',
                                      borderColor: checked ? 'var(--accent)' : 'var(--border-subtle)',
                                    }}
                                  >
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        readOnly
                                        className="accent-[var(--accent)] pointer-events-none"
                                      />
                                      <span className="truncate text-[var(--text-primary)]" title={s.name}>
                                        {s.name}
                                      </span>
                                    </span>
                                    <span className="font-mono text-[10.5px] font-bold text-[var(--accent)] shrink-0">
                                      {s.value}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 5: AI COMPANION (CLIPPY & MERLIN + GOOGLE GEMINI) */}
        {tab === 'companion' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Left: Live Animated Companion Preview & Character Selector */}
            <div className="md:col-span-5 space-y-4">
              <div className="win-raised p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles size={15} className="text-amber-600 dark:text-amber-400" />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {L('Personaje Activo', 'Active Character')}
                    </h2>
                  </div>
                  <span className="win-well px-1.5 py-0.5 text-[10px] font-bold">
                    {L(`${companionList.length} disponibles`, `${companionList.length} available`)}
                  </span>
                </div>

                {/* Character Picker */}
                <div className="grid grid-cols-2 gap-1.5">
                  {companionList.map((char) => {
                    const selected = activeCompanionChar === char.id;
                    return (
                      <button
                        key={char.id}
                        type="button"
                        onClick={() => onSaveConfig({ companionCharacter: char.id })}
                        className={`win-btn p-2 flex flex-col items-center gap-1 text-center ${
                          selected ? 'win-btn-pressed font-bold' : ''
                        }`}
                      >
                        <CompanionCharacter character={char.id} mood={selected ? 'happy' : 'idle'} size={42} />
                        <span className="text-[11px] leading-tight truncate w-full">{char.shortName}</span>
                        <span className="text-[9.5px] text-[var(--text-muted)] font-normal leading-tight line-clamp-1">
                          {char.id === 'merlin'
                            ? L('Windows · Mago clásico', 'Windows · Classic Wizard')
                            : L('Clásico · Oficina', 'Classic · Office')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="win-sunken p-4 flex flex-col items-center justify-center gap-2">
                  <CompanionCharacter
                    character={activeCompanionChar}
                    mood={previewMood}
                    busy={previewMood === 'thinking'}
                    size={110}
                  />
                  <div className="text-xs font-bold text-[var(--text-primary)]">{activeCompanionMeta.displayName}</div>
                  <div className="text-[10.5px] text-center text-[var(--text-muted)]">
                    {activeCompanionMeta.settingsDescription}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10.5px] font-bold text-[var(--text-secondary)]">
                    {L('Probar expresiones:', 'Preview expressions:')}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ['idle', L('Normal', 'Normal')],
                        ['curious', L('Curioso', 'Curious')],
                        ['thinking', L('Analizando', 'Thinking')],
                        ['idea', L('Idea', 'Idea')],
                        ['happy', L('Contento', 'Happy')],
                        ['concerned', L('Alerta', 'Alert')],
                        ['surprised', L('Sorpresa', 'Surprised')],
                      ] as Array<[CompanionMood, string]>
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPreviewMood(m)}
                        className={`win-btn h-6 px-2 text-[10.5px] ${previewMood === m ? 'win-btn-pressed font-bold' : ''}`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={config.companionEnabled !== false}
                    onChange={(e) => onSaveConfig({ companionEnabled: e.target.checked })}
                  />
                  <span className="font-bold">
                    {L(
                      `Mostrar a ${activeCompanionMeta.shortName} en la esquina inferior derecha`,
                      `Show ${activeCompanionMeta.shortName} in the bottom-right corner`,
                    )}
                  </span>
                </label>
              </div>
            </div>

            {/* Right: Google Gemini API Key & Model Config */}
            <div className="md:col-span-7 space-y-4">
              <div className="win-raised p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound size={15} />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">Google Gemini API</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.hubAPI.companionOpenExternal('https://aistudio.google.com/apikey')}
                    className="win-btn h-7 px-2.5 text-[11px] font-bold flex items-center gap-1"
                  >
                    <ExternalLink size={11} />
                    {L('Obtener API Key (AI Studio)', 'Get API Key (AI Studio)')}
                  </button>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {L(
                    `${activeCompanionMeta.shortName} usa la API oficial de Google Gemini para responder tus consultas y, solo cuando presionás Ver pantalla, analizar lo que estás viendo y proponerte soluciones paso a paso. Tu clave se guarda cifrada en Windows (DPAPI).`,
                    `${activeCompanionMeta.shortName} uses the official Google Gemini API to answer your questions and, only when you click View screen, analyze what is on screen and suggest step-by-step solutions. Your key is stored encrypted on Windows (DPAPI).`,
                  )}
                </p>

                <div className="win-sunken p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-[var(--text-muted)]">{L('Estado de la API Key: ', 'API Key Status: ')}</span>
                    {companionStatus?.hasApiKey ? (
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        {L(`Configurada (${companionStatus.apiKeyHint})`, `Configured (${companionStatus.apiKeyHint})`)}
                      </span>
                    ) : (
                      <span className="font-bold text-amber-700 dark:text-amber-400">
                        {L('Sin configurar', 'Not configured')}
                      </span>
                    )}
                  </div>
                  {companionStatus?.hasApiKey && (
                    <button
                      type="button"
                      onClick={async () => {
                        const st = await window.hubAPI.companionClearApiKey();
                        setCompanionStatus(st);
                        setApiTestFeedback(null);
                      }}
                      className="win-btn h-6 px-2 text-[10.5px] text-red-700 dark:text-red-400 font-bold"
                    >
                      {L('Eliminar clave', 'Remove key')}
                    </button>
                  )}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!geminiApiKey.trim()) return;
                    const st = await window.hubAPI.companionSaveApiKey(geminiApiKey.trim());
                    setCompanionStatus(st);
                    setGeminiApiKey('');
                    setApiTestFeedback({
                      ok: true,
                      text: L(
                        'API Key guardada y cifrada. Cargando modelos disponibles...',
                        'API Key saved & encrypted. Loading available models...',
                      ),
                    });
                    await loadGeminiModels();
                  }}
                  className="space-y-2"
                >
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)]">
                    {companionStatus?.hasApiKey
                      ? L('Reemplazar API Key de Google Gemini', 'Replace Google Gemini API Key')
                      : L('Pegar API Key de Google Gemini', 'Paste Google Gemini API Key')}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="password"
                      value={geminiApiKey}
                      onChange={(e) => setGeminiApiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="win-sunken flex-1 h-8 px-2.5 text-xs font-mono outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!geminiApiKey.trim()}
                      className="win-btn h-8 px-3 text-xs font-bold flex items-center gap-1"
                    >
                      <Save size={12} />
                      {L('Guardar clave', 'Save key')}
                    </button>
                  </div>
                </form>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-bold text-[var(--text-secondary)]">
                      {L('Modelo de Google Gemini', 'Google Gemini Model')}{' '}
                      {availableModels.length > 0 && (
                        <span className="font-normal text-emerald-700 dark:text-emerald-400">
                          {L(
                            `(${availableModels.length} detectados en tu cuenta)`,
                            `(${availableModels.length} detected on your account)`,
                          )}
                        </span>
                      )}
                    </label>
                    <button
                      type="button"
                      disabled={loadingModels || !companionStatus?.hasApiKey}
                      onClick={() => void loadGeminiModels()}
                      className="win-btn h-6 px-2 text-[10.5px] flex items-center gap-1"
                    >
                      <RefreshCw size={10} className={loadingModels ? 'animate-spin' : ''} />
                      {loadingModels ? L('Consultando...', 'Checking...') : L('Detectar modelos', 'Detect models')}
                    </button>
                  </div>

                  {(() => {
                    const fallbackOptions: GeminiModelOption[] = [
                      {
                        id: 'gemini-flash-latest',
                        displayName: L(
                          'gemini-flash-latest (Auto — Último Flash)',
                          'gemini-flash-latest (Auto — Latest Flash)',
                        ),
                      },
                      { id: 'gemini-2.5-flash', displayName: 'gemini-2.5-flash' },
                      { id: 'gemini-2.5-flash-lite', displayName: 'gemini-2.5-flash-lite' },
                      { id: 'gemini-2.5-pro', displayName: 'gemini-2.5-pro' },
                    ];
                    const baseList = availableModels.length > 0 ? availableModels : fallbackOptions;
                    const currentId = config.companionModel || baseList[0]?.id || 'gemini-flash-latest';
                    const options = baseList.some((m) => m.id === currentId)
                      ? baseList
                      : [{ id: currentId, displayName: `${currentId} (${L('Actual', 'Current')})` }, ...baseList];
                    const darkOpt = isDarkTheme(config.theme);

                    return (
                      <select
                        value={currentId}
                        onChange={(e) => onSaveConfig({ companionModel: e.target.value })}
                        className="win-sunken w-full h-8 px-2 text-xs font-mono outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {options.map((m) => (
                          <option
                            key={m.id}
                            value={m.id}
                            style={{
                              backgroundColor: darkOpt ? '#1f2124' : '#ffffff',
                              color: darkOpt ? '#e8eaed' : '#000000',
                            }}
                          >
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    );
                  })()}

                  {modelsError && (
                    <div className="text-[11px] font-bold text-red-700 dark:text-red-400 break-words">
                      {modelsError}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testingApi || !companionStatus?.hasApiKey}
                    onClick={async () => {
                      setTestingApi(true);
                      setApiTestFeedback(null);
                      const res = await window.hubAPI.companionTestApi(config.companionModel);
                      setTestingApi(false);
                      setApiTestFeedback({
                        ok: res.ok,
                        text: res.ok
                          ? res.message || L('Conexión exitosa.', 'Connection successful.')
                          : res.error || L('Error de conexión.', 'Connection error.'),
                      });
                      if (res.ok && availableModels.length === 0) {
                        void loadGeminiModels();
                      }
                    }}
                    className="win-btn h-8 px-3 text-xs font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <Play size={11} />
                    {testingApi ? L('Probando API...', 'Testing API...') : L('Probar conexión con Gemini', 'Test Gemini connection')}
                  </button>

                  {apiTestFeedback && (
                    <span
                      className={`text-xs font-bold break-words ${
                        apiTestFeedback.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {apiTestFeedback.text}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: LANGUAGE, THEMES, SOUNDS & SHORTCUTS */}
        {tab === 'general' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-4">
              {/* LANGUAGE SELECTOR (ES / EN) */}
              <div className="win-raised p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Languages size={15} />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {L('Idioma / Language', 'Language / Idioma')}
                    </h2>
                  </div>
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {L('Cambio inmediato', 'Instant switch')}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {L(
                    'Selecciona el idioma de toda la aplicación, herramientas de red, menús y asistente IA.',
                    'Select the language for the entire application, network tools, menus, and AI assistant.',
                  )}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['es', 'Español', 'ES', 'Interfaz completa en Español'],
                      ['en', 'English', 'EN', 'Full interface in English'],
                    ] as Array<[AppLanguage, string, string, string]>
                  ).map(([langId, title, code, desc]) => {
                    const selected = (config.language || 'es') === langId;
                    return (
                      <button
                        key={langId}
                        type="button"
                        onClick={() => onSaveConfig({ language: langId })}
                        className={`win-btn p-2.5 text-left space-y-1 cursor-pointer ${
                          selected ? 'win-btn-pressed font-bold' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs">{title}</span>
                          <span
                            className={`text-[9.5px] font-mono px-1.5 py-[1px] ${
                              selected
                                ? 'bg-[var(--accent)] text-white'
                                : 'bg-black/15 text-[var(--text-secondary)]'
                            }`}
                          >
                            {code}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] font-normal truncate">{desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="win-raised p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ZoomIn size={15} />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {L('Zoom general de Advantun Hub', 'Advantun Hub general zoom')}
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-[var(--accent)]">
                    {Math.round((config.uiZoom ?? 1) * 100)}%
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {L(
                    'Escala toda la interfaz de Advantun Hub (menú lateral, barras, botones y ventanas multipantalla). También puedes ajustarlo desde la barra superior.',
                    'Scales the entire Advantun Hub interface (sidebar, toolbars, buttons, and multi-screen windows). You can also adjust it from the top toolbar.',
                  )}
                </p>
                <div className="win-sunken p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(0.7, Math.round(((config.uiZoom ?? 1) - 0.05) * 100) / 100);
                        onSaveConfig({ uiZoom: next });
                      }}
                      disabled={(config.uiZoom ?? 1) <= 0.7}
                      className="win-btn h-6 w-7 flex items-center justify-center shrink-0"
                      title={L('Alejar (-5%)', 'Zoom out (-5%)')}
                    >
                      <ZoomOut size={12} />
                    </button>
                    <input
                      type="range"
                      min={70}
                      max={150}
                      step={5}
                      value={Math.round((config.uiZoom ?? 1) * 100)}
                      onChange={(e) => {
                        const pct = Number(e.target.value);
                        onSaveConfig({ uiZoom: Math.round(pct) / 100 });
                      }}
                      className="flex-1 accent-[var(--accent)] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(1.5, Math.round(((config.uiZoom ?? 1) + 0.05) * 100) / 100);
                        onSaveConfig({ uiZoom: next });
                      }}
                      disabled={(config.uiZoom ?? 1) >= 1.5}
                      className="win-btn h-6 w-7 flex items-center justify-center shrink-0"
                      title={L('Acercar (+5%)', 'Zoom in (+5%)')}
                    >
                      <ZoomIn size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveConfig({ uiZoom: 1 })}
                      disabled={Math.round((config.uiZoom ?? 1) * 100) === 100}
                      className="win-btn h-6 px-2 text-[10.5px] font-bold shrink-0"
                    >
                      100%
                    </button>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {[80, 90, 100, 110, 125, 140].map((pct) => {
                      const active = Math.round((config.uiZoom ?? 1) * 100) === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => onSaveConfig({ uiZoom: pct / 100 })}
                          className={`win-btn h-6 text-[10.5px] font-mono ${
                            active ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                          }`}
                        >
                          {pct}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="win-raised p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {L('Temas de interfaz (4 principales + Personalizado)', 'Interface themes (4 main + Custom)')}
                  </h2>
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {L('Cambio en vivo', 'Live preview')}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['win95', 'Windows 95', L('Gris 3D clásico Win95 + barra azul', 'Classic 3D Win95 grey + blue bar'), '#000080', '#d4d0c8', '#1084d0'],
                      ['win95-dark', L('Windows 95 Oscuro', 'Windows 95 Dark'), L('Biselado 3D Win95 en tono oscuro', '3D Win95 bevel in dark tone'), '#0d2b57', '#2b2d30', '#4c9aff'],
                      ['dark', L('Windows 11 Oscuro', 'Windows 11 Dark'), L('Moderno oscuro Fluent', 'Modern dark Fluent'), '#111520', '#171c28', '#38bdf8'],
                      ['light', L('Windows 11 Claro', 'Windows 11 Light'), L('Moderno claro limpio', 'Clean modern light'), '#eaedf4', '#ffffff', '#0284c7'],
                    ] as Array<[AppTheme, string, string, string, string, string]>
                  ).map(([themeId, label, desc, barColor, bgColor, accentColor]) => (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() => onSaveConfig({ theme: themeId })}
                      className={`win-btn p-2 text-left space-y-1 ${
                        config.theme === themeId ? 'win-btn-pressed font-bold' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11.5px] truncate">{label}</span>
                        <span className="flex items-center gap-[2px] shrink-0">
                          <span className="w-2.5 h-2.5 border border-black/40" style={{ backgroundColor: bgColor }} />
                          <span className="w-2.5 h-2.5 border border-black/40" style={{ backgroundColor: barColor }} />
                          <span className="w-2.5 h-2.5 border border-black/40" style={{ backgroundColor: accentColor }} />
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] font-normal truncate">{desc}</div>
                    </button>
                  ))}
                </div>

                {/* Global Border Radius for ALL themes */}
                <div
                  className="rounded-lg border p-3 space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        {L('Bordes de la interfaz (todos los temas)', 'Interface border radius (all themes)')}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)]">
                        {L(
                          'Modificá el redondeo de botones, tarjetas y paneles sin importar qué tema uses',
                          'Adjust button, card and panel corner rounding on any theme',
                        )}
                      </div>
                    </div>
                    {typeof config.uiRadiusPx === 'number' && (
                      <button
                        type="button"
                        onClick={() => onSaveConfig({ uiRadiusPx: undefined })}
                        className="win-btn h-6 px-2 text-[10px] shrink-0"
                      >
                        {L('Por defecto', 'Default')}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-[10.5px] text-[var(--text-muted)]">{L('Recto', 'Sharp')}</span>
                    <input
                      type="range"
                      min={0}
                      max={14}
                      value={
                        typeof config.uiRadiusPx === 'number'
                          ? config.uiRadiusPx
                          : config.theme === 'win95' || config.theme === 'win95-dark'
                            ? 0
                            : config.theme === 'custom'
                              ? (config.customTheme?.radiusPx ?? 6)
                              : 6
                      }
                      onChange={(e) => onSaveConfig({ uiRadiusPx: Number(e.target.value) })}
                      className="flex-1 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="text-[10.5px] text-[var(--text-muted)]">{L('Redondeado', 'Rounded')}</span>
                    <span className="font-mono text-[11px] font-bold text-[var(--accent)] w-9 text-right">
                      {typeof config.uiRadiusPx === 'number'
                        ? `${config.uiRadiusPx}px`
                        : L('Auto', 'Auto')}
                    </span>
                  </div>
                </div>

                {/* Custom Theme Builder */}
                {(() => {
                  const ct: CustomThemeConfig = { ...DEFAULT_CUSTOM_THEME, ...(config.customTheme || {}) };
                  const isCustom = config.theme === 'custom';
                  const updateCustom = (patch: Partial<CustomThemeConfig>) => {
                    void onSaveConfig({
                      theme: 'custom',
                      customTheme: { ...ct, ...patch },
                    });
                  };
                  return (
                    <div
                      className="rounded-lg border p-3 space-y-2.5"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        borderColor: isCustom ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                            <Sparkles size={12} className="text-[var(--accent)]" />
                            <span>{L('Personalizar tu propio tema', 'Customize your own theme')}</span>
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)]">
                            {L('Elegí colores, modo base y bordes redondeados a tu gusto', 'Pick colors, base mode and corner radius')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSaveConfig({ theme: 'custom', customTheme: ct })}
                          className={`win-btn h-7 px-2.5 text-[11px] font-bold shrink-0 ${
                            isCustom ? 'win-btn-pressed text-[var(--accent)]' : ''
                          }`}
                        >
                          {isCustom ? L('Activo', 'Active') : L('Activar', 'Use custom')}
                        </button>
                      </div>

                      {/* Quick Presets */}
                      <div className="grid grid-cols-4 gap-1">
                        {CUSTOM_THEME_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => updateCustom(preset.config)}
                            className="win-btn px-1.5 py-1 text-[10px] flex items-center justify-between gap-1"
                            title={lang === 'en' ? preset.nameEn : preset.nameEs}
                          >
                            <span className="truncate">{lang === 'en' ? preset.nameEn : preset.nameEs}</span>
                            <span className="flex items-center gap-0.5 shrink-0">
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: preset.config.bgApp }} />
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: preset.config.accent }} />
                            </span>
                          </button>
                        ))}
                      </div>

                      {/* Color Pickers */}
                      <div className="grid grid-cols-5 gap-1.5">
                        {(
                          [
                            ['bgApp', L('Fondo', 'Background')],
                            ['bgSidebar', L('Barras', 'Bars')],
                            ['bgSurface', L('Tarjetas', 'Cards')],
                            ['accent', L('Acento', 'Accent')],
                            ['textPrimary', L('Texto', 'Text')],
                          ] as Array<[keyof CustomThemeConfig, string]>
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="flex flex-col items-center gap-1 p-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer text-[10px] text-[var(--text-secondary)]"
                          >
                            <input
                              type="color"
                              value={String(ct[key])}
                              onChange={(e) => updateCustom({ [key]: e.target.value } as Partial<CustomThemeConfig>)}
                              className="w-7 h-5 border-0 bg-transparent cursor-pointer p-0"
                            />
                            <span className="truncate max-w-full">{label}</span>
                          </label>
                        ))}
                      </div>

                      {/* Base Dark/Light & Border Radius */}
                      <div className="flex items-center justify-between gap-3 pt-0.5 text-[11px]">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCustom({ isDark: true })}
                            className={`win-btn h-6 px-2 text-[10.5px] ${ct.isDark ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''}`}
                          >
                            {L('Base oscura', 'Dark base')}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateCustom({ isDark: false })}
                            className={`win-btn h-6 px-2 text-[10.5px] ${!ct.isDark ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''}`}
                          >
                            {L('Base clara', 'Light base')}
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10.5px] text-[var(--text-muted)]">{L('Bordes', 'Radius')}:</span>
                          <input
                            type="range"
                            min={0}
                            max={12}
                            value={ct.radiusPx}
                            onChange={(e) => updateCustom({ radiusPx: Number(e.target.value) })}
                            className="w-20 accent-[var(--accent)] cursor-pointer"
                          />
                          <span className="font-mono text-[10.5px] w-7 text-right">{ct.radiusPx}px</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="win-raised p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-[var(--accent)]" />
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {L('Efectos de interfaz y estilo de plataformas', 'UI effects & platforms style')}
                  </h2>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {L('Animaciones, brillo interactivo y micro-interacciones:', 'Animations, interactive glow & micro-interactions:')}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['full', L('Suaves (Completo)', 'Smooth (Full)')],
                        ['reduced', L('Reducidos', 'Reduced')],
                        ['off', L('Desactivados', 'Off')],
                      ] as Array<[UiEffectsLevel, string]>
                    ).map(([level, label]) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => onSaveConfig({ uiEffects: level })}
                        className={`win-btn h-8 text-[11px] ${
                          (config.uiEffects || 'full') === level ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {L('Posición de la barra principal (plataformas y herramientas):', 'Main sidebar position (platforms & tools):')}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['left', L('Izquierda', 'Left')],
                        ['right', L('Derecha', 'Right')],
                        ['top', L('Arriba', 'Top')],
                        ['bottom', L('Abajo', 'Bottom')],
                      ] as const
                    ).map(([pos, label]) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => onSaveConfig({ sidebarPosition: pos })}
                        className={`win-btn h-8 text-[11px] ${
                          (config.sidebarPosition || 'left') === pos ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {L('Vista de plataformas en la barra lateral:', 'Platforms view in sidebar:')}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['cards', L('Tarjetas (2 líneas)', 'Cards (2-line)')],
                        ['compact', L('Compacta', 'Compact')],
                        ['grid', L('Grilla 2×', '2× Grid')],
                      ] as Array<[PlatformViewMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onSaveConfig({ platformViewMode: mode })}
                        className={`win-btn h-8 text-[11px] ${
                          (config.platformViewMode || 'cards') === mode ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.platformGroupByCategory)}
                    onChange={(e) => onSaveConfig({ platformGroupByCategory: e.target.checked })}
                  />
                  <span>
                    {L('Agrupar plataformas por categoría en la barra lateral', 'Group platforms by category in sidebar')}
                  </span>
                </label>

                <div className="pt-2 mt-1 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <span>{L('Modo Interfaz Nativa para navegador embebido', 'Native UI Mode for embedded browser')}</span>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400">
                        EXPERIMENTAL
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(config.experimentalNativeEmbedMode)}
                      onChange={async (e) => {
                        await onSaveConfig({ experimentalNativeEmbedMode: e.target.checked });
                        await window.hubAPI.closeAllGoogleWorkspace();
                      }}
                      className="cursor-pointer accent-[var(--accent)]"
                    />
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] leading-relaxed">
                    {L(
                      'Abre Planillas, Docs y webs en navegador real en modo sin barra de direcciones ni pestañas (--app), integrando su interfaz como si fuera nativa de Advantun Hub sin perder la compatibilidad de Google.',
                      'Opens Sheets, Docs & real-browser sites in chromeless app mode (--app), hiding the address bar and browser tabs so they feel native inside Advantun Hub while keeping full Google browser compatibility.',
                    )}
                  </p>
                </div>
              </div>

              <div className="win-raised p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Volume2 size={15} />
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {L('Sonido de notificaciones', 'Notification sound')}
                  </h2>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.notificationSoundEnabled}
                    onChange={(e) => onSaveConfig({ notificationSoundEnabled: e.target.checked })}
                  />
                  <span>
                    {L(
                      'Reproducir sonido cuando haya alertas o novedades',
                      'Play sound on alerts or updates',
                    )}
                  </span>
                </label>

                {/* Volume Slider */}
                <div className="win-sunken p-2 space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[var(--text-primary)]">
                      {L('Volumen de alerta', 'Alert volume')}
                    </span>
                    <span className="font-mono font-bold text-[var(--accent)]">
                      {config.notificationVolume ?? 85}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={15}
                      max={100}
                      step={5}
                      value={config.notificationVolume ?? 85}
                      onChange={(e) => {
                        const vol = Number(e.target.value);
                        onSaveConfig({ notificationVolume: vol });
                      }}
                      onMouseUp={() =>
                        playNotificationSound(
                          config.notificationSoundStyle || 'crystal-chime',
                          config.notificationVolume ?? 85,
                        )
                      }
                      className="flex-1 accent-[var(--accent)] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        playNotificationSound(
                          config.notificationSoundStyle || 'crystal-chime',
                          config.notificationVolume ?? 85,
                        )
                      }
                      className="win-btn h-6 px-2 text-[10.5px] font-bold flex items-center gap-1 shrink-0"
                    >
                      <Play size={10} />
                      {L('Probar', 'Test')}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {(
                    [
                      ['crystal-chime', L('Cristal Armónico (recomendado)', 'Crystal Chime (recommended)'), L('Campana cálida de 2 tonos, clara y agradable', 'Warm, clear 2-tone bell')],
                      ['warm-marimba', L('Marimba Cálida', 'Warm Marimba'), L('Cadencia musical de 4 notas de madera suave', 'Soft wooden 4-note cadence')],
                      ['facebook-classic', L('Pop Clásico Mejorado', 'Enhanced Classic Pop'), L('El clásico pop-ding en quinta perfecta, más nítido', 'Classic crisp fifth-interval pop-ding')],
                      ['bubble-pop', L('Gotas Claras', 'Clear Drops'), L('Doble burbuja melódica limpia y definida', 'Clean melodic double bubble')],
                      ['soft-chime', L('Acorde Celesta', 'Celesta Chord'), L('Arpegio armónico suave con brillo envolvente', 'Soft harmonic shimmering arpeggio')],
                    ] as Array<[NotificationSoundStyle, string, string]>
                  ).map(([styleId, label, desc]) => (
                    <div
                      key={styleId}
                      onClick={() => {
                        onSaveConfig({ notificationSoundStyle: styleId });
                        playNotificationSound(styleId, config.notificationVolume ?? 85);
                      }}
                      className={`win-sunken p-2 flex items-center justify-between gap-2 cursor-pointer`}
                      style={{
                        backgroundColor:
                          config.notificationSoundStyle === styleId ? 'var(--bg-active)' : 'var(--bg-surface-2)',
                        color:
                          config.notificationSoundStyle === styleId ? 'var(--text-on-active)' : 'var(--text-primary)',
                      }}
                    >
                      <div>
                        <div className="text-xs font-bold">{label}</div>
                        <div className="text-[10.5px] opacity-80">{desc}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playNotificationSound(styleId, config.notificationVolume ?? 85);
                        }}
                        className="win-btn h-6 px-2 text-[11px] font-bold flex items-center gap-1"
                      >
                        <Play size={10} />
                        {L('Probar', 'Test')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="win-raised p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Keyboard size={15} />
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {L('Atajos de teclado', 'Keyboard shortcuts')}
                  </h2>
                </div>
                <div className="space-y-1.5 text-xs">
                  {[
                    ['Ctrl + 1 .. 9', L('Cambiar de plataforma web', 'Switch web platform')],
                    ['Ctrl + T', L('Abrir nueva pestaña interna en la web actual', 'Open new internal tab in current web')],
                    ['Ctrl + W', L('Cerrar pestaña interna actual', 'Close current internal tab')],
                    ['Ctrl + Tab', L('Alternar entre pestañas de la misma web', 'Cycle tabs within current web')],
                    ['Ctrl + K', L('Conexión rápida IP (WinBox / PuTTY / Web)', 'Quick IP connect (WinBox / PuTTY / Web)')],
                    ['Ctrl + Shift + T', L('Abrir Tools de Red (Ping / Tracert / IP Scan)', 'Open Network Tools (Ping / Tracert / IP Scan)')],
                    ['Ctrl + \\', L('Vista dividida (webs y apps integradas)', 'Split view (webs & embedded apps)')],
                    ['Ctrl + Shift + M', L('División Multipantalla (organizador de monitores)', 'Multi-Screen split (monitor organizer)')],
                    ['Ctrl + F', L('Buscar texto en la página activa', 'Find text on active page')],
                    ['Ctrl + R / F5', L('Recargar pestaña activa', 'Reload active tab')],
                    ['Ctrl + Shift + B', L('Ocultar o mostrar barra lateral', 'Toggle sidebar')],
                    ['Ctrl + Shift + N', L('Abrir Notas de Turno / Scratchpad', 'Open Shift Notes / Scratchpad')],
                    ['Ctrl + Shift + H', L('Abrir Historial de últimas 20 actividades', 'Open Recent Activity History (last 20)')],
                    ['Ctrl + L', L('Editar URL / buscador superior', 'Edit top URL / omnibar')],
                  ].map(([keys, desc]) => (
                    <div
                      key={keys}
                      className="flex items-center justify-between gap-2 py-1 border-b last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="text-[var(--text-secondary)]">{desc}</span>
                      <kbd className="win-sunken px-1.5 py-0.5 font-mono text-[10.5px] shrink-0">{keys}</kbd>
                    </div>
                  ))}
                </div>
              </div>

              <div className="win-raised p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Download size={15} className="text-[var(--accent)]" />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {L('Actualizaciones automáticas (Google Drive)', 'Automatic updates (Google Drive)')}
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    v{updateState?.currentVersion || '1.1.0'}
                  </span>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">
                  {updateState?.status === 'available' && updateState.availableUpdate
                    ? L(
                        `Nueva versión v${updateState.availableUpdate.version} disponible.${updateState.availableUpdate.notes ? ` ${updateState.availableUpdate.notes}` : ''}`,
                        `New version v${updateState.availableUpdate.version} available.${updateState.availableUpdate.notes ? ` ${updateState.availableUpdate.notes}` : ''}`,
                      )
                    : updateState?.status === 'downloading'
                      ? L(
                          `Descargando actualización... ${updateState.progressPercent}%`,
                          `Downloading update... ${updateState.progressPercent}%`,
                        )
                      : updateState?.status === 'downloaded'
                        ? L(
                            'Descarga verificada y lista. Al instalar, Advantun Hub aplicará el nuevo paquete automáticamente.',
                            'Download verified and ready. Installing will apply the new package automatically.',
                          )
                        : updateState?.status === 'up-to-date'
                          ? L('Tenés instalada la última versión disponible.', 'You are on the latest available version.')
                          : updateState?.status === 'error'
                            ? updateState.error || L('No se pudo comprobar actualizaciones.', 'Could not check for updates.')
                            : L(
                                'Advantun Hub comprueba automáticamente nuevas versiones en Google Drive (Advantun Hub Releases).',
                                'Advantun Hub automatically checks for new versions on Google Drive (Advantun Hub Releases).',
                              )}
                </p>

                {updateState?.status === 'downloading' && (
                  <div className="w-full h-2 rounded-full bg-[var(--bg-surface-2)] overflow-hidden border border-[var(--border-subtle)]">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${Math.max(4, updateState.progressPercent)}%` }}
                    />
                  </div>
                )}

                {(updateState?.targetInstallPath || updateState?.downloadedPath) && (
                  <div
                    className="rounded-lg border p-2.5 space-y-1.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {updateState?.targetInstallPath && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[var(--text-muted)]">
                            {updateState.isPortable
                              ? L('Reemplazará este ejecutable:', 'Will replace this executable:')
                              : L('Se guardará en:', 'Will be saved to:')}
                          </span>
                          <div className="font-mono text-[10.5px] text-[var(--text-primary)] truncate" title={updateState.targetInstallPath}>
                            {updateState.targetInstallPath}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void window.hubAPI.showItemInFolder(updateState.targetInstallPath!)}
                          className="win-btn h-6 px-2 text-[10px] flex items-center gap-1 shrink-0"
                        >
                          <FolderOpen size={10.5} />
                          <span>{L('Ver', 'Show')}</span>
                        </button>
                      </div>
                    )}
                    {updateState?.downloadedPath && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
                        <div className="min-w-0">
                          <span className="text-[var(--text-muted)]">
                            {L('Descarga temporal lista:', 'Downloaded temp file:')}
                          </span>
                          <div className="font-mono text-[10.5px] text-emerald-400 truncate" title={updateState.downloadedPath}>
                            {updateState.downloadedPath}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void window.hubAPI.showItemInFolder(updateState.downloadedPath!)}
                          className="win-btn h-6 px-2 text-[10px] flex items-center gap-1 shrink-0"
                        >
                          <FolderOpen size={10.5} />
                          <span>{L('Ver', 'Show')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {onCheckUpdates && (
                    <button
                      type="button"
                      disabled={updateState?.status === 'checking' || updateState?.status === 'downloading' || updateState?.status === 'installing'}
                      onClick={onCheckUpdates}
                      className="win-btn h-8 px-3 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw size={12} className={updateState?.status === 'checking' ? 'animate-spin' : ''} />
                      <span>
                        {updateState?.status === 'checking'
                          ? L('Buscando...', 'Checking...')
                          : L('Buscar actualizaciones', 'Check for updates')}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void window.hubAPI.openExternal('https://drive.google.com/drive/folders/1o8lLD3YBTq7InP2zp3Lo2aTl2f29YeoK')}
                    className="win-btn h-8 px-3 text-xs font-medium flex items-center gap-1.5"
                  >
                    <ExternalLink size={12} />
                    <span>{L('Ver carpeta en Google Drive', 'Open Google Drive folder')}</span>
                  </button>

                  {updateState?.status === 'available' && onDownloadUpdate && (
                    <button
                      type="button"
                      onClick={onDownloadUpdate}
                      className="h-8 px-3 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download size={12} />
                      <span>{L('Descargar y actualizar', 'Download & update')}</span>
                    </button>
                  )}

                  {updateState?.status === 'downloaded' && onInstallUpdate && (
                    <button
                      type="button"
                      onClick={onInstallUpdate}
                      className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      <span>{L('Instalar y reiniciar ahora', 'Install & restart now')}</span>
                    </button>
                  )}
                </div>
              </div>

              {dataPaths && (
                <div className="win-raised p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderOpen size={15} className="text-[var(--accent)]" />
                      <h2 className="text-sm font-bold text-[var(--text-primary)]">
                        {L('Dónde se guardan tus datos y configuraciones', 'Where your data & settings are stored')}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void window.hubAPI.clearWebCache()}
                        className="win-btn h-7 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                        title={L('Borra caché de navegación sin cerrar tus sesiones activas', 'Clears browser cache without signing you out')}
                      >
                        <RefreshCw size={11} />
                        <span>{L('Borrar caché', 'Clear cache')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void window.hubAPI.openPath(dataPaths.userDataDir)}
                        className="win-btn h-7 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <FolderOpen size={11} />
                        <span>{L('Abrir carpeta', 'Open folder')}</span>
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {L(
                      'Todos tus ajustes, plataformas, notas de turno y contraseñas importadas se guardan de forma local en tu PC (las claves van cifradas con Windows DPAPI y se mantienen intactas al actualizar el .exe).',
                      'All your settings, platforms, shift notes and imported passwords are saved locally on your PC (passwords are encrypted with Windows DPAPI and stay intact across .exe updates).',
                    )}
                  </p>
                  <div className="space-y-1.5 text-[11px]">
                    {(
                      [
                        [L('Carpeta de datos', 'Data folder'), dataPaths.userDataDir, false],
                        [L('Configuración, plataformas y notas', 'Config, platforms & notes'), dataPaths.configFile, true],
                        [L('Contraseñas CSV (cifrado DPAPI)', 'CSV passwords (DPAPI encrypted)'), dataPaths.vaultFile, true],
                        [L('Claves personalizadas (cifrado DPAPI)', 'Custom passwords (DPAPI encrypted)'), dataPaths.customVaultFile, true],
                        [L('Ejecutable actual (.exe)', 'Current executable (.exe)'), dataPaths.executablePath, true],
                      ] as Array<[string, string, boolean]>
                    ).map(([label, filePath, isFile]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[10.5px] font-semibold text-[var(--text-secondary)]">{label}</div>
                          <div className="font-mono text-[10px] text-[var(--text-muted)] truncate" title={filePath}>
                            {filePath}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void (isFile
                              ? window.hubAPI.showItemInFolder(filePath)
                              : window.hubAPI.openPath(filePath))
                          }
                          className="win-btn h-6 px-2 text-[10px] shrink-0"
                        >
                          {L('Abrir', 'Open')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="win-raised p-4 space-y-2.5">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  {L('Restablecer valores', 'Reset defaults')}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {L(
                    'Restaura las plataformas iniciales y vuelve a detectar PuTTY y WinBox (tu bóveda cifrada de contraseñas NO se borra).',
                    'Restores the default platforms and re-detects PuTTY and WinBox (your encrypted password vault is NOT deleted).',
                  )}
                </p>
                <button
                  onClick={onResetDefaults}
                  className="win-btn h-8 px-3 text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1.5"
                >
                  <RotateCcw size={12} />
                  {L('Restablecer configuración', 'Reset settings')}
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
