import type { AppLanguage, AppTheme, GoogleWorkspaceAppPreset } from './types';

export function normalizeLanguage(raw: unknown): AppLanguage {
  return raw === 'en' ? 'en' : 'es';
}

/**
 * Picks the localized Spanish or English string based on the active AppLanguage.
 * Enforces both languages at compile time so no text is left untranslated.
 */
export function tr(lang: AppLanguage | undefined, es: string, en: string): string {
  return normalizeLanguage(lang) === 'en' ? en : es;
}

export function getLocaleCode(lang: AppLanguage | undefined): string {
  return normalizeLanguage(lang) === 'en' ? 'en-US' : 'es-AR';
}

export function getThemeShortLabel(theme: AppTheme, lang: AppLanguage): string {
  switch (theme) {
    case 'win95':
      return 'Windows 95';
    case 'win95-dark':
      return tr(lang, 'Windows 95 Oscuro', 'Windows 95 Dark');
    case 'dark':
      return tr(lang, 'Win11 Oscuro', 'Win11 Dark');
    case 'light':
      return tr(lang, 'Win11 Claro', 'Win11 Light');
    case 'custom':
      return tr(lang, 'Personalizado', 'Custom');
  }
}

export function getThemeFullName(theme: AppTheme, lang: AppLanguage): string {
  switch (theme) {
    case 'win95':
      return 'Windows 95';
    case 'win95-dark':
      return tr(lang, 'Windows 95 Oscuro', 'Windows 95 Dark');
    case 'dark':
      return tr(lang, 'Windows 11 Oscuro', 'Windows 11 Dark');
    case 'light':
      return tr(lang, 'Windows 11 Claro', 'Windows 11 Light');
    case 'custom':
      return tr(lang, 'Tema Personalizado', 'Custom Theme');
  }
}

export function getGoogleAppLabel(app: GoogleWorkspaceAppPreset, lang: AppLanguage): { name: string; shortName: string } {
  if (normalizeLanguage(lang) === 'en') {
    switch (app.id) {
      case 'gmail':
        return { name: 'Gmail', shortName: 'Gmail' };
      case 'sheets':
        return { name: 'Sheets', shortName: 'Sheets' };
      case 'calendar':
        return { name: 'Calendar', shortName: 'Calendar' };
      case 'docs':
        return { name: 'Docs', shortName: 'Docs' };
      case 'drive':
        return { name: 'Drive', shortName: 'Drive' };
    }
  }
  return { name: app.name, shortName: app.shortName };
}
