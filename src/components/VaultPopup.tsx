import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  KeyRound,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { normalizeLanguage, tr } from '../../shared/i18n';
import { applyCustomThemeCssVars } from '../utils/customTheme';
import {
  isDarkTheme,
  type AppConfig,
  type AppTheme,
  type CustomProfileSummary,
  type VaultActiveContext,
  type VaultProfileType,
} from '../../shared/types';

const ALL_THEMES: AppTheme[] = ['win95', 'win95-dark', 'dark', 'light', 'custom'];

export const VaultPopup: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [entries, setEntries] = useState<CustomProfileSummary[]>([]);
  const [activeCtx, setActiveCtx] = useState<VaultActiveContext>({ kind: 'none', label: 'Advantun Hub' });
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [fillingId, setFillingId] = useState<string | null>(null);

  // Quick inline editor right inside the popup (independent from CSV passwords)
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [profileType, setProfileType] = useState<VaultProfileType>('both');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const showEditorRef = useRef(showEditor);
  showEditorRef.current = showEditor;

  const lang = normalizeLanguage(config?.language);
  const L = useCallback((es: string, en: string) => tr(lang, es, en), [lang]);

  const refreshAll = useCallback(async () => {
    try {
      const [cfg, list, ctx] = await Promise.all([
        window.hubAPI.getConfig(),
        window.hubAPI.customVaultList(),
        window.hubAPI.vaultGetActiveContext(),
      ]);
      setConfig(cfg);
      setEntries(list);
      setActiveCtx(ctx);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('companion-mode');
    void refreshAll();
    const unsubCfg = window.hubAPI.onConfigUpdated(setConfig);
    const unsubVault = window.hubAPI.onCustomVaultUpdated(setEntries);
    const unsubState = window.hubAPI.onVaultPopupStateChange((open) => {
      if (open) {
        void refreshAll();
        setTimeout(() => {
          if (showEditorRef.current) nameInputRef.current?.focus();
          else searchInputRef.current?.focus();
        }, 40);
      }
    });
    return () => {
      document.documentElement.classList.remove('companion-mode');
      unsubCfg();
      unsubVault();
      unsubState();
    };
  }, [refreshAll]);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showEditor) {
          resetEditor();
        } else {
          window.hubAPI.vaultPopupClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showEditor]);

  const resetEditor = () => {
    setShowEditor(false);
    setEditingId(null);
    setProfileType('both');
    setName('');
    setUsername('');
    setPassword('');
    setNote('');
  };

  const openNewEditor = () => {
    setEditingId(null);
    setProfileType('both');
    setName('');
    setUsername('');
    setPassword('');
    setNote('');
    setShowEditor(true);
    setTimeout(() => nameInputRef.current?.focus(), 30);
  };

  const openEditProfile = (entry: CustomProfileSummary) => {
    setEditingId(entry.id);
    setProfileType(entry.profileType || 'both');
    setName(entry.name);
    setUsername(entry.username || '');
    setPassword('');
    setNote(entry.note || '');
    setShowEditor(true);
    setTimeout(() => nameInputRef.current?.focus(), 30);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const needsUser = profileType === 'both' || profileType === 'user';
    const needsPass = profileType === 'both' || profileType === 'pass';
    if (needsUser && !username.trim()) return;
    if (needsPass && !password && !editingId) return;

    setSaving(true);
    try {
      const updated = await window.hubAPI.customVaultSave({
        id: editingId || undefined,
        name: name.trim() || username.trim() || L('Perfil', 'Profile'),
        username: needsUser ? username.trim() : '',
        password: needsPass ? password : '',
        clearPassword: !needsPass,
        profileType,
        note: note.trim() || undefined,
      });
      setEntries(updated);
      resetEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    const updated = await window.hubAPI.customVaultDelete(id);
    setEntries(updated);
    if (editingId === id) resetEditor();
  };

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1500);
  };

  const handleCopyUser = async (entry: CustomProfileSummary) => {
    const ok = await window.hubAPI.customVaultCopyUsername(entry.id);
    if (ok) markCopied(`u-${entry.id}`);
  };

  const handleCopyPass = async (entry: CustomProfileSummary) => {
    const ok = await window.hubAPI.customVaultCopyPassword(entry.id);
    if (ok) markCopied(`p-${entry.id}`);
  };

  const handleAutofill = async (entry: CustomProfileSummary) => {
    if (fillingId) return;
    setFillingId(entry.id);
    try {
      await window.hubAPI.customVaultAutofillActive(entry.id);
    } finally {
      setFillingId(null);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q) ||
        (e.note || '').toLowerCase().includes(q),
    );
  }, [entries, search]);

  const canAutofillTarget = activeCtx.kind === 'web' || activeCtx.kind === 'embedded';
  const isRetro = config?.theme === 'win95' || config?.theme === 'win95-dark';

  return (
    <div className="w-full h-full p-[3px] select-none" style={{ background: 'transparent' }}>
      <div
        className={`w-full h-full flex flex-col overflow-hidden ${
          isRetro ? 'win-raised' : 'rounded-xl border border-[var(--border-strong)] fx-pop-in'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-primary)',
          boxShadow: '0 10px 28px rgba(0,0,0,0.42)',
        }}
      >
        {/* Title Bar */}
        <div
          className={`shrink-0 px-2.5 flex items-center justify-between gap-2 ${
            isRetro ? 'h-[26px]' : 'exp-header h-[34px]'
          }`}
          style={
            isRetro
              ? {
                  background: 'var(--titlebar-bg)',
                  color: 'var(--titlebar-text)',
                }
              : undefined
          }
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <KeyRound size={12} className={`shrink-0 ${isRetro ? '' : 'text-amber-400'}`} />
            <span className="text-[11.5px] font-bold truncate">
              {L('Mis Contraseñas Personalizadas', 'My Custom Passwords')}
            </span>
            <span
              className={`text-[9.5px] px-1.5 py-[1px] font-mono shrink-0 ${
                isRetro ? 'bg-black/25' : 'rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
              }`}
            >
              {entries.length}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => (showEditor ? resetEditor() : openNewEditor())}
              title={showEditor ? L('Cancelar edición', 'Cancel editing') : L('Agregar nuevo perfil personalizado', 'Add new custom profile')}
              className={`${
                isRetro
                  ? `win-btn h-[18px] px-1.5 text-[10px] font-bold ${showEditor ? 'win-btn-pressed' : ''}`
                  : `exp-btn-surface h-[22px] px-2 text-[10.5px] font-semibold ${showEditor ? 'exp-btn-active' : ''}`
              } flex items-center gap-0.5`}
            >
              <Plus size={10} />
              <span>{showEditor ? L('Volver', 'Back') : L('Nuevo', 'New')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.hubAPI.vaultPopupOpenSettings()}
              title={L('Abrir configuración completa en Ajustes', 'Open full configuration in Settings')}
              className={`${isRetro ? 'win-btn w-[18px] h-[18px]' : 'exp-btn w-[22px] h-[22px]'} flex items-center justify-center`}
            >
              <Settings size={11} />
            </button>
            <button
              type="button"
              onClick={() => window.hubAPI.vaultPopupClose()}
              title={L('Cerrar (Esc)', 'Close (Esc)')}
              className={`${isRetro ? 'win-btn w-[18px] h-[18px]' : 'exp-btn w-[22px] h-[22px]'} flex items-center justify-center`}
            >
              <X size={11} />
            </button>
          </div>
        </div>

        {/* Active Target Banner + Search (or Inline Add/Edit Form) */}
        {showEditor ? (
          <form
            onSubmit={handleSaveProfile}
            className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5"
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            <div className="win-raised p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {editingId
                    ? L('Editar perfil personalizado', 'Edit custom profile')
                    : L('Nuevo perfil personalizado', 'New custom profile')}
                </span>
                <span className="text-[9.5px] text-[var(--text-muted)]">
                  {L('Independiente del CSV', 'Independent of CSV')}
                </span>
              </div>

              {/* Type Selector */}
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['both', 'User + Pass'],
                    ['user', L('Solo User', 'User only')],
                    ['pass', L('Solo Pass', 'Pass only')],
                  ] as Array<[VaultProfileType, string]>
                ).map(([tId, lbl]) => (
                  <button
                    key={tId}
                    type="button"
                    onClick={() => setProfileType(tId)}
                    className={`win-btn h-[24px] text-[10.5px] ${
                      profileType === tId ? 'win-btn-pressed font-bold' : ''
                    }`}
                    style={profileType === tId ? { color: 'var(--accent)' } : undefined}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-0.5">
                  {L('Nombre del perfil', 'Profile name')}
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={L('Ej. WinBox Core / OLT Huawei / SSH Admin', 'e.g. Core WinBox / Huawei OLT / SSH Admin')}
                  className="win-sunken w-full h-[26px] px-2 text-[11px] outline-none text-[var(--text-primary)]"
                />
              </div>

              {(profileType === 'both' || profileType === 'user') && (
                <div>
                  <label className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-0.5">
                    {L('Usuario', 'Username')}
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="win-sunken w-full h-[26px] px-2 text-[11px] font-mono outline-none text-[var(--text-primary)]"
                  />
                </div>
              )}

              {(profileType === 'both' || profileType === 'pass') && (
                <div>
                  <label className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-0.5">
                    {editingId
                      ? L('Contraseña (vacía = mantener actual)', 'Password (blank = keep current)')
                      : L('Contraseña', 'Password')}
                  </label>
                  <input
                    type="password"
                    required={!editingId}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="win-sunken w-full h-[26px] px-2 text-[11px] font-mono outline-none text-[var(--text-primary)]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-0.5">
                  {L('Nota / Etiqueta (opcional)', 'Note / Label (optional)')}
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={L('Ej. Routers zona norte / PuTTY', 'e.g. North zone routers / PuTTY')}
                  className="win-sunken w-full h-[26px] px-2 text-[11px] outline-none text-[var(--text-primary)]"
                />
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="win-btn flex-1 h-[27px] px-3 text-[11px] font-bold flex items-center justify-center gap-1.5"
                  style={{ color: 'var(--accent)' }}
                >
                  <Save size={12} />
                  <span>{editingId ? L('Guardar cambios', 'Save changes') : L('Guardar perfil', 'Save profile')}</span>
                </button>
                <button
                  type="button"
                  onClick={resetEditor}
                  className="win-btn h-[27px] px-3 text-[11px]"
                >
                  {L('Cancelar', 'Cancel')}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <>
            <div
              className="shrink-0 p-2 space-y-1.5 border-b"
              style={{
                backgroundColor: 'var(--bg-topbar)',
                borderColor: 'var(--bevel-mid-dark)',
              }}
            >
              <div
                className={`${
                  isRetro ? 'win-well' : 'rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]'
                } px-2 py-1 flex items-center justify-between gap-1.5 text-[10.5px]`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {activeCtx.kind === 'embedded' ? (
                    <Monitor size={11} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Globe size={11} className="text-sky-600 dark:text-sky-400 shrink-0" />
                  )}
                  <span className="text-[var(--text-muted)] shrink-0">{L('Destino:', 'Target:')}</span>
                  <span className="font-bold truncate text-[var(--text-primary)]">{activeCtx.label}</span>
                </div>
                <span
                  className={`text-[9px] font-bold px-1.5 py-[1px] rounded shrink-0 ${
                    canAutofillTarget
                      ? 'bg-emerald-600/20 text-emerald-700 dark:text-emerald-400'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {canAutofillTarget ? L('Listo', 'Ready') : L('Solo copiar', 'Copy only')}
                </span>
              </div>

              <div className={`${isRetro ? 'win-sunken h-[25px]' : 'exp-omnibar h-[28px]'} px-2 flex items-center gap-1.5`}>
                <Search size={12} className="text-[var(--text-muted)] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={L('Buscar perfil, usuario o nota...', 'Search profile, username, or note...')}
                  className="flex-1 bg-transparent text-[11px] outline-none text-[var(--text-primary)]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            </div>

            {/* Profile List */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5" style={{ backgroundColor: 'var(--bg-app)' }}>
              {entries.length === 0 ? (
                <div className="win-sunken p-5 text-center space-y-2.5">
                  <KeyRound size={24} className="mx-auto text-[var(--text-muted)] opacity-75" />
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    {L('Sin contraseñas personalizadas', 'No custom passwords yet')}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    {L(
                      'Este apartado es independiente de tus contraseñas importadas por CSV. Agrega aquí tus accesos frecuentes (User + Pass, Solo User o Solo Pass) para usarlos en cualquier web, WinBox o PuTTY.',
                      'This list is independent from your CSV-imported passwords. Add your frequent credentials here (User + Pass, User only, or Pass only) to use in any web, WinBox, or PuTTY.',
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={openNewEditor}
                    className="win-btn h-[26px] px-3 text-[11px] font-bold inline-flex items-center gap-1.5"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Plus size={12} />
                    {L('Agregar primer perfil', 'Add first profile')}
                  </button>
                </div>
              ) : filteredEntries.length === 0 ? (
                <div className="win-sunken p-6 text-center text-[11px] text-[var(--text-muted)]">
                  {L('No hay perfiles que coincidan con tu búsqueda.', 'No profiles match your search.')}
                </div>
              ) : (
                filteredEntries.map((entry) => {
                  const userCopied = copiedKey === `u-${entry.id}`;
                  const passCopied = copiedKey === `p-${entry.id}`;
                  const isFilling = fillingId === entry.id;

                  const typeBadge =
                    entry.profileType === 'user'
                      ? { label: L('Solo User', 'User only'), cls: 'bg-violet-500/20 text-violet-700 dark:text-violet-300' }
                      : entry.profileType === 'pass'
                        ? { label: L('Solo Pass', 'Pass only'), cls: 'bg-amber-500/20 text-amber-700 dark:text-amber-300' }
                        : { label: 'User + Pass', cls: 'bg-sky-500/20 text-sky-700 dark:text-sky-300' };

                  return (
                    <div
                      key={entry.id}
                      className="win-raised p-2 space-y-1.5"
                      style={{ backgroundColor: 'var(--bg-surface)' }}
                    >
                      {/* Profile Title + Quick Edit/Delete */}
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11.5px] font-bold text-[var(--text-primary)] truncate">
                              {entry.name}
                            </span>
                            <span className={`text-[9px] font-bold px-1 py-[1px] shrink-0 ${typeBadge.cls}`}>
                              {typeBadge.label}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5 flex items-center gap-1">
                            {entry.hasUsername && (
                              <span className="font-mono text-[var(--text-secondary)] truncate">{entry.username}</span>
                            )}
                            {entry.hasUsername && entry.note && <span>·</span>}
                            {entry.note && <span className="truncate">{entry.note}</span>}
                            {!entry.hasUsername && !entry.note && (
                              <span className="italic">{L('Contraseña cifrada', 'Encrypted password')}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditProfile(entry)}
                            title={L('Editar perfil', 'Edit profile')}
                            className="win-toolbar-btn w-[20px] h-[20px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <Pencil size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProfile(entry.id)}
                            title={L('Eliminar perfil', 'Delete profile')}
                            className="win-toolbar-btn w-[20px] h-[20px] flex items-center justify-center text-[var(--text-muted)] hover:text-red-500"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      </div>

                      {/* Action Buttons: Copy User / Copy Pass + Autofill */}
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        {entry.hasUsername && (
                          <button
                            type="button"
                            onClick={() => void handleCopyUser(entry)}
                            title={L('Copiar usuario al portapapeles', 'Copy username to clipboard')}
                            className="win-btn h-[23px] px-2 text-[10.5px] font-medium flex items-center gap-1 flex-1 justify-center min-w-[82px]"
                          >
                            {userCopied ? (
                              <Check size={11} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <User size={11} className="shrink-0" />
                            )}
                            <span className="truncate">
                              {userCopied ? L('Copiado', 'Copied') : L('Copiar User', 'Copy User')}
                            </span>
                          </button>
                        )}

                        {entry.hasPassword && (
                          <button
                            type="button"
                            onClick={() => void handleCopyPass(entry)}
                            title={L('Copiar contraseña al portapapeles', 'Copy password to clipboard')}
                            className="win-btn h-[23px] px-2 text-[10.5px] font-medium flex items-center gap-1 flex-1 justify-center min-w-[82px]"
                          >
                            {passCopied ? (
                              <Check size={11} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <Copy size={11} className="shrink-0" />
                            )}
                            <span className="truncate">
                              {passCopied ? L('Copiado', 'Copied') : L('Copiar Pass', 'Copy Pass')}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={!canAutofillTarget || isFilling}
                          onClick={() => void handleAutofill(entry)}
                          title={
                            canAutofillTarget
                              ? L(
                                  'Leer la página o programa activo y autocompletar los campos detectados',
                                  'Read the active page or program and autofill detected fields',
                                )
                              : L(
                                  'Abre una web o programa integrado para usar Autocompletar',
                                  'Open a web page or embedded program to use Autofill',
                                )
                          }
                          className="win-btn h-[23px] px-2.5 text-[10.5px] font-bold flex items-center gap-1 shrink-0"
                          style={canAutofillTarget ? { color: 'var(--accent)' } : undefined}
                        >
                          {isFilling ? (
                            <Loader2 size={11} className="animate-spin shrink-0" />
                          ) : (
                            <Sparkles size={11} className="shrink-0" />
                          )}
                          <span>{L('Autocompletar', 'Autofill')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* Footer Tip */}
        <div
          className="shrink-0 px-2 py-1 border-t flex items-center justify-between text-[10px] text-[var(--text-muted)]"
          style={{
            backgroundColor: 'var(--bg-topbar)',
            borderColor: 'var(--bevel-mid-dark)',
          }}
        >
          <span className="truncate">
            {L('Perfiles independientes del CSV · Cifrado DPAPI', 'Independent from CSV · DPAPI encrypted')}
          </span>
          <span className="font-mono shrink-0 ml-2">Esc</span>
        </div>
      </div>
    </div>
  );
};
