import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileSearch,
  Globe,
  Landmark,
  Mail,
  Network,
  Play,
  Radar,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  ShieldCheck,
  Gauge,
  Square,
  Trash2,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  isDarkTheme,
  type AppTheme,
  type LocalNetInterface,
  type LocalToolItem,
  type NetToolTab,
  type ProviderCategory,
  type SpeedtestLookupResult,
  type SpeedtestResultData,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { netToolsStore, parseCidrToRange, type IpScanHostRow } from '../utils/netToolsStore';

interface NetToolsViewProps {
  theme: AppTheme;
  tools: LocalToolItem[];
  onLaunchTool: (toolId: string, target?: string, protocol?: 'ssh' | 'telnet', external?: boolean) => void;
  onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
  onNotifyCopy?: (label: string) => void;
}

function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms) || ms < 0) return '—';
  if (ms < 1) return '<1 ms';
  return `${Math.round(ms * 10) / 10} ms`;
}

function rttColorClass(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0) return 'text-[var(--text-muted)]';
  if (ms < 35) return 'text-emerald-700 dark:text-emerald-400';
  if (ms < 100) return 'text-amber-700 dark:text-amber-400';
  return 'text-red-700 dark:text-red-400';
}

function ttlHint(ttl: number): string {
  if (!ttl) return '';
  if (ttl <= 64) return 'TTL ~64 (Linux / MikroTik / Ubiquiti / macOS)';
  if (ttl <= 128) return 'TTL ~128 (Windows)';
  return 'TTL ~255 (Cisco / Switch / Router)';
}

