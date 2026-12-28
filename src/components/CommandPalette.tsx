import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, CornerDownLeft, Globe, Search, Star, Wrench, X, Zap } from 'lucide-react';
import { getGoogleAppLabel } from '../../shared/i18n';
import {
  GOOGLE_WORKSPACE_APPS,
  type EmbeddedSession,
  type LocalToolItem,
  type NetToolTab,
  type RecentTarget,
  type SavedHost,
  type WebAppItem,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { IconGlyph } from './IconGlyph';

interface CommandPaletteProps {
  webs: WebAppItem[];
  quickWebs: WebAppItem[];
  embeddedSessions: EmbeddedSession[];
  tools: LocalToolItem[];
  savedHosts: SavedHost[];
  recentTargets: RecentTarget[];
  googleBrowserLabel: string;
  onClose: () => void;
  onSelectItem: (itemId: string) => void;
  onLaunchTool: (toolId: string, target?: string, protocol?: 'ssh' | 'telnet') => void;
  onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
  onOpenGoogleWorkspace: (url?: string, label?: string) => void;
  onOpenToolsTab: (tab: NetToolTab, target?: string) => void;
  onSaveHost: (address: string) => void;
  onOpenNotes?: () => void;
  onHibernateInactive?: () => void;
  onReloadAllWebs?: () => void;
  onCycleTheme?: () => void;
  onCycleUiEffects?: () => void;
  onToggleSplit?: () => void;
}

interface PaletteEntry {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  badge?: string;
  color: string;
  icon?: string;
  run: () => void;
}

function looksLikeHostOrIp(value: string): boolean {
  const s = value.trim();
  if (!s || /\s/.test(s)) return false;
  return (
    /^https?:\/\//i.test(s) ||
    /^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?(\/.*)?$/.test(s) ||
    /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(s) ||
    /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d{1,5})?(\/.*)?$/.test(s)
  );
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  webs,
  quickWebs,
  embeddedSessions,
  tools,
  savedHosts,
  recentTargets,
  googleBrowserLabel,
  onClose,
  onSelectItem,
  onLaunchTool,
  onOpenQuickWeb,
  onOpenGoogleWorkspace,
  onOpenToolsTab,
  onSaveHost,
  onOpenNotes,
  onHibernateInactive,
  onReloadAllWebs,
  onCycleTheme,
  onCycleUiEffects,
  onToggleSplit,
}) => {
  const { lang, L } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const gQuick = L('Conexión rápida', 'Quick Connect');
  const gOpen = L('Abiertas en la app', 'Open in App');
  const gSaved = L('Equipos guardados', 'Saved Hosts');
  const gWebs = L('Plataformas Web', 'Web Platforms');
  const gNetTools = L('Tools de Red', 'Network Tools');
  const gExeTools = L('Herramientas .EXE', '.EXE Tools');
  const gRecent = L('Conexiones recientes', 'Recent Connections');

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim();
    const ql = q.toLowerCase();
    const list: PaletteEntry[] = [];

    if (looksLikeHostOrIp(q)) {
      const bareHost = q.replace(/^https?:\/\//i, '').split('/')[0];

      // Quick Web HTTP / HTTPS options
      list.push({
        id: `connect-web-http`,
        group: gQuick,
        title: L(`Abrir ${q} en Web (HTTP)`, `Open ${q} in Web (HTTP)`),
        subtitle: L('Abrir interfaz web del equipo dentro de la app', 'Open device web interface inside the app'),
        badge: 'Web HTTP',
        color: '#06b6d4',
        icon: 'globe',
        run: () => {
          onOpenQuickWeb(q, 'http');
          onClose();
        },
      });
      if (!/^http:\/\//i.test(q)) {
        list.push({
          id: `connect-web-https`,
          group: gQuick,
          title: L(`Abrir ${q} en Web (HTTPS)`, `Open ${q} in Web (HTTPS)`),
          subtitle: L('Abrir interfaz web segura (permite SSL interno)', 'Open secure web interface (allows internal SSL)'),
          badge: 'Web HTTPS',
          color: '#0ea5e9',
          icon: 'lock',
          run: () => {
            onOpenQuickWeb(q, 'https');
            onClose();
          },
        });
      }

      const isAnyDeskId = /^\d[\d\s]{7,13}$/.test(q) || /@ad$/i.test(q);
      const connectTools = tools.filter(
        (t) => t.kind === 'winbox4' || t.kind === 'winbox3' || t.kind === 'putty' || t.kind === 'anydesk',
      );
      for (const tool of connectTools) {
        if (tool.kind === 'anydesk') {
          const adTarget = /^\d[\d\s]+$/.test(q) ? q.replace(/\s+/g, '') : q;
          list.push({
            id: `connect-${tool.id}`,
            group: gQuick,
            title: L(`Conectar ${adTarget} por ${tool.name}`, `Connect ${adTarget} via ${tool.name}`),
            subtitle: isAnyDeskId
              ? L('Abrir sesión de escritorio remoto en AnyDesk', 'Open remote desktop session in AnyDesk')
              : tool.subtitle || tool.path,
            badge: 'AnyDesk',
            color: tool.color,
            icon: tool.icon,
            run: () => {
              onLaunchTool(tool.id, adTarget);
              onClose();
            },
          });
        } else if (tool.kind === 'putty') {
          list.push({
            id: `connect-${tool.id}-ssh`,
            group: gQuick,
            title: L(`Conectar ${bareHost} por ${tool.name} (SSH)`, `Connect ${bareHost} via ${tool.name} (SSH)`),
            subtitle: L('Abrir sesión SSH integrada', 'Open embedded SSH session'),
            badge: 'SSH',
            color: tool.color,
            icon: tool.icon,
            run: () => {
              onLaunchTool(tool.id, bareHost, 'ssh');
              onClose();
            },
          });
          list.push({
            id: `connect-${tool.id}-telnet`,
            group: gQuick,
            title: L(`Conectar ${bareHost} por ${tool.name} (Telnet)`, `Connect ${bareHost} via ${tool.name} (Telnet)`),
            subtitle: L('Abrir sesión Telnet integrada', 'Open embedded Telnet session'),
            badge: 'Telnet',
            color: tool.color,
            icon: tool.icon,
            run: () => {
              onLaunchTool(tool.id, bareHost, 'telnet');
              onClose();
            },
          });
        } else {
          list.push({
            id: `connect-${tool.id}`,
            group: gQuick,
            title: L(`Abrir ${bareHost} en ${tool.name}`, `Open ${bareHost} in ${tool.name}`),
            subtitle: tool.subtitle || tool.path,
            badge: tool.kind === 'winbox4' ? 'WinBox v4' : 'Legacy',
            color: tool.color,
            icon: tool.icon,
            run: () => {
              onLaunchTool(tool.id, bareHost);
              onClose();
            },
          });
        }
      }

      list.push({
        id: `net-ping-${bareHost}`,
        group: gQuick,
        title: L(`Ping a ${bareHost}`, `Ping ${bareHost}`),
        subtitle: L('Iniciar Ping ICMP con estadísticas y gráfico en Tools', 'Start ICMP Ping with stats and chart in Tools'),
        badge: 'Ping',
        color: '#059669',
        icon: 'activity',
        run: () => {
          onOpenToolsTab('ping', bareHost);
          onClose();
        },
      });
      list.push({
        id: `net-tracert-${bareHost}`,
        group: gQuick,
        title: L(`Tracert a ${bareHost}`, `Tracert ${bareHost}`),
        subtitle: L('Trazar ruta salto a salto en Tools', 'Trace route hop by hop in Tools'),
        badge: 'Tracert',
        color: '#0284c7',
        icon: 'network',
        run: () => {
          onOpenToolsTab('tracert', bareHost);
          onClose();
        },
      });
      if (/^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/.test(bareHost)) {
        list.push({
          id: `net-mac-${bareHost}`,
          group: gQuick,
          title: L(`Buscar fabricante MAC de ${bareHost}`, `Lookup MAC vendor for ${bareHost}`),
          subtitle: L('Identificar fabricante IEEE, LAA/UAA e IPv6 EUI-64', 'Identify IEEE vendor, LAA/UAA, and IPv6 EUI-64'),
          badge: 'MAC Vendor',
          color: '#7c3aed',
          icon: 'cpu',
          run: () => {
            onOpenToolsTab('macvendor', bareHost);
            onClose();
          },
        });
      } else {
        list.push({
          id: `net-whois-${bareHost}`,
          group: gQuick,
          title: L(`Whois IP de ${bareHost}`, `IP Whois for ${bareHost}`),
          subtitle: L('Consultar titular, ASN, bloque CIDR, RIR y abuso', 'Query owner, ASN, CIDR block, RIR, and abuse contact'),
          badge: 'Whois',
          color: '#0d9488',
          icon: 'globe',
          run: () => {
            onOpenToolsTab('whois', bareHost);
            onClose();
          },
        });
        list.push({
          id: `net-ipcheck-${bareHost}`,
          group: gQuick,
          title: L(`Verificar Blacklist / Baneos de ${bareHost}`, `Check Blacklist / Bans for ${bareHost}`),
          subtitle: L('Comprobar 24 DNSBLs, StopForumSpam, Tor y Proxy/VPN', 'Check 24 DNSBLs, StopForumSpam, Tor, and Proxy/VPN'),
          badge: 'Blacklist',
          color: '#dc2626',
          icon: 'shield',
          run: () => {
            onOpenToolsTab('ipcheck', bareHost);
            onClose();
          },
        });
      }
      list.push({
        id: `save-host-${q}`,
        group: gQuick,
        title: L(`Guardar "${q}" en Equipos Favoritos`, `Save "${q}" to Favorite Hosts`),
        subtitle: L('Podrás conectarte en 1 clic desde Ajustes o Ctrl+K', 'Connect in 1 click from Settings or Ctrl+K'),
        badge: L('Favorito', 'Favorite'),
        color: '#eab308',
        icon: 'server',
        run: () => {
          onSaveHost(q);
          onClose();
        },
      });
    }

    // Active embedded sessions & quick webs
    for (const s of embeddedSessions) {
      if (!ql || s.title.toLowerCase().includes(ql) || s.toolName.toLowerCase().includes(ql)) {
        list.push({
          id: `open-${s.id}`,
          group: gOpen,
          title: s.title,
          subtitle: L('Sesión integrada activa', 'Active embedded session'),
          badge: L('Activa', 'Active'),
          color: s.color,
          icon: s.icon,
          run: () => {
            onSelectItem(s.id);
            onClose();
          },
        });
      }
    }
    for (const qw of quickWebs) {
      if (!ql || qw.name.toLowerCase().includes(ql) || qw.url.toLowerCase().includes(ql)) {
        list.push({
          id: `open-${qw.id}`,
          group: gOpen,
          title: qw.name,
          subtitle: qw.url,
          badge: L('Web rápida', 'Quick web'),
          color: qw.color,
          icon: 'globe',
          run: () => {
            onSelectItem(qw.id);
            onClose();
          },
        });
      }
    }

    // Saved hosts
    for (const host of savedHosts) {
      if (
        !ql ||
        host.label.toLowerCase().includes(ql) ||
        host.address.toLowerCase().includes(ql) ||
        (host.notes || '').toLowerCase().includes(ql)
      ) {
        if (host.toolId === '__web__') {
          list.push({
            id: `saved-${host.id}`,
            group: gSaved,
            title: host.label,
            subtitle: `${host.address}${host.notes ? ` · ${host.notes}` : ''}`,
            badge: 'Web',
            color: '#06b6d4',
            icon: 'globe',
            run: () => {
              onOpenQuickWeb(host.address, host.protocol === 'https' ? 'https' : 'http');
              onClose();
            },
          });
        } else {
          const tool = tools.find((t) => t.id === host.toolId) || tools[0];
          if (tool) {
            list.push({
              id: `saved-${host.id}`,
              group: gSaved,
              title: host.label,
              subtitle: `${host.address}${host.notes ? ` · ${host.notes}` : ''}`,
              badge: tool.name,
              color: tool.color,
              icon: 'server',
              run: () => {
                onLaunchTool(tool.id, host.address, host.protocol === 'telnet' ? 'telnet' : 'ssh');
                onClose();
              },
            });
          }
        }
      }
    }

    // Google Workspace (real embedded browser)
    for (const gApp of GOOGLE_WORKSPACE_APPS) {
      const gLbl = getGoogleAppLabel(gApp, lang);
      if (
        !ql ||
        gLbl.name.toLowerCase().includes(ql) ||
        gLbl.shortName.toLowerCase().includes(ql) ||
        gApp.name.toLowerCase().includes(ql) ||
        gApp.keywords.includes(ql) ||
        gApp.url.toLowerCase().includes(ql)
      ) {
        list.push({
          id: `gws-${gApp.id}`,
          group: `Google Workspace (${googleBrowserLabel})`,
          title: gLbl.name,
          subtitle: gApp.url.replace(/^https?:\/\//, ''),
          badge: googleBrowserLabel,
          color: gApp.color,
          icon: gApp.icon,
          run: () => {
            onOpenGoogleWorkspace(gApp.url, gLbl.shortName);
            onClose();
          },
        });
      }
    }

    // Permanent webs
    for (const web of webs) {
      if (
        !ql ||
        web.name.toLowerCase().includes(ql) ||
        web.url.toLowerCase().includes(ql) ||
        (web.subtitle || '').toLowerCase().includes(ql)
      ) {
        list.push({
          id: `web-${web.id}`,
          group: gWebs,
          title: web.name,
          subtitle: `${web.subtitle ? `${web.subtitle} · ` : ''}${web.url.replace(/^https?:\/\//, '')}`,
          badge: 'Web',
          color: web.color,
          icon: web.icon,
          run: () => {
            onSelectItem(web.id);
            onClose();
          },
        });
      }
    }

    // Built-in Network Tools
    const netToolItems: Array<{ id: NetToolTab; title: string; subtitle: string; keywords: string; badge: string; color: string; icon: string }> = [
      {
        id: 'ping',
        title: 'Tools — Ping (ICMP)',
        subtitle: L(
          'Count, continuo, intervalo, timeout, tamaño, TTL, DF y Source Address',
          'Count, continuous, interval, timeout, size, TTL, DF, and Source Address',
        ),
        keywords: 'tools ping icmp latencia latency red network',
        badge: 'Tools',
        color: '#059669',
        icon: 'activity',
      },
      {
        id: 'tracert',
        title: 'Tools — Tracert (Traceroute)',
        subtitle: L(
          'Saltos máximos, sondas por salto, timeout, PTR y Source Address',
          'Max hops, probes per hop, timeout, PTR, and Source Address',
        ),
        keywords: 'tools tracert traceroute ruta route saltos hops',
        badge: 'Tools',
        color: '#0284c7',
        icon: 'network',
      },
      {
        id: 'ipscan',
        title: 'Tools — IP Scan (Angry IP Scanner)',
        subtitle: L(
          'Escáner rápido de subred/rango con ping, MAC ARP, hostname y puertos TCP',
          'Fast subnet/range scanner with ping, ARP MAC, hostname, and TCP ports',
        ),
        keywords: 'tools ipscan angry ip scanner escaner red subnet subred puertos ports mac',
        badge: 'Tools',
        color: '#2563eb',
        icon: 'radio',
      },
      {
        id: 'whois',
        title: 'Tools — Whois IP',
        subtitle: L(
          'Consulta directa LACNIC/ARIN/RIPE/RDAP, ASN, bloque CIDR y abuso',
          'Direct LACNIC/ARIN/RIPE/RDAP lookup, ASN, CIDR block, and abuse info',
        ),
        keywords: 'tools whois ip asn cidr lacnic arin ripe propietario owner',
        badge: 'Tools',
        color: '#0d9488',
        icon: 'globe',
      },
      {
        id: 'ipcheck',
        title: L('Tools — Verificador de IPs (Blacklist / Baneos)', 'Tools — IP Checker (Blacklist / Bans)'),
        subtitle: L(
          'Comprueba 24 listas negras DNSBL, StopForumSpam, Tor y Proxy/VPN',
          'Check 24 DNSBL blacklists, StopForumSpam, Tor, and Proxy/VPN',
        ),
        keywords: 'tools blacklist checker verificador baneo ban flagged spamhaus rbl reputacion reputation',
        badge: 'Tools',
        color: '#dc2626',
        icon: 'shield',
      },
      {
        id: 'macvendor',
        title: 'Tools — MAC Vendor System',
        subtitle: L(
          'Identifica fabricantes por MAC (individual/lote), LAA/UAA, EUI-64 y búsqueda inversa',
          'Identify vendors by MAC (single/batch), LAA/UAA, EUI-64, and reverse search',
        ),
        keywords: 'tools mac vendor oui fabricante arp mikrotik ubiquiti ieee',
        badge: 'Tools',
        color: '#7c3aed',
        icon: 'cpu',
      },
      {
        id: 'dns-ports',
        title: L('Tools — Puertos TCP / DNS Lookup', 'Tools — TCP Ports / DNS Lookup'),
        subtitle: L(
          'Verificador de puertos con banner y consultas NSLookup / PTR',
          'Port scanner with banner grabbing and NSLookup / PTR queries',
        ),
        keywords: 'tools dns nslookup puertos port scan tcp',
        badge: 'Tools',
        color: '#7c3aed',
        icon: 'wrench',
      },
    ];
    for (const nt of netToolItems) {
      if (!ql || nt.title.toLowerCase().includes(ql) || nt.keywords.includes(ql)) {
        list.push({
          id: `nettool-${nt.id}`,
          group: gNetTools,
          title: nt.title,
          subtitle: nt.subtitle,
          badge: nt.badge,
          color: nt.color,
          icon: nt.icon,
          run: () => {
            onOpenToolsTab(nt.id);
            onClose();
          },
        });
      }
    }

    // Local .exe tools
    for (const tool of tools) {
      if (
        !ql ||
        tool.name.toLowerCase().includes(ql) ||
        (tool.subtitle || '').toLowerCase().includes(ql) ||
        tool.path.toLowerCase().includes(ql)
      ) {
        list.push({
          id: `tool-${tool.id}`,
          group: gExeTools,
          title: tool.name,
          subtitle: tool.subtitle || tool.path || L('Ruta sin configurar', 'Path not configured'),
          badge: tool.embedInApp !== false ? L('Integrada', 'Embedded') : '.EXE',
          color: tool.color,
          icon: tool.icon,
          run: () => {
            onLaunchTool(tool.id);
            onClose();
          },
        });
      }
    }

    // Recent targets
    for (const rec of recentTargets) {
      if (!ql || rec.address.toLowerCase().includes(ql)) {
        if (rec.toolId === '__web__') {
          list.push({
            id: `recent-${rec.address}-web`,
            group: gRecent,
            title: rec.address,
            subtitle: `Web (${(rec.protocol || 'http').toUpperCase()})`,
            badge: 'Web',
            color: '#06b6d4',
            icon: 'globe',
            run: () => {
              onOpenQuickWeb(rec.address, rec.protocol === 'https' ? 'https' : 'http');
              onClose();
            },
          });
        } else {
          const tool = tools.find((t) => t.id === rec.toolId);
          if (tool) {
            list.push({
              id: `recent-${rec.address}-${rec.toolId}`,
              group: gRecent,
              title: rec.address,
              subtitle: L(
                `Último uso en ${tool.name}${rec.protocol ? ` (${rec.protocol.toUpperCase()})` : ''}`,
                `Last used in ${tool.name}${rec.protocol ? ` (${rec.protocol.toUpperCase()})` : ''}`,
              ),
              badge: tool.name,
              color: tool.color,
              icon: tool.icon,
              run: () => {
                onLaunchTool(tool.id, rec.address, rec.protocol === 'telnet' ? 'telnet' : 'ssh');
                onClose();
              },
            });
          }
        }
      }
    }

    // Hub Quick Actions
    const gActions = L('Acciones del Hub', 'Hub Actions');
    const hubActions: Array<{
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      badge: string;
      color: string;
      icon: string;
      fn?: () => void;
    }> = [
      {
        id: 'act-notes',
        title: L('Abrir Notas de Turno / Scratchpad', 'Open Shift Notes / Scratchpad'),
        subtitle: L('Anotar IPs, tickets y detectar acciones rápidas (Ctrl+Shift+N)', 'Jot IPs, tickets & auto-detect quick actions (Ctrl+Shift+N)'),
        keywords: 'notas notes turno scratchpad bloc apuntes',
        badge: 'Ctrl+Shift+N',
        color: '#f59e0b',
        icon: 'filetext',
        fn: onOpenNotes,
      },
      {
        id: 'act-hibernate-all',
        title: L('Hibernar plataformas inactivas (Liberar RAM)', 'Hibernate inactive platforms (Free RAM)'),
        subtitle: L('Descarga las webs que no estás mirando para ahorrar memoria', 'Unloads background tabs you are not viewing to save memory'),
        keywords: 'hibernar ram memoria limpiar liberar sleep',
        badge: 'RAM',
        color: '#0ea5e9',
        icon: 'shield',
        fn: onHibernateInactive,
      },
      {
        id: 'act-reload-all',
        title: L('Recargar todas las plataformas cargadas', 'Reload all loaded platforms'),
        subtitle: L('Refresca en un clic todas las vistas activas', 'Refreshes all loaded web views in one click'),
        keywords: 'recargar reload refrescar todas all',
        badge: 'Reload',
        color: '#10b981',
        icon: 'activity',
        fn: onReloadAllWebs,
      },
      {
        id: 'act-split',
        title: L('Alternar Vista Dividida', 'Toggle Split View'),
        subtitle: L('Ver dos plataformas o herramientas lado a lado (Ctrl+\\)', 'View two platforms or tools side by side (Ctrl+\\)'),
        keywords: 'dividir split pantalla doble',
        badge: 'Ctrl+\\',
        color: '#6366f1',
        icon: 'server',
        fn: onToggleSplit,
      },
      {
        id: 'act-theme',
        title: L('Cambiar tema visual', 'Cycle visual theme'),
        subtitle: L('Win95 / Win95 Oscuro / Win11 Oscuro / Claro / Mica', 'Win95 / Win95 Dark / Win11 Dark / Light / Mica'),
        keywords: 'tema theme oscuro claro win95 win11 mica apariencia',
        badge: L('Tema', 'Theme'),
        color: '#ec4899',
        icon: 'globe',
        fn: onCycleTheme,
      },
      {
        id: 'act-fx',
        title: L('Cambiar efectos de interfaz (FX)', 'Cycle UI effects (FX)'),
        subtitle: L('Suaves / Reducidos / Desactivados', 'Smooth / Reduced / Off'),
        keywords: 'efectos animaciones fx transiciones brillo',
        badge: 'FX',
        color: '#8b5cf6',
        icon: 'cloud',
        fn: onCycleUiEffects,
      },
    ];
    for (const act of hubActions) {
      if (!act.fn) continue;
      if (
        !ql ||
        act.title.toLowerCase().includes(ql) ||
        act.subtitle.toLowerCase().includes(ql) ||
        act.keywords.includes(ql)
      ) {
        list.push({
          id: act.id,
          group: gActions,
          title: act.title,
          subtitle: act.subtitle,
          badge: act.badge,
          color: act.color,
          icon: act.icon,
          run: () => {
            onClose();
            act.fn?.();
          },
        });
      }
    }

    return list;
  }, [
    lang,
    L,
    gQuick,
    gOpen,
    gSaved,
    gWebs,
    gNetTools,
    gExeTools,
    gRecent,
    query,
    webs,
    quickWebs,
    embeddedSessions,
    tools,
    savedHosts,
    recentTargets,
    googleBrowserLabel,
    onClose,
    onSelectItem,
    onLaunchTool,
    onOpenQuickWeb,
    onOpenGoogleWorkspace,
    onOpenToolsTab,
    onSaveHost,
    onOpenNotes,
    onHibernateInactive,
    onReloadAllWebs,
    onCycleTheme,
    onCycleUiEffects,
    onToggleSplit,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (entries.length > 0 ? (prev + 1) % entries.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (entries.length > 0 ? (prev - 1 + entries.length) % entries.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      entries[selectedIndex]?.run();
    }
  };

  let lastGroup = '';

  return (
    <div
      className="w-full h-full flex items-start justify-center pt-[7vh] px-4"
      style={{ backgroundColor: 'var(--bg-app)' }}
      onClick={onClose}
    >
      <div
        className="win-raised fx-modal-in w-full max-w-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div
          className="px-2.5 h-[24px] flex items-center justify-between text-[11px] font-bold"
          style={{ background: 'var(--titlebar-bg)', color: 'var(--titlebar-text)' }}
        >
          <span>{L('Conexión Rápida IP / Buscador (Ctrl+K)', 'Quick IP Connect / Search (Ctrl+K)')}</span>
          <button onClick={onClose} className="win-btn w-[17px] h-[16px] flex items-center justify-center">
            <X size={10} />
          </button>
        </div>

        <div className="p-2 border-b flex items-center gap-2" style={{ borderColor: 'var(--bevel-mid-dark)' }}>
          <Search size={15} className="text-[var(--text-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L(
              'Escribe una IP (ej. 10.0.0.1), URL, web o herramienta...',
              'Type an IP (e.g. 10.0.0.1), URL, web, or tool...',
            )}
            className="win-sunken flex-1 h-[26px] px-2 text-xs font-mono outline-none text-[var(--text-primary)]"
          />
          {query && (
            <button onClick={() => setQuery('')} className="win-btn h-[26px] px-2 text-xs">
              {L('Limpiar', 'Clear')}
            </button>
          )}
        </div>

        <div className="win-sunken m-2 max-h-[380px] overflow-y-auto p-1 space-y-0.5">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {L(
                'No se encontraron resultados. Prueba escribiendo una IP (ej. 192.168.88.1) o una URL.',
                'No results found. Try typing an IP (e.g. 192.168.88.1) or a URL.',
              )}
            </div>
          ) : (
            entries.map((entry, idx) => {
              const showHeader = entry.group !== lastGroup;
              lastGroup = entry.group;
              const isSelected = idx === selectedIndex;

              return (
                <React.Fragment key={entry.id}>
                  {showHeader && (
                    <div className="px-2 pt-2 pb-0.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      {entry.group === gQuick && <Zap size={11} />}
                      {entry.group === gSaved && <Star size={11} className="text-amber-600" />}
                      {entry.group === gRecent && <Clock size={11} />}
                      {entry.group === gExeTools && <Wrench size={11} />}
                      {entry.group === gWebs && <Globe size={11} />}
                      <span>{entry.group}</span>
                    </div>
                  )}
                  <button
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={entry.run}
                    className="w-full px-2 py-1.5 flex items-center gap-2.5 text-left cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? 'var(--bg-active)' : 'transparent',
                      color: isSelected ? 'var(--text-on-active)' : 'var(--text-primary)',
                    }}
                  >
                    <IconGlyph
                      name={entry.icon}
                      size={14}
                      style={{ color: isSelected ? 'var(--text-on-active)' : entry.color }}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[12px] truncate ${isSelected ? 'font-bold' : ''}`}>{entry.title}</div>
                      {entry.subtitle && (
                        <div className="text-[10.5px] truncate" style={{ opacity: isSelected ? 0.85 : 0.65 }}>
                          {entry.subtitle}
                        </div>
                      )}
                    </div>
                    {entry.badge && (
                      <span
                        className="text-[10px] font-bold px-1.5 py-0.5 shrink-0"
                        style={{
                          backgroundColor: isSelected ? 'rgba(255,255,255,0.2)' : 'var(--bg-surface)',
                          color: isSelected ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        {entry.badge}
                      </span>
                    )}
                    {isSelected && <CornerDownLeft size={12} className="shrink-0" />}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div
          className="px-2.5 py-1.5 border-t flex items-center justify-between text-[10.5px] text-[var(--text-muted)]"
          style={{ borderColor: 'var(--bevel-mid-dark)' }}
        >
          <span>
            {L(
              'Tip: Clic derecho sobre cualquier IP abre WinBox, PuTTY o Web al instante.',
              'Tip: Right-clicking any IP opens WinBox, PuTTY, or Web instantly.',
            )}
          </span>
          <span className="shrink-0 ml-3 font-bold">↑↓ · Enter · Esc</span>
        </div>
      </div>
    </div>
  );
};
