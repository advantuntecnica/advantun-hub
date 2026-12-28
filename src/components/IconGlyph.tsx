import React from 'react';
import {
  Activity,
  Calendar,
  ClipboardList,
  Cloud,
  Cpu,
  Database,
  FileText,
  Folder,
  Globe,
  History,
  Lock,
  Mail,
  MessageCircle,
  Monitor,
  Network,
  Radio,
  Router,
  Server,
  Shield,
  Table2,
  Terminal,
  Video,
  Wrench,
} from 'lucide-react';

import { tr } from '../../shared/i18n';
import type { AppLanguage } from '../../shared/types';

export const ICON_OPTIONS = [
  { id: 'cloud', label: 'Nube', en: 'Cloud' },
  { id: 'activity', label: 'Monitoreo', en: 'Monitoring' },
  { id: 'clipboard', label: 'Órdenes', en: 'Orders' },
  { id: 'shield', label: 'Seguridad', en: 'Security' },
  { id: 'message', label: 'WhatsApp / Chat', en: 'WhatsApp / Chat' },
  { id: 'globe', label: 'Web', en: 'Web' },
  { id: 'router', label: 'Router', en: 'Router' },
  { id: 'history', label: 'Legacy', en: 'Legacy' },
  { id: 'terminal', label: 'Terminal', en: 'Terminal' },
  { id: 'network', label: 'Red', en: 'Network' },
  { id: 'server', label: 'Servidor', en: 'Server' },
  { id: 'radio', label: 'Antena', en: 'Antenna' },
  { id: 'database', label: 'Base de datos', en: 'Database' },
  { id: 'cpu', label: 'Sistema', en: 'System' },
  { id: 'lock', label: 'Acceso', en: 'Access' },
  { id: 'wrench', label: 'Herramienta', en: 'Tool' },
  { id: 'monitor', label: 'Escritorio remoto', en: 'Remote desktop' },
  { id: 'mail', label: 'Correo / Gmail', en: 'Mail / Gmail' },
  { id: 'sheet', label: 'Planillas', en: 'Sheets' },
  { id: 'folder', label: 'Drive / Archivos', en: 'Drive / Files' },
  { id: 'filetext', label: 'Documentos', en: 'Documents' },
  { id: 'calendar', label: 'Calendario', en: 'Calendar' },
  { id: 'video', label: 'Videollamada', en: 'Video call' },
] as const;

export function getIconOptionLabel(opt: (typeof ICON_OPTIONS)[number], lang: AppLanguage): string {
  return tr(lang, opt.label, opt.en);
}

export const COLOR_SWATCHES = [
  '#0284c7',
  '#2563eb',
  '#059669',
  '#16a34a',
  '#0d9488',
  '#7c3aed',
  '#d97706',
  '#ea580c',
  '#dc2626',
  '#4f46e5',
];

interface IconGlyphProps {
  name?: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const IconGlyph: React.FC<IconGlyphProps> = ({ name, size = 15, className, style }) => {
  const props = { size, className, style, strokeWidth: 2 };
  switch (name) {
    case 'cloud':
      return <Cloud {...props} />;
    case 'activity':
      return <Activity {...props} />;
    case 'clipboard':
      return <ClipboardList {...props} />;
    case 'shield':
      return <Shield {...props} />;
    case 'message':
      return <MessageCircle {...props} />;
    case 'router':
      return <Router {...props} />;
    case 'history':
      return <History {...props} />;
    case 'terminal':
      return <Terminal {...props} />;
    case 'network':
      return <Network {...props} />;
    case 'server':
      return <Server {...props} />;
    case 'radio':
      return <Radio {...props} />;
    case 'database':
      return <Database {...props} />;
    case 'cpu':
      return <Cpu {...props} />;
    case 'lock':
      return <Lock {...props} />;
    case 'wrench':
      return <Wrench {...props} />;
    case 'monitor':
      return <Monitor {...props} />;
    case 'mail':
      return <Mail {...props} />;
    case 'sheet':
      return <Table2 {...props} />;
    case 'folder':
      return <Folder {...props} />;
    case 'filetext':
      return <FileText {...props} />;
    case 'calendar':
      return <Calendar {...props} />;
    case 'video':
      return <Video {...props} />;
    case 'globe':
    default:
      return <Globe {...props} />;
  }
};