function formatTimeStamp(ts: number, locale: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString(locale, { hour12: false });
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

interface SourceAddressSelectProps {
  value: string;
  onChange: (val: string) => void;
  interfaces: LocalNetInterface[];
  ipv4Only?: boolean;
  optionStyle: React.CSSProperties;
}

const SourceAddressSelect: React.FC<SourceAddressSelectProps> = ({
  value,
  onChange,
  interfaces,
  ipv4Only,
  optionStyle,
}) => {
  const { L } = useI18n();
  const filtered = useMemo(
    () => interfaces.filter((i) => (!ipv4Only || i.family === 'IPv4') && !i.internal),
    [interfaces, ipv4Only],
  );
  const isCustom = Boolean(value && !filtered.some((i) => i.address === value));
  const [customMode, setCustomMode] = useState(isCustom);

  useEffect(() => {
    if (value && !filtered.some((i) => i.address === value)) {
      setCustomMode(true);
    }
  }, [value, filtered]);

  if (customMode) {
    return (
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={L('IP origen manual', 'Manual source IP')}
          className="win-sunken h-[23px] w-[124px] px-1.5 text-[11px] font-mono outline-none text-[var(--text-primary)]"
        />
        <button
          type="button"
          onClick={() => {
            setCustomMode(false);
            onChange('');
          }}
          title={L('Volver a lista de interfaces', 'Back to interface list')}
          className="win-btn h-[23px] px-1.5 text-[10px]"
        >
          Auto
        </button>
      </div>
    );
  }

  return (
    <select
      value={value}
      onChange={(e) => {
        if (e.target.value === '__custom__') {
          setCustomMode(true);
          onChange('');
        } else {
          onChange(e.target.value);
        }
      }}
      className="win-sunken h-[23px] px-1 text-[11px] font-mono outline-none text-[var(--text-primary)] max-w-[195px]"
    >
      <option value="" style={optionStyle}>
        {L('Automática (Default)', 'Automatic (Default)')}
      </option>
      {filtered.map((iface) => (
        <option key={`${iface.name}-${iface.address}`} value={iface.address} style={optionStyle}>
          {iface.address} ({iface.name})
        </option>
      ))}
      <option value="__custom__" style={optionStyle}>
        {L('Otra IP manual...', 'Other manual IP...')}
      </option>
    </select>
  );
};

export const NetToolsView: React.FC<NetToolsViewProps> = ({
  theme,
  tools,
  onLaunchTool,
  onOpenQuickWeb,
  onNotifyCopy,
}) => {
  const { lang, locale, L } = useI18n();
  const snap = useSyncExternalStore(netToolsStore.subscribe, netToolsStore.getSnapshot);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const pingScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    netToolsStore.ensureInitialized();
  }, []);

  // Auto-scroll ping log when new replies arrive
  useEffect(() => {
    const el = pingScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    if (nearBottom || snap.ping.replies.length <= 2) {
      el.scrollTop = el.scrollHeight;
    }
  }, [snap.ping.replies.length]);

  const isDarkSurface = isDarkTheme(theme);
  const optionStyle: React.CSSProperties = {
    backgroundColor: isDarkSurface ? '#1f2124' : '#ffffff',
    color: isDarkSurface ? '#e8eaed' : '#000000',
  };

  const winbox4 = useMemo(() => tools.find((t) => t.kind === 'winbox4'), [tools]);
  const winbox3 = useMemo(() => tools.find((t) => t.kind === 'winbox3'), [tools]);
  const putty = useMemo(() => tools.find((t) => t.kind === 'putty'), [tools]);

  const copyText = (text: string, id: string, label: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    onNotifyCopy?.(label);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
  };

  const handleOpenPortAction = (ip: string, port: number) => {
    if (port === 8291 && (winbox4 || winbox3)) {
      const wb = winbox4 || winbox3;
      if (wb) onLaunchTool(wb.id, ip);
      return;
    }
    if (port === 22 && putty) {
      onLaunchTool(putty.id, ip, 'ssh');
      return;
    }
    if (port === 23 && putty) {
      onLaunchTool(putty.id, ip, 'telnet');
      return;
    }
    if (port === 443 || port === 8443 || port === 8006) {
      const addr = port === 443 ? ip : `${ip}:${port}`;
      onOpenQuickWeb(addr, 'https');
      return;
    }
    if (port === 80 || port === 8080 || port === 8000 || port === 8081 || port === 8888 || port === 3000 || port === 9090) {
      const addr = port === 80 ? ip : `${ip}:${port}`;
      onOpenQuickWeb(addr, 'http');
      return;
    }
    copyText(`${ip}:${port}`, `port-${ip}-${port}`, `${ip}:${port}`);
  };

  // Local UI state for IP Checker tabs & filters
  const [ipCheckSubView, setIpCheckSubView] = useState<'providers' | 'dnsbl'>('providers');
  const [ipCheckRegionFilter, setIpCheckRegionFilter] = useState<'all' | 'regional' | 'intl'>('all');
  const [ipCheckProviderCat, setIpCheckProviderCat] = useState<'all' | ProviderCategory>('all');
  const lastIpCheckTargetRef = useRef<string>('');

  // Local UI state for Speedtest.net Result Analyzer
  const [speedtestInput, setSpeedtestInput] = useState('');
  const [speedtestLoading, setSpeedtestLoading] = useState(false);
  const [speedtestResult, setSpeedtestResult] = useState<SpeedtestLookupResult | null>(null);
  const [speedtestHistory, setSpeedtestHistory] = useState<SpeedtestResultData[]>([]);
  const [showSpeedtestRaw, setShowSpeedtestRaw] = useState(false);

  const runSpeedtestAnalyze = async (overrideInput?: string) => {
    const raw = (overrideInput !== undefined ? overrideInput : speedtestInput).trim();
    if (!raw || speedtestLoading) return;
    if (overrideInput !== undefined) setSpeedtestInput(overrideInput);
    setSpeedtestLoading(true);
    try {
      const res = await window.hubAPI.netSpeedtestLookup(raw);
      setSpeedtestResult(res);
      if (res.ok && res.data) {
        const d = res.data;
        setSpeedtestHistory((prev) => [d, ...prev.filter((x) => x.id !== d.id)].slice(0, 15));
      }
    } catch (err) {
      setSpeedtestResult({
        ok: false,
        elapsedMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSpeedtestLoading(false);
    }
  };

  useEffect(() => {
    const r = snap.ipcheck.result;
    if (r?.ok && !r.isPrivateOrSpecial && r.ip && r.ip !== lastIpCheckTargetRef.current) {
      lastIpCheckTargetRef.current = r.ip;
      setIpCheckSubView(r.listedCount > 0 ? 'dnsbl' : 'providers');
    }
  }, [snap.ipcheck.result]);

  // Filtered & sorted IP Scan hosts
  const filteredScanHosts = useMemo(() => {
    const q = snap.ipscan.searchQuery.trim().toLowerCase();
    const list = snap.ipscan.hosts.filter((h) => {
      if (snap.ipscan.filterMode === 'alive' && !h.alive) return false;
      if (snap.ipscan.filterMode === 'ports' && h.openPorts.length === 0) return false;
      if (!q) return true;
      return (
        h.ip.toLowerCase().includes(q) ||
        h.hostname.toLowerCase().includes(q) ||
        h.mac.toLowerCase().includes(q) ||
        h.vendor.toLowerCase().includes(q) ||
        h.openPorts.some((p) => String(p).includes(q))
      );
    });

    const dir = snap.ipscan.sortDir === 'asc' ? 1 : -1;
    const by = snap.ipscan.sortBy;
    list.sort((a: IpScanHostRow, b: IpScanHostRow) => {
      if (by === 'ip') return (a.ipNum - b.ipNum) * dir;
      if (by === 'status') return ((a.alive ? 1 : 0) - (b.alive ? 1 : 0)) * dir || a.ipNum - b.ipNum;
      if (by === 'rtt') {
        const ra = a.alive && a.rttMs >= 0 ? a.rttMs : 999999;
        const rb = b.alive && b.rttMs >= 0 ? b.rttMs : 999999;
        return (ra - rb) * dir;
      }
      if (by === 'ttl') return (a.ttl - b.ttl) * dir;
      if (by === 'hostname') return a.hostname.localeCompare(b.hostname) * dir;
      if (by === 'mac') return a.mac.localeCompare(b.mac) * dir;
      if (by === 'ports') return (a.openPorts.length - b.openPorts.length) * dir;
      return 0;
    });
    return list;
  }, [snap.ipscan.hosts, snap.ipscan.filterMode, snap.ipscan.searchQuery, snap.ipscan.sortBy, snap.ipscan.sortDir]);

  const toggleScanSort = (col: typeof snap.ipscan.sortBy) => {
    if (snap.ipscan.sortBy === col) {
      netToolsStore.updateIpScan({ sortDir: snap.ipscan.sortDir === 'asc' ? 'desc' : 'asc' });
    } else {
      netToolsStore.updateIpScan({ sortBy: col, sortDir: col === 'status' || col === 'ports' ? 'desc' : 'asc' });
    }
  };

  const ipv4Subnets = useMemo(
    () => snap.interfaces.filter((i) => !i.internal && i.family === 'IPv4' && i.rangeStart && i.rangeEnd),
    [snap.interfaces],
  );

  // Export helpers
  const exportPingCsv = () => {
    const header = L('Seq,Hora,IP Respuesta,Bytes,Latencia (ms),TTL,Estado', 'Seq,Time,Reply IP,Bytes,Latency (ms),TTL,Status');
    const rows = snap.ping.replies.map((r) =>
      [r.seq, formatTimeStamp(r.timestamp, locale), r.replyIp || snap.ping.resolvedIp, r.bytes, r.ok ? r.rttMs : '', r.ttl || '', r.statusText]
        .map(csvCell)
        .join(','),
    );
    window.hubAPI.netExportCsv(`ping-${snap.ping.target.replace(/[^a-z0-9.-]/gi, '_')}.csv`, [header, ...rows].join('\r\n'));
  };

  const exportTracertCsv = () => {
    const maxP = snap.tracert.probesPerHop;
    const probeCols = Array.from({ length: maxP }, (_, i) => L(`Sonda ${i + 1} (ms)`, `Probe ${i + 1} (ms)`));
    const header = [L('Salto', 'Hop'), 'IP', 'Hostname', ...probeCols, L('Media (ms)', 'Avg (ms)'), L('Perdida %', 'Loss %')].join(',');
    const rows = snap.tracert.hops.map((h) => {
      const pVals = Array.from({ length: maxP }, (_, i) => {
        const pr = h.probes[i];
        if (!pr) return '';
        return pr.ok ? pr.rttMs : '*';
      });
      return [h.hop, h.ip || '*', h.hostname, ...pVals, h.avgMs ?? '', `${h.lossPct}%`].map(csvCell).join(',');
    });
    window.hubAPI.netExportCsv(
      `tracert-${snap.tracert.target.replace(/[^a-z0-9.-]/gi, '_')}.csv`,
      [header, ...rows].join('\r\n'),
    );
  };

  const exportIpScanCsv = () => {
    const header = L(
      'IP,Estado,Ping (ms),Paquetes,TTL,Hostname,MAC,Fabricante,Puertos Abiertos',
      'IP,Status,Ping (ms),Packets,TTL,Hostname,MAC,Vendor,Open Ports',
    );
    const rows = filteredScanHosts.map((h) =>
      [
        h.ip,
        h.alive ? L('Activo', 'Alive') : L('Sin respuesta', 'No response'),
        h.alive && h.rttMs >= 0 ? h.rttMs : '',
        h.packets,
        h.ttl || '',
        h.hostname,
        h.mac,
        h.vendor,
        h.openPorts.join(' '),
      ]
        .map(csvCell)
        .join(','),
    );
    window.hubAPI.netExportCsv(
      `ipscan-${snap.ipscan.startIp}-${snap.ipscan.endIp}.csv`,
      [header, ...rows].join('\r\n'),
    );
  };

  const tabs: Array<{ id: NetToolTab; label: string; icon: React.ReactNode; running: boolean; badge?: string }> = [
    {
      id: 'ping',
      label: 'Ping',
      icon: <Activity size={12} />,
      running: snap.ping.running,
      badge: snap.ping.running && snap.ping.lastMs !== null ? formatMs(snap.ping.lastMs) : undefined,
    },
    {
      id: 'tracert',
      label: 'Tracert',
      icon: <Route size={12} />,
      running: snap.tracert.running,
      badge: snap.tracert.hops.length > 0 ? `${snap.tracert.hops.length} ${L('saltos', 'hops')}` : undefined,
    },
    {
      id: 'winmtr',
      label: 'WinMTR',
      icon: <Activity size={12} />,
      running: snap.winmtr.running,
      badge: snap.winmtr.hops.length > 0 ? `${snap.winmtr.hops.length} ${L('saltos', 'hops')}` : undefined,
    },
    {
      id: 'ipscan',
      label: 'IP Scan',
      icon: <Radar size={12} />,
      running: snap.ipscan.running,
      badge:
        snap.ipscan.total > 0
          ? `${snap.ipscan.aliveCount}/${snap.ipscan.total}`
          : undefined,
    },
    {
      id: 'whois',
      label: 'Whois IP',
      icon: <FileSearch size={12} />,
      running: snap.whois.loading,
    },
    {
      id: 'ipcheck',
      label: L('Verificador IP', 'IP Checker'),
      icon: <ShieldAlert size={12} />,
      running: snap.ipcheck.loading,
      badge:
        snap.ipcheck.result?.ok && !snap.ipcheck.result.isPrivateOrSpecial
          ? snap.ipcheck.result.listedCount > 0
            ? `${snap.ipcheck.result.listedCount} BL`
            : 'OK'
          : undefined,
    },
    {
      id: 'macvendor',
      label: 'MAC Vendor',
      icon: <Cpu size={12} />,
      running: snap.macvendor.loading,
      badge:
        snap.macvendor.result?.rows?.length
          ? String(snap.macvendor.result.rows.filter((r) => r.valid).length)
          : undefined,
    },
    {
      id: 'dns-ports',
      label: L('Puertos / DNS', 'Ports / DNS'),
      icon: <Network size={12} />,
      running: snap.portscan.running || snap.dns.loading,
      badge: snap.portscan.openCount > 0 ? `${snap.portscan.openCount} ${L('abiertos', 'open')}` : undefined,
    },
    {
      id: 'speedtest',
      label: 'Speedtest',
      icon: <Gauge size={12} />,
      running: speedtestLoading,
      badge: speedtestResult?.ok && speedtestResult.data ? `${Math.round(speedtestResult.data.downloadMbps)}M` : undefined,
    },
  ];

  // Ping sparkline data (last 70 points)
  const sparkReplies = useMemo(() => snap.ping.replies.slice(-70), [snap.ping.replies]);
  const sparkMaxMs = useMemo(() => {
    const vals = sparkReplies.filter((r) => r.ok).map((r) => r.rttMs);
    return Math.max(10, ...vals);
  }, [sparkReplies]);

  const pingLossPct =
    snap.ping.sent > 0 ? Math.round(((snap.ping.lost / snap.ping.sent) * 100) * 10) / 10 : 0;

  const scanPct =
    snap.ipscan.total > 0 ? Math.min(100, Math.round((snap.ipscan.scanned / snap.ipscan.total) * 100)) : 0;

  const cidrPreview = useMemo(() => {
    if (snap.ipscan.inputMode !== 'cidr') return null;
    return parseCidrToRange(snap.ipscan.cidrInput);
  }, [snap.ipscan.inputMode, snap.ipscan.cidrInput]);

  const renderQuickConnectButtons = (ip: string, compact = true) => {
    if (!ip) return null;
    const btnCls = compact ? 'win-btn h-[19px] px-1 text-[9.5px] font-bold' : 'win-btn h-[21px] px-1.5 text-[10px] font-bold';
    return (
      <div className="inline-flex items-center gap-0.5 shrink-0">
        {winbox4 && (
          <button
            type="button"
            onClick={() => onLaunchTool(winbox4.id, ip)}
            title={L(`Abrir ${ip} en ${winbox4.name}`, `Open ${ip} in ${winbox4.name}`)}
            className={btnCls}
          >
            WB4
          </button>
        )}
        {winbox3 && (
          <button
            type="button"
            onClick={() => onLaunchTool(winbox3.id, ip)}
            title={L(`Abrir ${ip} en ${winbox3.name}`, `Open ${ip} in ${winbox3.name}`)}
            className={btnCls}
          >
            WB3
          </button>
        )}
        {putty && (
          <button
            type="button"
            onClick={() => onLaunchTool(putty.id, ip, 'ssh')}
            title={L(`Conectar SSH a ${ip}`, `Connect SSH to ${ip}`)}
            className={btnCls}
          >
            SSH
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenQuickWeb(ip, 'http')}
          title={L(`Abrir http://${ip}`, `Open http://${ip}`)}
          className={btnCls}
        >
          Web
        </button>
      </div>
    );
  };

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden text-[11.5px]"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* TOP TOOL TABS BAR — responsive, properly scaled, zero scrollbars */}
      <div
        className="shrink-0 px-2 py-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b overflow-hidden"
        style={{ backgroundColor: 'var(--bg-topbar)', borderColor: 'var(--bevel-mid-dark)' }}
      >
        <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
          {tabs.map((t) => {
            const active = snap.activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => netToolsStore.setActiveTab(t.id)}
                className={`px-2.5 h-[26px] flex items-center gap-1.5 text-[11px] leading-none whitespace-nowrap cursor-pointer transition-colors ${
                  active ? 'win-btn-pressed font-bold' : 'win-btn'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--bg-active)',
                        color: 'var(--text-on-active)',
                        borderColor: 'var(--accent)',
                      }
                    : undefined
                }
              >
                {t.running ? (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                ) : (
                  <span className={active ? 'opacity-100 shrink-0' : 'opacity-80 shrink-0'}>{t.icon}</span>
                )}
                <span>{t.label}</span>
                {t.badge && (
                  <span
                    className="text-[9.5px] font-mono px-1 py-[1px] font-bold leading-none"
                    style={{
                      backgroundColor: active ? 'rgba(255,255,255,0.2)' : 'rgba(128,128,128,0.18)',
                      color: active ? 'var(--text-on-active)' : 'var(--text-secondary)',
                    }}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => netToolsStore.refreshInterfaces(false)}
            title={L(
              'Actualizar interfaces de red locales (Source Address y Subredes)',
              'Refresh local network interfaces (Source Address & Subnets)',
            )}
            className="win-btn h-[26px] px-2 text-[10.5px] flex items-center gap-1 whitespace-nowrap"
          >
            <RefreshCw size={11} />
            <span className="hidden lg:inline">Interfaces ({ipv4Subnets.length})</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          TAB 1: PING
         ===================================================================== */}
      {snap.activeTab === 'ping' && (
        <div className="flex-1 min-h-0 flex flex-col p-2 gap-2 overflow-hidden">
          <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-2 shrink-0">
            <legend className="px-1 text-[10.5px] font-bold">
              {L('Parámetros de Ping (ICMP)', 'Ping Parameters (ICMP)')}
            </legend>

            {/* Primary row: target + Start/Stop + utilities */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (snap.ping.running) netToolsStore.stopPing();
                else netToolsStore.startPing();
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              <label className="text-[11px] font-bold shrink-0">{L('Destino:', 'Target:')}</label>
              <input
                type="text"
                value={snap.ping.target}
                onChange={(e) => netToolsStore.updatePing({ target: e.target.value })}
                placeholder={L('8.8.8.8, 10.0.0.1 o dominio', '8.8.8.8, 10.0.0.1 or domain')}
                className="win-sunken h-[25px] flex-1 min-w-[170px] max-w-[300px] px-2 text-[12px] font-mono outline-none text-[var(--text-primary)]"
              />

              {snap.ping.running ? (
                <button
                  type="submit"
                  className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-red-700 dark:text-red-400"
                >
                  <Square size={11} fill="currentColor" />
                  {L('Detener', 'Stop')}
                </button>
              ) : (
                <button
                  type="submit"
                  className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400"
                >
                  <Play size={11} fill="currentColor" />
                  {L('Iniciar Ping', 'Start Ping')}
                </button>
              )}

              <button
                type="button"
                onClick={() => netToolsStore.clearPing()}
                title={L('Limpiar resultados', 'Clear results')}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Trash2 size={11} />
                {L('Limpiar', 'Clear')}
              </button>

              <button
                type="button"
                disabled={snap.ping.replies.length === 0}
                onClick={() => {
                  const lines = snap.ping.replies.map((r) =>
                    r.ok
                      ? `#${r.seq} [${formatTimeStamp(r.timestamp, locale)}] ${L('Respuesta desde', 'Reply from')} ${r.replyIp}: bytes=${r.bytes} ${L('tiempo', 'time')}=${formatMs(r.rttMs)} TTL=${r.ttl}`
                      : `#${r.seq} [${formatTimeStamp(r.timestamp, locale)}] ${r.statusText}`,
                  );
                  copyText(lines.join('\n'), 'ping-copy', L('Log de Ping copiado', 'Ping log copied'));
                }}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                {copiedId === 'ping-copy' ? <Check size={11} /> : <Copy size={11} />}
                {L('Copiar', 'Copy')}
              </button>

              <button
                type="button"
                disabled={snap.ping.replies.length === 0}
                onClick={exportPingCsv}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Download size={11} />
                CSV
              </button>

              {snap.ping.resolvedIp && (
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                    IP: <strong className="text-[var(--text-primary)]">{snap.ping.resolvedIp}</strong>
                    {snap.ping.hostname && snap.ping.hostname !== snap.ping.resolvedIp
                      ? ` (${snap.ping.hostname})`
                      : ''}
                  </span>
                  {renderQuickConnectButtons(snap.ping.resolvedIp, true)}
                </div>
              )}
            </form>

            {/* Detailed options row: Count, Continuous, Interval, Timeout, Size, TTL, Source Address, IPv4/6, DF */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] pt-0.5">
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Count:</span>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  disabled={snap.ping.continuous}
                  value={snap.ping.count}
                  onChange={(e) => netToolsStore.updatePing({ count: Math.max(1, Number(e.target.value) || 1) })}
                  className="win-sunken h-[23px] w-[54px] px-1 text-[11px] font-mono text-center outline-none disabled:opacity-45"
                />
                <label className="flex items-center gap-1 cursor-pointer ml-0.5 select-none">
                  <input
                    type="checkbox"
                    checked={snap.ping.continuous}
                    onChange={(e) => netToolsStore.updatePing({ continuous: e.target.checked })}
                  />
                  <span className="font-bold">{L('Continuo (-t)', 'Continuous (-t)')}</span>
                </label>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Intervalo (ms):', 'Interval (ms):')}</span>
                <input
                  type="number"
                  min={50}
                  max={60000}
                  step={50}
                  value={snap.ping.intervalMs}
                  onChange={(e) => netToolsStore.updatePing({ intervalMs: Number(e.target.value) || 1000 })}
                  className="win-sunken h-[23px] w-[60px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Timeout (ms):</span>
                <input
                  type="number"
                  min={100}
                  max={30000}
                  step={100}
                  value={snap.ping.timeoutMs}
                  onChange={(e) => netToolsStore.updatePing({ timeoutMs: Number(e.target.value) || 2000 })}
                  className="win-sunken h-[23px] w-[60px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Tamaño (B):', 'Size (B):')}</span>
                <input
                  type="number"
                  min={0}
                  max={65500}
                  value={snap.ping.size}
                  onChange={(e) => netToolsStore.updatePing({ size: Math.max(0, Number(e.target.value) || 0) })}
                  className="win-sunken h-[23px] w-[54px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">TTL:</span>
                <input
                  type="number"
                  min={1}
                  max={255}
                  value={snap.ping.ttl}
                  onChange={(e) => netToolsStore.updatePing({ ttl: Number(e.target.value) || 128 })}
                  className="win-sunken h-[23px] w-[46px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Source Address:</span>
                <SourceAddressSelect
                  value={snap.ping.sourceAddress}
                  onChange={(val) => netToolsStore.updatePing({ sourceAddress: val })}
                  interfaces={snap.interfaces}
                  optionStyle={optionStyle}
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">IP:</span>
                <select
                  value={snap.ping.ipVersion}
                  onChange={(e) => netToolsStore.updatePing({ ipVersion: e.target.value as 'auto' | '4' | '6' })}
                  className="win-sunken h-[23px] px-1 text-[11px] outline-none"
                >
                  <option value="auto" style={optionStyle}>
                    Auto
                  </option>
                  <option value="4" style={optionStyle}>
                    IPv4
                  </option>
                  <option value="6" style={optionStyle}>
                    IPv6
                  </option>
                </select>
              </div>

              <label
                className="flex items-center gap-1 cursor-pointer select-none"
                title={L("Don't Fragment (-f): útil para probar MTU de enlace", "Don't Fragment (-f): useful to test link MTU")}
              >
                <input
                  type="checkbox"
                  checked={snap.ping.dontFragment}
                  onChange={(e) => netToolsStore.updatePing({ dontFragment: e.target.checked })}
                />
                <span>{L('No fragmentar (DF)', "Don't fragment (DF)")}</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={snap.ping.resolveHostname}
                  onChange={(e) => netToolsStore.updatePing({ resolveHostname: e.target.checked })}
                />
                <span>{L('Resolver DNS', 'Resolve DNS')}</span>
              </label>
            </div>
          </fieldset>

          {snap.ping.error && (
            <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
              Error: {snap.ping.error}
            </div>
          )}

          {/* LIVE STATS + SPARKLINE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 shrink-0">
            <div className="lg:col-span-7 grid grid-cols-4 sm:grid-cols-7 gap-1">
              {[
                { label: L('Enviados', 'Sent'), val: String(snap.ping.sent), cls: '' },
                { label: L('Recibidos', 'Received'), val: String(snap.ping.received), cls: 'text-emerald-700 dark:text-emerald-400' },
                {
                  label: L('Perdidos', 'Lost'),
                  val: `${snap.ping.lost} (${pingLossPct}%)`,
                  cls:
                    pingLossPct === 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : pingLossPct < 10
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400',
                },
                { label: L('Mínimo', 'Min'), val: snap.ping.received > 0 ? formatMs(snap.ping.minMs) : '—', cls: '' },
                {
                  label: L('Media', 'Avg'),
                  val: snap.ping.received > 0 ? formatMs(snap.ping.avgMs) : '—',
                  cls: snap.ping.received > 0 ? rttColorClass(snap.ping.avgMs) : '',
                },
                { label: L('Máximo', 'Max'), val: snap.ping.received > 0 ? formatMs(snap.ping.maxMs) : '—', cls: '' },
                { label: 'Jitter', val: snap.ping.received > 1 ? formatMs(snap.ping.jitterMs) : '—', cls: '' },
              ].map((stat) => (
                <div key={stat.label} className="win-well px-2 py-1 text-center" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <div className="text-[9.5px] uppercase text-[var(--text-muted)]">{stat.label}</div>
                  <div className={`text-[11.5px] font-mono font-bold ${stat.cls}`}>{stat.val}</div>
                </div>
              ))}
            </div>

            {/* Real-time latency bar sparkline */}
            <div className="lg:col-span-5 win-sunken px-2 py-1 flex flex-col justify-between min-h-[46px]">
              <div className="flex items-center justify-between text-[9.5px] text-[var(--text-muted)]">
                <span>
                  {L(
                    `Gráfico de latencia (últimos ${sparkReplies.length} paquetes)`,
                    `Latency chart (last ${sparkReplies.length} packets)`,
                  )}
                </span>
                <span className="font-mono">
                  {L('Escala máx:', 'Max scale:')} {Math.ceil(sparkMaxMs)} ms
                </span>
              </div>
              <div className="h-[26px] w-full flex items-end gap-[2px] pt-0.5">
                {sparkReplies.length === 0 ? (
                  <div className="w-full h-full flex items-center justify-center text-[10px] text-[var(--text-muted)]">
                    {L('Esperando respuestas ICMP...', 'Waiting for ICMP replies...')}
                  </div>
                ) : (
                  sparkReplies.map((r) => {
                    const hPct = r.ok ? Math.max(12, Math.min(100, Math.round((r.rttMs / sparkMaxMs) * 100))) : 100;
                    const bg = !r.ok
                      ? '#dc2626'
                      : r.rttMs < 35
                        ? '#16a34a'
                        : r.rttMs < 100
                          ? '#d97706'
                          : '#ef4444';
                    return (
                      <div
                        key={r.seq}
                        title={`#${r.seq} — ${r.ok ? formatMs(r.rttMs) : r.statusText} (${formatTimeStamp(r.timestamp, locale)})`}
                        className="flex-1 min-w-[2px] max-w-[10px]"
                        style={{
                          height: `${hPct}%`,
                          backgroundColor: bg,
                          opacity: r.ok ? 0.9 : 0.75,
                        }}
                      />
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* LIVE PING TABLE */}
          <div ref={pingScrollRef} className="win-sunken flex-1 min-h-0 overflow-auto">
            <table className="w-full border-collapse text-[11.5px] font-mono">
              <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                <tr className="border-b" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
                  <th className="text-left px-2 py-1 w-[56px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    Seq
                  </th>
                  <th className="text-left px-2 py-1 w-[82px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Hora', 'Time')}
                  </th>
                  <th className="text-left px-2 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Respuesta desde', 'Reply from')}
                  </th>
                  <th className="text-right px-2 py-1 w-[68px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    Bytes
                  </th>
                  <th className="text-right px-2 py-1 w-[88px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Tiempo', 'Time')}
                  </th>
                  <th className="text-right px-2 py-1 w-[56px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    TTL
                  </th>
                  <th className="text-left px-2 py-1">{L('Estado', 'Status')}</th>
                </tr>
              </thead>
              <tbody>
                {snap.ping.replies.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center font-sans text-xs text-[var(--text-muted)]">
                      {L(
                        'Ingresa un destino y presiona Iniciar Ping (o Enter). Puedes ajustar Count, Continuo, Intervalo, Timeout, Tamaño, TTL, DF y Source Address arriba.',
                        'Enter a target and press Start Ping (or Enter). You can customize Count, Continuous, Interval, Timeout, Size, TTL, DF, and Source Address above.',
                      )}
                    </td>
                  </tr>
                ) : (
                  snap.ping.replies.map((r) => (
                    <tr
                      key={r.seq}
                      className="border-b hover:bg-[var(--bg-hover)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: !r.ok ? 'rgba(220, 38, 38, 0.08)' : undefined,
                      }}
                    >
                      <td className="px-2 py-[3px] text-[var(--text-muted)]">{r.seq}</td>
                      <td className="px-2 py-[3px] text-[var(--text-secondary)]">{formatTimeStamp(r.timestamp, locale)}</td>
                      <td className="px-2 py-[3px] font-bold">{r.replyIp || snap.ping.resolvedIp || snap.ping.target}</td>
                      <td className="px-2 py-[3px] text-right">{r.ok ? r.bytes : '—'}</td>
                      <td className={`px-2 py-[3px] text-right font-bold ${r.ok ? rttColorClass(r.rttMs) : 'text-red-600'}`}>
                        {r.ok ? formatMs(r.rttMs) : '*'}
                      </td>
                      <td className="px-2 py-[3px] text-right" title={ttlHint(r.ttl)}>
                        {r.ok && r.ttl ? r.ttl : '—'}
                      </td>
                      <td className={`px-2 py-[3px] font-sans text-[11px] ${r.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400 font-bold'}`}>
                        {r.ok ? 'OK' : r.statusText}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: TRACERT
         ===================================================================== */}
      {snap.activeTab === 'tracert' && (
        <div className="flex-1 min-h-0 flex flex-col p-2 gap-2 overflow-hidden">
          <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-2 shrink-0">
            <legend className="px-1 text-[10.5px] font-bold">
              {L('Parámetros de Tracert (Traceroute)', 'Tracert Parameters (Traceroute)')}
            </legend>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (snap.tracert.running) netToolsStore.stopTracert();
                else netToolsStore.startTracert();
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              <label className="text-[11px] font-bold shrink-0">{L('Destino:', 'Target:')}</label>
              <input
                type="text"
                value={snap.tracert.target}
                onChange={(e) => netToolsStore.updateTracert({ target: e.target.value })}
                placeholder={L('1.1.1.1, google.com o IP', '1.1.1.1, google.com or IP')}
                className="win-sunken h-[25px] flex-1 min-w-[170px] max-w-[300px] px-2 text-[12px] font-mono outline-none text-[var(--text-primary)]"
              />

              {snap.tracert.running ? (
                <button
                  type="submit"
                  className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-red-700 dark:text-red-400"
                >
                  <Square size={11} fill="currentColor" />
                  {L('Detener', 'Stop')}
                </button>
              ) : (
                <button
                  type="submit"
                  className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400"
                >
                  <Play size={11} fill="currentColor" />
                  {L('Iniciar Tracert', 'Start Tracert')}
                </button>
              )}

              <button
                type="button"
                onClick={() => netToolsStore.clearTracert()}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Trash2 size={11} />
                {L('Limpiar', 'Clear')}
              </button>

              <button
                type="button"
                disabled={snap.tracert.hops.length === 0}
                onClick={() => {
                  const lines = snap.tracert.hops.map((h) => {
                    const ps = h.probes.map((p) => (p.ok ? formatMs(p.rttMs) : '*')).join('  ');
                    return `${String(h.hop).padStart(2, ' ')}  ${(h.ip || '*').padEnd(16, ' ')} ${h.hostname ? `(${h.hostname}) ` : ''}${ps}`;
                  });
                  copyText(lines.join('\n'), 'trace-copy', L('Traza copiada', 'Trace copied'));
                }}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                {copiedId === 'trace-copy' ? <Check size={11} /> : <Copy size={11} />}
                {L('Copiar', 'Copy')}
              </button>

              <button
                type="button"
                disabled={snap.tracert.hops.length === 0}
                onClick={exportTracertCsv}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Download size={11} />
                CSV
              </button>

              {snap.tracert.resolvedIp && (
                <div className="ml-auto text-[10.5px] font-mono text-[var(--text-muted)]">
                  {L('Objetivo:', 'Target:')} <strong className="text-[var(--text-primary)]">{snap.tracert.resolvedIp}</strong>
                  {snap.tracert.reached && (
                    <span className="ml-2 px-1.5 py-0.5 bg-emerald-700 text-white font-sans font-bold text-[9.5px]">
                      {L('TRAZA COMPLETA', 'TRACE COMPLETE')}
                    </span>
                  )}
                </div>
              )}
            </form>

            {/* Detailed Tracert Options */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] pt-0.5">
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Saltos máx:', 'Max hops:')}</span>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={snap.tracert.maxHops}
                  onChange={(e) => netToolsStore.updateTracert({ maxHops: Number(e.target.value) || 30 })}
                  className="win-sunken h-[23px] w-[48px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Count / salto:', 'Probes / hop:')}</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={snap.tracert.probesPerHop}
                  onChange={(e) => netToolsStore.updateTracert({ probesPerHop: Number(e.target.value) || 3 })}
                  className="win-sunken h-[23px] w-[44px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Timeout (ms):</span>
                <input
                  type="number"
                  min={150}
                  max={15000}
                  step={100}
                  value={snap.tracert.timeoutMs}
                  onChange={(e) => netToolsStore.updateTracert({ timeoutMs: Number(e.target.value) || 1500 })}
                  className="win-sunken h-[23px] w-[60px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Tamaño (B):', 'Size (B):')}</span>
                <input
                  type="number"
                  min={0}
                  max={1472}
                  value={snap.tracert.size}
                  onChange={(e) => netToolsStore.updateTracert({ size: Math.max(0, Number(e.target.value) || 0) })}
                  className="win-sunken h-[23px] w-[52px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Source Address:</span>
                <SourceAddressSelect
                  value={snap.tracert.sourceAddress}
                  onChange={(val) => netToolsStore.updateTracert({ sourceAddress: val })}
                  interfaces={snap.interfaces}
                  optionStyle={optionStyle}
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">IP:</span>
                <select
                  value={snap.tracert.ipVersion}
                  onChange={(e) => netToolsStore.updateTracert({ ipVersion: e.target.value as 'auto' | '4' | '6' })}
                  className="win-sunken h-[23px] px-1 text-[11px] outline-none"
                >
                  <option value="auto" style={optionStyle}>
                    Auto
                  </option>
                  <option value="4" style={optionStyle}>
                    IPv4
                  </option>
                  <option value="6" style={optionStyle}>
                    IPv6
                  </option>
                </select>
              </div>

              <label className="flex items-center gap-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={snap.tracert.resolveHostnames}
                  onChange={(e) => netToolsStore.updateTracert({ resolveHostnames: e.target.checked })}
                />
                <span>{L('Resolver nombres (PTR)', 'Resolve hostnames (PTR)')}</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer select-none font-semibold">
                <input
                  type="checkbox"
                  checked={snap.tracert.continuous}
                  onChange={(e) => netToolsStore.updateTracert({ continuous: e.target.checked })}
                />
                <span>{L('Continuo (Loop)', 'Continuous (Loop)')}</span>
              </label>

              {snap.tracert.round > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400">
                  {L(`Ronda #${snap.tracert.round}`, `Round #${snap.tracert.round}`)}
                </span>
              )}
            </div>
          </fieldset>

          {snap.tracert.error && (
            <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
              Error: {snap.tracert.error}
            </div>
          )}

          {/* LIVE TRACERT TABLE */}
          <div className="win-sunken flex-1 min-h-0 overflow-auto">
            <table className="w-full border-collapse text-[11.5px] font-mono">
              <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                <tr className="border-b" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
                  <th className="text-center px-2 py-1 w-[44px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    #
                  </th>
                  <th className="text-left px-2 py-1 w-[140px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Dirección IP', 'IP Address')}
                  </th>
                  <th className="text-left px-2 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    Hostname
                  </th>
                  {Array.from({ length: snap.tracert.probesPerHop }, (_, i) => (
                    <th
                      key={i}
                      className="text-right px-2 py-1 w-[68px] border-r"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      {L(`Sonda ${i + 1}`, `Probe ${i + 1}`)}
                    </th>
                  ))}
                  <th className="text-right px-2 py-1 w-[74px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Media', 'Avg')}
                  </th>
                  <th className="text-right px-2 py-1 w-[62px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    Loss
                  </th>
                  <th className="text-left px-2 py-1 w-[95px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Latencia', 'Latency')}
                  </th>
                  <th className="text-left px-2 py-1 w-[185px]">{L('Acciones', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {snap.tracert.hops.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7 + snap.tracert.probesPerHop}
                      className="p-6 text-center font-sans text-xs text-[var(--text-muted)]"
                    >
                      {L(
                        'Ingresa un destino y presiona Iniciar Tracert. Soporta Source Address IPv4/IPv6, sondas por salto (Count), timeout y resolución PTR asíncrona sin frenar la traza.',
                        'Enter a target and press Start Tracert. Supports IPv4/IPv6 Source Address, probes per hop, timeout, and async PTR resolution without slowing down the trace.',
                      )}
                    </td>
                  </tr>
                ) : (
                  snap.tracert.hops.map((h) => {
                    const barPct = h.avgMs !== null ? Math.max(6, Math.min(100, Math.round((h.avgMs / 200) * 100))) : 0;
                    const barColor =
                      h.avgMs === null ? '#9ca3af' : h.avgMs < 35 ? '#16a34a' : h.avgMs < 100 ? '#d97706' : '#dc2626';
                    return (
                      <tr
                        key={h.hop}
                        className="border-b hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: h.reached ? 'rgba(22, 163, 74, 0.12)' : undefined,
                        }}
                      >
                        <td className="px-2 py-1 text-center font-bold">{h.hop}</td>
                        <td className="px-2 py-1 font-bold">
                          {h.ip ? (
                            <span className="inline-flex items-center gap-1">
                              <span>{h.ip}</span>
                              {h.reached && (
                                <span className="text-[8.5px] px-1 bg-emerald-700 text-white font-sans">
                                  {L('FIN', 'END')}
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">{L('* (Sin respuesta)', '* (No response)')}</span>
                          )}
                        </td>
                        <td className="px-2 py-1 font-sans text-[11px] text-[var(--text-secondary)] truncate max-w-[240px]">
                          {h.hostname || (h.ip ? '—' : '')}
                        </td>
                        {Array.from({ length: snap.tracert.probesPerHop }, (_, i) => {
                          const pr = h.probes[i];
                          return (
                            <td
                              key={i}
                              className={`px-2 py-1 text-right ${pr ? (pr.ok ? rttColorClass(pr.rttMs) : 'text-red-600') : 'text-[var(--text-muted)]'}`}
                            >
                              {!pr ? '…' : pr.ok ? formatMs(pr.rttMs) : '*'}
                            </td>
                          );
                        })}
                        <td className={`px-2 py-1 text-right font-bold ${rttColorClass(h.avgMs)}`}>
                          {formatMs(h.avgMs)}
                        </td>
                        <td
                          className={`px-2 py-1 text-right ${
                            h.lossPct === 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : h.lossPct === 100
                                ? 'text-red-600'
                                : 'text-amber-600'
                          }`}
                        >
                          {h.lossPct}%
                        </td>
                        <td className="px-2 py-1">
                          <div className="w-full h-[9px] bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div className="h-full" style={{ width: `${barPct}%`, backgroundColor: barColor }} />
                          </div>
                        </td>
                        <td className="px-2 py-1 font-sans">
                          {h.ip && (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => netToolsStore.jumpAndRun('ping', h.ip)}
                                title={L(`Hacer Ping a ${h.ip}`, `Ping ${h.ip}`)}
                                className="win-btn h-[19px] px-1 text-[9.5px] font-bold"
                              >
                                Ping
                              </button>
                              {renderQuickConnectButtons(h.ip, true)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2B: WINMTR (CONTINUOUS HOP-BY-HOP PING + TRACEROUTE)
         ===================================================================== */}
      {snap.activeTab === 'winmtr' && (
        <div className="flex-1 min-h-0 flex flex-col p-2 gap-2 overflow-hidden">
          <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-2 shrink-0">
            <legend className="px-1 text-[10.5px] font-bold">
              {L('WinMTR — Traza y Monitoreo Continuo Salto a Salto', 'WinMTR — Continuous Hop-by-Hop Route Monitor')}
            </legend>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (snap.winmtr.running) void netToolsStore.stopWinMtr();
                else void netToolsStore.startWinMtr();
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              <input
                type="text"
                value={snap.winmtr.target}
                onChange={(e) => netToolsStore.updateWinMtr({ target: e.target.value })}
                placeholder={L('Host o IP destino (ej. 8.8.8.8, cloudflare.com)...', 'Target host or IP (e.g. 8.8.8.8)...')}
                className="win-sunken h-[25px] flex-1 min-w-[200px] px-2 text-[11.5px] font-mono outline-none"
              />
              <button
                type="submit"
                className={`win-btn h-[25px] px-3 text-[11px] font-bold flex items-center gap-1.5 ${
                  snap.winmtr.running ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {snap.winmtr.running ? <Square size={11} /> : <Play size={11} />}
                <span>{snap.winmtr.running ? L('Detener', 'Stop') : L('Iniciar WinMTR', 'Start WinMTR')}</span>
              </button>
              <button
                type="button"
                disabled={snap.winmtr.hops.length === 0}
                onClick={() => netToolsStore.resetWinMtrStats()}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1 disabled:opacity-40"
                title={L('Reiniciar contadores manteniendo la ruta', 'Reset counters keeping discovered route')}
              >
                <RefreshCw size={11} />
                <span>{L('Reiniciar', 'Reset')}</span>
              </button>
              <button
                type="button"
                disabled={snap.winmtr.hops.length === 0}
                onClick={() => {
                  const header = '|------------------------------------------------------------------------------------------|\n|                                      WinMTR statistics                                   |\n|                       Host              -   %  | Sent | Recv | Best | Avrg | Wrst | Last |\n|------------------------------------------------|------|------|------|------|------|------|';
                  const lines = snap.winmtr.hops.map((h) => {
                    const host = (h.hostname ? `${h.hostname} (${h.ip})` : h.ip || 'No response from host').slice(0, 44).padEnd(44, ' ');
                    const pct = String(Math.round(h.lossPct)).padStart(4, ' ');
                    const s = String(h.sent).padStart(4, ' ');
                    const r = String(h.received).padStart(4, ' ');
                    const b = (h.bestMs !== null ? String(Math.round(h.bestMs)) : '-').padStart(4, ' ');
                    const a = (h.avgMs !== null ? String(Math.round(h.avgMs)) : '-').padStart(4, ' ');
                    const w = (h.worstMs !== null ? String(Math.round(h.worstMs)) : '-').padStart(4, ' ');
                    const l = (h.lastMs !== null ? String(Math.round(h.lastMs)) : '-').padStart(4, ' ');
                    return `| ${String(h.hop).padStart(2, ' ')} ${host} - ${pct} | ${s} | ${r} | ${b} | ${a} | ${w} | ${l} |`;
                  });
                  const footer = '|________________________________________________|______|______|______|______|______|______|';
                  navigator.clipboard.writeText([header, ...lines, footer].join('\n')).catch(() => {});
                  onNotifyCopy?.(`WinMTR (${snap.winmtr.target})`);
                }}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1 disabled:opacity-40"
              >
                <Copy size={11} />
                <span>{L('Copiar texto', 'Copy text')}</span>
              </button>
              <button
                type="button"
                disabled={snap.winmtr.hops.length === 0}
                onClick={() => {
                  const rows = [
                    'Hop,IP,Hostname,Loss%,Sent,Recv,BestMs,AvgMs,WorstMs,LastMs',
                    ...snap.winmtr.hops.map((h) =>
                      [
                        h.hop,
                        h.ip || '*',
                        `"${(h.hostname || '').replace(/"/g, '""')}"`,
                        h.lossPct,
                        h.sent,
                        h.received,
                        h.bestMs ?? '',
                        h.avgMs ?? '',
                        h.worstMs ?? '',
                        h.lastMs ?? '',
                      ].join(','),
                    ),
                  ];
                  void window.hubAPI.netExportCsv(`winmtr-${snap.winmtr.target.replace(/[^a-zA-Z0-9.-]/g, '_')}.csv`, rows.join('\n'));
                }}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1 disabled:opacity-40"
              >
                <Download size={11} />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => netToolsStore.clearWinMtr()}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Trash2 size={11} />
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Intervalo (ms):', 'Interval (ms):')}</span>
                <input
                  type="number"
                  min={200}
                  max={10000}
                  step={100}
                  value={snap.winmtr.intervalMs}
                  onChange={(e) => netToolsStore.updateWinMtr({ intervalMs: Math.max(200, Number(e.target.value) || 1000) })}
                  className="win-sunken h-[23px] w-[62px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Máx saltos:', 'Max hops:')}</span>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={snap.winmtr.maxHops}
                  onChange={(e) => netToolsStore.updateWinMtr({ maxHops: Math.max(1, Math.min(64, Number(e.target.value) || 30)) })}
                  className="win-sunken h-[23px] w-[46px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Timeout (ms):</span>
                <input
                  type="number"
                  min={200}
                  max={10000}
                  step={100}
                  value={snap.winmtr.timeoutMs}
                  onChange={(e) => netToolsStore.updateWinMtr({ timeoutMs: Math.max(200, Number(e.target.value) || 1500) })}
                  className="win-sunken h-[23px] w-[58px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Source Address:</span>
                <SourceAddressSelect
                  value={snap.winmtr.sourceAddress}
                  onChange={(val) => netToolsStore.updateWinMtr({ sourceAddress: val })}
                  interfaces={snap.interfaces}
                  optionStyle={optionStyle}
                />
              </div>
              <label className="flex items-center gap-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={snap.winmtr.resolveHostnames}
                  onChange={(e) => netToolsStore.updateWinMtr({ resolveHostnames: e.target.checked })}
                />
                <span>{L('Resolver PTR', 'Resolve PTR')}</span>
              </label>
              {snap.winmtr.phase !== 'idle' && (
                <span className="ml-auto px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  {snap.winmtr.phase === 'discovering'
                    ? L('Fase 1/2: Descubriendo saltos…', 'Phase 1/2: Discovering hops…')
                    : L('Fase 2/2: Monitoreo continuo activo', 'Phase 2/2: Live monitoring active')}
                </span>
              )}
            </div>
          </fieldset>

          {snap.winmtr.error && (
            <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
              Error: {snap.winmtr.error}
            </div>
          )}

          <div className="win-sunken flex-1 min-h-0 overflow-auto">
            <table className="w-full border-collapse text-[11.5px] font-mono">
              <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                <tr className="border-b" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
                  <th className="text-center px-2 py-1 w-[40px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>#</th>
                  <th className="text-left px-2 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                    {L('Hostname / IP', 'Hostname / IP')}
                  </th>
                  <th className="text-right px-2 py-1 w-[68px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>Loss %</th>
                  <th className="text-right px-2 py-1 w-[56px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Env', 'Sent')}</th>
                  <th className="text-right px-2 py-1 w-[56px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Rec', 'Recv')}</th>
                  <th className="text-right px-2 py-1 w-[66px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Mejor', 'Best')}</th>
                  <th className="text-right px-2 py-1 w-[66px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Prom', 'Avrg')}</th>
                  <th className="text-right px-2 py-1 w-[66px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Peor', 'Wrst')}</th>
                  <th className="text-right px-2 py-1 w-[66px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Último', 'Last')}</th>
                  <th className="text-left px-2 py-1 w-[132px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>{L('Estado', 'Status')}</th>
                  <th className="text-left px-2 py-1 w-[170px]">{L('Acciones', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {snap.winmtr.hops.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-6 text-center font-sans text-xs text-[var(--text-muted)]">
                      {L(
                        'Ingresa un destino y presiona Iniciar WinMTR para descubrir la ruta y medir pérdida de paquetes y latencia continua en cada salto.',
                        'Enter a target and press Start WinMTR to discover the route and measure continuous packet loss & latency on every hop.',
                      )}
                    </td>
                  </tr>
                ) : (
                  snap.winmtr.hops.map((h) => {
                    const lossColor =
                      h.lossPct === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : h.lossPct < 15
                          ? 'text-amber-700 dark:text-amber-400 font-bold'
                          : 'text-red-700 dark:text-red-400 font-bold';
                    return (
                      <tr
                        key={h.hop}
                        className="border-b hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="text-center px-2 py-1 border-r text-[var(--text-muted)]" style={{ borderColor: 'var(--border-subtle)' }}>
                          {h.hop}
                        </td>
                        <td className="px-2 py-1 border-r truncate max-w-[300px]" style={{ borderColor: 'var(--border-subtle)' }}>
                          {h.ip ? (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold">{h.ip}</span>
                              {h.hostname && h.hostname !== h.ip && (
                                <span className="text-[10.5px] text-[var(--text-muted)] truncate">({h.hostname})</span>
                              )}
                              {h.reached && (
                                <span className="text-[9px] px-1 bg-emerald-600 text-white font-sans font-bold">
                                  {L('DESTINO', 'TARGET')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)] italic">
                              {L('Sin respuesta del salto (*)', 'No response from host (*)')}
                            </span>
                          )}
                        </td>
                        <td className={`text-right px-2 py-1 border-r ${lossColor}`} style={{ borderColor: 'var(--border-subtle)' }}>
                          {h.lossPct}%
                        </td>
                        <td className="text-right px-2 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>{h.sent}</td>
                        <td className="text-right px-2 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>{h.received}</td>
                        <td className={`text-right px-2 py-1 border-r ${rttColorClass(h.bestMs)}`} style={{ borderColor: 'var(--border-subtle)' }}>
                          {formatMs(h.bestMs)}
                        </td>
                        <td className={`text-right px-2 py-1 border-r ${rttColorClass(h.avgMs)}`} style={{ borderColor: 'var(--border-subtle)' }}>
                          {formatMs(h.avgMs)}
                        </td>
                        <td className={`text-right px-2 py-1 border-r ${rttColorClass(h.worstMs)}`} style={{ borderColor: 'var(--border-subtle)' }}>
                          {formatMs(h.worstMs)}
                        </td>
                        <td className={`text-right px-2 py-1 border-r ${rttColorClass(h.lastMs)}`} style={{ borderColor: 'var(--border-subtle)' }}>
                          {formatMs(h.lastMs)}
                        </td>
                        <td className="px-1.5 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {(() => {
                            const hist = h.history || [];
                            const hopMax = Math.max(20, ...hist.filter((x) => x.ok).map((x) => x.rttMs));
                            return (
                              <div
                                className="win-sunken h-[18px] w-[120px] px-[2px] py-[2px] flex items-end gap-[1px] overflow-hidden"
                                title={L(
                                  `Últimas ${hist.length} muestras (verde: OK · rojo: perdido)`,
                                  `Last ${hist.length} samples (green: OK · red: lost)`,
                                )}
                              >
                                {hist.map((pt, idx) => {
                                  const heightPct = pt.ok ? Math.max(22, Math.min(100, Math.round((pt.rttMs / hopMax) * 100))) : 100;
                                  const barColor = !pt.ok
                                    ? '#ef4444'
                                    : pt.rttMs < 35
                                      ? '#22c55e'
                                      : pt.rttMs < 100
                                        ? '#f59e0b'
                                        : '#f97316';
                                  return (
                                    <span
                                      key={idx}
                                      className="flex-1 min-w-[2px] max-w-[4px]"
                                      style={{ height: `${heightPct}%`, backgroundColor: barColor }}
                                    />
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-2 py-1">
                          {h.ip && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => netToolsStore.jumpAndRun('ping', h.ip)}
                                className="win-btn h-[19px] px-1 text-[9.5px] font-bold"
                                title={L(`Hacer Ping a ${h.ip}`, `Ping ${h.ip}`)}
                              >
                                Ping
                              </button>
                              {renderQuickConnectButtons(h.ip, true)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: IP SCAN (ANGRY IP SCANNER STYLE)
         ===================================================================== */}
      {snap.activeTab === 'ipscan' && (
        <div className="flex-1 min-h-0 flex flex-col p-2 gap-2 overflow-hidden">
          <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-2 shrink-0">
            <legend className="px-1 text-[10.5px] font-bold">
              {L('Escáner de Red IP (Estilo Angry IP Scanner)', 'IP Network Scanner (Angry IP Scanner Style)')}
            </legend>

            {/* Range / CIDR + Subnets + Start/Stop */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (snap.ipscan.running) netToolsStore.stopIpScan();
                else netToolsStore.startIpScan();
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              <div className="inline-flex">
                <button
                  type="button"
                  onClick={() => netToolsStore.updateIpScan({ inputMode: 'range' })}
                  className={`win-btn h-[25px] px-2 text-[10.5px] ${
                    snap.ipscan.inputMode === 'range' ? 'win-btn-pressed font-bold' : ''
                  }`}
                >
                  {L('Rango IP', 'IP Range')}
                </button>
                <button
                  type="button"
                  onClick={() => netToolsStore.updateIpScan({ inputMode: 'cidr' })}
                  className={`win-btn h-[25px] px-2 text-[10.5px] ${
                    snap.ipscan.inputMode === 'cidr' ? 'win-btn-pressed font-bold' : ''
                  }`}
                >
                  {L('CIDR / Red', 'CIDR / Net')}
                </button>
              </div>

              {snap.ipscan.inputMode === 'range' ? (
                <>
                  <input
                    type="text"
                    value={snap.ipscan.startIp}
                    onChange={(e) => netToolsStore.updateIpScan({ startIp: e.target.value })}
                    placeholder="192.168.1.1"
                    className="win-sunken h-[25px] w-[122px] px-1.5 text-[11.5px] font-mono outline-none"
                  />
                  <span className="font-bold text-[var(--text-muted)]">→</span>
                  <input
                    type="text"
                    value={snap.ipscan.endIp}
                    onChange={(e) => netToolsStore.updateIpScan({ endIp: e.target.value })}
                    placeholder="192.168.1.254"
                    className="win-sunken h-[25px] w-[122px] px-1.5 text-[11.5px] font-mono outline-none"
                  />
                </>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={snap.ipscan.cidrInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      const parsed = parseCidrToRange(val);
                      netToolsStore.updateIpScan({
                        cidrInput: val,
                        ...(parsed ? { startIp: parsed.startIp, endIp: parsed.endIp } : {}),
                      });
                    }}
                    placeholder="192.168.1.0/24"
                    className="win-sunken h-[25px] w-[150px] px-1.5 text-[11.5px] font-mono outline-none"
                  />
                  {cidrPreview && (
                    <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                      ({cidrPreview.startIp} – {cidrPreview.endIp} · {cidrPreview.count} IPs)
                    </span>
                  )}
                </div>
              )}

              {/* Local subnets quick picker */}
              {ipv4Subnets.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const chosen = ipv4Subnets.find((i) => `${i.name}|${i.address}` === e.target.value);
                    if (chosen && chosen.rangeStart && chosen.rangeEnd) {
                      const oct = chosen.rangeStart.split('.');
                      netToolsStore.updateIpScan({
                        startIp: chosen.rangeStart,
                        endIp: chosen.rangeEnd,
                        cidrInput: oct.length === 4 ? `${oct[0]}.${oct[1]}.${oct[2]}.0/24` : chosen.cidr || '',
                      });
                    }
                  }}
                  title={L(
                    'Rellenar automáticamente con una subred local de tu PC',
                    'Auto-fill with a local subnet from your PC',
                  )}
                  className="win-sunken h-[25px] px-1.5 text-[11px] outline-none max-w-[190px]"
                >
                  <option value="" style={optionStyle}>
                    {L('Mis subredes...', 'My subnets...')}
                  </option>
                  {ipv4Subnets.map((i) => (
                    <option key={`${i.name}-${i.address}`} value={`${i.name}|${i.address}`} style={optionStyle}>
                      {i.name}: {i.rangeStart}–{i.rangeEnd}
                    </option>
                  ))}
                </select>
              )}

              {snap.ipscan.running ? (
                <button
                  type="submit"
                  className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-red-700 dark:text-red-400"
                >
                  <Square size={11} fill="currentColor" />
                  {L('Detener', 'Stop')}
                </button>
              ) : (
                <button
                  type="submit"
                  className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400"
                >
                  <Play size={11} fill="currentColor" />
                  {L('Escanear', 'Scan')}
                </button>
              )}

              <button
                type="button"
                onClick={() => netToolsStore.clearIpScan()}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Trash2 size={11} />
                {L('Limpiar', 'Clear')}
              </button>

              <button
                type="button"
                disabled={snap.ipscan.aliveCount === 0}
                onClick={() => {
                  const aliveIps = filteredScanHosts.filter((h) => h.alive).map((h) => h.ip);
                  copyText(
                    aliveIps.join('\n'),
                    'scan-ips',
                    L(`${aliveIps.length} IPs activas copiadas`, `${aliveIps.length} alive IPs copied`),
                  );
                }}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                {copiedId === 'scan-ips' ? <Check size={11} /> : <Copy size={11} />}
                {L('Copiar IPs', 'Copy IPs')}
              </button>

              <button
                type="button"
                disabled={filteredScanHosts.length === 0}
                onClick={exportIpScanCsv}
                className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
              >
                <Download size={11} />
                CSV
              </button>
            </form>

            {/* Detailed IP Scan parameters */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] pt-0.5">
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Timeout (ms):</span>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  step={100}
                  value={snap.ipscan.timeoutMs}
                  onChange={(e) => netToolsStore.updateIpScan({ timeoutMs: Number(e.target.value) || 600 })}
                  className="win-sunken h-[23px] w-[58px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Count (Pings):</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={snap.ipscan.pingCount}
                  onChange={(e) => netToolsStore.updateIpScan({ pingCount: Number(e.target.value) || 1 })}
                  className="win-sunken h-[23px] w-[42px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Hilos:', 'Threads:')}</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={snap.ipscan.threads}
                  onChange={(e) => netToolsStore.updateIpScan({ threads: Number(e.target.value) || 80 })}
                  className="win-sunken h-[23px] w-[48px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">{L('Tamaño (B):', 'Size (B):')}</span>
                <input
                  type="number"
                  min={0}
                  max={1472}
                  value={snap.ipscan.size}
                  onChange={(e) => netToolsStore.updateIpScan({ size: Math.max(0, Number(e.target.value) || 0) })}
                  className="win-sunken h-[23px] w-[48px] px-1 text-[11px] font-mono text-center outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-secondary)]">Source Address:</span>
                <SourceAddressSelect
                  value={snap.ipscan.sourceAddress}
                  onChange={(val) => netToolsStore.updateIpScan({ sourceAddress: val })}
                  interfaces={snap.interfaces}
                  ipv4Only
                  optionStyle={optionStyle}
                />
              </div>

              <label className="flex items-center gap-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={snap.ipscan.fetchMac}
                  onChange={(e) => netToolsStore.updateIpScan({ fetchMac: e.target.checked })}
                />
                <span>MAC (ARP)</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={snap.ipscan.resolveHostnames}
                  onChange={(e) => netToolsStore.updateIpScan({ resolveHostnames: e.target.checked })}
                />
                <span>Hostname (PTR)</span>
              </label>

              <div className="flex items-center gap-1">
                <label className="flex items-center gap-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={snap.ipscan.scanPortsEnabled}
                    onChange={(e) => netToolsStore.updateIpScan({ scanPortsEnabled: e.target.checked })}
                  />
                  <span>{L('Puertos TCP:', 'TCP Ports:')}</span>
                </label>
                <input
                  type="text"
                  disabled={!snap.ipscan.scanPortsEnabled}
                  value={snap.ipscan.portsCsv}
                  onChange={(e) => netToolsStore.updateIpScan({ portsCsv: e.target.value })}
                  placeholder="22,80,443,8291"
                  className="win-sunken h-[23px] w-[165px] px-1.5 text-[11px] font-mono outline-none disabled:opacity-45"
                />
                <input
                  type="number"
                  min={80}
                  max={5000}
                  step={50}
                  disabled={!snap.ipscan.scanPortsEnabled}
                  value={snap.ipscan.portTimeoutMs}
                  onChange={(e) => netToolsStore.updateIpScan({ portTimeoutMs: Number(e.target.value) || 350 })}
                  title={L('Timeout de puerto TCP en ms', 'TCP port timeout in ms')}
                  className="win-sunken h-[23px] w-[50px] px-1 text-[10.5px] font-mono text-center outline-none disabled:opacity-45"
                />
                <span className="text-[10px] text-[var(--text-muted)]">ms</span>
              </div>

              {snap.ipscan.scanPortsEnabled && (
                <label
                  className="flex items-center gap-1 cursor-pointer select-none"
                  title={L(
                    'Detecta equipos con firewall que bloquean ICMP Ping pero responden TCP (más lento)',
                    'Detects hosts with firewalls blocking ICMP Ping that respond on TCP (slower)',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={snap.ipscan.scanDeadPorts}
                    onChange={(e) => netToolsStore.updateIpScan({ scanDeadPorts: e.target.checked })}
                  />
                  <span>{L('TCP sin Ping', 'TCP without Ping')}</span>
                </label>
              )}
            </div>
          </fieldset>

          {snap.ipscan.error && (
            <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
              Error: {snap.ipscan.error}
            </div>
          )}

          {/* PROGRESS BAR + FILTER TOOLBAR */}
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <div className="win-sunken flex-1 h-[20px] relative overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${scanPct}%`,
                    backgroundColor: snap.ipscan.running ? 'var(--accent)' : '#16a34a',
                    opacity: 0.85,
                  }}
                />
                <div className="absolute inset-0 flex items-center justify-center text-[10.5px] font-bold mix-blend-normal">
                  <span
                    className="px-1.5"
                    style={{
                      color: scanPct > 48 ? '#ffffff' : 'var(--text-primary)',
                      textShadow: scanPct > 48 ? '0 1px 2px rgba(0,0,0,0.65)' : 'none',
                    }}
                  >
                    {snap.ipscan.total > 0
                      ? `${snap.ipscan.scanned} / ${snap.ipscan.total} (${scanPct}%) · ${L('Activos', 'Alive')}: ${snap.ipscan.aliveCount}${
                          snap.ipscan.elapsedMs > 0 ? ` · ${(snap.ipscan.elapsedMs / 1000).toFixed(1)}s` : ''
                        }`
                      : L('Listo para escanear rango IP', 'Ready to scan IP range')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['alive', `${L('Activos', 'Alive')} (${snap.ipscan.aliveCount})`],
                  ['ports', `${L('Con puertos', 'With ports')} (${snap.ipscan.hosts.filter((h) => h.openPorts.length > 0).length})`],
                  ['all', `${L('Todos', 'All')} (${snap.ipscan.hosts.length})`],
                ] as Array<['alive' | 'ports' | 'all', string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => netToolsStore.updateIpScan({ filterMode: mode })}
                  className={`win-btn h-[22px] px-2 text-[10.5px] ${
                    snap.ipscan.filterMode === mode ? 'win-btn-pressed font-bold' : ''
                  }`}
                >
                  {label}
                </button>
              ))}

              <div className="win-sunken h-[22px] px-1.5 flex items-center gap-1">
                <Search size={11} className="text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={snap.ipscan.searchQuery}
                  onChange={(e) => netToolsStore.updateIpScan({ searchQuery: e.target.value })}
                  placeholder={L('Filtrar IP, MAC, puerto...', 'Filter IP, MAC, port...')}
                  className="bg-transparent text-[11px] outline-none w-[145px]"
                />
              </div>
            </div>
          </div>

          {/* ANGRY IP SCANNER RESULTS TABLE */}
          <div className="win-sunken flex-1 min-h-0 overflow-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                <tr className="border-b select-none" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
                  {(
                    [
                      ['status', L('Est.', 'St.'), 'w-[42px] text-center'],
                      ['ip', 'IP', 'w-[122px] text-left'],
                      ['rtt', 'Ping', 'w-[78px] text-right'],
                      ['ttl', 'TTL', 'w-[46px] text-right'],
                      ['hostname', 'Hostname', 'text-left'],
                      ['mac', L('MAC / Fabricante', 'MAC / Vendor'), 'w-[185px] text-left'],
                      ['ports', L('Puertos Abiertos', 'Open Ports'), 'w-[190px] text-left'],
                    ] as Array<[typeof snap.ipscan.sortBy, string, string]>
                  ).map(([col, label, cls]) => (
                    <th
                      key={col}
                      onClick={() => toggleScanSort(col)}
                      className={`px-2 py-1 border-r cursor-pointer hover:bg-[var(--bg-hover)] ${cls}`}
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="inline-flex items-center gap-0.5">
                        {label}
                        {snap.ipscan.sortBy === col &&
                          (snap.ipscan.sortDir === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />)}
                      </span>
                    </th>
                  ))}
                  <th className="px-2 py-1 text-left w-[225px]">{L('Acciones rápidas', 'Quick actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredScanHosts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-xs text-[var(--text-muted)]">
                      {snap.ipscan.running
                        ? L('Escaneando direcciones en paralelo...', 'Scanning addresses in parallel...')
                        : snap.ipscan.hosts.length > 0
                          ? L('No hay equipos que coincidan con el filtro seleccionado.', 'No hosts match the selected filter.')
                          : L(
                              'Elige una subred o rango IP y presiona Escanear. Detecta equipos activos, latencia, TTL, Hostname, MAC/Fabricante y puertos abiertos (8291 WinBox, 22 SSH, 80/443 Web, etc.).',
                              'Pick a subnet or IP range and click Scan. Detects alive hosts, latency, TTL, Hostname, MAC/Vendor, and open ports (8291 WinBox, 22 SSH, 80/443 Web, etc.).',
                            )}
                    </td>
                  </tr>
                ) : (
                  filteredScanHosts.map((h) => {
                    const ledColor = !h.alive
                      ? '#9ca3af'
                      : h.openPorts.length > 0
                        ? '#2563eb'
                        : '#16a34a';
                    return (
                      <tr
                        key={h.ip}
                        className="border-b hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          opacity: h.alive ? 1 : 0.62,
                        }}
                      >
                        <td className="px-2 py-[4px] text-center">
                          <span
                            title={
                              !h.alive
                                ? L('Sin respuesta', 'No response')
                                : h.openPorts.length > 0
                                  ? L('Activo con puertos abiertos', 'Alive with open ports')
                                  : L('Activo (ICMP)', 'Alive (ICMP)')
                            }
                            className="inline-block w-[10px] h-[10px] rounded-full border border-black/40"
                            style={{ backgroundColor: ledColor }}
                          />
                        </td>
                        <td className="px-2 py-[4px] font-mono font-bold">
                          <button
                            type="button"
                            onClick={() => copyText(h.ip, `ip-${h.ip}`, L(`IP ${h.ip} copiada`, `IP ${h.ip} copied`))}
                            title={L('Clic para copiar IP', 'Click to copy IP')}
                            className="hover:underline cursor-pointer"
                          >
                            {h.ip}
                          </button>
                        </td>
                        <td className={`px-2 py-[4px] font-mono text-right font-bold ${rttColorClass(h.alive ? h.rttMs : -1)}`}>
                          {h.alive && h.rttMs >= 0 ? (
                            <span title={L(`Paquetes recibidos: ${h.packets}`, `Packets received: ${h.packets}`)}>
                              {formatMs(h.rttMs)}
                            </span>
                          ) : h.alive ? (
                            <span className="text-sky-600 dark:text-sky-400">TCP</span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2 py-[4px] font-mono text-right text-[var(--text-secondary)]" title={ttlHint(h.ttl)}>
                          {h.ttl || '—'}
                        </td>
                        <td className="px-2 py-[4px] truncate max-w-[200px]" title={h.hostname}>
                          {h.hostname || <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        <td className="px-2 py-[4px] font-mono text-[10.5px]">
                          {h.mac ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              <button
                                type="button"
                                onClick={() => netToolsStore.jumpAndRun('macvendor', h.mac)}
                                title={L('Ver detalle completo en MAC Vendor', 'View full details in MAC Vendor')}
                                className="hover:underline cursor-pointer"
                              >
                                {h.mac}
                              </button>
                              {h.vendor && (
                                <span
                                  className="font-sans text-[9.5px] font-bold px-1"
                                  style={{
                                    backgroundColor: 'var(--accent-soft)',
                                    color: 'var(--accent)',
                                  }}
                                >
                                  {h.vendor}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="px-2 py-[4px]">
                          {h.openPorts.length > 0 ? (
                            <div className="flex flex-wrap gap-0.5">
                              {h.openPorts.map((port) => (
                                <button
                                  key={port}
                                  type="button"
                                  onClick={() => handleOpenPortAction(h.ip, port)}
                                  title={
                                    port === 8291
                                      ? L(`Abrir ${h.ip} en WinBox`, `Open ${h.ip} in WinBox`)
                                      : port === 22
                                        ? L(`Abrir ${h.ip} por SSH`, `Open ${h.ip} via SSH`)
                                        : port === 23
                                          ? L(`Abrir ${h.ip} por Telnet`, `Open ${h.ip} via Telnet`)
                                          : port === 80 || port === 443 || port === 8080 || port === 8443
                                            ? L(`Abrir interfaz Web en puerto ${port}`, `Open Web UI on port ${port}`)
                                            : L(`Copiar ${h.ip}:${port}`, `Copy ${h.ip}:${port}`)
                                  }
                                  className="px-1 py-[1px] font-mono text-[10px] font-bold border cursor-pointer hover:opacity-85"
                                  style={{
                                    backgroundColor:
                                      port === 8291
                                        ? 'rgba(37, 99, 235, 0.16)'
                                        : port === 22 || port === 23
                                          ? 'rgba(234, 88, 12, 0.16)'
                                          : 'rgba(22, 163, 74, 0.16)',
                                    borderColor: 'var(--border-subtle)',
                                  }}
                                >
                                  {port}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="px-2 py-[4px]">
                          <div className="flex items-center gap-0.5 flex-wrap">
                            {renderQuickConnectButtons(h.ip, true)}
                            <button
                              type="button"
                              onClick={() => netToolsStore.jumpAndRun('ping', h.ip)}
                              title={L(`Hacer Ping a ${h.ip}`, `Ping ${h.ip}`)}
                              className="win-btn h-[19px] px-1 text-[9.5px]"
                            >
                              Ping
                            </button>
                            <button
                              type="button"
                              onClick={() => netToolsStore.jumpAndRun('tracert', h.ip)}
                              title={L(`Hacer Tracert a ${h.ip}`, `Tracert ${h.ip}`)}
                              className="win-btn h-[19px] px-1 text-[9.5px]"
                            >
                              Trace
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: TCP PORT CHECKER + DNS LOOKUP
         ===================================================================== */}
      {snap.activeTab === 'dns-ports' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 p-2 overflow-hidden">
          {/* LEFT: TCP PORT SCANNER */}
          <div className="lg:col-span-7 min-h-0 flex flex-col gap-2 overflow-hidden">
            <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-1.5 shrink-0">
              <legend className="px-1 text-[10.5px] font-bold">{L('Escáner de Puertos TCP', 'TCP Port Scanner')}</legend>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (snap.portscan.running) netToolsStore.stopPortScan();
                  else netToolsStore.startPortScan();
                }}
                className="flex flex-wrap items-center gap-1.5"
              >
                <input
                  type="text"
                  value={snap.portscan.target}
                  onChange={(e) => netToolsStore.updatePortScan({ target: e.target.value })}
                  placeholder={L('IP o dominio', 'IP or domain')}
                  className="win-sunken h-[24px] w-[155px] px-1.5 text-[11.5px] font-mono outline-none"
                />
                <input
                  type="text"
                  value={snap.portscan.portsCsv}
                  onChange={(e) => netToolsStore.updatePortScan({ portsCsv: e.target.value })}
                  placeholder={L('22,80,443,8291 o 8000-8010', '22,80,443,8291 or 8000-8010')}
                  className="win-sunken h-[24px] flex-1 min-w-[150px] px-1.5 text-[11px] font-mono outline-none"
                />
                {snap.portscan.running ? (
                  <button
                    type="submit"
                    className="win-btn h-[24px] px-2.5 text-[11px] font-bold flex items-center gap-1 text-red-700 dark:text-red-400"
                  >
                    <Square size={10} fill="currentColor" />
                    {L('Detener', 'Stop')}
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="win-btn h-[24px] px-2.5 text-[11px] font-bold flex items-center gap-1 text-emerald-800 dark:text-emerald-400"
                  >
                    <Play size={10} fill="currentColor" />
                    {L('Probar', 'Test')}
                  </button>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px]">
                <div className="flex items-center gap-1">
                  <span className="text-[var(--text-secondary)]">Timeout (ms):</span>
                  <input
                    type="number"
                    min={100}
                    max={15000}
                    step={100}
                    value={snap.portscan.timeoutMs}
                    onChange={(e) => netToolsStore.updatePortScan({ timeoutMs: Number(e.target.value) || 1200 })}
                    className="win-sunken h-[22px] w-[54px] px-1 text-[10.5px] font-mono text-center outline-none"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[var(--text-secondary)]">Source:</span>
                  <SourceAddressSelect
                    value={snap.portscan.sourceAddress}
                    onChange={(val) => netToolsStore.updatePortScan({ sourceAddress: val })}
                    interfaces={snap.interfaces}
                    optionStyle={optionStyle}
                  />
                </div>
                <label className="flex items-center gap-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={snap.portscan.grabBanner}
                    onChange={(e) => netToolsStore.updatePortScan({ grabBanner: e.target.checked })}
                  />
                  <span>{L('Leer banner', 'Grab banner')}</span>
                </label>
                <div className="flex items-center gap-1 ml-auto">
                  <button
                    type="button"
                    onClick={() =>
                      netToolsStore.updatePortScan({
                        portsCsv: '21,22,23,53,80,443,161,179,1812,2000,3389,8080,8291,8443,8728,8729',
                      })
                    }
                    className="win-btn h-[20px] px-1.5 text-[10px]"
                  >
                    {L('Preset ISP/MikroTik', 'ISP/MikroTik Preset')}
                  </button>
                  <button
                    type="button"
                    onClick={() => netToolsStore.updatePortScan({ portsCsv: '80,443,3000,8000,8006,8080,8443,9090' })}
                    className="win-btn h-[20px] px-1.5 text-[10px]"
                  >
                    Web
                  </button>
                </div>
              </div>
            </fieldset>

            {snap.portscan.error && (
              <div className="win-raised px-2 py-1 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
                {snap.portscan.error}
              </div>
            )}

            <div className="win-sunken flex-1 min-h-0 overflow-auto">
              <table className="w-full border-collapse text-[11px] font-mono">
                <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <tr className="border-b" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
                    <th className="text-left px-2 py-1 w-[64px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                      {L('Puerto', 'Port')}
                    </th>
                    <th className="text-left px-2 py-1 w-[84px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                      {L('Estado', 'State')}
                    </th>
                    <th className="text-left px-2 py-1 w-[110px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                      {L('Servicio', 'Service')}
                    </th>
                    <th className="text-right px-2 py-1 w-[68px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                      {L('Latencia', 'Latency')}
                    </th>
                    <th className="text-left px-2 py-1">{L('Banner / Acción', 'Banner / Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.portscan.results.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-5 text-center font-sans text-xs text-[var(--text-muted)]">
                        {lang === 'en' ? (
                          <>
                            Check specific TCP ports or ranges (e.g. <code>8000-8010</code>) with banner grabbing and
                            Source Address.
                          </>
                        ) : (
                          <>
                            Verifica puertos TCP específicos o rangos (ej. <code>8000-8010</code>) con lectura de banner y
                            Source Address.
                          </>
                        )}
                      </td>
                    </tr>
                  ) : (
                    snap.portscan.results.map((r) => (
                      <tr
                        key={r.port}
                        className="border-b hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: r.state === 'open' ? 'rgba(22, 163, 74, 0.1)' : undefined,
                        }}
                      >
                        <td className="px-2 py-1 font-bold">{r.port}</td>
                        <td
                          className={`px-2 py-1 font-sans font-bold text-[10.5px] ${
                            r.state === 'open'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.state === 'closed'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {r.state === 'open'
                            ? L('ABIERTO', 'OPEN')
                            : r.state === 'closed'
                              ? L('CERRADO', 'CLOSED')
                              : 'TIMEOUT'}
                        </td>
                        <td className="px-2 py-1 font-sans">{r.service || '—'}</td>
                        <td className="px-2 py-1 text-right">{formatMs(r.rttMs)}</td>
                        <td className="px-2 py-1 flex items-center justify-between gap-2">
                          <span className="truncate text-[10.5px] text-[var(--text-secondary)]" title={r.banner}>
                            {r.banner || '—'}
                          </span>
                          {r.state === 'open' && snap.portscan.resolvedIp && (
                            <button
                              type="button"
                              onClick={() => handleOpenPortAction(snap.portscan.resolvedIp, r.port)}
                              className="win-btn h-[18px] px-1.5 font-sans text-[9.5px] font-bold shrink-0"
                            >
                              {L('Abrir', 'Open')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT: DNS LOOKUP */}
          <div className="lg:col-span-5 min-h-0 flex flex-col gap-2 overflow-hidden">
            <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-1.5 shrink-0">
              <legend className="px-1 text-[10.5px] font-bold">{L('Consulta DNS (NSLookup / PTR)', 'DNS Lookup (NSLookup / PTR)')}</legend>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  netToolsStore.runDns();
                }}
                className="flex flex-wrap items-center gap-1.5"
              >
                <input
                  type="text"
                  value={snap.dns.target}
                  onChange={(e) => netToolsStore.updateDns({ target: e.target.value })}
                  placeholder={L('dominio.com o IP (PTR)', 'domain.com or IP (PTR)')}
                  className="win-sunken h-[24px] flex-1 min-w-[130px] px-1.5 text-[11.5px] font-mono outline-none"
                />
                <select
                  value={snap.dns.recordType}
                  onChange={(e) =>
                    netToolsStore.updateDns({
                      recordType: e.target.value as typeof snap.dns.recordType,
                    })
                  }
                  className="win-sunken h-[24px] px-1 text-[11px] font-mono outline-none"
                >
                  {(['ALL', 'A', 'AAAA', 'PTR', 'CNAME', 'MX', 'NS', 'TXT', 'SOA'] as const).map((t) => (
                    <option key={t} value={t} style={optionStyle}>
                      {t}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={snap.dns.loading}
                  className="win-btn h-[24px] px-2.5 text-[11px] font-bold flex items-center gap-1"
                >
                  <Globe size={11} />
                  {snap.dns.loading ? '...' : L('Consultar', 'Query')}
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                <span className="text-[var(--text-secondary)]">DNS:</span>
                <input
                  type="text"
                  value={snap.dns.dnsServer}
                  onChange={(e) => netToolsStore.updateDns({ dnsServer: e.target.value })}
                  placeholder={L('Sistema (default)', 'System (default)')}
                  className="win-sunken h-[22px] w-[115px] px-1.5 text-[10.5px] font-mono outline-none"
                />
                {['', '1.1.1.1', '8.8.8.8', '9.9.9.9'].map((srv) => (
                  <button
                    key={srv || 'sys'}
                    type="button"
                    onClick={() => netToolsStore.updateDns({ dnsServer: srv })}
                    className={`win-btn h-[20px] px-1.5 text-[10px] font-mono ${
                      snap.dns.dnsServer === srv ? 'win-btn-pressed font-bold' : ''
                    }`}
                  >
                    {srv || L('Sistema', 'System')}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="win-sunken flex-1 min-h-0 overflow-auto p-2 space-y-1.5">
              {!snap.dns.result ? (
                <div className="p-4 text-center text-xs text-[var(--text-muted)]">
                  {L(
                    'Consulta registros A, AAAA, MX, NS, TXT, CNAME, SOA o resolución inversa PTR de una IP.',
                    'Query A, AAAA, MX, NS, TXT, CNAME, SOA records or reverse PTR resolution for an IP.',
                  )}
                </div>
              ) : !snap.dns.result.ok ? (
                <div className="p-2 text-xs font-bold text-red-700 dark:text-red-400">
                  {snap.dns.result.error}
                </div>
              ) : (
                <>
                  <div className="text-[10.5px] text-[var(--text-muted)] flex items-center justify-between border-b pb-1" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span>
                      {L('Servidor:', 'Server:')} <strong className="font-mono text-[var(--text-primary)]">{snap.dns.result.dnsServer}</strong>
                    </span>
                    <span className="font-mono">{snap.dns.result.elapsedMs} ms</span>
                  </div>
                  <div className="space-y-1">
                    {snap.dns.result.records.map((rec, i) => (
                      <div
                        key={`${rec.type}-${rec.value}-${i}`}
                        className="flex items-center justify-between gap-2 px-1.5 py-1 border-b text-[11px]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className="font-mono font-bold text-[10px] px-1 shrink-0"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            {rec.type}
                          </span>
                          <span className="font-mono break-all">{rec.value}</span>
                          {rec.extra && <span className="text-[10px] text-[var(--text-muted)] shrink-0">{rec.extra}</span>}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {(rec.type === 'A' || rec.type === 'AAAA') && (
                            <button
                              type="button"
                              onClick={() => netToolsStore.jumpAndRun('ping', rec.value)}
                              className="win-btn h-[18px] px-1 text-[9.5px] font-bold"
                            >
                              Ping
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copyText(rec.value, `dns-${i}`, L(`${rec.value} copiado`, `${rec.value} copied`))}
                            className="win-btn h-[18px] px-1 text-[9.5px]"
                          >
                            {copiedId === `dns-${i}` ? <Check size={9} /> : <Copy size={9} />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 5: WHOIS IP
         ===================================================================== */}
      {snap.activeTab === 'whois' && (
        <div className="flex-1 min-h-0 flex flex-col p-2 gap-2 overflow-hidden">
          <fieldset className="win-groupbox px-2.5 pb-2 pt-1 shrink-0">
            <legend className="px-1 text-[10.5px] font-bold">
              {L(
                'Whois IP / Bloque CIDR / ASN (LACNIC, ARIN, RIPE, APNIC, RDAP)',
                'IP Whois / CIDR Block / ASN (LACNIC, ARIN, RIPE, APNIC, RDAP)',
              )}
            </legend>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                netToolsStore.runWhois();
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              <label className="text-[11px] font-bold shrink-0">{L('IP / Dominio:', 'IP / Domain:')}</label>
              <input
                type="text"
                value={snap.whois.target}
                onChange={(e) => netToolsStore.updateWhois({ target: e.target.value })}
                placeholder={L('1.1.1.1, 179.43.x.x o dominio.com', '1.1.1.1, 179.43.x.x or domain.com')}
                className="win-sunken h-[25px] flex-1 min-w-[180px] max-w-[320px] px-2 text-[12px] font-mono outline-none"
              />
              <button
                type="submit"
                disabled={snap.whois.loading}
                className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400"
              >
                <FileSearch size={12} />
                {snap.whois.loading ? L('Consultando...', 'Querying...') : L('Consultar Whois', 'Query Whois')}
              </button>
              <button
                type="button"
                disabled={snap.whois.loading}
                onClick={() => netToolsStore.fillMyPublicIpFor('whois')}
                className="win-btn h-[25px] px-2 text-[11px]"
                title={L('Detectar y consultar tu IP pública actual', 'Detect and query your current public IP')}
              >
                {L('Mi IP pública', 'My Public IP')}
              </button>
              {snap.whois.result?.resolvedIp && (
                <>
                  <button
                    type="button"
                    onClick={() => netToolsStore.jumpAndRun('ipcheck', snap.whois.result!.resolvedIp!)}
                    className="win-btn h-[25px] px-2 text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1"
                  >
                    <ShieldAlert size={11} />
                    {L('Verificar Blacklist', 'Check Blacklist')}
                  </button>
                  <button
                    type="button"
                    onClick={() => netToolsStore.jumpAndRun('ping', snap.whois.result!.resolvedIp!)}
                    className="win-btn h-[25px] px-2 text-[11px]"
                  >
                    Ping
                  </button>
                  <button
                    type="button"
                    onClick={() => netToolsStore.jumpAndRun('tracert', snap.whois.result!.resolvedIp!)}
                    className="win-btn h-[25px] px-2 text-[11px]"
                  >
                    Tracert
                  </button>
                </>
              )}
              {snap.whois.result?.rawText && (
                <>
                  <button
                    type="button"
                    onClick={() => copyText(snap.whois.result!.rawText, 'whois-copy', L('Registro WHOIS copiado', 'WHOIS record copied'))}
                    className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1 ml-auto"
                  >
                    {copiedId === 'whois-copy' ? <Check size={11} /> : <Copy size={11} />}
                    {L('Copiar', 'Copy')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.hubAPI.netExportCsv(
                        `whois-${snap.whois.result!.query.replace(/[^a-z0-9.-]/gi, '_')}.txt`,
                        snap.whois.result!.rawText,
                      )
                    }
                    className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1"
                  >
                    <Download size={11} />
                    {L('Guardar', 'Save')}
                  </button>
                </>
              )}
            </form>
          </fieldset>

          {snap.whois.result?.error && (
            <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
              {snap.whois.result.error}
            </div>
          )}

          {snap.whois.result?.ok && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 shrink-0">
              {[
                { label: L('IP / Bloque CIDR', 'IP / CIDR Block'), val: snap.whois.result.cidr || snap.whois.result.resolvedIp || '—', mono: true },
                { label: L('ISP / Organización', 'ISP / Organization'), val: snap.whois.result.isp || snap.whois.result.org || '—' },
                { label: 'ASN', val: snap.whois.result.asn || '—', mono: true },
                {
                  label: L('Ubicación', 'Location'),
                  val: [snap.whois.result.city, snap.whois.result.region, snap.whois.result.country]
                    .filter(Boolean)
                    .join(', ') || '—',
                },
                { label: L('RIR / Servidor', 'RIR / Server'), val: snap.whois.result.rir || snap.whois.result.whoisServer || '—' },
                { label: L('Contacto Abuse', 'Abuse Contact'), val: snap.whois.result.abuseEmail || '—', mono: true },
              ].map((card) => (
                <div
                  key={card.label}
                  className="win-well px-2 py-1.5 min-w-0"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="text-[9.5px] uppercase text-[var(--text-muted)]">{card.label}</div>
                  <div
                    className={`text-[11px] font-bold truncate ${card.mono ? 'font-mono' : ''}`}
                    title={card.val}
                  >
                    {card.val}
                  </div>
                </div>
              ))}
            </div>
          )}

          {snap.whois.result?.ok && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] shrink-0">
              {snap.whois.result.netname && (
                <span className="win-well px-2 py-0.5 font-mono">
                  NetName: <strong>{snap.whois.result.netname}</strong>
                </span>
              )}
              {snap.whois.result.reverseDns && (
                <span className="win-well px-2 py-0.5 font-mono">
                  PTR: <strong>{snap.whois.result.reverseDns}</strong>
                </span>
              )}
              {snap.whois.result.created && (
                <span className="win-well px-2 py-0.5">
                  {L('Alta:', 'Created:')} <strong>{snap.whois.result.created}</strong>
                </span>
              )}
              {snap.whois.result.updated && (
                <span className="win-well px-2 py-0.5">
                  {L('Actualizado:', 'Updated:')} <strong>{snap.whois.result.updated}</strong>
                </span>
              )}
              {snap.whois.result.proxy && (
                <span className="px-1.5 py-0.5 bg-amber-600 text-white font-bold">PROXY / VPN</span>
              )}
              {snap.whois.result.hosting && (
                <span className="px-1.5 py-0.5 bg-sky-700 text-white font-bold">DATACENTER / HOSTING</span>
              )}
              {snap.whois.result.mobile && (
                <span className="px-1.5 py-0.5 bg-violet-700 text-white font-bold">{L('RED MÓVIL', 'MOBILE NETWORK')}</span>
              )}
              <span className="ml-auto text-[10px] font-mono text-[var(--text-muted)]">
                {snap.whois.result.elapsedMs} ms
              </span>
            </div>
          )}

          <div className="win-sunken flex-1 min-h-0 overflow-auto p-2.5">
            {!snap.whois.result ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                {lang === 'en' ? (
                  <>
                    Enter a public IP (or click <strong>My Public IP</strong>) to query{' '}
                    <strong>LACNIC / ARIN / RIPE / APNIC</strong> directly via port 43 and RDAP.
                  </>
                ) : (
                  <>
                    Ingresa una IP pública (o haz clic en <strong>Mi IP pública</strong>) para consultar directamente a{' '}
                    <strong>LACNIC / ARIN / RIPE / APNIC</strong> por puerto 43 y RDAP.
                  </>
                )}
              </div>
            ) : (
              <pre className="m-0 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                {snap.whois.result.rawText || L('Sin registro raw disponible.', 'No raw record available.')}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 6: VERIFICADOR DE IPS (BLACKLIST / BANEOS / FLAGS)
         ===================================================================== */}
      {snap.activeTab === 'ipcheck' && (
        <div className="flex-1 min-h-0 flex flex-col p-2 gap-2 overflow-hidden">
          <fieldset className="win-groupbox px-2.5 pb-2 pt-1 shrink-0">
            <legend className="px-1 text-[10.5px] font-bold">
              {L(
                'Verificador de IPs — Listas Negras Nacionales/Internacionales, Correo (Outlook/Microsoft/Gmail), Streaming y Bancos',
                'IP Checker — Regional & International Blacklists, Mail (Outlook/Microsoft/Gmail), Streaming & Banks',
              )}
            </legend>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                netToolsStore.runIpCheck();
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              <label className="text-[11px] font-bold shrink-0">{L('IP pública / Dominio:', 'Public IP / Domain:')}</label>
              <input
                type="text"
                value={snap.ipcheck.target}
                onChange={(e) => netToolsStore.updateIpCheck({ target: e.target.value })}
                placeholder={L('Ej. 179.43.x.x o 8.8.8.8', 'e.g. 179.43.x.x or 8.8.8.8')}
                className="win-sunken h-[25px] flex-1 min-w-[180px] max-w-[310px] px-2 text-[12px] font-mono outline-none"
              />
              <button
                type="submit"
                disabled={snap.ipcheck.loading}
                className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400"
              >
                <ShieldCheck size={12} />
                {snap.ipcheck.loading
                  ? L('Verificando listas y proveedores...', 'Checking lists & providers...')
                  : L('Verificar IP', 'Check IP')}
              </button>
              <button
                type="button"
                disabled={snap.ipcheck.loading}
                onClick={() => netToolsStore.fillMyPublicIpFor('ipcheck')}
                className="win-btn h-[25px] px-2 text-[11px]"
              >
                {L('Mi IP pública', 'My Public IP')}
              </button>
              {snap.ipcheck.result?.ip && (
                <>
                  <button
                    type="button"
                    onClick={() => netToolsStore.jumpAndRun('whois', snap.ipcheck.result!.ip)}
                    className="win-btn h-[25px] px-2 text-[11px]"
                  >
                    Whois
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const r = snap.ipcheck.result!;
                      const header = L(
                        'Lista,Region,Zona DNSBL,Categoria,Estado,Codigo,Motivo,Tiempo (ms)',
                        'List,Region,DNSBL Zone,Category,Status,Code,Reason,Time (ms)',
                      );
                      const rows = r.blacklists.map((b) =>
                        [b.name, b.region || 'Global', b.zone, b.category, b.status, b.returnCode || '', b.reason || '', b.ms]
                          .map(csvCell)
                          .join(','),
                      );
                      const provSection =
                        r.providers && r.providers.length > 0
                          ? [
                              '',
                              L(
                                'Proveedor Internacional,Categoria,Region,Veredicto,Riesgo %,Metodo,Motivos,URL Oficial',
                                'International Provider,Category,Region,Verdict,Risk %,Method,Reasons,Official URL',
                              ),
                              ...r.providers.map((p) =>
                                [
                                  p.name,
                                  p.category,
                                  p.region,
                                  p.verdict,
                                  p.riskScore,
                                  p.method,
                                  p.reasons.join(' | '),
                                  p.checkUrl || '',
                                ]
                                  .map(csvCell)
                                  .join(','),
                              ),
                            ]
                          : [];
                      window.hubAPI.netExportCsv(
                        L(`reputacion-${r.ip}.csv`, `reputation-${r.ip}.csv`),
                        [header, ...rows, ...provSection].join('\r\n'),
                      );
                    }}
                    className="win-btn h-[25px] px-2 text-[11px] flex items-center gap-1 ml-auto"
                  >
                    <Download size={11} />
                    CSV
                  </button>
                </>
              )}
            </form>
          </fieldset>

          {snap.ipcheck.result?.error && (
            <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
              {snap.ipcheck.result.error}
            </div>
          )}

          {snap.ipcheck.result?.isPrivateOrSpecial && (
            <div className="win-raised p-4 space-y-1 text-xs shrink-0">
              <div className="font-bold text-sky-700 dark:text-sky-400">
                {snap.ipcheck.result.ip} — {snap.ipcheck.result.specialReason}
              </div>
              <div className="text-[var(--text-secondary)]">
                {L(
                  'Las listas negras y verificadores de reputación aplican únicamente a direcciones IPv4 públicas ruteables en Internet.',
                  'Blacklists and reputation checkers apply only to publicly routable IPv4 addresses on the Internet.',
                )}
              </div>
            </div>
          )}

          {snap.ipcheck.result?.ok && !snap.ipcheck.result.isPrivateOrSpecial && (() => {
            const rep = snap.ipcheck.result!;
            const verdictBg =
              rep.verdict === 'listed'
                ? 'rgba(220, 38, 38, 0.14)'
                : rep.verdict === 'warning'
                  ? 'rgba(217, 119, 6, 0.15)'
                  : 'rgba(22, 163, 74, 0.14)';
            const verdictColor =
              rep.verdict === 'listed'
                ? 'text-red-700 dark:text-red-400'
                : rep.verdict === 'warning'
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-400';
            const verdictTitle =
              rep.verdict === 'listed'
                ? L(
                    `BANEADA / FLAGGED (${rep.listedCount} lista${rep.listedCount === 1 ? '' : 's'} activa${rep.listedCount === 1 ? '' : 's'})`,
                    `LISTED / FLAGGED (${rep.listedCount} active list${rep.listedCount === 1 ? '' : 's'})`,
                  )
                : rep.verdict === 'warning'
                  ? L(
                      'ATENCIÓN / REVISAR (PBL residencial, Proxy o reportes leves)',
                      'WARNING / REVIEW (Residential PBL, Proxy or minor reports)',
                    )
                  : L('IP LIMPIA — Sin baneos detectados', 'CLEAN IP — No listings detected');

            const baseLists =
              snap.ipcheck.filterMode === 'issues'
                ? rep.blacklists.filter((b) => b.status === 'listed' || b.status === 'policy-listed')
                : rep.blacklists;

            const displayedLists = baseLists.filter((b) => {
              const reg = (b.region || 'Global').toUpperCase();
              if (ipCheckRegionFilter === 'regional') return reg.includes('LATAM');
              if (ipCheckRegionFilter === 'intl') return !reg.includes('LATAM');
              return true;
            });

            const providers = rep.providers ?? [];
            const flaggedProvidersCount = providers.filter(
              (p) => p.verdict === 'likely-blocked' || p.verdict === 'review',
            ).length;
            const visibleProviders =
              ipCheckProviderCat === 'all'
                ? providers
                : providers.filter((p) => p.category === ipCheckProviderCat);

            const providerGroups: Array<{
              cat: ProviderCategory;
              title: string;
              icon: React.ReactNode;
              items: typeof visibleProviders;
            }> = (
              [
                ['mail', L('Correo / MAILTO (Microsoft, Outlook, Gmail, Yahoo...)', 'Mail / MAILTO (Microsoft, Outlook, Gmail, Yahoo...)'), <Mail size={12} key="m" />],
                ['streaming', L('Plataformas de Streaming (Netflix, Disney+, Max, Prime...)', 'Streaming Platforms (Netflix, Disney+, Max, Prime...)'), <Tv size={12} key="s" />],
                ['banking', L('Bancos y Pagos Internacionales (HSBC, Citi, PayPal, Stripe...)', 'International Banks & Payments (HSBC, Citi, PayPal, Stripe...)'), <Landmark size={12} key="b" />],
              ] as Array<[ProviderCategory, string, React.ReactNode]>
            )
              .map(([cat, title, icon]) => ({
                cat,
                title,
                icon,
                items: visibleProviders.filter((p) => p.category === cat),
              }))
              .filter((g) => g.items.length > 0);

            return (
              <>
                {/* Verdict Summary Card */}
                <div
                  className="win-raised p-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0"
                  style={{ backgroundColor: verdictBg }}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className={`text-[13px] font-bold flex items-center gap-1.5 ${verdictColor}`}>
                      {rep.verdict === 'clean' ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
                      <span>{rep.ip}</span>
                      <span>—</span>
                      <span>{verdictTitle}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap gap-x-3 gap-y-0.5">
                      {rep.isp && <span>ISP: <strong>{rep.isp}</strong></span>}
                      {rep.asn && <span className="font-mono">{rep.asn}</span>}
                      {rep.country && <span>{[rep.city, rep.country].filter(Boolean).join(', ')}</span>}
                      {rep.reverseDns && <span className="font-mono">PTR: {rep.reverseDns}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="win-well px-2.5 py-1 text-center" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      <div className="text-[9px] uppercase text-[var(--text-muted)]">{L('Riesgo', 'Risk')}</div>
                      <div className={`text-[13px] font-mono font-bold ${verdictColor}`}>{rep.riskScore}/100</div>
                    </div>
                    <div className="win-well px-2.5 py-1 text-center" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      <div className="text-[9px] uppercase text-[var(--text-muted)]">{L('Baneos', 'Listings')}</div>
                      <div className={`text-[13px] font-mono font-bold ${rep.listedCount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {rep.listedCount}/{rep.checkedCount}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Flags + External Delist/Check links + Filter */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] shrink-0">
                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      className={`px-1.5 py-0.5 font-bold ${
                        rep.flags.stopForumSpam ? 'bg-red-600 text-white' : 'win-well text-[var(--text-secondary)]'
                      }`}
                    >
                      StopForumSpam:{' '}
                      {rep.flags.stopForumSpam
                        ? L(
                            `REPORTADA (${rep.flags.sfsFrequency}x · ${rep.flags.sfsConfidence}%)`,
                            `REPORTED (${rep.flags.sfsFrequency}x · ${rep.flags.sfsConfidence}%)`,
                          )
                        : L('Sin reportes', 'No reports')}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 font-bold ${
                        rep.flags.tor ? 'bg-red-600 text-white' : 'win-well text-[var(--text-secondary)]'
                      }`}
                    >
                      Tor: {rep.flags.tor ? L('SÍ', 'YES') : 'No'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 font-bold ${
                        rep.flags.proxy ? 'bg-amber-600 text-white' : 'win-well text-[var(--text-secondary)]'
                      }`}
                    >
                      Proxy/VPN: {rep.flags.proxy ? L('Detectado', 'Detected') : 'No'}
                    </span>
                    <span className="win-well px-1.5 py-0.5">
                      Hosting: <strong>{rep.flags.hosting ? L('Sí', 'Yes') : 'No'}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        ['AbuseIPDB', `https://www.abuseipdb.com/check/${rep.ip}`],
                        ['Spamhaus', `https://check.spamhaus.org/listed/?searchterm=${rep.ip}`],
                        ['MXToolbox', `https://mxtoolbox.com/SuperTool.aspx?action=blacklist%3a${rep.ip}&run=toolpage`],
                        ['Talos', `https://talosintelligence.com/reputation_center/lookup?search=${rep.ip}`],
                        ['VirusTotal', `https://www.virustotal.com/gui/ip-address/${rep.ip}`],
                      ] as const
                    ).map(([label, url]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => window.hubAPI.companionOpenExternal(url)}
                        className="win-btn h-[21px] px-1.5 text-[10px] flex items-center gap-0.5"
                      >
                        <ExternalLink size={9} />
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        netToolsStore.updateIpCheck({
                          filterMode: snap.ipcheck.filterMode === 'all' ? 'issues' : 'all',
                        })
                      }
                      className={`win-btn h-[21px] px-2 text-[10px] ${
                        snap.ipcheck.filterMode === 'issues' ? 'win-btn-pressed font-bold' : ''
                      }`}
                    >
                      {snap.ipcheck.filterMode === 'issues'
                        ? L('Mostrando solo alertas', 'Showing alerts only')
                        : L('Solo alertas', 'Alerts only')}
                    </button>
                  </div>
                </div>

                {/* Sub-view Switcher (Proveedores Internacionales vs Listas DNSBL) */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setIpCheckSubView('providers')}
                      className={`win-btn h-[23px] px-2.5 text-[11px] flex items-center gap-1.5 ${
                        ipCheckSubView === 'providers' ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                      }`}
                    >
                      <Globe size={11} />
                      <span>{L('Proveedores internacionales', 'International providers')}</span>
                      <span
                        className={`text-[9.5px] font-mono px-1 ${
                          flaggedProvidersCount > 0 ? 'bg-amber-600 text-white' : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {flaggedProvidersCount > 0
                          ? `${flaggedProvidersCount} ${L('alertas', 'alerts')}`
                          : `${providers.length} OK`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIpCheckSubView('dnsbl')}
                      className={`win-btn h-[23px] px-2.5 text-[11px] flex items-center gap-1.5 ${
                        ipCheckSubView === 'dnsbl' ? 'win-btn-pressed font-bold text-[var(--accent)]' : ''
                      }`}
                    >
                      <ShieldAlert size={11} />
                      <span>{L(`Listas DNSBL (${rep.blacklists.length})`, `DNSBL Lists (${rep.blacklists.length})`)}</span>
                      {rep.listedCount > 0 && (
                        <span className="text-[9.5px] font-mono px-1 bg-red-600 text-white">{rep.listedCount}</span>
                      )}
                    </button>
                  </div>

                  {ipCheckSubView === 'providers' ? (
                    <div className="flex items-center gap-1 text-[10px]">
                      {(
                        [
                          ['all', L('Todos', 'All')],
                          ['mail', L('Correo / MAILTO', 'Mail / MAILTO')],
                          ['streaming', 'Streaming'],
                          ['banking', L('Bancos y Pagos', 'Banks & Payments')],
                        ] as Array<['all' | ProviderCategory, string]>
                      ).map(([catId, label]) => (
                        <button
                          key={catId}
                          type="button"
                          onClick={() => setIpCheckProviderCat(catId)}
                          className={`win-btn h-[21px] px-2 ${
                            ipCheckProviderCat === catId ? 'win-btn-pressed font-bold' : ''
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-[10px]">
                      {(
                        [
                          ['all', L('Todas las regiones', 'All regions')],
                          ['regional', L('Regional / LATAM', 'Regional / LATAM')],
                          ['intl', L('Internacionales', 'International')],
                        ] as Array<['all' | 'regional' | 'intl', string]>
                      ).map(([regId, label]) => (
                        <button
                          key={regId}
                          type="button"
                          onClick={() => setIpCheckRegionFilter(regId)}
                          className={`win-btn h-[21px] px-2 ${
                            ipCheckRegionFilter === regId ? 'win-btn-pressed font-bold' : ''
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {ipCheckSubView === 'providers' ? (
                  <div className="win-sunken flex-1 min-h-0 overflow-auto p-2 space-y-3">
                    <div className="win-raised px-2.5 py-1.5 text-[10.5px] text-[var(--text-secondary)]">
                      {L(
                        'Correo (MAILTO) combina consultas reales DNSBL + verificación PTR/FCrDNS + enlaces oficiales de desbloqueo (Microsoft SNDS, Office 365, Google Postmaster). Streaming y Bancos muestran una estimación basada en señales públicas (Proxy/VPN, Datacenter/Hosting, Tor, botnets y StopForumSpam), ya que no ofrecen APIs públicas de baneo.',
                        'Mail (MAILTO) combines real DNSBL queries + PTR/FCrDNS checks + official delist portals (Microsoft SNDS, Office 365, Google Postmaster). Streaming and Banks show a risk estimate from public signals (Proxy/VPN, Datacenter/Hosting, Tor, botnets, StopForumSpam), as they do not expose public ban APIs.',
                      )}
                    </div>

                    {providerGroups.map((group) => (
                      <div key={group.cat} className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--text-primary)] px-0.5">
                          {group.icon}
                          <span>{group.title}</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1.5">
                          {group.items.map((prov) => {
                            const badgeStyle =
                              prov.verdict === 'likely-blocked'
                                ? 'bg-red-600 text-white'
                                : prov.verdict === 'review'
                                  ? 'bg-amber-600 text-white'
                                  : prov.verdict === 'ok'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-500 text-white';
                            const badgeLabel =
                              prov.verdict === 'likely-blocked'
                                ? L('PROBABLE BLOQUEO', 'LIKELY BLOCKED')
                                : prov.verdict === 'review'
                                  ? L('REVISAR', 'REVIEW')
                                  : prov.verdict === 'ok'
                                    ? L('LIMPIA', 'OK')
                                    : L('SIN DATOS', 'NO DATA');
                            return (
                              <div
                                key={prov.id}
                                className="win-raised p-2 flex flex-col justify-between gap-1.5"
                                style={{
                                  backgroundColor:
                                    prov.verdict === 'likely-blocked'
                                      ? 'rgba(220, 38, 38, 0.08)'
                                      : prov.verdict === 'review'
                                        ? 'rgba(217, 119, 6, 0.08)'
                                        : 'var(--bg-surface)',
                                }}
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <div className="min-w-0">
                                    <div className="text-[11.5px] font-bold truncate">{prov.name}</div>
                                    <div className="flex items-center gap-1 text-[9.5px] text-[var(--text-muted)]">
                                      <span>{prov.region}</span>
                                      <span>·</span>
                                      <span>
                                        {prov.method === 'combined'
                                          ? L('DNSBL + PTR', 'DNSBL + PTR')
                                          : prov.method === 'dnsbl'
                                            ? L('Consulta real', 'Live DNSBL')
                                            : L('Estimación', 'Estimate')}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                                    <span className={`px-1.5 py-[1px] text-[9px] font-bold ${badgeStyle}`}>
                                      {badgeLabel}
                                    </span>
                                    <span className="text-[9.5px] font-mono text-[var(--text-muted)]">
                                      {L('Riesgo', 'Risk')}: {prov.riskScore}%
                                    </span>
                                  </div>
                                </div>

                                <ul className="text-[10px] text-[var(--text-secondary)] space-y-0.5 leading-snug">
                                  {prov.reasons.map((reason, idx) => (
                                    <li key={idx} className="truncate" title={reason}>
                                      • {reason}
                                    </li>
                                  ))}
                                </ul>

                                {prov.checkUrl && (
                                  <div className="pt-0.5 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() => window.hubAPI.companionOpenExternal(prov.checkUrl!)}
                                      className="win-btn h-[19px] px-1.5 text-[9.5px] flex items-center gap-1"
                                    >
                                      <ExternalLink size={9} />
                                      <span>{L('Portal oficial / Desbloqueo', 'Official portal / Delist')}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                /* DNSBL Table */
                <div className="win-sunken flex-1 min-h-0 overflow-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      <tr className="border-b" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
                        <th className="text-left px-2 py-1 w-[170px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {L('Lista / Proveedor', 'List / Provider')}
                        </th>
                        <th className="text-left px-2 py-1 w-[78px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {L('Región', 'Region')}
                        </th>
                        <th className="text-left px-2 py-1 w-[125px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {L('Estado', 'Status')}
                        </th>
                        <th className="text-left px-2 py-1 w-[195px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {L('Zona DNSBL', 'DNSBL Zone')}
                        </th>
                        <th className="text-left px-2 py-1 w-[95px] border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {L('Código', 'Code')}
                        </th>
                        <th className="text-left px-2 py-1 border-r" style={{ borderColor: 'var(--border-subtle)' }}>
                          {L('Detalle / Motivo TXT', 'Detail / TXT Reason')}
                        </th>
                        <th className="text-right px-2 py-1 w-[62px]">{L('Tiempo', 'Time')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedLists.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-5 text-center text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                            {L('Ninguna alerta encontrada en las listas verificadas.', 'No alerts found in the checked lists.')}
                          </td>
                        </tr>
                      ) : (
                        displayedLists.map((b) => (
                          <tr
                            key={b.zone}
                            className="border-b hover:bg-[var(--bg-hover)]"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor:
                                b.status === 'listed'
                                  ? 'rgba(220, 38, 38, 0.1)'
                                  : b.status === 'policy-listed'
                                    ? 'rgba(217, 119, 6, 0.08)'
                                    : undefined,
                            }}
                          >
                            <td className="px-2 py-1 font-bold">{b.name}</td>
                            <td className="px-2 py-1 text-[10px] font-mono text-[var(--text-muted)]">
                              {b.region || 'Global'}
                            </td>
                            <td className="px-2 py-1 font-bold text-[10.5px]">
                              {b.status === 'listed' && (
                                <span className="px-1.5 py-0.5 bg-red-600 text-white">{L('BANEADA', 'LISTED')}</span>
                              )}
                              {b.status === 'policy-listed' && (
                                <span className="px-1.5 py-0.5 bg-amber-600 text-white">{L('PBL / DINÁMICA', 'PBL / DYNAMIC')}</span>
                              )}
                              {b.status === 'clean' && (
                                <span className="text-emerald-700 dark:text-emerald-400">{L('LIMPIA', 'CLEAN')}</span>
                              )}
                              {b.status === 'blocked-resolver' && (
                                <span className="text-[var(--text-muted)]">{L('Resolver bloq.', 'Resolver blocked')}</span>
                              )}
                              {b.status === 'error' && (
                                <span className="text-[var(--text-muted)]">{L('Sin resp.', 'No reply')}</span>
                              )}
                            </td>
                            <td className="px-2 py-1 font-mono text-[10.5px] text-[var(--text-secondary)]">{b.zone}</td>
                            <td className="px-2 py-1 font-mono text-[10.5px]">{b.returnCode || '—'}</td>
                            <td className="px-2 py-1 text-[10.5px] text-[var(--text-secondary)] break-words">
                              {b.reason || '—'}
                            </td>
                            <td className="px-2 py-1 font-mono text-right text-[10.5px] text-[var(--text-muted)]">
                              {b.ms} ms
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                )}
              </>
            );
          })()}

          {!snap.ipcheck.result && (
            <div className="win-sunken flex-1 flex items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
              {L(
                'Ingresa una dirección IP pública para comprobar en paralelo 34 listas negras regionales e internacionales (Spamhaus, Barracuda, SpamCop, SPFBL LATAM, NordSpam, SpamRATS, CBL, Blocklist.de, Tor...), reputación de correo (Outlook/Microsoft 365/Gmail/Yahoo/iCloud), streaming (Netflix, Disney+, Max, Prime Video...) y bancos/pagos internacionales.',
                'Enter a public IP address to check 34 regional & international blacklists in parallel (Spamhaus, Barracuda, SpamCop, SPFBL LATAM, NordSpam, SpamRATS, CBL, Blocklist.de, Tor...), mail deliverability (Outlook/Microsoft 365/Gmail/Yahoo/iCloud), streaming (Netflix, Disney+, Max, Prime Video...), and international banks/payments.',
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 7: MAC VENDOR SYSTEM
         ===================================================================== */}
      {snap.activeTab === 'macvendor' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 p-2 overflow-hidden">
          {/* LEFT: MAC LOOKUP (SINGLE OR BULK ARP PASTE) */}
          <div className="lg:col-span-8 min-h-0 flex flex-col gap-2 overflow-hidden">
            <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-1.5 shrink-0">
              <legend className="px-1 text-[10.5px] font-bold">
                {L(
                  'MAC Vendor System — Consulta Individual o por Lote (Pega MACs o tabla ARP)',
                  'MAC Vendor System — Single or Batch Lookup (Paste MACs or ARP table)',
                )}
              </legend>
              <div className="flex items-start gap-1.5">
                <textarea
                  rows={2}
                  value={snap.macvendor.input}
                  onChange={(e) => netToolsStore.updateMacVendor({ input: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      netToolsStore.runMacLookup();
                    }
                  }}
                  placeholder={L(
                    'Ej: D4:CA:6D:12:34:56  |  d4ca.6d12.3456  |  74-83-C2-AA-BB-CC  |  o pega varias líneas de ARP',
                    'e.g. D4:CA:6D:12:34:56  |  d4ca.6d12.3456  |  74-83-C2-AA-BB-CC  |  or paste multiple ARP lines',
                  )}
                  className="win-sunken flex-1 px-2 py-1 text-[11.5px] font-mono outline-none resize-none"
                />
                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={snap.macvendor.loading}
                    onClick={() => netToolsStore.runMacLookup()}
                    className="win-btn h-[25px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400"
                  >
                    <Cpu size={12} />
                    {snap.macvendor.loading ? L('Buscando...', 'Looking up...') : L('Identificar MAC', 'Identify MAC')}
                  </button>
                  <button
                    type="button"
                    onClick={() => netToolsStore.updateMacVendor({ input: '', result: null })}
                    className="win-btn h-[22px] px-2 text-[10.5px] flex items-center justify-center gap-1"
                  >
                    <Trash2 size={10} />
                    {L('Limpiar', 'Clear')}
                  </button>
                </div>
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                {lang === 'en' ? (
                  <>
                    Supports <code>XX:XX:XX:XX:XX:XX</code>, <code>XX-XX-XX...</code>, Cisco <code>xxxx.xxxx.xxxx</code>,
                    6-digit OUI prefixes, or full blocks copied from WinBox/SSH. Combines local ISP database + live IEEE registry.
                  </>
                ) : (
                  <>
                    Acepta formatos <code>XX:XX:XX:XX:XX:XX</code>, <code>XX-XX-XX...</code>, Cisco <code>xxxx.xxxx.xxxx</code>,
                    prefijos OUI de 6 dígitos o bloques completos copiados de WinBox/SSH. Combina base ISP local + registro IEEE en vivo.
                  </>
                )}
              </div>
            </fieldset>

            {snap.macvendor.result?.error && (
              <div className="win-raised px-2.5 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-400 shrink-0">
                {snap.macvendor.result.error}
              </div>
            )}

            <div className="win-sunken flex-1 min-h-0 overflow-auto p-2 space-y-2">
              {!snap.macvendor.result || snap.macvendor.result.rows.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                  {lang === 'en' ? (
                    <>
                      Enter one or more MAC addresses above and press <strong>Identify MAC</strong> (or <kbd>Enter</kbd>).
                      Also calculates <strong>UAA/LAA (randomized MAC)</strong>, <strong>Unicast/Multicast</strong>, and{' '}
                      <strong>IPv6 EUI-64</strong> address.
                    </>
                  ) : (
                    <>
                      Ingresa una o varias direcciones MAC arriba y presiona <strong>Identificar MAC</strong> (o <kbd>Enter</kbd>).
                      También calcula el tipo <strong>UAA/LAA (MAC randomizada)</strong>, <strong>Unicast/Multicast</strong> y
                      dirección <strong>IPv6 EUI-64</strong>.
                    </>
                  )}
                </div>
              ) : (
                snap.macvendor.result.rows.map((row, idx) => (
                  <div
                    key={`${row.input}-${idx}`}
                    className="win-raised p-2.5 space-y-1.5"
                  >
                    {!row.valid ? (
                      <div className="text-xs font-bold text-red-700 dark:text-red-400">
                        {row.input} — {row.error}
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-mono text-[13px] font-bold text-[var(--accent)]">
                              {row.macColon}
                            </span>
                            <span className="text-[12.5px] font-bold">{row.vendor}</span>
                            {row.country && (
                              <span className="win-well px-1.5 py-0.5 text-[10px] font-bold">{row.country}</span>
                            )}
                            {row.blockType && (
                              <span className="win-well px-1.5 py-0.5 text-[10px] font-mono">{row.blockType}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {row.isLocalAdmin ? (
                              <span className="px-1.5 py-0.5 bg-amber-600 text-white text-[9.5px] font-bold">
                                LAA / RANDOM
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 bg-emerald-700 text-white text-[9.5px] font-bold">
                                UAA GLOBAL
                              </span>
                            )}
                            <span className="win-well px-1.5 py-0.5 text-[9.5px] font-bold">
                              {row.isMulticast ? 'MULTICAST' : 'UNICAST'}
                            </span>
                            {(winbox4 || winbox3) && !row.macColon.includes('x') && (
                              <button
                                type="button"
                                onClick={() => {
                                  const wb = winbox4 || winbox3;
                                  if (wb) onLaunchTool(wb.id, row.macColon);
                                }}
                                title={L('Conectar por MAC-WinBox', 'Connect via MAC-WinBox')}
                                className="win-btn h-[20px] px-1.5 text-[10px] font-bold"
                              >
                                WinBox MAC
                              </button>
                            )}
                          </div>
                        </div>

                        {row.address && (
                          <div className="text-[10.5px] text-[var(--text-secondary)]">{row.address}</div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono pt-0.5">
                          {(
                            [
                              ['OUI', row.oui],
                              [L('Guiones', 'Dashes'), row.macDash],
                              ['Cisco', row.macCisco],
                              [L('Sin sep.', 'Bare'), row.macBare],
                              ...(row.ipv6LinkLocal ? [['IPv6 EUI-64', row.ipv6LinkLocal]] : []),
                            ] as Array<[string, string]>
                          ).map(([lbl, val]) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => copyText(val, `mac-${idx}-${lbl}`, L(`${lbl} copiado: ${val}`, `${lbl} copied: ${val}`))}
                              title={L(`Copiar ${val}`, `Copy ${val}`)}
                              className="win-btn h-[21px] px-1.5 text-[10px] flex items-center gap-1"
                            >
                              <span className="font-sans text-[var(--text-muted)]">{lbl}:</span>
                              <strong>{val}</strong>
                              {copiedId === `mac-${idx}-${lbl}` ? <Check size={9} /> : <Copy size={9} />}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* RIGHT: REVERSE VENDOR -> OUI PREFIX SEARCH */}
          <div className="lg:col-span-4 min-h-0 flex flex-col gap-2 overflow-hidden">
            <fieldset className="win-groupbox px-2.5 pb-2 pt-1 space-y-1.5 shrink-0">
              <legend className="px-1 text-[10.5px] font-bold">
                {L('Buscar Prefijos OUI por Fabricante', 'Search OUI Prefixes by Vendor')}
              </legend>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={snap.macvendor.reverseQuery}
                  onChange={(e) => netToolsStore.runMacReverseSearch(e.target.value)}
                  placeholder={L('Ej. MikroTik, Ubiquiti, Huawei...', 'e.g. MikroTik, Ubiquiti, Huawei...')}
                  className="win-sunken h-[24px] flex-1 px-2 text-[11.5px] outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {['MikroTik', 'Ubiquiti', 'Huawei', 'ZTE', 'TP-Link', 'Cisco', 'Cambium', 'FiberHome'].map((brand) => (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => netToolsStore.runMacReverseSearch(brand)}
                    className={`win-btn h-[20px] px-1.5 text-[10px] ${
                      snap.macvendor.reverseQuery.toLowerCase() === brand.toLowerCase() ? 'win-btn-pressed font-bold' : ''
                    }`}
                  >
                    {brand}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="win-sunken flex-1 min-h-0 overflow-auto p-1.5 space-y-0.5">
              {snap.macvendor.reverseResults.length === 0 ? (
                <div className="p-4 text-center text-[11px] text-[var(--text-muted)]">
                  {L(
                    'Haz clic en un fabricante arriba o escribe su nombre para listar sus prefijos OUI conocidos.',
                    'Click a vendor above or type its name to list its known OUI prefixes.',
                  )}
                </div>
              ) : (
                snap.macvendor.reverseResults.map((item) => (
                  <div
                    key={item.oui}
                    className="flex items-center justify-between gap-2 px-2 py-1 border-b text-[11px] hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono font-bold text-[var(--accent)]">{item.oui}</span>
                      <span className="truncate">{item.vendor}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(item.oui, `oui-${item.oui}`, L(`OUI ${item.oui} copiado`, `OUI ${item.oui} copied`))}
                      className="win-btn h-[18px] px-1.5 text-[9.5px] shrink-0"
                    >
                      {copiedId === `oui-${item.oui}` ? <Check size={9} /> : <Copy size={9} />}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 9: SPEEDTEST.NET RESULT ANALYZER
         ===================================================================== */}
      {snap.activeTab === 'speedtest' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 p-2 overflow-hidden">
          {/* LEFT: ANALYZER INPUT & RESULT */}
          <div className="lg:col-span-8 min-h-0 flex flex-col gap-2 overflow-hidden">
            <fieldset className="win-raised p-2.5 shrink-0 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[var(--text-secondary)] shrink-0">
                  {L('ID o URL (Speedtest / nPerf / Fast):', 'ID or URL (Speedtest / nPerf / Fast):')}
                </span>
                <input
                  type="text"
                  value={speedtestInput}
                  onChange={(e) => setSpeedtestInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runSpeedtestAnalyze();
                    }
                  }}
                  placeholder={L('Ej. 19999339324 · speedtest.net/result/... · nperf.com/r/... · fast.com', 'e.g. 19999339324 · speedtest.net/result/... · nperf.com/r/... · fast.com')}
                  className="win-sunken h-[26px] flex-1 min-w-[200px] px-2 text-xs font-mono outline-none text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  disabled={speedtestLoading || !speedtestInput.trim()}
                  onClick={() => void runSpeedtestAnalyze()}
                  className="win-btn h-[26px] px-3 text-[11.5px] font-bold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 shrink-0"
                >
                  {speedtestLoading ? <RefreshCw size={12} className="animate-spin" /> : <Gauge size={12} />}
                  <span>{speedtestLoading ? L('Analizando...', 'Analyzing...') : L('Analizar', 'Analyze')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void runSpeedtestAnalyze('19999339324')}
                  title={L('Probar con el ID de ejemplo 19999339324', 'Test with example ID 19999339324')}
                  className="win-btn h-[26px] px-2 text-[10.5px] font-mono shrink-0"
                >
                  Ej: 19999339324
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--text-muted)]">
                <span>
                  {L(
                    'Soporta IDs o links de Speedtest.net, resultados compartidos de nPerf (nperf.com/r/...), Fast.com y otros tests públicos.',
                    'Supports Speedtest.net IDs/links, shared nPerf results (nperf.com/r/...), Fast.com & other public test URLs.',
                  )}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenQuickWeb('https://fast.com/', 'https')}
                    className="win-btn h-[20px] px-1.5 text-[10px]"
                  >
                    {L('Abrir Fast.com', 'Open Fast.com')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenQuickWeb('https://www.nperf.com/', 'https')}
                    className="win-btn h-[20px] px-1.5 text-[10px]"
                  >
                    {L('Abrir nPerf', 'Open nPerf')}
                  </button>
                </div>
              </div>
            </fieldset>

            {speedtestResult && !speedtestResult.ok && (
              <div className="win-raised px-3 py-2 text-xs font-bold text-red-700 dark:text-red-400 shrink-0">
                {speedtestResult.error}
              </div>
            )}

            <div className="win-sunken flex-1 min-h-0 overflow-auto p-2.5 space-y-2.5">
              {!speedtestResult?.ok || !speedtestResult.data ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-2 p-6 text-[var(--text-muted)]">
                  <Gauge size={30} className="opacity-35" />
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {L('Analizador de resultados de Speedtest.net', 'Speedtest.net Result Analyzer')}
                  </div>
                  <p className="text-[11px] max-w-md">
                    {L(
                      'Pegá el número de ID (por ejemplo 19999339324) o el enlace que te envió el cliente para ver todos los datos técnicos del test y copiar un resumen listo para tu ticket.',
                      'Paste the result ID (e.g. 19999339324) or link from a customer to inspect full technical metrics and copy a ticket-ready summary.',
                    )}
                  </p>
                </div>
              ) : (() => {
                const d = speedtestResult.data;
                const connLower = (d.connectionIcon || '').toLowerCase();
                const isWifi = (connLower.includes('wire') && connLower.includes('less')) || connLower.includes('wifi');
                const isWired = connLower.includes('wired') || connLower.includes('ethernet') || connLower.includes('lan');
                const connLabel = isWifi
                  ? L('Wi-Fi (Inalámbrico)', 'Wi-Fi (Wireless)')
                  : isWired
                    ? L('Cable (Ethernet)', 'Wired (Ethernet)')
                    : connLower.includes('cell') || connLower.includes('mobile')
                      ? L('Datos móviles', 'Cellular / Mobile')
                      : d.connectionIcon || '—';
                const modeLabel =
                  d.connectionMode === 'multi'
                    ? L('Multi-conexión', 'Multi-connection')
                    : d.connectionMode === 'single'
                      ? L('Conexión única', 'Single connection')
                      : d.connectionMode || '—';
                const dateFormatted = d.dateUnix
                  ? new Date(d.dateUnix * 1000).toLocaleString(locale)
                  : '—';
                const highLoadedLatency =
                  (d.downloadLatencyMs !== null && d.downloadLatencyMs >= 80) ||
                  (d.uploadLatencyMs !== null && d.uploadLatencyMs >= 80);

                const ticketSummary = [
                  `Speedtest ID: ${d.id} (${d.resultUrl})`,
                  `Fecha: ${dateFormatted}`,
                  `ISP: ${d.ispName}`,
                  `Descarga: ${d.downloadMbps} Mbps (${d.downloadKbps} kbps)`,
                  `Subida: ${d.uploadMbps} Mbps (${d.uploadKbps} kbps)`,
                  `Ping: ${formatMs(d.latencyMs)} (Reposo: ${formatMs(d.idleLatencyMs)} | Bajada: ${formatMs(d.downloadLatencyMs)} | Subida: ${formatMs(d.uploadLatencyMs)})`,
                  `Conexión: ${connLabel} · Modo: ${modeLabel}`,
                  `Servidor: ${d.sponsorName} — ${d.serverName}`,
                ].join('\n');

                return (
                  <>
                    {/* Top Action Header */}
                    <div className="win-raised p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                          {d.providerLabel || 'Speedtest.net'}
                        </span>
                        <span className="font-mono font-bold text-sm text-[var(--accent)] truncate">#{d.id}</span>
                        <span className="text-[11px] text-[var(--text-muted)]">· {dateFormatted}</span>
                        <span className="text-[10px] font-mono opacity-60">({speedtestResult.elapsedMs} ms)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(ticketSummary, `st-sum-${d.id}`, L('Resumen de Speedtest copiado', 'Speedtest summary copied'))}
                          className="win-btn h-[24px] px-2.5 text-[11px] font-semibold flex items-center gap-1"
                        >
                          {copiedId === `st-sum-${d.id}` ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                          <span>{L('Copiar resumen', 'Copy summary')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenQuickWeb(d.resultUrl, 'https')}
                          className="win-btn h-[24px] px-2.5 text-[11px] flex items-center gap-1"
                        >
                          <ExternalLink size={11} />
                          <span>{L('Abrir web', 'Open web')}</span>
                        </button>
                      </div>
                    </div>

                    {/* 4 Main KPI Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="win-raised p-2.5 space-y-0.5">
                        <div className="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center gap-1">
                          <ArrowDown size={11} className="text-sky-500" />
                          <span>{L('Descarga', 'Download')}</span>
                        </div>
                        <div className="text-lg font-bold font-mono text-sky-500 leading-tight">
                          {d.downloadMbps} <span className="text-[11px] font-normal">Mbps</span>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          {d.downloadKbps.toLocaleString(locale)} kbps
                        </div>
                      </div>

                      <div className="win-raised p-2.5 space-y-0.5">
                        <div className="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center gap-1">
                          <ArrowUp size={11} className="text-violet-500" />
                          <span>{L('Subida', 'Upload')}</span>
                        </div>
                        <div className="text-lg font-bold font-mono text-violet-400 leading-tight">
                          {d.uploadMbps} <span className="text-[11px] font-normal">Mbps</span>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          {d.uploadKbps.toLocaleString(locale)} kbps
                        </div>
                      </div>

                      <div className="win-raised p-2.5 space-y-0.5">
                        <div className="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center gap-1">
                          <Activity size={11} className="text-emerald-500" />
                          <span>{L('Latencia (Ping)', 'Latency (Ping)')}</span>
                        </div>
                        <div className={`text-lg font-bold font-mono leading-tight ${rttColorClass(d.latencyMs)}`}>
                          {formatMs(d.latencyMs)}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          Idle {formatMs(d.idleLatencyMs)} · ↓{formatMs(d.downloadLatencyMs)} · ↑{formatMs(d.uploadLatencyMs)}
                        </div>
                      </div>

                      <div className="win-raised p-2.5 space-y-0.5">
                        <div className="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center gap-1">
                          <Wifi size={11} className={isWifi ? 'text-amber-500' : 'text-emerald-500'} />
                          <span>{L('Conexión', 'Connection')}</span>
                        </div>
                        <div className={`text-xs font-bold leading-snug pt-0.5 ${isWifi ? 'text-amber-500' : 'text-emerald-500'}`}>
                          {connLabel}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">{modeLabel}</div>
                      </div>
                    </div>

                    {/* Diagnostic Hints for ISP Support */}
                    {(isWifi || highLoadedLatency) && (
                      <div className="win-raised p-2.5 space-y-1 text-[11px] border-l-4 border-amber-500">
                        <div className="font-bold text-amber-500">
                          {L('Observaciones técnicas detectadas:', 'Technical observations detected:')}
                        </div>
                        {isWifi && (
                          <div className="text-[var(--text-secondary)]">
                            • {L('La medición fue realizada por Wi-Fi (wireless). Para validar velocidad contratada se recomienda prueba por cable Ethernet.', 'Test was run over Wi-Fi (wireless). Wired Ethernet testing is recommended to validate subscribed speed.')}
                          </div>
                        )}
                        {highLoadedLatency && (
                          <div className="text-[var(--text-secondary)]">
                            • {L(
                              `Latencia elevada bajo carga detectada (Bajada: ${formatMs(d.downloadLatencyMs)} / Subida: ${formatMs(d.uploadLatencyMs)}) — posible saturación de enlace o bufferbloat.`,
                              `High loaded latency detected (Down: ${formatMs(d.downloadLatencyMs)} / Up: ${formatMs(d.uploadLatencyMs)}) — possible link saturation or bufferbloat.`,
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Detailed Fields Grid */}
                    <div className="win-raised p-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]">
                        {(
                          [
                            [L('Proveedor (ISP)', 'Provider (ISP)'), d.ispName],
                            [L('Nombre visible ISP', 'Display Provider'), d.displayProviderName],
                            [L('Servidor de prueba', 'Test Server'), d.serverName],
                            [L('Sponsor del servidor', 'Server Sponsor'), d.sponsorName],
                            [L('Latencia en reposo', 'Idle Latency'), formatMs(d.idleLatencyMs)],
                            [L('Latencia en descarga', 'Download Latency'), formatMs(d.downloadLatencyMs)],
                            [L('Latencia en subida', 'Upload Latency'), formatMs(d.uploadLatencyMs)],
                            [L('Modo de conexión', 'Connection Mode'), `${modeLabel} (${d.connectionMode})`],
                            [L('Endpoint API', 'API Endpoint'), d.apiUrl],
                            [L('URL Resultado', 'Result URL'), d.resultUrl],
                          ] as Array<[string, string]>
                        ).map(([k, v]) => (
                          <div key={k} className="flex items-center justify-between gap-2 py-1 border-b border-[var(--border-subtle)]">
                            <span className="text-[var(--text-muted)] shrink-0">{k}</span>
                            <span className="font-mono font-medium text-right truncate" title={v}>
                              {v}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setShowSpeedtestRaw((v) => !v)}
                          className="win-btn h-[22px] px-2 text-[10.5px]"
                        >
                          {showSpeedtestRaw ? L('Ocultar JSON crudo', 'Hide raw JSON') : L('Ver JSON crudo', 'View raw JSON')}
                        </button>
                      </div>

                      {showSpeedtestRaw && (
                        <pre className="win-sunken mt-2 p-2 text-[10.5px] font-mono overflow-auto max-h-[180px] select-text">
                          {JSON.stringify(d.rawJson, null, 2)}
                        </pre>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* RIGHT: HISTORY */}
          <div className="lg:col-span-4 min-h-0 flex flex-col gap-2 overflow-hidden">
            <div className="win-raised p-2.5 flex items-center justify-between">
              <span className="text-xs font-bold">
                {L('Historial de Speedtests', 'Speedtest History')} ({speedtestHistory.length})
              </span>
              {speedtestHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSpeedtestHistory([])}
                  className="win-btn h-[20px] px-2 text-[10px]"
                >
                  {L('Limpiar', 'Clear')}
                </button>
              )}
            </div>
            <div className="win-sunken flex-1 min-h-0 overflow-auto p-1.5 space-y-1">
              {speedtestHistory.length === 0 ? (
                <div className="p-4 text-center text-[11px] text-[var(--text-muted)]">
                  {L(
                    'Los resultados que analices aparecerán acá para compararlos rápido.',
                    'Analyzed results will appear here for quick comparison.',
                  )}
                </div>
              ) : (
                speedtestHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSpeedtestInput(item.id);
                      setSpeedtestResult({ ok: true, data: item, elapsedMs: 0 });
                    }}
                    className="win-btn w-full p-2 text-left space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-mono font-bold text-[var(--accent)]">#{item.id}</span>
                      <span className="text-[10px] text-[var(--text-muted)] truncate">{item.serverName}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-sky-500 font-bold">↓ {item.downloadMbps} M</span>
                      <span className="text-violet-400 font-bold">↑ {item.uploadMbps} M</span>
                      <span className={rttColorClass(item.latencyMs)}>{formatMs(item.latencyMs)}</span>
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {item.ispName} · {item.connectionIcon}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
