import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Cpu,
  ExternalLink,
  Fan,
  Gauge,
  HardDrive,
  LogIn,
  RefreshCw,
  Settings,
  Thermometer,
  X,
  Zap,
} from 'lucide-react';
import { normalizeLanguage } from '../../shared/i18n';
import {
  isDarkTheme,
  type AppConfig,
  type AppTheme,
  type NetMonMetricCategory,
  type NetMonMonitorState,
  type NetMonSensorReading,
} from '../../shared/types';
import { applyCustomThemeCssVars } from '../utils/customTheme';
import { I18nProvider, useI18n } from '../utils/i18n';

const ALL_THEMES: AppTheme[] = ['win95', 'win95-dark', 'dark', 'light', 'custom'];

function getCategoryIcon(cat: NetMonMetricCategory) {
  switch (cat) {
    case 'temperature':
      return <Thermometer size={12} className="text-orange-400 shrink-0" />;
    case 'psu':
      return <Zap size={12} className="text-amber-400 shrink-0" />;
    case 'cpu':
      return <Cpu size={12} className="text-sky-400 shrink-0" />;
    case 'memory':
      return <HardDrive size={12} className="text-violet-400 shrink-0" />;
    case 'voltage':
      return <Gauge size={12} className="text-cyan-400 shrink-0" />;
    case 'fans':
      return <Fan size={12} className="text-teal-400 shrink-0" />;
    case 'uptime':
      return <Clock size={12} className="text-emerald-400 shrink-0" />;
    default:
      return <Activity size={12} className="text-[var(--accent)] shrink-0" />;
  }
}

function getStatusBadgeClass(status: NetMonSensorReading['state']): string {
  if (status === 'crit') return 'bg-red-500/20 text-red-400 border-red-500/40';
  if (status === 'warn') return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
  return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
}

