import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  Lightbulb,
  Lock,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FeedbackCategory,
  FeedbackItem,
  FeedbackState,
  FeedbackStatus,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface FeedbackDrawerProps {
  state: FeedbackState;
  onClose: () => void;
  onStateChange: (next: FeedbackState) => void;
}

const CATEGORIES: Array<{
  id: FeedbackCategory;
  labelEs: string;
  labelEn: string;
  color: string;
  bg: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  {
    id: 'bug',
    labelEs: 'Falla / Bug',
    labelEn: 'Bug / Issue',
    color: 'text-rose-400',
    bg: 'bg-rose-500/15 border-rose-500/30',
    icon: Bug,
  },
  {
    id: 'suggestion',
    labelEs: 'Sugerencia',
    labelEn: 'Suggestion',
    color: 'text-amber-400',
    bg: 'bg-amber-500/15 border-amber-500/30',
    icon: Lightbulb,
  },
  {
    id: 'improvement',
    labelEs: 'Mejora',
    labelEn: 'Improvement',
    color: 'text-sky-400',
    bg: 'bg-sky-500/15 border-sky-500/30',
    icon: Sparkles,
  },
  {
    id: 'other',
    labelEs: 'Otro',
    labelEn: 'Other',
    color: 'text-slate-400',
    bg: 'bg-slate-500/15 border-slate-500/30',
    icon: MessageSquare,
  },
];

const STATUS_META: Record<
  FeedbackStatus,
  { labelEs: string; labelEn: string; badgeClass: string }
> = {
  new: {
    labelEs: 'Nuevo',
    labelEn: 'New',
    badgeClass: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  },
  read: {
    labelEs: 'Leído',
    labelEn: 'Read',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  in_progress: {
    labelEs: 'En progreso',
    labelEn: 'In progress',
    badgeClass: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  },
  resolved: {
    labelEs: 'Resuelto',
    labelEn: 'Resolved',
    badgeClass: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
  },
  archived: {
    labelEs: 'Archivado',
    labelEn: 'Archived',
    badgeClass: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  },
};

function formatDateTime(ts: number): string {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return '';
  }
}

