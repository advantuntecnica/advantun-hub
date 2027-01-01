import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlarmClock,
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Info,
  Moon,
  Palette,
  Paperclip,
  Rows3,
  Sparkles,
  Timer,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getCompanionMeta, normalizeCompanionCharacter } from '../../shared/companions';
import { getThemeShortLabel } from '../../shared/i18n';
import type {
  AppTheme,
  AppToastEvent,
  CompanionCharacterId,
  LocalToolItem,
  SidebarPosition,
  UiEffectsLevel,
  WebRuntimeState,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { IconGlyph } from './IconGlyph';

interface StatusBarProps {
  toast: AppToastEvent | null;
  onDismissToast: () => void;
  onToastAction: (toast: AppToastEvent) => void;
  activeUrl?: string;
  loadedCount: number;
  totalWebs: number;
  tools: LocalToolItem[];
  activeState: WebRuntimeState | null;
  onLaunchTool: (toolId: string) => void;
  onOpenDevTools: () => void;
  experimentalLayout?: boolean;
  theme?: AppTheme;
  soundEnabled?: boolean;
  companionEnabled?: boolean;
  companionCharacter?: CompanionCharacterId;
  uiZoom?: number;
  onCycleTheme?: () => void;
  onToggleSound?: () => void;
  onToggleCompanion?: () => void;
  onChangeUiZoom?: (action: 'in' | 'out' | 'reset') => void;
  onOpenAppearanceSettings?: () => void;
  uiEffects?: UiEffectsLevel;
  onCycleUiEffects?: () => void;
  onHibernateInactive?: () => void;
  appVersion?: string;
  onCheckUpdates?: () => void;
  netmonDeviceCount?: number;
  netmonAlertLevel?: 'ok' | 'warn' | 'crit' | 'idle';
  netmonOpen?: boolean;
  onToggleNetmonMonitor?: () => void;
  remindersPendingCount?: number;
  remindersDueCount?: number;
  remindersOpen?: boolean;
  onToggleReminders?: () => void;
  sidebarPosition?: SidebarPosition;
  onCycleSidebarPosition?: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = React.memo(({
  toast,
  onDismissToast,
  onToastAction,
  activeUrl,
  loadedCount,
  totalWebs,
  tools,
  activeState,
  onLaunchTool,
  onOpenDevTools,
  experimentalLayout = false,
  theme = 'win95',
  soundEnabled = true,
  companionEnabled = true,
  companionCharacter = 'clippy',
  uiZoom = 1,
  onCycleTheme,
  onToggleSound,
  onToggleCompanion,
  onChangeUiZoom,
  onOpenAppearanceSettings,
  uiEffects = 'full',
  onCycleUiEffects,
  onHibernateInactive,
  appVersion,
  onCheckUpdates,
  netmonDeviceCount = 0,
  netmonAlertLevel = 'idle',
  netmonOpen = false,
  onToggleNetmonMonitor,
  remindersPendingCount = 0,
  remindersDueCount = 0,
  remindersOpen = false,
  onToggleReminders,
  sidebarPosition = 'left',
  onCycleSidebarPosition,
}) => {
  const { lang, L } = useI18n();
  const [memoryMb, setMemoryMb] = useState<number | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  );
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSec, setTimerSec] = useState(0);

  useEffect(() => {
    const updateClock = () =>
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    const clockId = window.setInterval(updateClock, 15000);
    const pollStats = () => {
      window.hubAPI
        .getSystemStats()
        .then((s) => setMemoryMb(s.memoryMb))
        .catch(() => {});
    };
    pollStats();
    const statsId = window.setInterval(pollStats, 12000);
    return () => {
      window.clearInterval(clockId);
      window.clearInterval(statsId);
    };
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimerSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (experimentalLayout) {
    const activeCompanionChar = normalizeCompanionCharacter(companionCharacter);
    const companionMeta = getCompanionMeta(activeCompanionChar, lang);
    const themeLabel = getThemeShortLabel(theme, lang);
    const uiZoomPercent = Math.round((uiZoom || 1) * 100);

    return (
      <footer className="exp-statusbar h-[28px] shrink-0 px-2 flex items-center justify-between gap-2 text-[11px] select-none">
        {/* LEFT: Live Toast or Status + Active Sessions */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {toast ? (
            <div
              className={`flex items-center gap-1.5 min-w-0 flex-1 px-2 py-[2px] rounded-md animate-fade-slide-up ${
                toast.type === 'warning'
                  ? 'bg-amber-500/15'
                  : toast.type === 'error'
                    ? 'bg-red-500/15'
                    : toast.type === 'success'
                      ? 'bg-emerald-500/15'
                      : 'bg-[var(--accent-soft)]'
              }`}
            >
              {toast.type === 'success' && <CheckCircle2 size={12} className="text-emerald-500 shrink-0" />}
              {toast.type === 'error' && <AlertCircle size={12} className="text-red-500 shrink-0" />}
              {toast.type === 'warning' && <AlertCircle size={12} className="text-amber-500 shrink-0" />}
              {toast.type === 'info' && <Info size={12} className="text-sky-500 shrink-0" />}
              <span className="font-semibold shrink-0">{toast.title}</span>
              {toast.message && <span className="truncate opacity-85">{toast.message}</span>}
              {toast.actionLabel && (
                <button
                  onClick={() => onToastAction(toast)}
                  className="exp-btn-surface h-[18px] px-2 text-[10px] font-semibold shrink-0 ml-auto"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                onClick={onDismissToast}
                className="exp-btn w-4 h-4 flex items-center justify-center shrink-0"
              >
                <X size={10} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5 shrink-0 px-1.5 py-[1px] rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[10.5px]">
                <span className="w-[6px] h-[6px] rounded-full bg-emerald-500 fx-live-dot" />
                <span className="font-medium">
                  {loadedCount}/{totalWebs}
                </span>
                <span className="hidden sm:inline opacity-75">{L('activas', 'active')}</span>
                {memoryMb !== null && (
                  <>
                    <span className="opacity-30">·</span>
                    <Cpu size={10} className="opacity-65" />
                    <span className="font-mono text-[10px] opacity-85">{memoryMb} MB</span>
                  </>
                )}
                {onHibernateInactive && loadedCount > 1 && (
                  <button
                    type="button"
                    onClick={onHibernateInactive}
                    title={L('Hibernar plataformas inactivas para liberar RAM', 'Hibernate inactive platforms to free RAM')}
                    className="ml-0.5 px-1 rounded hover:bg-[var(--bg-hover)] text-amber-400 flex items-center gap-0.5 cursor-pointer"
                  >
                    <Moon size={9.5} />
                  </button>
                )}
              </div>
              <span className="truncate text-[10.5px] text-[var(--text-secondary)]">
                {activeUrl || L('Listo', 'Ready')}
              </span>
            </>
          )}
        </div>

        {/* RIGHT: Environment & Utility Dock (Assistant, Sound, Theme, App Zoom, DevTools) */}
        <div className="flex items-center gap-1 shrink-0">
          {onToggleCompanion && (
            <button
              onClick={onToggleCompanion}
              title={
                companionEnabled
                  ? L(
                      `${companionMeta.headerTitle} visible (clic para ocultar)`,
                      `${companionMeta.headerTitle} visible (click to hide)`,
                    )
                  : L(
                      `${companionMeta.headerTitle} oculto (clic para mostrar)`,
                      `${companionMeta.headerTitle} hidden (click to show)`,
                    )
              }
              className={`exp-btn h-[21px] px-1.5 text-[10.5px] flex items-center gap-1 ${
                companionEnabled ? 'exp-btn-active' : 'opacity-70'
              }`}
            >
              {activeCompanionChar === 'merlin' ? <Wand2 size={11} /> : <Paperclip size={11} />}
              <span className="hidden md:inline">{companionMeta.shortName}</span>
            </button>
          )}

          {onToggleSound && (
            <button
              onClick={onToggleSound}
              title={
                soundEnabled
                  ? L('Sonido activo (clic para silenciar)', 'Sound on (click to mute)')
                  : L('Sonido silenciado', 'Sound muted')
              }
              className={`exp-btn h-[21px] w-[22px] flex items-center justify-center ${
                !soundEnabled ? 'text-red-500 bg-red-500/10' : ''
              }`}
            >
              {soundEnabled ? <Bell size={11} /> : <BellOff size={11} />}
            </button>
          )}

          {onCycleSidebarPosition && (
            <button
              type="button"
              onClick={onCycleSidebarPosition}
              title={L(
                `Posición de la barra principal: ${
                  sidebarPosition === 'left'
                    ? 'Izquierda'
                    : sidebarPosition === 'right'
                      ? 'Derecha'
                      : sidebarPosition === 'top'
                        ? 'Arriba'
                        : 'Abajo'
                } (clic para mover)`,
                `Main bar position: ${sidebarPosition} (click to move)`,
              )}
              className="exp-btn h-[21px] px-1.5 text-[10.5px] flex items-center gap-1"
            >
              <Rows3 size={11} className="text-[var(--accent)]" />
              <span className="hidden md:inline">
                {sidebarPosition === 'left'
                  ? L('Barra: Izq', 'Bar: Left')
                  : sidebarPosition === 'right'
                    ? L('Barra: Der', 'Bar: Right')
                    : sidebarPosition === 'top'
                      ? L('Barra: Arriba', 'Bar: Top')
                      : L('Barra: Abajo', 'Bar: Bottom')}
              </span>
            </button>
          )}

          {onCycleTheme && (
            <button
              onClick={onCycleTheme}
              title={L(`Tema actual: ${themeLabel} (clic para cambiar)`, `Current theme: ${themeLabel} (click to switch)`)}
              className="exp-btn h-[21px] px-1.5 text-[10.5px] flex items-center gap-1"
            >
              <Palette size={11} />
              <span className="hidden sm:inline">{themeLabel}</span>
            </button>
          )}

          {onChangeUiZoom && (
            <div
              className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-0.5 h-[21px]"
              title={L(`Zoom general de la app (${uiZoomPercent}%)`, `General app UI zoom (${uiZoomPercent}%)`)}
            >
              <button
                type="button"
                onClick={() => onChangeUiZoom('out')}
                disabled={uiZoomPercent <= 70}
                title={L('Reducir zoom general', 'Decrease app zoom')}
                className="exp-btn h-[17px] w-[17px] flex items-center justify-center"
              >
                <ZoomOut size={10} />
              </button>
              <button
                type="button"
                onClick={() => onChangeUiZoom('reset')}
                title={L('Restablecer zoom al 100%', 'Reset zoom to 100%')}
                className={`exp-btn h-[17px] px-1 text-[9.5px] font-mono font-bold ${
                  uiZoomPercent !== 100 ? 'text-[var(--accent)]' : ''
                }`}
              >
                {uiZoomPercent}%
              </button>
              <button
                type="button"
                onClick={() => onChangeUiZoom('in')}
                disabled={uiZoomPercent >= 150}
                title={L('Aumentar zoom general', 'Increase app zoom')}
                className="exp-btn h-[17px] w-[17px] flex items-center justify-center"
              >
                <ZoomIn size={10} />
              </button>
            </div>
          )}

          {activeState?.loaded && (
            <button
              onClick={onOpenDevTools}
              title="DevTools"
              className="exp-btn h-[21px] w-[22px] flex items-center justify-center"
            >
              <Code2 size={11} />
            </button>
          )}

          {onCycleUiEffects && (
            <button
              type="button"
              onClick={onCycleUiEffects}
              title={L(
                `Efectos de interfaz: ${uiEffects === 'full' ? 'Suaves' : uiEffects === 'reduced' ? 'Reducidos' : 'Desactivados'} (clic para cambiar)`,
                `UI Effects: ${uiEffects === 'full' ? 'Smooth' : uiEffects === 'reduced' ? 'Reduced' : 'Off'} (click to switch)`,
              )}
              className={`exp-btn h-[21px] px-1.5 text-[10px] flex items-center gap-1 ${
                uiEffects === 'full' ? 'text-[var(--accent)]' : 'opacity-70'
              }`}
            >
              <Sparkles size={10.5} />
              <span className="hidden lg:inline">
                {uiEffects === 'full'
                  ? L('FX', 'FX')
                  : uiEffects === 'reduced'
                    ? L('FX Min', 'FX Min')
                    : L('FX Off', 'FX Off')}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (timerRunning) {
                setTimerRunning(false);
              } else if (timerSec > 0) {
                setTimerSec(0);
                setTimerRunning(true);
              } else {
                setTimerRunning(true);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setTimerRunning(false);
              setTimerSec(0);
            }}
            title={
              timerRunning
                ? L('Cronómetro en marcha (clic para pausar · clic derecho para reiniciar)', 'Timer running (click to pause · right-click to reset)')
                : L('Hora actual · clic para iniciar cronómetro de incidente/turno', 'Current time · click to start incident/shift timer')
            }
            className={`exp-btn h-[21px] px-1.5 text-[10.5px] font-mono flex items-center gap-1 ${
              timerRunning ? 'exp-btn-active' : ''
            }`}
          >
            {timerRunning || timerSec > 0 ? (
              <>
                <Timer size={10.5} className={timerRunning ? 'animate-pulse' : ''} />
                <span>{formatTimer(timerSec)}</span>
              </>
            ) : (
              <>
                <Clock size={10.5} className="opacity-70" />
                <span>{clockText}</span>
              </>
            )}
          </button>

          {appVersion && (
            <button
              type="button"
              onClick={onCheckUpdates}
              title={L(
                `Advantun Hub v${appVersion} — clic para buscar actualizaciones`,
                `Advantun Hub v${appVersion} — click to check for updates`,
              )}
              className="exp-btn h-[21px] px-1.5 text-[10px] font-mono font-semibold text-[var(--text-secondary)] hover:text-[var(--accent)] shrink-0"
            >
              v{appVersion}
            </button>
          )}

          {onToggleReminders && (
            <button
              type="button"
              onClick={onToggleReminders}
              title={L(
                'Recordatorios personales (Ctrl+Shift+L)',
                'Personal reminders (Ctrl+Shift+L)',
              )}
              className={`exp-btn h-[21px] px-2 text-[10.5px] font-semibold flex items-center gap-1.5 shrink-0 ${
                remindersOpen ? 'exp-btn-active' : remindersDueCount > 0 ? 'text-amber-400 bg-amber-500/10' : ''
              }`}
            >
              {remindersDueCount > 0 ? (
                <>
                  <span className="w-[6px] h-[6px] rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <BellRing size={11} className="text-amber-400" />
                </>
              ) : (
                <AlarmClock size={11} />
              )}
              <span>{L('Recordatorios', 'Reminders')}</span>
              {remindersDueCount > 0 ? (
                <span className="font-mono text-[9.5px] px-1 rounded bg-amber-500/25 text-amber-300 font-bold">
                  {remindersDueCount}
                </span>
              ) : remindersPendingCount > 0 ? (
                <span className="font-mono text-[9.5px] opacity-80">({remindersPendingCount})</span>
              ) : null}
            </button>
          )}

          {onToggleNetmonMonitor && (
            <button
              type="button"
              onClick={onToggleNetmonMonitor}
              title={L(
                'Monitorización NetMon (temperaturas, PSU, CPU y sensores)',
                'NetMon Monitoring (temperatures, PSU, CPU & sensors)',
              )}
              className={`exp-btn h-[21px] px-2 text-[10.5px] font-semibold flex items-center gap-1.5 shrink-0 ${
                netmonOpen ? 'exp-btn-active' : ''
              }`}
            >
              <span
                className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                  netmonAlertLevel === 'crit'
                    ? 'bg-red-500 animate-pulse'
                    : netmonAlertLevel === 'warn'
                      ? 'bg-amber-400'
                      : netmonAlertLevel === 'ok'
                        ? 'bg-emerald-500'
                        : 'bg-slate-400'
                }`}
              />
              <Activity size={11} />
              <span>{L('Monitorización', 'Monitoring')}</span>
              {netmonDeviceCount > 0 && (
                <span className="font-mono text-[9.5px] opacity-80">({netmonDeviceCount})</span>
              )}
            </button>
          )}

          {onOpenAppearanceSettings && !onCycleUiEffects && (
            <button
              onClick={onOpenAppearanceSettings}
              title={L('Configurar apariencia', 'Configure appearance')}
              className="exp-btn h-[21px] px-1.5 text-[9.5px] font-bold flex items-center gap-1 text-[var(--accent)]"
            >
              <Sparkles size={10} />
            </button>
          )}
        </div>
      </footer>
    );
  }

  return (
    <footer
      className="h-[25px] shrink-0 px-1 py-[2px] border-t flex items-center gap-1 text-[11px]"
      style={{
        backgroundColor: 'var(--bg-topbar)',
        borderColor: 'var(--bevel-light)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Well 1: Live Notification Toast OR Current URL */}
      <div
        className={`win-well h-full flex-1 min-w-0 px-1.5 flex items-center gap-1.5 ${
          toast?.type === 'warning' ? 'bg-amber-200/80 dark:bg-amber-900/50' : ''
        }`}
      >
        {toast ? (
          <div className="flex items-center gap-1.5 min-w-0 flex-1 animate-fade-slide-up">
            {toast.type === 'success' && <CheckCircle2 size={12} className="text-emerald-700 dark:text-emerald-400 shrink-0" />}
            {toast.type === 'error' && <AlertCircle size={12} className="text-red-700 dark:text-red-400 shrink-0" />}
            {toast.type === 'warning' && <AlertCircle size={12} className="text-amber-700 dark:text-amber-400 shrink-0" />}
            {toast.type === 'info' && <Info size={12} className="text-blue-700 dark:text-sky-400 shrink-0" />}
            <span className="font-bold shrink-0">{toast.title}</span>
            {toast.message && <span className="truncate opacity-85">{toast.message}</span>}
            {toast.actionLabel && (
              <button
                onClick={() => onToastAction(toast)}
                className="win-btn h-[17px] px-1.5 text-[10px] font-bold shrink-0 ml-auto"
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              onClick={onDismissToast}
              className="w-4 h-4 flex items-center justify-center hover:bg-black/10 shrink-0"
            >
              <X size={10} />
            </button>
          </div>
        ) : (
          <span className="truncate text-[var(--text-secondary)]">{activeUrl || L('Listo', 'Ready')}</span>
        )}
      </div>

      {/* Well 2: Active count */}
      <div className="win-well h-full px-2 flex items-center gap-1.5 shrink-0 text-[10.5px]">
        <span className="w-[7px] h-[7px] bg-emerald-600 border border-black/40" />
        <span>
          {loadedCount}/{totalWebs} {L('activas', 'active')}
        </span>
      </div>

      {/* Well 3: Quick .EXE micro launchers */}
      <div className="win-well h-full px-1 flex items-center gap-0.5 shrink-0">
        {tools.slice(0, 4).map((tool) => (
          <button
            key={tool.id}
            onClick={() => onLaunchTool(tool.id)}
            title={L(`Abrir ${tool.name}`, `Open ${tool.name}`)}
            className="win-toolbar-btn h-[17px] px-1.5 flex items-center gap-1 text-[10.5px]"
          >
            <IconGlyph name={tool.icon} size={10} style={{ color: tool.color }} />
            <span className="hidden sm:inline">{tool.name.replace(' (Última)', ' v4')}</span>
          </button>
        ))}

        {activeState?.loaded && (
          <button
            onClick={onOpenDevTools}
            title="DevTools"
            className="win-toolbar-btn h-[17px] w-[18px] flex items-center justify-center"
          >
            <Code2 size={10} />
          </button>
        )}
      </div>

      {onToggleReminders && (
        <button
          type="button"
          onClick={onToggleReminders}
          title={L(
            'Recordatorios personales (Ctrl+Shift+L)',
            'Personal reminders (Ctrl+Shift+L)',
          )}
          className={`win-btn h-[19px] px-2 text-[10px] font-bold flex items-center gap-1 shrink-0 ${
            remindersOpen ? 'win-btn-pressed' : remindersDueCount > 0 ? 'text-amber-700 dark:text-amber-400' : ''
          }`}
        >
          {remindersDueCount > 0 ? (
            <>
              <span className="w-[6px] h-[6px] rounded-full bg-amber-500 animate-pulse shrink-0" />
              <BellRing size={10} />
            </>
          ) : (
            <AlarmClock size={10} />
          )}
          <span>{L('Recordatorios', 'Reminders')}</span>
          {remindersDueCount > 0 ? (
            <span className="font-mono text-[9.5px]">({remindersDueCount})</span>
          ) : remindersPendingCount > 0 ? (
            <span className="font-mono text-[9.5px] opacity-80">({remindersPendingCount})</span>
          ) : null}
        </button>
      )}

      {onToggleNetmonMonitor && (
        <button
          type="button"
          onClick={onToggleNetmonMonitor}
          className={`win-btn h-[19px] px-2 text-[10px] font-bold flex items-center gap-1 shrink-0 ${
            netmonOpen ? 'win-btn-pressed' : ''
          }`}
        >
          <span
            className={`w-[6px] h-[6px] rounded-full shrink-0 ${
              netmonAlertLevel === 'crit'
                ? 'bg-red-500'
                : netmonAlertLevel === 'warn'
                  ? 'bg-amber-500'
                  : netmonAlertLevel === 'ok'
                    ? 'bg-emerald-600'
                    : 'bg-slate-400'
            }`}
          />
          <Activity size={10} />
          <span>{L('Monitorización', 'Monitoring')}</span>
        </button>
      )}

      {/* Classic Win95 resize grip corner */}
      <div className="w-3 h-full flex items-end justify-end pb-[1px] pr-[1px] opacity-60 shrink-0 pointer-events-none">
        <svg width="10" height="10" viewBox="0 0 10 10">
          <path d="M9 1L1 9M9 4L4 9M9 7L7 9" stroke="currentColor" strokeWidth="1" />
        </svg>
      </div>
    </footer>
  );
});