const NetMonPopupInner: React.FC<{ config: AppConfig | null; state: NetMonMonitorState | null }> = ({
  config,
  state,
}) => {
  const { L } = useI18n();
  const devices = config?.netmonDevices || [];
  const intervalSec = config?.netmonMonitorIntervalSec ?? (config?.netmonMonitorIntervalMin ? config.netmonMonitorIntervalMin * 60 : 300);
  const snapById = new Map((state?.devices || []).map((d) => [d.deviceId, d]));
  const lastPollStr = state?.lastPollAt
    ? new Date(state.lastPollAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div
      className="w-screen h-screen flex flex-col rounded-xl border shadow-2xl overflow-hidden select-none"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
      }}
    >
      {/* Header */}
      <div
        className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Activity size={15} className="text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-primary)] truncate">
              {L('Monitorización NetMon', 'NetMon Monitoring')}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              {L(`Cada ${intervalSec}s`, `Every ${intervalSec}s`)}
              {lastPollStr ? ` · ${L('Última:', 'Last:')} ${lastPollStr}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void window.hubAPI.netmonRefreshNow()}
            disabled={Boolean(state?.loading)}
            title={L('Actualizar sensores ahora', 'Refresh sensors now')}
            className="win-btn h-7 px-2 text-[11px] flex items-center gap-1"
          >
            <RefreshCw size={11} className={state?.loading ? 'animate-spin' : ''} />
            <span>{state?.loading ? L('Leyendo...', 'Polling...') : L('Actualizar', 'Refresh')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.hubAPI.netmonPopupOpenSettings()}
            title={L('Configurar equipos, umbrales y sensores', 'Configure devices, thresholds & sensors')}
            className="win-btn h-7 w-7 flex items-center justify-center"
          >
            <Settings size={12} />
          </button>
          <button
            type="button"
            onClick={() => window.hubAPI.netmonPopupClose()}
            title={L('Cerrar (Esc)', 'Close (Esc)')}
            className="win-btn h-7 w-7 flex items-center justify-center"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {devices.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center space-y-3"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Activity size={24} className="mx-auto text-[var(--text-muted)] opacity-70" />
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {L('No hay equipos monitoreados todavía', 'No monitored devices yet')}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {L(
                  'Agregá enlaces de NetMon (ej. https://netmon.advantun.com/device/33) en Ajustes → Monitorización para ver temperaturas, PSU, CPU y fans.',
                  'Add NetMon device URLs (e.g. https://netmon.advantun.com/device/33) in Settings → Monitoring to track temperatures, PSU, CPU, and fans.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.hubAPI.netmonPopupOpenSettings()}
              className="h-8 px-3.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings size={12} />
              {L('Configurar Monitorización', 'Configure Monitoring')}
            </button>
          </div>
        ) : (
          devices.map((dev) => {
            const snap = snapById.get(dev.id);
            const enabledSet = new Set(dev.enabledMetrics || []);
            const selectedSet = new Set(dev.selectedSensors || []);
            const visibleSensors = (snap?.sensors || []).filter((s) => {
              if (enabledSet.size > 0 && !enabledSet.has(s.category)) return false;
              if (selectedSet.size > 0 && !selectedSet.has(s.id) && !selectedSet.has(s.name)) return false;
              return true;
            });

            const hasCrit = visibleSensors.some((s) => s.state === 'crit') || snap?.status === 'down';
            const hasWarn = visibleSensors.some((s) => s.state === 'warn');
            const dotClass =
              snap?.needsLogin || snap?.error
                ? 'bg-amber-500'
                : hasCrit
                  ? 'bg-red-500 animate-pulse'
                  : hasWarn
                    ? 'bg-amber-500'
                    : snap
                      ? 'bg-emerald-500'
                      : 'bg-slate-400';

            return (
              <div
                key={dev.id}
                className="rounded-xl border p-3 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: hasCrit ? 'rgba(239,68,68,0.55)' : 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {dev.name || snap?.name || dev.url}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                        {snap?.hardwareModel ? `${snap.hardwareModel} · ` : ''}
                        {dev.url.replace(/^https?:\/\//i, '')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.hubAPI.netmonPopupOpenUrl(dev.url)}
                    title={L('Abrir equipo en NetMon', 'Open device in NetMon')}
                    className="win-btn h-6 px-2 text-[10px] flex items-center gap-1 shrink-0"
                  >
                    <ExternalLink size={10} />
                    <span>NetMon</span>
                  </button>
                </div>

                {snap?.detectedProfileLabel && (
                  <div className="text-[9.5px] text-[var(--text-muted)] flex items-center justify-between gap-2">
                    <span>
                      {L('Perfil de umbrales:', 'Threshold profile:')} <strong>{snap.detectedProfileLabel}</strong>
                    </span>
                    {snap.effectiveThresholds && (
                      <span className="font-mono">
                        T:{snap.effectiveThresholds.tempWarn}/{snap.effectiveThresholds.tempCrit}°C
                      </span>
                    )}
                  </div>
                )}

                {snap?.needsLogin && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 flex items-center justify-between gap-2 text-[11px] text-amber-400">
                    <span className="flex items-center gap-1.5">
                      <LogIn size={13} className="shrink-0" />
                      {L('Iniciá sesión en NetMon para leer sensores.', 'Sign in to NetMon to read sensors.')}
                    </span>
                    <button
                      type="button"
                      onClick={() => window.hubAPI.netmonPopupOpenUrl(dev.url)}
                      className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 font-semibold shrink-0 cursor-pointer"
                    >
                      {L('Ir a NetMon', 'Open NetMon')}
                    </button>
                  </div>
                )}

                {snap?.error && !snap.needsLogin && (
                  <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-2 flex items-center gap-1.5 text-[11px] text-red-400">
                    <AlertTriangle size={12} className="shrink-0" />
                    <span className="truncate">{snap.error}</span>
                  </div>
                )}

                {snap && !snap.needsLogin && (snap.uptime || typeof snap.cpuPct === 'number' || typeof snap.memPct === 'number') && (
                  <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                    {snap.uptime && enabledSet.has('uptime') && (
                      <span
                        className="px-2 py-0.5 rounded border flex items-center gap-1 text-[var(--text-secondary)]"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      >
                        <Clock size={10} className="text-emerald-400" />
                        <span>{snap.uptime}</span>
                      </span>
                    )}
                    {typeof snap.cpuPct === 'number' && enabledSet.has('cpu') && (
                      <span
                        className="px-2 py-0.5 rounded border flex items-center gap-1 font-mono text-[var(--text-secondary)]"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      >
                        <Cpu size={10} className="text-sky-400" />
                        <span>CPU {snap.cpuPct}%</span>
                      </span>
                    )}
                    {typeof snap.memPct === 'number' && enabledSet.has('memory') && (
                      <span
                        className="px-2 py-0.5 rounded border flex items-center gap-1 font-mono text-[var(--text-secondary)]"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      >
                        <HardDrive size={10} className="text-violet-400" />
                        <span>RAM {snap.memPct}%</span>
                      </span>
                    )}
                  </div>
                )}

                {visibleSensors.length > 0 ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {visibleSensors.map((sensor) => (
                      <div
                        key={sensor.id}
                        className="rounded-lg border px-2 py-1.5 flex items-center justify-between gap-1.5 min-w-0"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {getCategoryIcon(sensor.category)}
                          <span
                            className="text-[10.5px] text-[var(--text-secondary)] truncate"
                            title={sensor.name}
                          >
                            {sensor.name}
                          </span>
                        </div>
                        <span
                          className={`text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${getStatusBadgeClass(
                            sensor.state,
                          )}`}
                        >
                          {sensor.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  !snap?.needsLogin &&
                  !snap?.error && (
                    <div className="text-[11px] text-[var(--text-muted)] italic py-1">
                      {snap
                        ? L('Sin lecturas para los sensores elegidos.', 'No readings for selected sensors.')
                        : L('Esperando primera consulta...', 'Waiting for first poll...')}
                    </div>
                  )
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const NetMonPopup: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [state, setState] = useState<NetMonMonitorState | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('companion-mode');
    void Promise.all([window.hubAPI.getConfig(), window.hubAPI.netmonGetState()]).then(([cfg, st]) => {
      setConfig(cfg);
      setState(st);
    });
    const unsubCfg = window.hubAPI.onConfigUpdated(setConfig);
    const unsubNm = window.hubAPI.onNetmonStateUpdated(setState);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.hubAPI.netmonPopupClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.classList.remove('companion-mode');
      unsubCfg();
      unsubNm();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!config) return;
    const html = document.documentElement;
    for (const t of ALL_THEMES) html.classList.remove(`theme-${t}`);
    html.classList.remove('dark', 'fx-full', 'fx-reduced', 'fx-off');
    html.classList.add(`theme-${config.theme}`, 'companion-mode', 'ui-experimental', `fx-${config.uiEffects || 'full'}`);
    html.lang = normalizeLanguage(config.language);
    applyCustomThemeCssVars(config.theme, config.customTheme, config.uiRadiusPx);
    if (isDarkTheme(config.theme, config.customTheme)) {
      html.classList.add('dark');
    }
  }, [config]);

  return (
    <I18nProvider language={config?.language}>
      <NetMonPopupInner config={config} state={state} />
    </I18nProvider>
  );
};
