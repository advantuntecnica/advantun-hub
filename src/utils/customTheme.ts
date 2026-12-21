import { DEFAULT_CUSTOM_THEME, type AppTheme, type CustomThemeConfig } from '../../shared/types';

export interface CustomThemePreset {
  id: string;
  nameEs: string;
  nameEn: string;
  config: CustomThemeConfig;
}

export const CUSTOM_THEME_PRESETS: CustomThemePreset[] = [
  {
    id: 'cyber-purple',
    nameEs: 'Cyber Nocturno',
    nameEn: 'Cyber Night',
    config: {
      bgApp: '#0f111a',
      bgSidebar: '#141726',
      bgSurface: '#1b1f33',
      accent: '#a855f7',
      textPrimary: '#f1f5f9',
      radiusPx: 7,
      isDark: true,
    },
  },
  {
    id: 'noc-emerald',
    nameEs: 'Esmeralda NOC',
    nameEn: 'NOC Emerald',
    config: {
      bgApp: '#071311',
      bgSidebar: '#0b1d19',
      bgSurface: '#102822',
      accent: '#10b981',
      textPrimary: '#ecfdf5',
      radiusPx: 6,
      isDark: true,
    },
  },
  {
    id: 'amber-carbon',
    nameEs: 'Carbón Ámbar',
    nameEn: 'Amber Carbon',
    config: {
      bgApp: '#121110',
      bgSidebar: '#1a1816',
      bgSurface: '#24211d',
      accent: '#f59e0b',
      textPrimary: '#fafaf9',
      radiusPx: 6,
      isDark: true,
    },
  },
  {
    id: 'nord-light',
    nameEs: 'Claro Nórdico',
    nameEn: 'Nordic Light',
    config: {
      bgApp: '#eef2f7',
      bgSidebar: '#e2e8f0',
      bgSurface: '#ffffff',
      accent: '#2563eb',
      textPrimary: '#0f172a',
      radiusPx: 7,
      isDark: false,
    },
  },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [168, 85, 247];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

const CUSTOM_VAR_KEYS = [
  '--bg-app',
  '--bg-sidebar',
  '--bg-topbar',
  '--bg-surface',
  '--bg-surface-2',
  '--bg-tab-inactive',
  '--bg-hover',
  '--bg-active',
  '--text-on-active',
  '--border-subtle',
  '--border-strong',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--accent-soft',
  '--titlebar-bg',
  '--titlebar-text',
  '--bevel-light',
  '--bevel-mid-light',
  '--bevel-mid-dark',
  '--bevel-dark',
  '--radius-ui',
  '--font-ui',
];

export function applyCustomThemeCssVars(
  theme: AppTheme,
  custom?: CustomThemeConfig,
  uiRadiusPx?: number,
): void {
  const root = document.documentElement;
  if (theme !== 'custom') {
    for (const key of CUSTOM_VAR_KEYS) {
      root.style.removeProperty(key);
    }
  } else {
    const c: CustomThemeConfig = { ...DEFAULT_CUSTOM_THEME, ...(custom || {}) };
    const [ar, ag, ab] = hexToRgb(c.accent);
    const dark = Boolean(c.isDark);
    const radius = Math.max(0, Math.min(14, Math.round(c.radiusPx ?? 7)));

    root.style.setProperty('--bg-app', c.bgApp);
    root.style.setProperty('--bg-sidebar', c.bgSidebar);
    root.style.setProperty('--bg-topbar', c.bgSidebar);
    root.style.setProperty('--bg-surface', c.bgSurface);
    root.style.setProperty('--bg-surface-2', dark ? 'rgba(0, 0, 0, 0.24)' : 'rgba(15, 23, 42, 0.04)');
    root.style.setProperty('--bg-tab-inactive', c.bgApp);
    root.style.setProperty('--bg-hover', dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)');
    root.style.setProperty('--bg-active', `rgba(${ar}, ${ag}, ${ab}, ${dark ? 0.24 : 0.18})`);
    root.style.setProperty('--text-on-active', c.textPrimary);
    root.style.setProperty('--border-subtle', dark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(15, 23, 42, 0.12)');
    root.style.setProperty('--border-strong', `rgba(${ar}, ${ag}, ${ab}, 0.45)`);
    root.style.setProperty('--text-primary', c.textPrimary);
    root.style.setProperty('--text-secondary', dark ? 'rgba(226, 232, 240, 0.78)' : 'rgba(30, 41, 59, 0.78)');
    root.style.setProperty('--text-muted', dark ? 'rgba(148, 163, 184, 0.75)' : 'rgba(71, 85, 105, 0.75)');
    root.style.setProperty('--accent', c.accent);
    root.style.setProperty('--accent-soft', `rgba(${ar}, ${ag}, ${ab}, 0.16)`);
    root.style.setProperty('--titlebar-bg', c.bgSidebar);
    root.style.setProperty('--titlebar-text', c.textPrimary);
    root.style.setProperty('--bevel-light', dark ? 'rgba(255, 255, 255, 0.14)' : '#ffffff');
    root.style.setProperty('--bevel-mid-light', dark ? 'rgba(255, 255, 255, 0.07)' : '#f1f5f9');
    root.style.setProperty('--bevel-mid-dark', dark ? 'rgba(0, 0, 0, 0.5)' : '#cbd5e1');
    root.style.setProperty('--bevel-dark', dark ? 'rgba(0, 0, 0, 0.72)' : '#94a3b8');
    root.style.setProperty('--radius-ui', `${radius}px`);
    root.style.setProperty('--font-ui', "'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif");
  }

  if (typeof uiRadiusPx === 'number' && Number.isFinite(uiRadiusPx)) {
    const r = Math.max(0, Math.min(14, Math.round(uiRadiusPx)));
    root.style.setProperty('--radius-ui', `${r}px`);
    root.classList.add('custom-radius');
  } else {
    root.classList.remove('custom-radius');
  }
}
