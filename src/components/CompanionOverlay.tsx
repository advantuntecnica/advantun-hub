import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  ExternalLink,
  KeyRound,
  Minus,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { getCompanionMeta, normalizeCompanionCharacter } from '../../shared/companions';
import { getLocaleCode, normalizeLanguage, tr } from '../../shared/i18n';
import {
  isDarkTheme,
  type AppConfig,
  type AppTheme,
  type CompanionCharacterId,
  type CompanionMessage,
  type CompanionMood,
  type CompanionStatus,
} from '../../shared/types';
import { playNotificationSound } from '../utils/sound';
import { CompanionCharacter } from './CompanionCharacter';

/**
 * Lightweight pure-text inline formatter (bold **...** and `code`) — keeps Clippy strictly text-only
 * while making commands, IPs, and steps clean and scannable inside the speech bubble.
 */
function renderFormattedLine(line: string, keyPrefix: string): React.ReactNode {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-bold">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="px-1 py-[1px] font-mono text-[10.5px] rounded-xs"
          style={{ backgroundColor: 'rgba(0,0,0,0.1)' }}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{tok}</React.Fragment>;
  });
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1 leading-[1.42]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const isBullet = /^[-*•]\s+/.test(trimmed);
        if (isBullet) {
          return (
            <div key={i} className="pl-2.5 relative">
              <span className="absolute left-0">•</span>
              {renderFormattedLine(trimmed.replace(/^[-*•]\s+/, ''), `l-${i}`)}
            </div>
          );
        }
        return <div key={i}>{renderFormattedLine(line, `l-${i}`)}</div>;
      })}
    </div>
  );
}

