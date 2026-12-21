import { normalizeLanguage } from './i18n';
import type { AppLanguage, CompanionCharacterId } from './types';

export interface CompanionCharacterMeta {
  id: CompanionCharacterId;
  shortName: string;
  displayName: string;
  headerTitle: string;
  subtitle: string;
  greetingTitle: string;
  greetingQuestion: string;
  greetingHint: string;
  inputPlaceholder: string;
  busyText: string;
  apiKeySavedText: string;
  settingsDescription: string;
  collapsedTooltip: string;
}

const COMPANION_CHARACTERS_ES: Record<CompanionCharacterId, CompanionCharacterMeta> = {
  clippy: {
    id: 'clippy',
    shortName: 'Clippy',
    displayName: 'Clippy (Clásico)',
    headerTitle: 'Clippy IA',
    subtitle: 'Asistente retro de oficina · Directo y práctico',
    greetingTitle: '¡Hola! Soy Clippy, tu asistente en Advantun Hub.',
    greetingQuestion: '¿Qué necesitás hoy?',
    greetingHint:
      'Escribime directamente aquí abajo lo que necesites consultar, o haz clic en Ver pantalla solo cuando quieras que analice lo que estás viendo.',
    inputPlaceholder: 'Contale a Clippy qué necesitás...',
    busyText: 'Clippy está analizando y pensando la mejor solución...',
    apiKeySavedText:
      '¡Listo! API Key de Google Gemini guardada y cifrada en Windows. Contame qué necesitás o haz clic en **Ver pantalla** cuando quieras que revise algo.',
    settingsDescription:
      'Vive en la esquina inferior derecha. Al hacer clic te saluda y te pregunta qué necesitás; solo revisa tu pantalla cuando pulsás "Ver pantalla" o marcás la casilla.',
    collapsedTooltip: 'Clic en Clippy: abrir chat y preguntar qué necesitás (no escanea pantalla automáticamente)',
  },
  merlin: {
    id: 'merlin',
    shortName: 'Merlin',
    displayName: 'Merlin (Mago de Windows)',
    headerTitle: 'Merlin IA',
    subtitle: 'El clásico mago asistente de Windows · Sabio y amigable',
    greetingTitle: '¡Hola! Soy Merlin, tu mago asistente en Advantun Hub.',
    greetingQuestion: '¿En qué te puedo ayudar hoy?',
    greetingHint:
      'Escribime tu consulta aquí abajo, o tocá Ver pantalla únicamente cuando quieras que inspeccione lo que tenés abierto.',
    inputPlaceholder: 'Preguntale a Merlin qué necesitás...',
    busyText: 'Merlin está consultando su grimorio y analizando la mejor solución...',
    apiKeySavedText:
      '¡Maravilloso! Tu API Key de Google Gemini quedó guardada y cifrada en Windows. Contame qué necesitás o tocá **Ver pantalla** cuando quieras que revise algo.',
    settingsDescription:
      'El clásico mago de Windows 98/XP con túnica azul estrellada. Vive en la esquina inferior derecha y solo revisa tu pantalla cuando pulsás "Ver pantalla".',
    collapsedTooltip: 'Clic en Merlin: abrir chat y preguntar qué necesitás (no escanea pantalla automáticamente)',
  },
};

const COMPANION_CHARACTERS_EN: Record<CompanionCharacterId, CompanionCharacterMeta> = {
  clippy: {
    id: 'clippy',
    shortName: 'Clippy',
    displayName: 'Clippy (Classic)',
    headerTitle: 'Clippy AI',
    subtitle: 'Retro office assistant · Direct & practical',
    greetingTitle: 'Hi! I am Clippy, your assistant in Advantun Hub.',
    greetingQuestion: 'How can I help you today?',
    greetingHint:
      'Type your question below, or click View screen only when you want me to analyze what is currently open.',
    inputPlaceholder: 'Ask Clippy anything...',
    busyText: 'Clippy is analyzing and finding the best solution...',
    apiKeySavedText:
      'All set! Your Google Gemini API Key is saved and encrypted on Windows. Ask me anything or click **View screen** whenever you want me to inspect something.',
    settingsDescription:
      'Lives in the bottom-right corner. Click to greet and ask for help; it only looks at your screen when you click "View screen" or check the box.',
    collapsedTooltip: 'Click Clippy: open chat and ask for help (does not scan screen automatically)',
  },
  merlin: {
    id: 'merlin',
    shortName: 'Merlin',
    displayName: 'Merlin (Windows Wizard)',
    headerTitle: 'Merlin AI',
    subtitle: 'The classic Windows wizard assistant · Wise & friendly',
    greetingTitle: 'Greetings! I am Merlin, your wizard assistant in Advantun Hub.',
    greetingQuestion: 'How may I assist you today?',
    greetingHint:
      'Type your question below, or click View screen only when you want me to inspect what you have open.',
    inputPlaceholder: 'Ask Merlin what you need...',
    busyText: 'Merlin is consulting his grimoire and analyzing the best solution...',
    apiKeySavedText:
      'Marvelous! Your Google Gemini API Key is saved and encrypted on Windows. Tell me what you need or click **View screen** whenever you want me to inspect something.',
    settingsDescription:
      'The classic Windows 98/XP wizard in a starry blue robe. Lives in the bottom-right corner and only looks at your screen when you click "View screen".',
    collapsedTooltip: 'Click Merlin: open chat and ask for help (does not scan screen automatically)',
  },
};

export const COMPANION_CHARACTERS: Record<CompanionCharacterId, CompanionCharacterMeta> = COMPANION_CHARACTERS_ES;

export const COMPANION_CHARACTER_LIST: CompanionCharacterMeta[] = [
  COMPANION_CHARACTERS_ES.clippy,
  COMPANION_CHARACTERS_ES.merlin,
];

export function normalizeCompanionCharacter(raw: unknown): CompanionCharacterId {
  return raw === 'merlin' ? 'merlin' : 'clippy';
}

export function getCompanionMeta(id: CompanionCharacterId | undefined, lang?: AppLanguage): CompanionCharacterMeta {
  const key = normalizeCompanionCharacter(id);
  return normalizeLanguage(lang) === 'en' ? COMPANION_CHARACTERS_EN[key] : COMPANION_CHARACTERS_ES[key];
}

export function getCompanionList(lang?: AppLanguage): CompanionCharacterMeta[] {
  const map = normalizeLanguage(lang) === 'en' ? COMPANION_CHARACTERS_EN : COMPANION_CHARACTERS_ES;
  return [map.clippy, map.merlin];
}