export const FeedbackDrawer: React.FC<FeedbackDrawerProps> = ({
  state,
  onClose,
  onStateChange,
}) => {
  const { L } = useI18n();

  // Tabs: admin sees 'inbox' | 'submit', regular users see 'submit' | 'mine'
  const [activeTab, setActiveTab] = useState<'inbox' | 'submit' | 'mine'>(() =>
    state.adminEnabled ? 'inbox' : 'submit',
  );
  const [refreshingMine, setRefreshingMine] = useState(false);
  const [showAdminConfig, setShowAdminConfig] = useState(false);

  // User submission form state
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [author, setAuthor] = useState(() => state.defaultAuthor || '');
  const authorInitializedRef = React.useRef(Boolean(state.defaultAuthor));
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);

  // Admin unlock/config state
  const [endpointInput, setEndpointInput] = useState(state.endpointUrl || '');
  const [tokenInput, setTokenInput] = useState('');
  const [configuringAdmin, setConfiguringAdmin] = useState(false);
  const [adminConfigError, setAdminConfigError] = useState<string | null>(null);

  // Admin inbox filter/edit state
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Only initialize author ONCE if it wasn't ready on first render — NEVER overwrite while user is typing/backspacing!
  useEffect(() => {
    if (!authorInitializedRef.current && state.defaultAuthor) {
      authorInitializedRef.current = true;
      setAuthor(state.defaultAuthor);
    }
  }, [state.defaultAuthor]);

  useEffect(() => {
    if (state.adminEnabled && state.endpointUrl && !endpointInput) {
      setEndpointInput(state.endpointUrl);
    }
  }, [state.adminEnabled, state.endpointUrl, endpointInput]);

  // Enable LIVE polling (4s) while the Feedback drawer is open for both Admin & regular Users!
  useEffect(() => {
    window.hubAPI.feedbackSetLiveMode(true);
    return () => {
      window.hubAPI.feedbackSetLiveMode(false);
    };
  }, []);

  const handleRefreshMine = async () => {
    setRefreshingMine(true);
    try {
      const next = await window.hubAPI.feedbackRefreshMySubmissions();
      onStateChange(next);
    } finally {
      setRefreshingMine(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setShowAdminConfig((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredItems = useMemo(() => {
    if (!state.adminEnabled) return [];
    const q = searchQuery.trim().toLowerCase();
    return state.items.filter((it) => {
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (!q) return true;
      return (
        it.message.toLowerCase().includes(q) ||
        it.author.toLowerCase().includes(q) ||
        it.machine.toLowerCase().includes(q) ||
        (it.adminNote || '').toLowerCase().includes(q)
      );
    });
  }, [state.adminEnabled, state.items, statusFilter, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const trimmedAuthor = author.trim();
    if (!trimmedAuthor) {
      setSubmitError(L('Ingresá tu nombre (es obligatorio).', 'Please enter your name (required).'));
      return;
    }
    const trimmed = message.trim();
    if (!trimmed) {
      setSubmitError(L('Escribí un comentario antes de enviar.', 'Please write a comment before sending.'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await window.hubAPI.feedbackSubmit({
        category,
        author: trimmedAuthor,
        message: trimmed,
      });
      if (!res.ok) {
        setSubmitError(res.error || L('No se pudo enviar el comentario.', 'Could not send feedback.'));
      } else {
        setSubmittedOk(true);
        setMessage('');
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminConfigure = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminConfigError(null);
    setConfiguringAdmin(true);
    try {
      const res = await window.hubAPI.feedbackAdminConfigure({
        endpointUrl: endpointInput.trim() || undefined,
        adminToken: tokenInput.trim(),
      });
      if (!res.ok) {
        setAdminConfigError(res.error || L('No se pudo activar el Modo Admin.', 'Could not enable Admin Mode.'));
      } else {
        if (res.state) onStateChange(res.state);
        setTokenInput('');
        setShowAdminConfig(false);
        setActiveTab('inbox');
      }
    } catch (err) {
      setAdminConfigError(err instanceof Error ? err.message : String(err));
    } finally {
      setConfiguringAdmin(false);
    }
  };

  const handleAdminDisable = async () => {
    const next = await window.hubAPI.feedbackAdminDisable();
    onStateChange(next);
    setShowAdminConfig(false);
    setActiveTab('submit');
  };

  const handleSync = async () => {
    const res = await window.hubAPI.feedbackAdminSync(true);
    if (res.state) onStateChange(res.state);
  };

  const handleUpdateStatus = async (item: FeedbackItem, status: FeedbackStatus) => {
    setBusyItemId(item.id);
    try {
      const res = await window.hubAPI.feedbackAdminUpdate({ id: item.id, status });
      if (res.ok && res.state) onStateChange(res.state);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSaveNote = async (item: FeedbackItem) => {
    setBusyItemId(item.id);
    try {
      const res = await window.hubAPI.feedbackAdminUpdate({
        id: item.id,
        adminNote: editingNoteText.trim(),
      });
      if (res.ok && res.state) {
        onStateChange(res.state);
        setEditingNoteId(null);
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyItemId(id);
    try {
      const res = await window.hubAPI.feedbackAdminDelete(id);
      if (res.ok && res.state) {
        onStateChange(res.state);
        setConfirmDeleteId(null);
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const getCategoryMeta = (cat: FeedbackCategory) =>
    CATEGORIES.find((c) => c.id === cat) ?? CATEGORIES[3];

  return (
    <aside
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-strong)',
      }}
      className="fx-drawer-in w-[430px] max-w-[46vw] shrink-0 h-full border-l shadow-xl flex flex-col text-[var(--text-primary)] z-20"
    >
        {/* Header */}
        <div
          className="h-[52px] shrink-0 px-4 flex items-center justify-between border-b"
          style={{
            backgroundColor: 'var(--bg-topbar)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-emerald-500/15 text-emerald-400 shrink-0">
              <MessageSquarePlus size={15} />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-bold leading-tight truncate flex items-center gap-1.5">
                {L('Centro de Comentarios', 'Feedback Center')}
                <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE
                </span>
                {state.adminEnabled && (
                  <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    ADMIN
                  </span>
                )}
              </div>
              <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                {state.adminEnabled
                  ? L('Bandeja privada solo visible en tu PC', 'Private inbox visible only on your PC')
                  : L('Reportá fallas o sugerencias en privado al desarrollador', 'Report issues or suggestions privately to the developer')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {state.adminEnabled && (
              <button
                type="button"
                onClick={handleSync}
                disabled={state.syncing}
                title={L('Actualizar bandeja ahora', 'Refresh inbox now')}
                className="exp-btn w-7 h-7 flex items-center justify-center"
              >
                <RefreshCw size={13} className={state.syncing ? 'animate-spin text-emerald-400' : ''} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title={L('Cerrar (Esc)', 'Close (Esc)')}
              className="exp-btn w-7 h-7 flex items-center justify-center"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Mode tabs */}
        {!showAdminConfig && (
          <div
            className="px-4 py-2 border-b flex items-center gap-2 shrink-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {state.adminEnabled ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('inbox')}
                  className={`flex-1 h-8 rounded-md text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors border ${
                    activeTab === 'inbox'
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Inbox size={13} />
                  <span>{L('Bandeja privada', 'Private Inbox')}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/20">
                    {state.items.length}
                  </span>
                  {state.unreadCount > 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500 text-white">
                      {state.unreadCount} {L('nuevos', 'new')}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('submit');
                    setSubmittedOk(false);
                  }}
                  className={`px-3 h-8 rounded-md text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors border ${
                    activeTab === 'submit'
                      ? 'bg-sky-500/15 text-sky-400 border-sky-500/35'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Send size={12} />
                  <span>{L('Enviar', 'Submit')}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('submit');
                    setSubmittedOk(false);
                  }}
                  className={`flex-1 h-8 rounded-md text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors border ${
                    activeTab === 'submit'
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Send size={12} />
                  <span>{L('Enviar comentario', 'New feedback')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('mine');
                    void handleRefreshMine();
                  }}
                  className={`flex-1 h-8 rounded-md text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors border ${
                    activeTab === 'mine'
                      ? 'bg-sky-500/15 text-sky-400 border-sky-500/35'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Clock size={12} />
                  <span>{L('Mis envíos', 'My submissions')}</span>
                  {(state.mySubmissions?.length || 0) > 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/20">
                      {state.mySubmissions.length}
                    </span>
                  )}
                </button>
              </>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {showAdminConfig ? (
            <form onSubmit={handleAdminConfigure} className="space-y-4">
              <div
                className="p-3.5 rounded-xl border space-y-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-2 text-[12.5px] font-bold">
                  <ShieldCheck size={16} className="text-emerald-400" />
                  <span>{L('Acceso Modo Administrador', 'Admin Mode Access')}</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  {L(
                    'Solo en tu PC: ingresá la URL de tu Google Apps Script (/exec) y tu clave secreta ADMIN_TOKEN. Se guardan encriptados localmente y nunca se comparten con otros usuarios.',
                    'Only on your PC: enter your Google Apps Script Web App URL (/exec) and your secret ADMIN_TOKEN. They are encrypted locally and never shared with other users.',
                  )}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                  {L('URL de Google Apps Script (Web App /exec)', 'Google Apps Script URL (Web App /exec)')}
                </label>
                <input
                  type="url"
                  value={endpointInput}
                  onChange={(e) => setEndpointInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                  className="w-full h-9 px-3 rounded-lg border text-[12px] outline-none focus:border-emerald-500"
                />
                {state.hasDefaultEndpoint && !endpointInput && (
                  <p className="text-[10.5px] text-emerald-400">
                    {L('Ya hay una URL integrada en la app (podés dejar este campo vacío).', 'A default URL is already built into the app (you can leave this blank).')}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                  {L('Clave secreta (ADMIN_TOKEN)', 'Secret Token (ADMIN_TOKEN)')}
                </label>
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={L('Tu clave secreta configurada en Apps Script', 'Your secret token set in Apps Script')}
                  autoFocus
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                  className="w-full h-9 px-3 rounded-lg border text-[12px] outline-none focus:border-emerald-500"
                />
              </div>

              {adminConfigError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[11.5px] flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{adminConfigError}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={configuringAdmin}
                  className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  {configuringAdmin ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  <span>
                    {configuringAdmin
                      ? L('Verificando...', 'Verifying...')
                      : L('Activar Modo Admin', 'Enable Admin Mode')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminConfig(false);
                    setAdminConfigError(null);
                  }}
                  className="exp-btn h-9 px-3 text-[12px]"
                >
                  {L('Cancelar', 'Cancel')}
                </button>
              </div>

              {state.adminEnabled && (
                <div className="pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    onClick={handleAdminDisable}
                    className="w-full h-8 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <LogOut size={13} />
                    <span>{L('Desactivar Modo Admin y borrar caché local', 'Disable Admin Mode & clear local cache')}</span>
                  </button>
                </div>
              )}
            </form>
          ) : state.adminEnabled && activeTab === 'inbox' ? (
            /* ================= ADMIN PRIVATE INBOX ================= */
            <div className="space-y-3">
              {/* Search + Status Filters */}
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={L('Buscar por usuario, PC o mensaje...', 'Search by user, PC or message...')}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                    className="w-full h-8 pl-8 pr-3 rounded-lg border text-[11.5px] outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'new', 'in_progress', 'resolved', 'archived'] as const).map((st) => {
                    const active = statusFilter === st;
                    const label =
                      st === 'all'
                        ? L('Todos', 'All')
                        : L(STATUS_META[st].labelEs, STATUS_META[st].labelEn);
                    const count =
                      st === 'all'
                        ? state.items.length
                        : state.items.filter((i) => i.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-semibold border transition-colors ${
                          active
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                            : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-black/10'
                        }`}
                      >
                        {label} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {state.lastError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[11px] flex items-center gap-2">
                  <AlertCircle size={13} className="shrink-0" />
                  <span className="truncate">{state.lastError}</span>
                </div>
              )}

              {state.lastSyncAt && (
                <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                  <Clock size={11} />
                  <span>
                    {L('Última sincronización:', 'Last sync:')} {formatDateTime(state.lastSyncAt)}
                  </span>
                </div>
              )}

              {filteredItems.length === 0 ? (
                <div
                  className="p-8 rounded-xl border text-center space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Inbox size={26} className="mx-auto text-[var(--text-muted)] opacity-60" />
                  <div className="text-[12.5px] font-semibold">
                    {L('No hay comentarios en esta vista', 'No feedback items in this view')}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {L(
                      'Cuando otro usuario envíe una falla o sugerencia, aparecerá aquí automáticamente.',
                      'When another user submits an issue or suggestion, it will appear here automatically.',
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredItems.map((item) => {
                    const cat = getCategoryMeta(item.category);
                    const CatIcon = cat.icon;
                    const stMeta = STATUS_META[item.status] || STATUS_META.new;
                    const isBusy = busyItemId === item.id;
                    const isEditingNote = editingNoteId === item.id;

                    return (
                      <div
                        key={item.id}
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor:
                            item.status === 'new'
                              ? 'rgba(16, 185, 129, 0.45)'
                              : 'var(--border-subtle)',
                        }}
                        className="p-3 rounded-xl border space-y-2.5 transition-colors"
                      >
                        {/* Top metadata row */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${cat.bg} ${cat.color}`}
                            >
                              <CatIcon size={11} />
                              {L(cat.labelEs, cat.labelEn)}
                            </span>
                            <span className="text-[11.5px] font-bold truncate">{item.author}</span>
                            {item.appVersion && (
                              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-black/20 text-[var(--text-muted)]">
                                v{item.appVersion}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                            {formatDateTime(item.createdAt)}
                          </span>
                        </div>

                        {item.machine && (
                          <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                            PC: {item.machine}
                          </div>
                        )}

                        {/* Message body */}
                        <div className="text-[12px] leading-relaxed whitespace-pre-wrap break-words">
                          {item.message}
                        </div>

                        {/* Private Admin Note */}
                        {isEditingNote ? (
                          <div className="space-y-1.5 pt-1">
                            <textarea
                              value={editingNoteText}
                              onChange={(e) => setEditingNoteText(e.target.value)}
                              rows={2}
                              placeholder={L('Nota privada (solo la ves vos)...', 'Private note (only visible to you)...')}
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-strong)',
                              }}
                              className="w-full p-2 rounded-lg border text-[11.5px] outline-none focus:border-emerald-500 resize-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveNote(item)}
                                className="px-2.5 h-6 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold flex items-center gap-1"
                              >
                                <Check size={11} />
                                {L('Guardar nota', 'Save note')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="exp-btn px-2 h-6 text-[10.5px]"
                              >
                                {L('Cancelar', 'Cancel')}
                              </button>
                            </div>
                          </div>
                        ) : item.adminNote ? (
                          <div
                            onClick={() => {
                              setEditingNoteId(item.id);
                              setEditingNoteText(item.adminNote || '');
                            }}
                            className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] cursor-pointer hover:border-amber-500/50"
                          >
                            <span className="font-semibold text-amber-400">
                              {L('Tu nota:', 'Your note:')}{' '}
                            </span>
                            <span>{item.adminNote}</span>
                          </div>
                        ) : null}

                        {/* Action bar */}
                        <div
                          className="pt-2 border-t flex items-center justify-between gap-2 flex-wrap"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="flex items-center gap-1.5">
                            <select
                              value={item.status}
                              disabled={isBusy}
                              onChange={(e) =>
                                handleUpdateStatus(item, e.target.value as FeedbackStatus)
                              }
                              className={`h-6 px-1.5 rounded text-[10.5px] font-semibold border outline-none cursor-pointer ${stMeta.badgeClass}`}
                              style={{ backgroundColor: 'var(--bg-app)' }}
                            >
                              {(['new', 'read', 'in_progress', 'resolved', 'archived'] as FeedbackStatus[]).map(
                                (st) => (
                                  <option key={st} value={st}>
                                    {L(STATUS_META[st].labelEs, STATUS_META[st].labelEn)}
                                  </option>
                                ),
                              )}
                            </select>

                            {!isEditingNote && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteId(item.id);
                                  setEditingNoteText(item.adminNote || '');
                                }}
                                className="exp-btn h-6 px-2 text-[10.5px]"
                              >
                                {item.adminNote
                                  ? L('Editar nota', 'Edit note')
                                  : L('+ Nota', '+ Note')}
                              </button>
                            )}
                          </div>

                          {confirmDeleteId === item.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(item.id)}
                                className="h-6 px-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-semibold"
                              >
                                {L('Confirmar', 'Confirm')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="exp-btn h-6 px-1.5 text-[10.5px]"
                              >
                                {L('No', 'No')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(item.id)}
                              title={L('Eliminar comentario', 'Delete feedback')}
                              className="exp-btn w-6 h-6 flex items-center justify-center hover:!text-rose-400"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : !state.adminEnabled && activeTab === 'mine' ? (
            /* ================= USER OWN SUBMISSIONS HISTORY & LIVE STATUS ================= */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {L(
                    'Solo ves tus propios envíos y el estado asignado por el administrador.',
                    'You only see your own submissions and the status set by the administrator.',
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleRefreshMine}
                  disabled={refreshingMine}
                  title={L('Actualizar estados', 'Refresh statuses')}
                  className="exp-btn h-7 px-2 text-[11px] flex items-center gap-1 shrink-0"
                >
                  <RefreshCw size={11.5} className={refreshingMine ? 'animate-spin text-sky-400' : ''} />
                  <span>{L('Actualizar', 'Refresh')}</span>
                </button>
              </div>

              {!state.mySubmissions || state.mySubmissions.length === 0 ? (
                <div
                  className="p-7 rounded-xl border text-center space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <MessageSquare size={26} className="mx-auto text-[var(--text-muted)] opacity-60" />
                  <div className="text-[12.5px] font-semibold">
                    {L('Todavía no enviaste comentarios', 'You have not sent any feedback yet')}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {L(
                      'Cuando envíes una falla o sugerencia, aparecerá aquí con su estado actualizado.',
                      'When you submit an issue or suggestion, it will appear here with its live status.',
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {state.mySubmissions.map((sub) => {
                    const cat = getCategoryMeta(sub.category);
                    const CatIcon = cat.icon;
                    const stMeta = STATUS_META[sub.status] || STATUS_META.new;
                    const userStatusLabel =
                      sub.status === 'new'
                        ? L('Enviado (Pendiente)', 'Sent (Pending)')
                        : L(stMeta.labelEs, stMeta.labelEn);
                    return (
                      <div
                        key={sub.id}
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                        className="p-3 rounded-xl border space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${cat.bg} ${cat.color}`}
                          >
                            <CatIcon size={11} />
                            {L(cat.labelEs, cat.labelEn)}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${stMeta.badgeClass}`}
                          >
                            {userStatusLabel}
                          </span>
                        </div>
                        <div className="text-[12px] leading-relaxed whitespace-pre-wrap break-words">
                          {sub.message}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] flex items-center justify-between">
                          <span>{formatDateTime(sub.createdAt)}</span>
                          {sub.updatedAt > sub.createdAt && (
                            <span>
                              {L('Actualizado:', 'Updated:')} {formatDateTime(sub.updatedAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : submittedOk ? (
            /* ================= USER CONFIRMATION ================= */
            <div
              className="p-6 rounded-xl border text-center space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <CheckCircle2 size={36} className="mx-auto text-emerald-400" />
              <div className="text-[14px] font-bold">
                {L('¡Gracias por tu comentario!', 'Thanks for your feedback!')}
              </div>
              <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
                {L(
                  'Tu mensaje se envió de forma privada al administrador de Advantun Hub.',
                  'Your message was sent privately to the Advantun Hub administrator.',
                )}
              </p>
              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubmittedOk(false)}
                  className="px-3.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-semibold transition-colors"
                >
                  {L('Enviar otro comentario', 'Send another comment')}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="exp-btn px-3.5 h-8 text-[12px]"
                >
                  {L('Cerrar', 'Close')}
                </button>
              </div>
            </div>
          ) : (
            /* ================= USER SUBMISSION FORM ================= */
            <form onSubmit={handleSubmit} className="space-y-4">
              {!state.configured && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11.5px] leading-relaxed flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>
                    {L(
                      'El Centro de Comentarios aún no tiene conectada la URL de Google Apps Script. Si sos el administrador, hacé clic en el ícono de candado abajo a la derecha para configurarlo.',
                      'The Feedback Center does not have a Google Apps Script URL connected yet. If you are the admin, click the lock icon at the bottom right to configure it.',
                    )}
                  </span>
                </div>
              )}

              {/* Category picker */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                  {L('¿Qué querés compartir?', 'What would you like to share?')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const active = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`h-9 px-2.5 rounded-lg border text-[11.5px] font-semibold flex items-center gap-2 transition-all ${
                          active
                            ? `${cat.bg} ${cat.color}`
                            : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                        style={!active ? { backgroundColor: 'var(--bg-surface)' } : undefined}
                      >
                        <Icon size={14} className={active ? cat.color : 'opacity-70'} />
                        <span>{L(cat.labelEs, cat.labelEn)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Author input (mandatory & saved for future submissions) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                    {L('Tu nombre', 'Your name')} <span className="text-rose-400">*</span>
                  </label>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {L('Obligatorio · Se recuerda para próximos envíos', 'Required · Saved for future comments')}
                  </span>
                </div>
                <input
                  type="text"
                  required
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  maxLength={120}
                  placeholder={L('Escribí tu nombre y apellido...', 'Enter your name...')}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: !author.trim() ? 'rgba(244, 63, 94, 0.45)' : 'var(--border-strong)',
                  }}
                  className="w-full h-9 px-3 rounded-lg border text-[12px] outline-none focus:border-emerald-500"
                />
              </div>

              {/* Message textarea */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                    {L('Detalle del comentario o falla', 'Comment or issue details')}
                  </label>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    {message.length}/4000
                  </span>
                </div>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={4000}
                  rows={6}
                  placeholder={L(
                    'Contanos qué pasó, qué herramienta estabas usando o qué te gustaría que agreguemos...',
                    'Tell us what happened, which tool you were using, or what you would like us to add...',
                  )}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                  className="w-full p-3 rounded-lg border text-[12px] leading-relaxed outline-none focus:border-emerald-500 resize-y min-h-[120px]"
                />
              </div>

              {submitError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[11.5px] flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !author.trim() || !message.trim()}
                className="w-full h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[12.5px] font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {submitting ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                <span>
                  {submitting
                    ? L('Enviando...', 'Sending...')
                    : L('Enviar comentario privado', 'Send private feedback')}
                </span>
              </button>

              <div className="text-[10.5px] text-[var(--text-muted)] leading-relaxed flex items-center gap-1.5">
                <Lock size={11} className="shrink-0 opacity-75" />
                <span>
                  {L(
                    `Solo el administrador recibe este mensaje (se adjunta versión v${state.appVersion}).`,
                    `Only the administrator receives this message (app version v${state.appVersion} is attached).`,
                  )}
                </span>
              </div>
            </form>
          )}
        </div>

        {/* Footer with subtle Admin Mode toggle */}
        <div
          className="h-[34px] shrink-0 px-4 border-t flex items-center justify-between text-[10.5px] text-[var(--text-muted)]"
          style={{
            backgroundColor: 'var(--bg-topbar)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span>Advantun Hub v{state.appVersion}</span>
          <button
            type="button"
            onClick={() => {
              setAdminConfigError(null);
              setShowAdminConfig((prev) => !prev);
            }}
            title={
              state.adminEnabled
                ? L('Configuración de Modo Admin', 'Admin Mode settings')
                : L('Acceso administrador', 'Admin access')
            }
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
              state.adminEnabled
                ? 'text-emerald-400 hover:bg-emerald-500/15'
                : 'opacity-45 hover:opacity-100'
            }`}
          >
            {state.adminEnabled ? <ShieldCheck size={12} /> : <Lock size={11} />}
            <span>{state.adminEnabled ? L('Admin activo', 'Admin active') : L('Admin', 'Admin')}</span>
          </button>
        </div>
    </aside>
  );
};