export const CompanionOverlay: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [status, setStatus] = useState<CompanionStatus | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState<CompanionMood>('idle');
  const [messages, setMessages] = useState<CompanionMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [includeScreenOnSend, setIncludeScreenOnSend] = useState(false);
  const [showQuickKeyBox, setShowQuickKeyBox] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const configRef = useRef<AppConfig | null>(null);
  configRef.current = config;

  // Click-and-hold drag state so the user can reposition the AI Companion anywhere freely
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    lastScreenX: number;
    lastScreenY: number;
  }>({ active: false, moved: false, lastScreenX: 0, lastScreenY: 0 });
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const st = dragStateRef.current;
      if (!st.active) return;
      const dx = e.screenX - st.lastScreenX;
      const dy = e.screenY - st.lastScreenY;
      if (!st.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      st.moved = true;
      st.lastScreenX = e.screenX;
      st.lastScreenY = e.screenY;
      window.hubAPI.companionDragBy(dx, dy);
    };
    const onMouseUp = () => {
      const st = dragStateRef.current;
      if (!st.active) return;
      if (st.moved) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);
      }
      st.active = false;
      st.moved = false;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const handleCompanionMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      moved: false,
      lastScreenX: e.screenX,
      lastScreenY: e.screenY,
    };
  };

  // Mark document as transparent companion mode
  useEffect(() => {
    document.documentElement.classList.add('companion-mode');
    return () => {
      document.documentElement.classList.remove('companion-mode');
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const [cfg, st] = await Promise.all([
        window.hubAPI.getConfig(),
        window.hubAPI.companionGetStatus(),
      ]);
      setConfig(cfg);
      setStatus(st);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    const unsubCfg = window.hubAPI.onConfigUpdated((nextCfg) => {
      setConfig(nextCfg);
      window.hubAPI
        .companionGetStatus()
        .then(setStatus)
        .catch(() => {});
    });
    return () => {
      unsubCfg();
    };
  }, [refreshStatus]);

  const lang = normalizeLanguage(config?.language);
  const locale = getLocaleCode(lang);
  const L = useCallback((es: string, en: string) => tr(lang, es, en), [lang]);

  const activeCharacter: CompanionCharacterId = normalizeCompanionCharacter(
    config?.companionCharacter ?? status?.character,
  );
  const charMeta = getCompanionMeta(activeCharacter, lang);

  // Apply theme CSS class & language cleanly
  useEffect(() => {
    if (!config) return;
    const html = document.documentElement;
    const allThemes: AppTheme[] = [
      'win95',
      'win95-dark',
      'dark',
      'light',
      'custom',
    ];
    for (const t of allThemes) html.classList.remove(`theme-${t}`);
    html.classList.remove('dark');
    html.classList.add(`theme-${config.theme}`, 'companion-mode');
    html.lang = normalizeLanguage(config.language);
    if (isDarkTheme(config.theme)) {
      html.classList.add('dark');
    }
  }, [config]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy, showQuickKeyBox]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded) {
        e.preventDefault();
        collapseOverlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const playReplySound = useCallback(() => {
    const cfg = configRef.current;
    if (cfg?.notificationSoundEnabled !== false) {
      playNotificationSound(
        cfg?.notificationSoundStyle || 'crystal-chime',
        cfg?.notificationVolume ?? 85,
      );
    }
  }, []);

  const expandOverlay = useCallback(() => {
    setExpanded(true);
    window.hubAPI.companionSetExpanded(true);
    setTimeout(() => inputRef.current?.focus(), 90);
  }, []);

  const collapseOverlay = useCallback(() => {
    setExpanded(false);
    setShowQuickKeyBox(false);
    window.hubAPI.companionSetExpanded(false);
  }, []);

  const askClippy = useCallback(
    async (opts: { prompt?: string; includeScreen: boolean }) => {
      if (busy) return;

      const latestStatus = await window.hubAPI.companionGetStatus();
      setStatus(latestStatus);

      if (!latestStatus.hasApiKey) {
        expandOverlay();
        setMood('curious');
        setShowQuickKeyBox(true);
        return;
      }

      const trimmed = (opts.prompt || '').trim();
      const userBubbleText = trimmed
        ? opts.includeScreen
          ? `${trimmed} ${L('[con pantalla]', '[with screen]')}`
          : trimmed
        : L(
            'Analiza lo que hay en mi pantalla y dime qué harías para resolverlo.',
            'Analyze what is on my screen and tell me how you would solve it.',
          );

      const historySnapshot = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));

      setShowQuickKeyBox(false);
      setMessages((prev) => [
        ...prev,
        {
          role: 'user',
          text: userBubbleText,
          timestamp: Date.now(),
          withScreen: opts.includeScreen,
        },
      ]);
      setBusy(true);
      setMood('thinking');
      expandOverlay();

      try {
        const res = await window.hubAPI.companionAsk({
          prompt: trimmed || undefined,
          includeScreen: opts.includeScreen,
          history: historySnapshot,
        });

        if (res.ok && res.text) {
          const nextMood: CompanionMood = res.mood || 'idea';
          setMood(nextMood);
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              text: res.text!,
              timestamp: Date.now(),
              mood: nextMood,
            },
          ]);
          // Pure text + pleasant notification sound ONLY (never voice/TTS!)
          playReplySound();
        } else {
          setMood(res.mood || 'concerned');
          if (res.needsApiKey) {
            setShowQuickKeyBox(true);
          }
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              text: res.error || L('No pude completar la consulta con Google Gemini.', 'Could not complete the Google Gemini request.'),
              timestamp: Date.now(),
              mood: 'concerned',
            },
          ]);
          playReplySound();
        }
      } catch {
        setMood('concerned');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: L('Ocurrió un error inesperado al consultar a Gemini.', 'An unexpected error occurred while contacting Gemini.'),
            timestamp: Date.now(),
            mood: 'concerned',
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy, expandOverlay, L, messages, playReplySound],
  );

  // Direct click on the companion: opens chat when collapsed, closes/collapses chat when expanded
  const handleCompanionClick = () => {
    if (!expanded) {
      setMood('happy');
      expandOverlay();
      if (status && !status.hasApiKey) {
        setShowQuickKeyBox(true);
      }
    } else {
      collapseOverlay();
    }
  };

  // Optional 1-click screen analysis action from hover button when user explicitly wants it
  const handleQuickAnalyzeScreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    void askClippy({ includeScreen: true });
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = inputText.trim();
    if (!txt || busy) return;
    const withScreen = includeScreenOnSend;
    setInputText('');
    setIncludeScreenOnSend(false);
    void askClippy({ prompt: txt, includeScreen: withScreen });
  };

  const handleSaveQuickKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyDraft.trim()) return;
    setSavingKey(true);
    try {
      const next = await window.hubAPI.companionSaveApiKey(apiKeyDraft.trim());
      setStatus(next);
      setApiKeyDraft('');
      setShowQuickKeyBox(false);
      setMood('happy');
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: charMeta.apiKeySavedText,
          timestamp: Date.now(),
          mood: 'happy',
        },
      ]);
      playReplySound();
    } finally {
      setSavingKey(false);
    }
  };

  const isDark = isDarkTheme(config?.theme, config?.customTheme);
  const bubbleTheme = (() => {
    switch (config?.theme) {
      case 'custom':
        return {
          bg: config.customTheme?.bgSurface || '#1b1f33',
          border: config.customTheme?.accent || '#a855f7',
          text: config.customTheme?.textPrimary || '#f1f5f9',
        };
      default:
        return isDark
          ? { bg: '#27261f', border: '#6b6546', text: '#f3f1dc' }
          : { bg: '#ffffe1', border: '#2b2b2b', text: '#111111' };
    }
  })();
  const bubbleBg = bubbleTheme.bg;
  const bubbleBorder = bubbleTheme.border;
  const bubbleText = bubbleTheme.text;

  // =========================================================================
  // COLLAPSED VIEW: Just animated companion in the bottom-right corner
  // =========================================================================
  if (!expanded) {
    return (
      <div
        className="w-full h-full flex flex-col items-end justify-end relative select-none"
        style={{ background: 'transparent' }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {/* Subtle floating action hint on hover (explicit on-demand screen review) */}
        {hovered && (
          <div className="absolute top-0.5 right-1 flex items-center gap-1 z-20 animate-fade-slide-up">
            <button
              type="button"
              onClick={handleQuickAnalyzeScreen}
              title={L(
                `Pedirle a ${charMeta.shortName} que revise la pantalla ahora`,
                `Ask ${charMeta.shortName} to inspect your screen now`,
              )}
              className="win-btn h-[20px] px-1.5 text-[10px] font-bold flex items-center gap-1 shadow-sm"
              style={{ backgroundColor: bubbleBg, color: bubbleText, borderColor: bubbleBorder }}
            >
              <Eye size={10} />
              <span>{L('Ver pantalla', 'View screen')}</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onMouseDown={handleCompanionMouseDown}
          onClick={() => {
            if (suppressNextClickRef.current) return;
            handleCompanionClick();
          }}
          title={`${charMeta.collapsedTooltip} · ${L('Mantener pulsado para mover', 'Click & drag to move')}`}
          className="cursor-grab active:cursor-grabbing bg-transparent border-0 p-0 m-0 outline-none flex items-end justify-end pr-1 pb-0.5"
        >
          <CompanionCharacter character={activeCharacter} mood={mood} hovered={hovered} busy={busy} size={92} />
        </button>
      </div>
    );
  }

  // =========================================================================
  // EXPANDED VIEW: Classic Clippy Speech Bubble + Animated Clippy below
  // =========================================================================
  return (
    <div
      className="w-full h-full flex flex-col justify-end items-end p-1 select-none"
      style={{ background: 'transparent' }}
    >
      {/* CLASSIC CLIPPY SPEECH BUBBLE */}
      <div
        className="w-full flex-1 min-h-0 flex flex-col relative animate-fade-slide-up"
        style={{
          backgroundColor: bubbleBg,
          color: bubbleText,
          border: `2px solid ${bubbleBorder}`,
          borderRadius: config?.theme === 'dark' || config?.theme === 'light' ? '10px' : '2px',
          boxShadow: '3px 4px 12px rgba(0,0,0,0.34)',
        }}
      >
        {/* Header Bar */}
        <div
          className="shrink-0 px-2.5 py-1.5 flex items-center justify-between gap-2 border-b"
          style={{
            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.18)',
            backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {activeCharacter === 'merlin' ? (
              <Wand2 size={13} className="text-blue-500 dark:text-sky-400 shrink-0" />
            ) : (
              <Sparkles size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span className="text-[12px] font-bold truncate">{charMeta.headerTitle}</span>
            {status?.model && (
              <span
                className="text-[9.5px] font-mono px-1 py-[1px] truncate max-w-[115px]"
                style={{
                  backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
                }}
              >
                {status.model}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => void askClippy({ includeScreen: true })}
              title={L('Capturar y analizar tu pantalla actual ahora', 'Capture and analyze your current screen now')}
              className="win-btn h-[21px] px-1.5 text-[10.5px] font-bold flex items-center gap-1"
            >
              <Eye size={11} />
              <span>{L('Ver pantalla', 'View screen')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMessages([])}
              title={L('Limpiar conversación', 'Clear chat')}
              className="win-btn h-[21px] w-[22px] flex items-center justify-center"
            >
              <Trash2 size={10} />
            </button>
            <button
              type="button"
              onClick={() => setShowQuickKeyBox((v) => !v)}
              title={L('Configurar API Key de Google Gemini', 'Configure Google Gemini API Key')}
              className="win-btn h-[21px] w-[22px] flex items-center justify-center"
            >
              <KeyRound size={10} />
            </button>
            <button
              type="button"
              onClick={() => {
                collapseOverlay();
                window.hubAPI.companionOpenSettings();
              }}
              title={L('Abrir ajustes del Compañero IA', 'Open AI Companion settings')}
              className="win-btn h-[21px] w-[22px] flex items-center justify-center"
            >
              <Settings size={10} />
            </button>
            <button
              type="button"
              onClick={collapseOverlay}
              title={L('Minimizar globo (Esc)', 'Minimize bubble (Esc)')}
              className="win-btn h-[21px] w-[22px] flex items-center justify-center font-bold"
            >
              <Minus size={11} />
            </button>
          </div>
        </div>

        {/* Inline API Key Setup Card (shown if missing key or user clicked key button) */}
        {showQuickKeyBox && (
          <form
            onSubmit={handleSaveQuickKey}
            className="shrink-0 p-2.5 border-b space-y-2 text-[11px]"
            style={{
              borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.18)',
              backgroundColor: isDark ? 'rgba(245,158,11,0.12)' : '#fff9c4',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{L('API Key de Google Gemini', 'Google Gemini API Key')}</span>
              <button
                type="button"
                onClick={() => window.hubAPI.companionOpenExternal('https://aistudio.google.com/apikey')}
                className="underline text-[10.5px] flex items-center gap-0.5 text-blue-700 dark:text-sky-400 cursor-pointer"
              >
                {L('Obtener gratis en AI Studio', 'Get free key on AI Studio')}
                <ExternalLink size={9} />
              </button>
            </div>
            {status?.hasApiKey && (
              <div className="text-[10px] opacity-80">
                {L('Clave actual guardada (cifrada):', 'Current saved key (encrypted):')}{' '}
                <code className="font-mono">{status.apiKeyHint}</code>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <input
                type="password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder={L('Pega tu clave AIza...', 'Paste your AIza key...')}
                className="win-sunken flex-1 h-[24px] px-2 text-[11px] font-mono outline-none"
              />
              <button
                type="submit"
                disabled={savingKey || !apiKeyDraft.trim()}
                className="win-btn h-[24px] px-2.5 text-[11px] font-bold"
              >
                {savingKey ? '...' : L('Guardar', 'Save')}
              </button>
            </div>
          </form>
        )}

        {/* Messages Area (Pure Text) */}
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2 text-[11.5px] select-text">
          {messages.length === 0 && !busy ? (
            <div className="space-y-2 py-2">
              <div className="font-bold text-[12px]">{charMeta.greetingTitle}</div>
              <div className="font-bold text-[12.5px]">{charMeta.greetingQuestion}</div>
              <div className="opacity-85 leading-relaxed">{charMeta.greetingHint}</div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => void askClippy({ includeScreen: true })}
                  className="win-btn h-[24px] px-2 text-[10.5px] font-bold flex items-center gap-1"
                >
                  <Eye size={11} />
                  {L('Ver y analizar pantalla', 'View & analyze screen')}
                </button>
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={`${msg.timestamp}-${idx}`}
                className={`p-2 ${msg.role === 'user' ? 'ml-6' : 'mr-2'}`}
                style={{
                  backgroundColor:
                    msg.role === 'user'
                      ? isDark
                        ? 'rgba(56, 189, 248, 0.16)'
                        : 'rgba(0, 0, 128, 0.09)'
                      : isDark
                        ? 'rgba(255, 255, 255, 0.06)'
                        : 'rgba(255, 255, 255, 0.72)',
                  border: `1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)'}`,
                }}
              >
                <div className="text-[9.5px] font-bold opacity-70 mb-0.5 flex items-center justify-between">
                  <span>{msg.role === 'user' ? L('Tú', 'You') : charMeta.shortName}</span>
                  <span className="font-mono">
                    {new Date(msg.timestamp).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                {msg.role === 'assistant' ? renderFormattedText(msg.text) : <div>{msg.text}</div>}
              </div>
            ))
          )}

          {busy && (
            <div
              className="p-2 mr-4 flex items-center gap-2 text-[11px] italic opacity-85"
              style={{
                backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.72)',
                border: `1px dashed ${bubbleBorder}`,
              }}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0" />
              <span>{charMeta.busyText}</span>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSendText}
          className="shrink-0 p-2 border-t space-y-1.5"
          style={{
            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.18)',
            backgroundColor: isDark ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.03)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              disabled={busy}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={charMeta.inputPlaceholder}
              className="win-sunken flex-1 h-[26px] px-2 text-[11.5px] outline-none"
            />
            <button
              type="submit"
              disabled={busy || !inputText.trim()}
              title={L('Enviar pregunta', 'Send question')}
              className="win-btn h-[26px] px-2.5 text-[11px] font-bold flex items-center gap-1 shrink-0"
            >
              <Send size={11} />
              <span>{L('Enviar', 'Send')}</span>
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px] opacity-80">
            <label className="flex items-center gap-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeScreenOnSend}
                onChange={(e) => setIncludeScreenOnSend(e.target.checked)}
              />
              <span>{L('Incluir captura de pantalla al enviar', 'Include screenshot when sending')}</span>
            </label>
            <span>{L('Solo texto · Sin voz', 'Text only · No voice')}</span>
          </div>
        </form>

        {/* Speech Bubble Pointer Tail */}
        <div
          className="absolute -bottom-[10px] right-[40px] w-0 h-0 pointer-events-none"
          style={{
            borderLeft: '10px solid transparent',
            borderRight: '10px solid transparent',
            borderTop: `10px solid ${bubbleBorder}`,
          }}
        />
        <div
          className="absolute -bottom-[7px] right-[42px] w-0 h-0 pointer-events-none"
          style={{
            borderLeft: '8px solid transparent',
            borderRight: '8px solid transparent',
            borderTop: `8px solid ${bubbleBg}`,
          }}
        />
      </div>

      {/* COMPANION STANDING RIGHT UNDER THE SPEECH BUBBLE */}
      <div
        className="shrink-0 pt-2 pr-1 flex items-end justify-end"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          type="button"
          onMouseDown={handleCompanionMouseDown}
          onClick={() => {
            if (suppressNextClickRef.current) return;
            handleCompanionClick();
          }}
          title={`${charMeta.headerTitle} (${L('clic para cerrar, mantener pulsado para mover', 'click to close, drag to move')})`}
          className="cursor-grab active:cursor-grabbing bg-transparent border-0 p-0 m-0 outline-none"
        >
          <CompanionCharacter character={activeCharacter} mood={mood} hovered={hovered} busy={busy} size={86} />
        </button>
      </div>
    </div>
  );
};
