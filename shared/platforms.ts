import type { AppLanguage, PlatformCategory, WebAppItem } from './types';

export interface PlatformCategoryMeta {
  id: PlatformCategory;
  labelEs: string;
  labelEn: string;
  color: string;
  icon: string;
}

export const PLATFORM_CATEGORIES: PlatformCategoryMeta[] = [
  { id: 'noc', labelEs: 'NOC / Monitoreo', labelEn: 'NOC / Monitoring', color: '#059669', icon: 'activity' },
  { id: 'gestion', labelEs: 'Gestión / Tickets', labelEn: 'Management / Tickets', color: '#0284c7', icon: 'clipboard' },
  { id: 'infra', labelEs: 'Infraestructura', labelEn: 'Infrastructure', color: '#ea580c', icon: 'server' },
  { id: 'comunicacion', labelEs: 'Comunicación', labelEn: 'Communication', color: '#16a34a', icon: 'message' },
  { id: 'ia', labelEs: 'IA & Docs', labelEn: 'AI & Docs', color: '#7c3aed', icon: 'filetext' },
  { id: 'otros', labelEs: 'Otras', labelEn: 'Other', color: '#64748b', icon: 'globe' },
];

export function getPlatformCategoryLabel(cat: PlatformCategory | undefined, lang: AppLanguage): string {
  const found = PLATFORM_CATEGORIES.find((c) => c.id === cat) ?? PLATFORM_CATEGORIES[PLATFORM_CATEGORIES.length - 1];
  return lang === 'en' ? found.labelEn : found.labelEs;
}

export function getPlatformCategoryMeta(cat: PlatformCategory | undefined): PlatformCategoryMeta {
  return PLATFORM_CATEGORIES.find((c) => c.id === cat) ?? PLATFORM_CATEGORIES[PLATFORM_CATEGORIES.length - 1];
}

export function inferPlatformCategory(web: Pick<WebAppItem, 'id' | 'name' | 'url' | 'category'>): PlatformCategory {
  if (web.category) return web.category;
  const hay = `${web.id} ${web.name} ${web.url}`.toLowerCase();
  if (/netmon|grafana|zabbix|prtg|nagios|librenms|smokeping|downdetector|speedtest|status/.test(hay)) {
    return 'noc';
  }
  if (/wispro|ordy|suricata|jira|zendesk|freshdesk|trello|linear|crm|erp|billing/.test(hay)) {
    return 'gestion';
  }
  if (/proxmox|netbox|unifi|vmware|esxi|mikrotik|cloudflare|aws|azure|portainer|pfsense|opnsense|idrac|ilo/.test(hay)) {
    return 'infra';
  }
  if (/whatsapp|telegram|slack|teams|discord|meet|zoom|mail|outlook|webmail/.test(hay)) {
    return 'comunicacion';
  }
  if (/notion|chatgpt|openai|claude|gemini|perplexity|github|gitlab|confluence|wiki|docs/.test(hay)) {
    return 'ia';
  }
  return 'otros';
}

export interface PlatformPreset {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  color: string;
  icon: string;
  category: PlatformCategory;
  ignoreCertErrors?: boolean;
  keepAliveInBackground?: boolean;
  autoReloadSeconds?: number;
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  {
    id: 'grafana',
    name: 'Grafana',
    subtitle: 'Métricas y dashboards',
    url: 'https://grafana.com/',
    color: '#f97316',
    icon: 'activity',
    category: 'noc',
    autoReloadSeconds: 60,
  },
  {
    id: 'zabbix',
    name: 'Zabbix',
    subtitle: 'Monitoreo de red',
    url: 'https://www.zabbix.com/',
    color: '#dc2626',
    icon: 'activity',
    category: 'noc',
    ignoreCertErrors: true,
    autoReloadSeconds: 60,
  },
  {
    id: 'unifi',
    name: 'UniFi Network',
    subtitle: 'Controladora Ubiquiti',
    url: 'https://unifi.ui.com/',
    color: '#0284c7',
    icon: 'wifi',
    category: 'infra',
    ignoreCertErrors: true,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    subtitle: 'DNS / WAF / Tunnels',
    url: 'https://dash.cloudflare.com/',
    color: '#ea580c',
    icon: 'cloud',
    category: 'infra',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    subtitle: 'Asistente IA',
    url: 'https://chatgpt.com/',
    color: '#10b981',
    icon: 'message',
    category: 'ia',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    subtitle: 'Google AI',
    url: 'https://gemini.google.com/',
    color: '#4f46e5',
    icon: 'cloud',
    category: 'ia',
  },
  {
    id: 'claude',
    name: 'Claude',
    subtitle: 'Anthropic AI',
    url: 'https://claude.ai/',
    color: '#d97706',
    icon: 'filetext',
    category: 'ia',
  },
  {
    id: 'telegram',
    name: 'Telegram Web',
    subtitle: 'Mensajería rápida',
    url: 'https://web.telegram.org/',
    color: '#0ea5e9',
    icon: 'message',
    category: 'comunicacion',
    keepAliveInBackground: true,
  },
  {
    id: 'slack',
    name: 'Slack',
    subtitle: 'Canales de equipo',
    url: 'https://app.slack.com/',
    color: '#7c3aed',
    icon: 'message',
    category: 'comunicacion',
    keepAliveInBackground: true,
  },
  {
    id: 'github',
    name: 'GitHub',
    subtitle: 'Repositorios y scripts',
    url: 'https://github.com/',
    color: '#334155',
    icon: 'terminal',
    category: 'ia',
  },
  {
    id: 'mikrotik-docs',
    name: 'MikroTik Docs',
    subtitle: 'Documentación RouterOS',
    url: 'https://help.mikrotik.com/docs/',
    color: '#2563eb',
    icon: 'router',
    category: 'infra',
  },
  {
    id: 'downdetector',
    name: 'Downdetector',
    subtitle: 'Estado de servicios',
    url: 'https://downdetector.com/',
    color: '#e11d48',
    icon: 'shield',
    category: 'noc',
  },
];
