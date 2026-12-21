import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  Bell,
  BellOff,
  ChevronDown,
  Columns2,
  Download,
  Eraser,
  ExternalLink,
  History,
  Home,
  KeyRound,
  MessageSquarePlus,
  Monitor,
  Palette,
  PanelLeft,
  Paperclip,
  Pin,
  Power,
  RotateCw,
  Search,
  StickyNote,
  Volume2,
  VolumeX,
  Wand2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getCompanionMeta, normalizeCompanionCharacter } from '../../shared/companions';
import { getGoogleAppLabel, getThemeShortLabel } from '../../shared/i18n';
import {
  GOOGLE_WORKSPACE_APPS,
  GOOGLE_WORKSPACE_TOOL_ID,
  type AppTheme,
  type AppUpdateState,
  type CompanionCharacterId,
  type EmbeddedSession,
  type NetToolTab,
  type VaultEntrySummary,
  type VaultPopupAnchor,
  type WebAppItem,
  type WebRuntimeState,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import advantunLogoUrl from '../assets/advantun-logo.png';
import { IconGlyph } from './IconGlyph';

interface TopBarProps {
  activeWeb: WebAppItem | null;
  activeEmbedded: EmbeddedSession | null;
  activeTools: boolean;
  activeState: WebRuntimeState | null;
  matchingVaultEntries: VaultEntrySummary[];
  vaultCount: number;
  vaultPopupOpen: boolean;
  extraWindowCount: number;
  showingMultiScreen: boolean;
  sidebarCollapsed: boolean;
  splitEnabled: boolean;
  soundEnabled: boolean;
  companionEnabled: boolean;
  companionCharacter: CompanionCharacterId;
  theme: AppTheme;
  uiZoom: number;
  isMaximized: boolean;
  showingSettings: boolean;
  experimentalLayout?: boolean;
  windowBadge?: string;
  nextDisplayLabel?: string;
  onMoveToNextDisplay?: () => void;
  onDockWindow?: () => void;
  onMinimizeWindow?: () => void;
  onToggleMaximizeWindow?: () => void;
  onCloseWindow?: () => void;
  onToggleSidebar: () => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onHome: () => void;
  onOpenExternal: () => void;
  onToggleFind: () => void;
  onToggleSplit: () => void;
  onOpenMultiScreen: () => void;
  onToggleVaultPopup: (anchor: VaultPopupAnchor) => void;
  onToggleSound: () => void;
  onToggleCompanion: () => void;
  onOpenPalette: () => void;
  onCycleTheme: () => void;
  onChangeUiZoom: (action: 'in' | 'out' | 'reset') => void;
  onZoom: (action: 'in' | 'out' | 'reset') => void;
  onCloseSettings: () => void;
  onAutofillEntry: (entryId: string) => void;
  onOpenVaultSettings: () => void;
  onDetachEmbedded: (sessionId: string) => void;
  onCloseEmbedded: (sessionId: string) => void;
  onPinQuickWeb: (webId: string) => void;
  onCloseQuickWeb: (webId: string) => void;
  onSelectToolsTab: (tab: NetToolTab) => void;
  onOpenGoogleTab: (url: string, label: string) => void;
  onCloseAllGoogle: () => void;
  onToggleWebMute?: () => void;
  onToggleNotes?: () => void;
  showingNotes?: boolean;
  notesCount?: number;
  updateState?: AppUpdateState | null;
  onDownloadUpdate?: () => void;
  onInstallUpdate?: () => void;
  onNavigateUrl?: (urlOrQuery: string) => void;
  onClearCache?: () => void;
  onToggleHistory?: () => void;
  showingHistory?: boolean;
  historyCount?: number;
  onToggleFeedback?: () => void;
  showingFeedback?: boolean;
  feedbackUnreadCount?: number;
  feedbackAdminEnabled?: boolean;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  activeWeb,
  activeEmbedded,
  activeTools,
  activeState,
  matchingVaultEntries,
  vaultCount,
  vaultPopupOpen,
  extraWindowCount,
  showingMultiScreen,
  sidebarCollapsed,
  splitEnabled,
  soundEnabled,
  companionEnabled,
  companionCharacter,
  theme,
  uiZoom,
  isMaximized,
  showingSettings,
  experimentalLayout = false,
  windowBadge,
  nextDisplayLabel,
  onMoveToNextDisplay,
  onDockWindow,
  onMinimizeWindow,
  onToggleMaximizeWindow,
  onCloseWindow,
  onToggleSidebar,
  onBack,
  onForward,
  onReload,
  onStop,
  onHome,
  onOpenExternal,
  onToggleFind,
  onToggleSplit,
  onOpenMultiScreen,
  onToggleVaultPopup,
  onToggleSound,
  onToggleCompanion,
  onOpenPalette,
  onCycleTheme,
  onChangeUiZoom,
  onZoom,
  onCloseSettings,
  onAutofillEntry,
  onOpenVaultSettings,
  onDetachEmbedded,
  onCloseEmbedded,
  onPinQuickWeb,
  onCloseQuickWeb,
  onSelectToolsTab,
  onOpenGoogleTab,
  onCloseAllGoogle,
  onToggleWebMute,
  onToggleNotes,
  showingNotes = false,
  notesCount = 0,
  updateState = null,
  onDownloadUpdate,
  onInstallUpdate,
  onNavigateUrl,
  onClearCache,
  onToggleHistory,
  showingHistory = false,
  historyCount = 0,
  onToggleFeedback,
  showingFeedback = false,
  feedbackUnreadCount = 0,
  feedbackAdminEnabled = false,
}) => {
  const { lang, L } = useI18n();
  const vaultBtnRef = useRef<HTMLButtonElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const [editingUrl, setEditingUrl] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');

  const currentUrl = activeState?.url || activeWeb?.url || '';

  useEffect(() => {
    setEditingUrl(false);
  }, [activeWeb?.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && activeWeb && !showingSettings && !activeTools) {
        e.preventDefault();
        setUrlDraft(currentUrl);
        setEditingUrl(true);
        setTimeout(() => {
          urlInputRef.current?.focus();
          urlInputRef.current?.select();
        }, 15);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeWeb, showingSettings, activeTools, currentUrl]);

  const startEditingUrl = () => {
    if (!onNavigateUrl || !activeWeb) return;
    setUrlDraft(currentUrl);
    setEditingUrl(true);
    setTimeout(() => {
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    }, 15);
  };

  const commitUrlEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = urlDraft.trim();
    setEditingUrl(false);
    if (val && onNavigateUrl) {
      onNavigateUrl(val);
    }
  };

  const isLoading = Boolean(activeState?.loading);
  const zoomPercent = Math.round((activeState?.zoomFactor ?? 1) * 100);
  const uiZoomPercent = Math.round((uiZoom || 1) * 100);
  const isGoogleEmbedded = activeEmbedded?.toolId === GOOGLE_WORKSPACE_TOOL_ID;
  const webNavDisabled = !activeWeb || showingSettings || activeTools;
  const activeCompanionChar = normalizeCompanionCharacter(companionCharacter);
  const companionMeta = getCompanionMeta(activeCompanionChar, lang);
  const themeLabel = getThemeShortLabel(theme, lang);

  const captionSuffix = showingSettings
    ? L('Configuración', 'Settings')
    : activeTools
      ? L('Tools — Ping / Tracert / IP Scan', 'Tools — Ping / Tracert / IP Scan')
      : activeEmbedded
        ? activeEmbedded.title
        : activeWeb
          ? `${activeWeb.name}${activeState?.title && activeState.title !== activeWeb.name ? ` — ${activeState.title}` : ''}`
          : L('Centro de Trabajo', 'Workspace');

  const handleVaultButtonClick = () => {
    const el = vaultBtnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    onToggleVaultPopup({
      x: Math.round(r.x),
      y: Math.round(r.y),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
  };

  if (experimentalLayout) {
    return (
      <header className="exp-header app-drag relative h-[38px] shrink-0 px-2 flex items-center justify-between gap-2 select-none">
        {/* Full-width top-edge drag strip so you can always grab and move the window */}
        <div className="app-drag absolute top-0 left-0 right-0 h-[5px] z-30" />

        {/* LEFT: Draggable Brand Emblem + Sidebar Toggle + Navigation Cluster */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="app-drag flex items-center gap-1.5 pr-2 py-1 cursor-grab"
            title={`Advantun Hub — ${captionSuffix} (${L('arrastrar para mover ventana', 'drag to move window')})`}
          >
            <img
              src={advantunLogoUrl}
              alt="Advantun"
              draggable={false}
              className="advantun-brand-logo h-[21px] w-auto object-contain select-none shrink-0 pointer-events-none"
            />
            {windowBadge && (
              <span className="text-[10px] font-bold px-1.5 py-[1px] rounded bg-emerald-600 text-white shrink-0">
                {windowBadge}
              </span>
            )}
          </div>

          <div className="app-no-drag flex items-center gap-1.5 shrink-0">

          <button
            onClick={onToggleSidebar}
            title={
              sidebarCollapsed
                ? L('Mostrar menú lateral (Ctrl+Shift+B)', 'Show sidebar (Ctrl+Shift+B)')
                : L('Ocultar menú lateral (Ctrl+Shift+B)', 'Hide sidebar (Ctrl+Shift+B)')
            }
            className={`exp-btn h-[26px] w-[28px] flex items-center justify-center ${
              !sidebarCollapsed ? 'exp-btn-active' : ''
            }`}
          >
            <PanelLeft size={14} />
          </button>

          <div className="exp-seg h-[26px]">
            <button
              onClick={onBack}
              disabled={!activeState?.canGoBack || webNavDisabled}
              title={L('Atrás', 'Back')}
              className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
            >
              <ArrowLeft size={12} />
            </button>
            <button
              onClick={onForward}
              disabled={!activeState?.canGoForward || webNavDisabled}
              title={L('Adelante', 'Forward')}
              className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
            >
              <ArrowRight size={12} />
            </button>
            <button
              onClick={isLoading ? onStop : onReload}
              disabled={webNavDisabled}
              title={isLoading ? L('Detener', 'Stop') : L('Recargar (F5)', 'Reload (F5)')}
              className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
            >
              {isLoading ? <X size={12} /> : <RotateCw size={11.5} />}
            </button>
            <button
              onClick={onHome}
              disabled={webNavDisabled}
              title={L('Ir al inicio de esta plataforma', 'Go to platform home')}
              className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
            >
              <Home size={12} />
            </button>
          </div>
          </div>
        </div>

        {/* CENTER: Unified Omnibar + Quick Command Trigger */}
        <div className="app-no-drag flex-1 min-w-0 max-w-[820px] flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            {showingSettings ? (
              <div className="exp-omnibar w-full h-[28px] px-2.5 flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-semibold truncate">
                  {L('Configuración — Advantun Hub', 'Settings — Advantun Hub')}
                </span>
                <button
                  onClick={onCloseSettings}
                  className="exp-btn-surface h-[20px] px-2.5 text-[10.5px] font-semibold"
                >
                  {L('Volver', 'Back')}
                </button>
              </div>
            ) : activeTools ? (
              <div className="exp-omnibar w-full h-[28px] px-2.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Wrench size={12} className="text-sky-500 shrink-0" />
                  <span className="font-semibold truncate">
                    {L('Tools — Diagnóstico de Red', 'Tools — Network Diagnostics')}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {(
                    [
                      ['ping', 'Ping'],
                      ['tracert', 'Tracert'],
                      ['ipscan', 'IP Scan'],
                      ['whois', 'Whois'],
                      ['ipcheck', 'Blacklist'],
                      ['macvendor', 'MAC'],
                      ['dns-ports', 'DNS'],
                      ['speedtest', 'Speedtest'],
                    ] as Array<[NetToolTab, string]>
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      onClick={() => onSelectToolsTab(tabId)}
                      className="exp-btn h-[20px] px-1.5 text-[10px] font-semibold"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : isGoogleEmbedded && activeEmbedded ? (
              <div className="exp-omnibar w-full h-[28px] px-2.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <IconGlyph name={activeEmbedded.icon} size={12} style={{ color: activeEmbedded.color }} />
                  <span className="font-semibold truncate">{activeEmbedded.title}</span>
                  <span className="text-[9.5px] px-1.5 py-[1px] rounded bg-emerald-600 text-white font-bold shrink-0">
                    {activeEmbedded.toolName.toLowerCase().includes('edge')
                      ? 'EDGE'
                      : activeEmbedded.toolName.toLowerCase().includes('brave')
                        ? 'BRAVE'
                        : 'CHROME'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {GOOGLE_WORKSPACE_APPS.map((gApp) => {
                    const gLbl = getGoogleAppLabel(gApp, lang);
                    return (
                      <button
                        key={gApp.id}
                        onClick={() => onOpenGoogleTab(gApp.url, gLbl.shortName)}
                        title={L(`Abrir ${gLbl.name} en nueva pestaña`, `Open ${gLbl.name} in new tab`)}
                        className="exp-btn h-[20px] px-1.5 text-[10px] font-semibold flex items-center gap-1"
                      >
                        <IconGlyph name={gApp.icon} size={10} style={{ color: gApp.color }} />
                        <span className="hidden xl:inline">{gLbl.shortName}</span>
                      </button>
                    );
                  })}
                  <button
                    onClick={() => onDetachEmbedded(activeEmbedded.id)}
                    title={L('Desacoplar a ventana independiente', 'Detach to standalone window')}
                    className="exp-btn h-[20px] px-1.5 text-[10px] flex items-center gap-1"
                  >
                    <ExternalLink size={10} />
                  </button>
                  <button
                    onClick={onCloseAllGoogle}
                    title={L('Cerrar Google y detener procesos', 'Close Google and stop processes')}
                    className="exp-btn h-[20px] px-1.5 text-[10px] font-semibold flex items-center gap-1 hover:!bg-red-600 hover:!text-white"
                  >
                    <Power size={10} />
                  </button>
                </div>
              </div>
            ) : activeEmbedded ? (
              <div className="exp-omnibar w-full h-[28px] px-2.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <IconGlyph name={activeEmbedded.icon} size={12} style={{ color: activeEmbedded.color }} />
                  <span className="font-semibold truncate">{activeEmbedded.title}</span>
                  <span className="text-[9.5px] px-1.5 py-[1px] rounded bg-emerald-600 text-white font-bold shrink-0">
                    {L('INTEGRADA', 'EMBEDDED')}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => onDetachEmbedded(activeEmbedded.id)}
                    title={L('Desacoplar a ventana independiente', 'Detach to standalone window')}
                    className="exp-btn h-[20px] px-2 text-[10.5px] flex items-center gap-1"
                  >
                    <ExternalLink size={10} />
                    <span>{L('Desacoplar', 'Detach')}</span>
                  </button>
                  <button
                    onClick={() => onCloseEmbedded(activeEmbedded.id)}
                    title={L('Detener y cerrar esta instancia .exe', 'Stop and close this .exe instance')}
                    className="h-[22px] px-2.5 text-[10.5px] font-bold flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer shrink-0"
                  >
                    <Power size={10} />
                    <span>{L('Cerrar app', 'Close app')}</span>
                  </button>
                </div>
              </div>
            ) : activeWeb ? (
              <div className="exp-omnibar relative w-full h-[28px] px-2.5 flex items-center justify-between gap-1.5 overflow-hidden text-[11px]">
                {editingUrl ? (
                  <form onSubmit={commitUrlEdit} className="flex-1 min-w-0 flex items-center gap-1.5">
                    <IconGlyph name={activeWeb.icon} size={12} style={{ color: activeWeb.color }} className="shrink-0" />
                    <input
                      ref={urlInputRef}
                      type="text"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      onBlur={() => setEditingUrl(false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingUrl(false);
                        }
                      }}
                      placeholder={L('Escribí una URL o búsqueda y presioná Enter...', 'Type a URL or search and press Enter...')}
                      className="flex-1 min-w-0 bg-transparent font-mono text-[11px] outline-none text-[var(--text-primary)]"
                    />
                  </form>
                ) : (
                  <div
                    onClick={startEditingUrl}
                    title={L('Clic para editar la URL o navegar (Ctrl+L)', 'Click to edit URL or navigate (Ctrl+L)')}
                    className="flex items-center gap-1.5 min-w-0 flex-1 cursor-text"
                  >
                    {(activeState?.favicon || activeWeb.faviconDataUrl) ? (
                      <img
                        src={activeState?.favicon || activeWeb.faviconDataUrl}
                        alt=""
                        className="w-3.5 h-3.5 shrink-0 object-contain rounded-sm"
                      />
                    ) : (
                      <IconGlyph name={activeWeb.icon} size={12} style={{ color: activeWeb.color }} />
                    )}
                    <span className="font-semibold shrink-0 hidden sm:inline">{activeWeb.name}</span>
                    <span className="opacity-35 hidden sm:inline">·</span>
                    <span className="truncate font-mono text-[10.5px] opacity-80 hover:opacity-100">
                      {currentUrl}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  {matchingVaultEntries.length > 0 ? (
                    <button
                      onClick={() => onAutofillEntry(matchingVaultEntries[0].id)}
                      title={L(
                        `Autocompletar (${matchingVaultEntries[0].username || matchingVaultEntries[0].name})`,
                        `Autofill (${matchingVaultEntries[0].username || matchingVaultEntries[0].name})`,
                      )}
                      className="exp-btn-surface h-[20px] px-2 text-[10px] font-bold flex items-center gap-1 text-amber-600 dark:text-amber-400"
                    >
                      <KeyRound size={10} />
                      <span>{L('Autocompletar', 'Autofill')}</span>
                    </button>
                  ) : (
                    <button
                      onClick={onOpenVaultSettings}
                      title={L('Cuenta de Google y contraseñas', 'Google account & passwords')}
                      className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
                    >
                      <KeyRound size={11} />
                    </button>
                  )}

                  {activeWeb.isTemporary && (
                    <>
                      <button
                        onClick={() => onPinQuickWeb(activeWeb.id)}
                        title={L('Fijar en barra lateral', 'Pin to sidebar')}
                        className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
                      >
                        <Pin size={10} />
                      </button>
                      <button
                        onClick={() => onCloseQuickWeb(activeWeb.id)}
                        title={L('Cerrar web rápida', 'Close quick web')}
                        className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
                      >
                        <X size={11} />
                      </button>
                    </>
                  )}

                  {zoomPercent !== 100 && (
                    <button
                      onClick={() => onZoom('reset')}
                      title={L('Restablecer zoom de página (Ctrl+0)', 'Reset page zoom (Ctrl+0)')}
                      className="exp-btn-surface h-[20px] px-1.5 text-[10px] font-mono font-bold"
                    >
                      {zoomPercent}%
                    </button>
                  )}
                  <button
                    onClick={() => onZoom('out')}
                    title={L('Alejar página (Ctrl+-)', 'Zoom out page (Ctrl+-)')}
                    className="exp-btn h-[20px] w-[20px] flex items-center justify-center"
                  >
                    <ZoomOut size={11} />
                  </button>
                  <button
                    onClick={() => onZoom('in')}
                    title={L('Acercar página (Ctrl++)', 'Zoom in page (Ctrl++)')}
                    className="exp-btn h-[20px] w-[20px] flex items-center justify-center"
                  >
                    <ZoomIn size={11} />
                  </button>
                  {onToggleWebMute && activeState?.loaded && (
                    <button
                      onClick={onToggleWebMute}
                      title={
                        activeState.isMuted || activeWeb.muted
                          ? L('Activar audio de esta plataforma', 'Unmute this platform')
                          : L('Silenciar audio de esta plataforma', 'Mute this platform')
                      }
                      className={`exp-btn h-[20px] w-[22px] flex items-center justify-center ${
                        activeState.isMuted || activeWeb.muted ? 'text-red-400' : activeState.isAudible ? 'text-emerald-400' : ''
                      }`}
                    >
                      {activeState.isMuted || activeWeb.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                    </button>
                  )}
                  <button
                    onClick={onToggleFind}
                    title={L('Buscar en página (Ctrl+F)', 'Find in page (Ctrl+F)')}
                    className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
                  >
                    <Search size={11} />
                  </button>
                  <button
                    onClick={onOpenExternal}
                    title={L('Abrir en navegador externo', 'Open in external browser')}
                    className="exp-btn h-[20px] w-[22px] flex items-center justify-center"
                  >
                    <ExternalLink size={11} />
                  </button>
                </div>

                {isLoading && (
                  <div className="fx-loading-track absolute bottom-0 left-0 right-0">
                    <div className="fx-loading-bar" />
                  </div>
                )}
              </div>
            ) : (
              <div className="exp-omnibar w-full h-[28px] px-2.5 flex items-center text-[11px] opacity-75">
                Advantun Hub — {captionSuffix}
              </div>
            )}
          </div>

          <button
            onClick={onOpenPalette}
            title={L('Conexión rápida IP y buscador (Ctrl+K)', 'Quick IP connect & search (Ctrl+K)')}
            className="exp-btn-surface h-[28px] px-2.5 text-[11px] flex items-center gap-1.5 shrink-0"
          >
            <Search size={12} className="text-[var(--accent)]" />
            <span className="hidden lg:inline font-medium">{L('Buscar', 'Search')}</span>
            <kbd className="hidden xl:inline text-[9.5px] font-mono px-1 py-[1px] rounded bg-black/10 dark:bg-white/10 opacity-75">
              Ctrl+K
            </kbd>
          </button>
        </div>

        {/* DEDICATED WINDOW DRAG GRIP — guarantees comfortable drag margin even in narrow windowed mode */}
        <div
          className="app-drag h-full min-w-[44px] flex-1 max-w-[120px] flex items-center justify-center cursor-grab opacity-40 hover:opacity-75"
          title={L('Arrastrar para mover ventana', 'Drag to move window')}
        >
          {!isMaximized && (
            <div className="flex items-center gap-1 pointer-events-none">
              <span className="w-1 h-1 rounded-full bg-current" />
              <span className="w-1 h-1 rounded-full bg-current" />
              <span className="w-1 h-1 rounded-full bg-current" />
              <span className="w-1 h-1 rounded-full bg-current" />
            </div>
          )}
        </div>

        {/* RIGHT: Workspace Capsule + Window Controls */}
        <div className="app-no-drag flex items-center gap-1.5 shrink-0">
          {updateState?.status === 'available' && updateState.availableUpdate && onDownloadUpdate && (
            <button
              type="button"
              onClick={onDownloadUpdate}
              title={L(
                `Nueva versión Advantun Hub v${updateState.availableUpdate.version} disponible — clic para descargar y actualizar`,
                `New version Advantun Hub v${updateState.availableUpdate.version} available — click to download & update`,
              )}
              className="h-[26px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10.5px] font-bold flex items-center gap-1.5 cursor-pointer shadow-sm animate-pulse"
            >
              <Download size={11.5} />
              <span>
                v{updateState.availableUpdate.shortVersion || updateState.availableUpdate.version}
              </span>
            </button>
          )}

          {updateState?.status === 'downloading' && (
            <div
              title={L('Descargando actualización desde Google Drive...', 'Downloading update from Google Drive...')}
              className="h-[26px] px-2.5 rounded-lg bg-sky-600/20 border border-sky-500/40 text-sky-400 text-[10.5px] font-mono font-bold flex items-center gap-1.5"
            >
              <RotateCw size={11} className="animate-spin" />
              <span>{updateState.progressPercent}%</span>
            </div>
          )}

          {updateState?.status === 'downloaded' && updateState.availableUpdate && onInstallUpdate && (
            <button
              type="button"
              onClick={onInstallUpdate}
              title={L(
                'Actualización descargada — clic para instalar y reiniciar automáticamente',
                'Update downloaded — click to install and restart automatically',
              )}
              className="h-[26px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <RotateCw size={11} />
              <span>{L('Reiniciar y actualizar', 'Restart & update')}</span>
            </button>
          )}

          {updateState?.status === 'installing' && (
            <div className="h-[26px] px-2.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 text-[10.5px] font-bold flex items-center gap-1.5">
              <RotateCw size={11} className="animate-spin" />
              <span>{L('Instalando...', 'Installing...')}</span>
            </div>
          )}

          <div className="exp-seg h-[28px]">
            <button
              onClick={onToggleSplit}
              title={L('Vista dividida en esta ventana (Ctrl+\\)', 'Split view in this window (Ctrl+\\)')}
              className={`exp-btn h-[22px] px-2 text-[11px] flex items-center gap-1 ${
                splitEnabled ? 'exp-btn-active' : ''
              }`}
            >
              <Columns2 size={12} />
              <span className="hidden xl:inline">{L('Dividir', 'Split')}</span>
            </button>

            <button
              onClick={onOpenMultiScreen}
              title={L(
                'Multipantalla: dividir Advantun Hub en varias ventanas ordenadas (Ctrl+Shift+M)',
                'Multi-Screen: split Advantun Hub into orderly windows (Ctrl+Shift+M)',
              )}
              className={`exp-btn h-[22px] px-2 text-[11px] flex items-center gap-1 ${
                showingMultiScreen || extraWindowCount > 0 ? 'exp-btn-active' : ''
              }`}
            >
              <Monitor size={12} className={extraWindowCount > 0 ? 'text-emerald-500 shrink-0' : 'shrink-0'} />
              <span className="hidden 2xl:inline">{L('Pantallas', 'Screens')}</span>
              {extraWindowCount > 0 && (
                <span className="text-[9.5px] font-mono px-1 rounded bg-emerald-600 text-white leading-tight">
                  {extraWindowCount + 1}
                </span>
              )}
            </button>

            {onToggleNotes && (
              <button
                onClick={onToggleNotes}
                title={L('Notas de Turno y Scratchpad con detección de IPs (Ctrl+Shift+N)', 'Shift Notes & Scratchpad with IP detection (Ctrl+Shift+N)')}
                className={`exp-btn h-[22px] px-2 text-[11px] flex items-center gap-1 ${
                  showingNotes ? 'exp-btn-active' : ''
                }`}
              >
                <StickyNote size={12} className="text-amber-400 shrink-0" />
                <span className="hidden xl:inline">{L('Notas', 'Notes')}</span>
                {notesCount > 0 && (
                  <span className="text-[9px] font-mono px-1 rounded bg-amber-500/20 text-amber-400 leading-tight">
                    {notesCount}
                  </span>
                )}
              </button>
            )}

            {onToggleHistory && (
              <button
                onClick={onToggleHistory}
                title={L('Historial reciente: últimas 20 actividades (Ctrl+Shift+H)', 'Recent activity: last 20 items (Ctrl+Shift+H)')}
                className={`exp-btn h-[22px] px-2 text-[11px] flex items-center gap-1 ${
                  showingHistory ? 'exp-btn-active' : ''
                }`}
              >
                <History size={12} className="text-sky-400 shrink-0" />
                <span className="hidden 2xl:inline">{L('Historial', 'History')}</span>
                {historyCount > 0 && (
                  <span className="text-[9px] font-mono px-1 rounded bg-sky-500/20 text-sky-400 leading-tight">
                    {historyCount}
                  </span>
                )}
              </button>
            )}

            {onToggleFeedback && (
              <button
                onClick={onToggleFeedback}
                title={
                  feedbackAdminEnabled
                    ? L('Centro de Comentarios (Modo Admin: bandeja privada)', 'Feedback Center (Admin Mode: private inbox)')
                    : L('Enviar un comentario, falla o sugerencia en privado', 'Send private feedback, bug report or suggestion')
                }
                className={`exp-btn h-[22px] px-2 text-[11px] flex items-center gap-1 ${
                  showingFeedback ? 'exp-btn-active' : ''
                }`}
              >
                <MessageSquarePlus size={12} className="text-emerald-400 shrink-0" />
                <span className="hidden 2xl:inline">{L('Comentarios', 'Feedback')}</span>
                {feedbackAdminEnabled && feedbackUnreadCount > 0 && (
                  <span className="text-[9px] font-mono px-1 rounded bg-emerald-500 text-white leading-tight font-bold">
                    {feedbackUnreadCount}
                  </span>
                )}
              </button>
            )}

            {onClearCache && (
              <button
                onClick={onClearCache}
                title={L('Borrar caché de navegación (sin cerrar sesiones)', 'Clear browser cache (keeps logins)')}
                className="exp-btn h-[22px] w-[24px] flex items-center justify-center"
              >
                <Eraser size={11.5} className="opacity-80" />
              </button>
            )}

            <button
              ref={vaultBtnRef}
              onClick={handleVaultButtonClick}
              title={L(
                'Mis contraseñas personalizadas: copiar o autocompletar en cualquier web/app',
                'My custom passwords: copy or autofill in any web/app',
              )}
              className={`exp-btn h-[22px] px-2 text-[11px] flex items-center gap-1 ${
                vaultPopupOpen ? 'exp-btn-active' : ''
              }`}
            >
              <KeyRound size={12} className="text-amber-500 shrink-0" />
              <span className="hidden md:inline">{L('Claves', 'Vault')}</span>
              {vaultCount > 0 && (
                <span className="text-[9.5px] font-mono opacity-75">({vaultCount})</span>
              )}
              <ChevronDown size={10} className="opacity-70 shrink-0" />
            </button>
          </div>

          <div className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />

          {/* Clean Modern Window Controls */}
          <div className="flex items-center gap-0.5 shrink-0">
            {nextDisplayLabel && onMoveToNextDisplay && (
              <button
                type="button"
                onClick={onMoveToNextDisplay}
                title={L(`Mover esta ventana a ${nextDisplayLabel}`, `Move this window to ${nextDisplayLabel}`)}
                className="exp-btn h-[24px] px-1.5 text-[10px] font-semibold flex items-center gap-1"
              >
                <Monitor size={11} />
                <span>{nextDisplayLabel}</span>
              </button>
            )}
            {onDockWindow && (
              <button
                type="button"
                onClick={onDockWindow}
                title={L('Reacoplar todo a la Ventana Principal sin recargar', 'Dock everything back to Main Window without reloading')}
                className="exp-btn h-[24px] px-1.5 text-[10px] font-semibold flex items-center gap-1"
              >
                <ArrowLeftToLine size={11} />
                <span className="hidden sm:inline">{L('Reacoplar', 'Dock')}</span>
              </button>
            )}
            <button
              onClick={() => (onMinimizeWindow ? onMinimizeWindow() : window.hubAPI.windowMinimize())}
              title={L('Minimizar', 'Minimize')}
              className="exp-btn w-[26px] h-[26px] flex items-center justify-center"
            >
              <span className="w-[9px] h-[1.5px] bg-current block translate-y-[2px]" />
            </button>
            <button
              onClick={() => (onToggleMaximizeWindow ? onToggleMaximizeWindow() : window.hubAPI.windowToggleMaximize())}
              title={isMaximized ? L('Restaurar', 'Restore') : L('Maximizar', 'Maximize')}
              className="exp-btn w-[26px] h-[26px] flex items-center justify-center"
            >
              {isMaximized ? (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <rect x="3" y="1" width="6" height="6" stroke="currentColor" strokeWidth="1.2" />
                  <rect x="1" y="3" width="6" height="6" fill="var(--bg-topbar)" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              ) : (
                <span className="w-[9px] h-[9px] border-[1.3px] border-current rounded-[1px] block" />
              )}
            </button>
            <button
              onClick={() => (onCloseWindow ? onCloseWindow() : window.hubAPI.windowClose())}
              title={
                onCloseWindow
                  ? L('Cerrar ventana (reacopla sesiones en Principal)', 'Close window (docks sessions back to Main)')
                  : L('Cerrar', 'Close')
              }
              className="exp-btn w-[26px] h-[26px] flex items-center justify-center hover:!bg-[#c42b1c] hover:!text-white hover:!border-transparent"
            >
              <X size={13} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="shrink-0 flex flex-col" style={{ backgroundColor: 'var(--bg-topbar)' }}>
      {/* ROW 1: CLASSIC WINBOX / WINDOWS 95 TITLE BAR */}
      <div
        className="app-drag h-[26px] px-1.5 flex items-center justify-between gap-2"
        style={{
          background: 'var(--titlebar-bg)',
          color: 'var(--titlebar-text)',
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Hub emblem */}
          <span className="w-4 h-4 flex items-center justify-center shrink-0">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <rect x="1" y="1" width="14" height="14" fill="#008080" stroke="#ffffff" strokeWidth="1" />
              <rect x="6" y="6" width="4" height="4" fill="#ffff00" />
              <rect x="3" y="3" width="2" height="2" fill="#ffffff" />
              <rect x="11" y="3" width="2" height="2" fill="#ffffff" />
              <rect x="3" y="11" width="2" height="2" fill="#ffffff" />
              <rect x="11" y="11" width="2" height="2" fill="#ffffff" />
            </svg>
          </span>
          {windowBadge && (
            <span className="text-[10px] font-bold px-1.5 py-[1px] bg-emerald-600 text-white shrink-0">
              {windowBadge}
            </span>
          )}
          <span className="text-[11.5px] font-bold tracking-tight truncate">
            Advantun Hub v2.0 — [{captionSuffix}]
          </span>
        </div>

        {/* Classic Win95 / WinBox 3D Square Window Buttons */}
        <div className="app-no-drag flex items-center gap-[2px] shrink-0">
          {nextDisplayLabel && onMoveToNextDisplay && (
            <button
              type="button"
              onClick={onMoveToNextDisplay}
              title={L(`Mover esta ventana a ${nextDisplayLabel}`, `Move this window to ${nextDisplayLabel}`)}
              className="win-btn h-[18px] px-1.5 text-[10px] font-bold flex items-center gap-1 mr-0.5"
            >
              <Monitor size={10} />
              <span>{nextDisplayLabel}</span>
            </button>
          )}
          {onDockWindow && (
            <button
              type="button"
              onClick={onDockWindow}
              title={L('Reacoplar todo a la Ventana Principal sin recargar', 'Dock everything back to Main Window without reloading')}
              className="win-btn h-[18px] px-1.5 text-[10px] font-bold flex items-center gap-1 mr-1"
            >
              <ArrowLeftToLine size={10} />
              <span className="hidden sm:inline">{L('Reacoplar', 'Dock')}</span>
            </button>
          )}
          <button
            onClick={() => (onMinimizeWindow ? onMinimizeWindow() : window.hubAPI.windowMinimize())}
            title={L('Minimizar', 'Minimize')}
            className="win-btn w-[19px] h-[18px] flex items-end justify-center pb-[3px]"
          >
            <span className="w-[8px] h-[2px] bg-current block" />
          </button>
          <button
            onClick={() => (onToggleMaximizeWindow ? onToggleMaximizeWindow() : window.hubAPI.windowToggleMaximize())}
            title={isMaximized ? L('Restaurar', 'Restore') : L('Maximizar', 'Maximize')}
            className="win-btn w-[19px] h-[18px] flex items-center justify-center"
          >
            {isMaximized ? (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="3" y="1" width="6" height="6" stroke="currentColor" strokeWidth="1.2" />
                <rect x="1" y="3" width="6" height="6" fill="var(--bg-surface)" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            ) : (
              <span className="w-[9px] h-[8px] border border-current border-t-[2px] block" />
            )}
          </button>
          <button
            onClick={() => (onCloseWindow ? onCloseWindow() : window.hubAPI.windowClose())}
            title={
              onCloseWindow
                ? L('Cerrar ventana (reacopla sesiones en Principal)', 'Close window (docks sessions back to Main)')
                : L('Cerrar', 'Close')
            }
            className="win-btn w-[19px] h-[18px] ml-[2px] flex items-center justify-center font-bold text-[11px] leading-none hover:!bg-[#c42b1c] hover:!text-white"
          >
            <X size={11} strokeWidth={2.8} />
          </button>
        </div>
      </div>

      {/* ROW 2: CLASSIC WINBOX TOOLBAR */}
      <div
        className="h-[34px] px-1.5 flex items-center justify-between gap-1.5 border-b"
        style={{
          backgroundColor: 'var(--bg-topbar)',
          borderColor: 'var(--bevel-mid-dark)',
        }}
      >
        {/* Left Navigation Buttons */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={onToggleSidebar}
            title={
              sidebarCollapsed
                ? L('Mostrar menú lateral (Ctrl+Shift+B)', 'Show sidebar (Ctrl+Shift+B)')
                : L('Ocultar menú lateral (Ctrl+Shift+B)', 'Hide sidebar (Ctrl+Shift+B)')
            }
            className="win-toolbar-btn h-[24px] w-[26px] flex items-center justify-center"
          >
            <PanelLeft size={14} />
          </button>

          <div className="win-divider-v h-[18px] mx-0.5" />

          <button
            onClick={onBack}
            disabled={!activeState?.canGoBack || webNavDisabled}
            title={L('Atrás', 'Back')}
            className="win-toolbar-btn h-[24px] w-[24px] flex items-center justify-center"
          >
            <ArrowLeft size={13} />
          </button>
          <button
            onClick={onForward}
            disabled={!activeState?.canGoForward || webNavDisabled}
            title={L('Adelante', 'Forward')}
            className="win-toolbar-btn h-[24px] w-[24px] flex items-center justify-center"
          >
            <ArrowRight size={13} />
          </button>
          <button
            onClick={isLoading ? onStop : onReload}
            disabled={webNavDisabled}
            title={isLoading ? L('Detener', 'Stop') : L('Recargar (F5)', 'Reload (F5)')}
            className="win-toolbar-btn h-[24px] w-[24px] flex items-center justify-center"
          >
            {isLoading ? <X size={13} /> : <RotateCw size={12} />}
          </button>
          <button
            onClick={onHome}
            disabled={webNavDisabled}
            title={L('Ir al inicio de esta plataforma', 'Go to platform home')}
            className="win-toolbar-btn h-[24px] w-[24px] flex items-center justify-center"
          >
            <Home size={13} />
          </button>
        </div>

        {/* Center Recessed Win95 Address / Session Bar */}
        <div className="flex-1 min-w-0 flex items-center">
          {showingSettings ? (
            <div className="win-sunken w-full h-[24px] px-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold truncate">
                {L('Panel de Configuración — Advantun Hub', 'Settings Panel — Advantun Hub')}
              </span>
              <button onClick={onCloseSettings} className="win-btn h-[18px] px-2 text-[10.5px] font-bold">
                {L('Volver', 'Back')}
              </button>
            </div>
          ) : activeTools ? (
            <div className="win-sunken w-full h-[24px] px-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Wrench size={12} className="text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="font-bold truncate">
                  {L('Tools — Diagnóstico de Red', 'Tools — Network Diagnostics')}
                </span>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {(
                  [
                    ['ping', 'Ping'],
                    ['tracert', 'Tracert'],
                    ['ipscan', 'IP Scan'],
                    ['whois', 'Whois'],
                    ['ipcheck', 'Blacklist'],
                    ['macvendor', 'MAC'],
                    ['dns-ports', 'DNS'],
                  ] as Array<[NetToolTab, string]>
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    onClick={() => onSelectToolsTab(tabId)}
                    className="win-btn h-[18px] px-1.5 text-[10px] font-bold"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : isGoogleEmbedded && activeEmbedded ? (
            <div className="win-sunken w-full h-[24px] px-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <IconGlyph name={activeEmbedded.icon} size={12} style={{ color: activeEmbedded.color }} />
                <span className="font-bold truncate">{activeEmbedded.title}</span>
                <span className="text-[10px] px-1 bg-emerald-700 text-white font-bold shrink-0">
                  {activeEmbedded.toolName.toLowerCase().includes('edge')
                    ? 'EDGE'
                    : activeEmbedded.toolName.toLowerCase().includes('brave')
                      ? 'BRAVE'
                      : 'CHROME'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {GOOGLE_WORKSPACE_APPS.map((gApp) => {
                  const gLbl = getGoogleAppLabel(gApp, lang);
                  return (
                    <button
                      key={gApp.id}
                      onClick={() => onOpenGoogleTab(gApp.url, gLbl.shortName)}
                      title={L(`Abrir ${gLbl.name} en nueva pestaña`, `Open ${gLbl.name} in new tab`)}
                      className="win-btn h-[18px] px-1.5 text-[10px] font-bold flex items-center gap-1"
                    >
                      <IconGlyph name={gApp.icon} size={10} style={{ color: gApp.color }} />
                      <span>{gLbl.shortName}</span>
                    </button>
                  );
                })}
                <button
                  onClick={() => onDetachEmbedded(activeEmbedded.id)}
                  title={L('Desacoplar a ventana independiente', 'Detach to standalone window')}
                  className="win-btn h-[18px] px-1.5 text-[10px] flex items-center gap-1"
                >
                  <ExternalLink size={10} />
                  <span>{L('Desacoplar', 'Detach')}</span>
                </button>
                <button
                  onClick={onCloseAllGoogle}
                  title={L(
                    'Cerrar Google y detener todos los procesos en segundo plano',
                    'Close Google and stop all background processes',
                  )}
                  className="win-btn h-[18px] px-1.5 text-[10px] font-bold flex items-center gap-1 hover:!bg-red-700 hover:!text-white"
                >
                  <Power size={10} />
                  <span>{L('Cerrar', 'Close')}</span>
                </button>
              </div>
            </div>
          ) : activeEmbedded ? (
            <div className="win-sunken w-full h-[24px] px-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <IconGlyph name={activeEmbedded.icon} size={12} style={{ color: activeEmbedded.color }} />
                <span className="font-bold truncate">{activeEmbedded.title}</span>
                <span className="text-[10px] px-1 bg-emerald-700 text-white font-bold shrink-0">
                  {L('INTEGRADA', 'EMBEDDED')}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onDetachEmbedded(activeEmbedded.id)}
                  title={L('Desacoplar a ventana independiente', 'Detach to standalone window')}
                  className="win-btn h-[18px] px-1.5 text-[10.5px] flex items-center gap-1"
                >
                  <ExternalLink size={10} />
                  <span>{L('Desacoplar', 'Detach')}</span>
                </button>
                <button
                  onClick={() => onCloseEmbedded(activeEmbedded.id)}
                  title={L('Cerrar aplicación', 'Close application')}
                  className="win-btn h-[18px] px-1.5 text-[10.5px] flex items-center justify-center hover:!bg-red-700 hover:!text-white"
                >
                  <X size={10} />
                </button>
              </div>
            </div>
          ) : activeWeb ? (
            <div className="win-sunken relative w-full h-[24px] px-2 flex items-center justify-between gap-1.5 overflow-hidden text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                {activeState?.favicon ? (
                  <img src={activeState.favicon} alt="" className="w-3.5 h-3.5 shrink-0 object-contain" />
                ) : (
                  <IconGlyph name={activeWeb.icon} size={12} style={{ color: activeWeb.color }} />
                )}
                <span className="truncate font-mono text-[11px]">{activeState?.url || activeWeb.url}</span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {matchingVaultEntries.length > 0 ? (
                  <button
                    onClick={() => onAutofillEntry(matchingVaultEntries[0].id)}
                    title={L(
                      `Autocompletar (${matchingVaultEntries[0].username || matchingVaultEntries[0].name})`,
                      `Autofill (${matchingVaultEntries[0].username || matchingVaultEntries[0].name})`,
                    )}
                    className="win-btn h-[18px] px-1.5 text-[10.5px] font-bold flex items-center gap-1 text-amber-700 dark:text-amber-300"
                  >
                    <KeyRound size={10} />
                    <span>{L('Autocompletar', 'Autofill')}</span>
                  </button>
                ) : (
                  <button
                    onClick={onOpenVaultSettings}
                    title={L('Cuenta de Google y contraseñas', 'Google account & passwords')}
                    className="win-toolbar-btn h-[18px] w-[20px] flex items-center justify-center"
                  >
                    <KeyRound size={11} />
                  </button>
                )}

                {activeWeb.isTemporary && (
                  <>
                    <button
                      onClick={() => onPinQuickWeb(activeWeb.id)}
                      title={L('Fijar en barra lateral', 'Pin to sidebar')}
                      className="win-toolbar-btn h-[18px] w-[20px] flex items-center justify-center"
                    >
                      <Pin size={10} />
                    </button>
                    <button
                      onClick={() => onCloseQuickWeb(activeWeb.id)}
                      title={L('Cerrar web rápida', 'Close quick web')}
                      className="win-toolbar-btn h-[18px] w-[20px] flex items-center justify-center"
                    >
                      <X size={11} />
                    </button>
                  </>
                )}

                {zoomPercent !== 100 && (
                  <button
                    onClick={() => onZoom('reset')}
                    title={L('Restablecer zoom (Ctrl+0)', 'Reset zoom (Ctrl+0)')}
                    className="win-btn h-[18px] px-1 text-[10px] font-bold"
                  >
                    {zoomPercent}%
                  </button>
                )}
                <button
                  onClick={() => onZoom('out')}
                  title={L('Alejar (Ctrl+-)', 'Zoom out (Ctrl+-)')}
                  className="win-toolbar-btn h-[18px] w-[19px] flex items-center justify-center"
                >
                  <ZoomOut size={11} />
                </button>
                <button
                  onClick={() => onZoom('in')}
                  title={L('Acercar (Ctrl++)', 'Zoom in (Ctrl++)')}
                  className="win-toolbar-btn h-[18px] w-[19px] flex items-center justify-center"
                >
                  <ZoomIn size={11} />
                </button>
                <button
                  onClick={onToggleFind}
                  title={L('Buscar en página (Ctrl+F)', 'Find in page (Ctrl+F)')}
                  className="win-toolbar-btn h-[18px] w-[19px] flex items-center justify-center"
                >
                  <Search size={11} />
                </button>
                <button
                  onClick={onOpenExternal}
                  title={L('Abrir en navegador externo', 'Open in external browser')}
                  className="win-toolbar-btn h-[18px] w-[19px] flex items-center justify-center"
                >
                  <ExternalLink size={11} />
                </button>
              </div>

              {isLoading && (
                <div className="absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden">
                  <div className="h-full w-1/3 animate-loading-bar" style={{ backgroundColor: 'var(--accent)' }} />
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onOpenPalette}
            title={L('Conexión rápida IP y buscador (Ctrl+K)', 'Quick IP connect & search (Ctrl+K)')}
            className="win-btn h-[24px] px-2 text-[11px] flex items-center gap-1.5"
          >
            <Search size={12} />
            <span className="hidden lg:inline">{L('Conectar / Buscar (Ctrl+K)', 'Connect / Search (Ctrl+K)')}</span>
          </button>

          <button
            onClick={onToggleSplit}
            title={L('Vista dividida en esta ventana (Ctrl+\\)', 'Split view in this window (Ctrl+\\)')}
            className={`win-btn h-[24px] px-2 text-[11px] flex items-center gap-1 ${
              splitEnabled ? 'win-btn-pressed font-bold' : ''
            }`}
          >
            <Columns2 size={12} />
            <span className="hidden xl:inline">{L('Dividir', 'Split')}</span>
          </button>

          <button
            onClick={onOpenMultiScreen}
            title={L(
              'Multipantalla: dividir Advantun Hub en varias ventanas ordenadas para múltiples monitores (Ctrl+Shift+M)',
              'Multi-Screen: split Advantun Hub into orderly windows across multiple monitors (Ctrl+Shift+M)',
            )}
            className={`win-btn h-[24px] px-2 text-[11px] flex items-center gap-1 ${
              showingMultiScreen || extraWindowCount > 0 ? 'win-btn-pressed font-bold' : ''
            }`}
          >
            <Monitor size={12} className={extraWindowCount > 0 ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'shrink-0'} />
            <span className="hidden 2xl:inline">{L('Multipantalla', 'Multi-Screen')}</span>
            {extraWindowCount > 0 && (
              <span className="text-[9.5px] font-mono px-1 bg-emerald-600 text-white leading-tight">
                {extraWindowCount + 1}
              </span>
            )}
          </button>

          {/* CUSTOM PASSWORDS DROPDOWN BUTTON — independent from CSV URL autofill */}
          {onToggleFeedback && (
            <button
              onClick={onToggleFeedback}
              title={
                feedbackAdminEnabled
                  ? L('Centro de Comentarios (Modo Admin: bandeja privada)', 'Feedback Center (Admin Mode: private inbox)')
                  : L('Enviar un comentario, falla o sugerencia en privado', 'Send private feedback, bug report or suggestion')
              }
              className={`win-btn h-[24px] px-1.5 text-[11px] flex items-center gap-1 ${
                showingFeedback ? 'win-btn-pressed font-bold' : ''
              }`}
            >
              <MessageSquarePlus size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="hidden 2xl:inline">{L('Comentarios', 'Feedback')}</span>
              {feedbackAdminEnabled && feedbackUnreadCount > 0 && (
                <span className="text-[9.5px] font-mono px-1 bg-emerald-600 text-white leading-tight font-bold">
                  {feedbackUnreadCount}
                </span>
              )}
            </button>
          )}

          <button
            ref={vaultBtnRef}
            onClick={handleVaultButtonClick}
            title={L(
              'Mis contraseñas personalizadas (independientes del CSV): copiar o autocompletar en cualquier web/app',
              'My custom passwords (independent from CSV): copy or autofill in any web/app',
            )}
            className={`win-btn h-[24px] px-1.5 text-[11px] flex items-center gap-1 ${
              vaultPopupOpen ? 'win-btn-pressed font-bold' : ''
            }`}
          >
            <KeyRound size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="hidden md:inline">{L('Contraseñas', 'Passwords')}</span>
            {vaultCount > 0 && (
              <span className="text-[9.5px] font-mono opacity-75">({vaultCount})</span>
            )}
            <ChevronDown size={10} className="opacity-75 shrink-0" />
          </button>

          <button
            onClick={onToggleCompanion}
            title={
              companionEnabled
                ? L(
                    `${companionMeta.headerTitle} visible en la esquina inferior derecha (clic para ocultar)`,
                    `${companionMeta.headerTitle} visible in bottom-right corner (click to hide)`,
                  )
                : L(
                    `${companionMeta.headerTitle} oculto (clic para mostrar)`,
                    `${companionMeta.headerTitle} hidden (click to show)`,
                  )
            }
            className={`win-btn h-[24px] px-1.5 text-[11px] flex items-center gap-1 ${
              companionEnabled ? 'win-btn-pressed font-bold' : 'opacity-75'
            }`}
          >
            {activeCompanionChar === 'merlin' ? <Wand2 size={12} /> : <Paperclip size={12} />}
            <span className="hidden xl:inline">{companionMeta.shortName}</span>
          </button>

          <button
            onClick={onToggleSound}
            title={
              soundEnabled
                ? L('Sonido activo (clic para silenciar)', 'Sound on (click to mute)')
                : L('Sonido silenciado', 'Sound muted')
            }
            className={`win-btn h-[24px] w-[26px] flex items-center justify-center ${
              !soundEnabled ? 'win-btn-pressed text-red-600' : ''
            }`}
          >
            {soundEnabled ? <Bell size={12} /> : <BellOff size={12} />}
          </button>

          <button
            onClick={onCycleTheme}
            title={L(`Tema actual: ${themeLabel} (clic para cambiar)`, `Current theme: ${themeLabel} (click to switch)`)}
            className="win-btn h-[24px] px-2 text-[11px] flex items-center gap-1"
          >
            <Palette size={12} />
            <span className="hidden xl:inline">{themeLabel}</span>
          </button>

          {/* GENERAL APP UI ZOOM CONTROL */}
          <div
            className="flex items-center shrink-0"
            title={L(
              `Zoom general de Advantun Hub (${uiZoomPercent}%)`,
              `Advantun Hub general UI zoom (${uiZoomPercent}%)`,
            )}
          >
            <button
              type="button"
              onClick={() => onChangeUiZoom('out')}
              disabled={uiZoomPercent <= 70}
              title={L('Reducir zoom general de la app', 'Decrease app UI zoom')}
              className="win-btn h-[24px] w-[22px] flex items-center justify-center"
            >
              <ZoomOut size={11} />
            </button>
            <button
              type="button"
              onClick={() => onChangeUiZoom('reset')}
              title={L('Restablecer zoom general al 100%', 'Reset general app zoom to 100%')}
              className={`win-btn h-[24px] px-1.5 text-[10px] font-mono font-bold flex items-center justify-center ${
                uiZoomPercent !== 100 ? 'win-btn-pressed text-[var(--accent)]' : ''
              }`}
            >
              {uiZoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => onChangeUiZoom('in')}
              disabled={uiZoomPercent >= 150}
              title={L('Aumentar zoom general de la app', 'Increase app UI zoom')}
              className="win-btn h-[24px] w-[22px] flex items-center justify-center"
            >
              <ZoomIn size={11} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
});
