import React, { createContext, useContext } from 'react';
import { getLocaleCode, normalizeLanguage, tr } from '../../shared/i18n';
import type { AppLanguage } from '../../shared/types';

interface I18nContextValue {
  lang: AppLanguage;
  locale: string;
  L: (es: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'es',
  locale: 'es-AR',
  L: (es) => es,
});

export const I18nProvider: React.FC<{ language?: AppLanguage; children: React.ReactNode }> = ({
  language,
  children,
}) => {
  const lang = normalizeLanguage(language);
  const value: I18nContextValue = {
    lang,
    locale: getLocaleCode(lang),
    L: (es: string, en: string) => tr(lang, es, en),
  };
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
