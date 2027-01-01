import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Lock,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { normalizeLanguage } from '../../shared/i18n';
import {
  isDarkTheme,
  type AppConfig,
  type AppTheme,
  type ReminderItem,
  type ReminderPriority,
} from '../../shared/types';
import { applyCustomThemeCssVars } from '../utils/customTheme';
import { I18nProvider, useI18n } from '../utils/i18n';

const ALL_THEMES: AppTheme[] = ['win95', 'win95-dark', 'dark', 'light', 'custom'];

type FilterTab = 'pending' | 'scheduled' | 'completed';
type DuePreset = 'none' | '15m' | '30m' | '1h' | '3h' | 'tomorrow9' | 'custom';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateInput(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatTimeInput(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseCustomDueAt(dateStr: string, timeStr: string): number | null {
  const ds = dateStr.trim();
  const ts = timeStr.trim();
  if (!ds || !ts) return null;

  let day = 0;
  let month = 0;
  let year = 0;

  const dmy = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(ds);
  const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(ds);
  if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else if (ymd) {
    year = Number(ymd[1]);
    month = Number(ymd[2]);
    day = Number(ymd[3]);
  } else {
    return null;
  }

  const tm = /^(\d{1,2}):(\d{2})$/.exec(ts);
  if (!tm) return null;
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed.getTime();
}

function computePresetDueAt(preset: DuePreset, customDate: string, customTime: string, now: number): number | null | 'invalid' {
  switch (preset) {
    case 'none':
      return null;
    case '15m':
      return now + 15 * 60_000;
    case '30m':
      return now + 30 * 60_000;
    case '1h':
      return now + 60 * 60_000;
    case '3h':
      return now + 3 * 60 * 60_000;
    case 'tomorrow9': {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d.getTime();
    }
    case 'custom': {
      const parsed = parseCustomDueAt(customDate, customTime);
      return parsed === null ? 'invalid' : parsed;
    }
  }
}

function priorityRank(p: ReminderPriority): number {
  if (p === 'high') return 0;
  if (p === 'normal') return 1;
  return 2;
}

function formatDueBadge(dueAt: number, now: number, L: (es: string, en: string) => string): { text: string; overdue: boolean; soon: boolean } {
  const diffMs = dueAt - now;
  const d = new Date(dueAt);
  const absMin = Math.round(Math.abs(diffMs) / 60_000);
  const clock = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const today = new Date(now);
  const isToday =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const dateLabel = isToday
    ? `${L('Hoy', 'Today')} ${clock}`
    : isTomorrow
      ? `${L('Mañana', 'Tomorrow')} ${clock}`
      : `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${clock}`;

  if (diffMs <= 0) {
    if (absMin < 1) return { text: L('Vencido ahora', 'Due now'), overdue: true, soon: false };
    if (absMin < 60) return { text: L(`Vencido · hace ${absMin}m`, `Overdue · ${absMin}m ago`), overdue: true, soon: false };
    const absH = Math.round(absMin / 60);
    if (absH < 24) return { text: L(`Vencido · hace ${absH}h`, `Overdue · ${absH}h ago`), overdue: true, soon: false };
    return { text: `${L('Vencido', 'Overdue')} · ${dateLabel}`, overdue: true, soon: false };
  }

  if (absMin < 60) {
    return { text: L(`En ${Math.max(1, absMin)}m`, `In ${Math.max(1, absMin)}m`), overdue: false, soon: absMin <= 15 };
  }
  const absH = Math.round(absMin / 60);
  if (absH < 6) {
    return { text: L(`En ${absH}h · ${clock}`, `In ${absH}h · ${clock}`), overdue: false, soon: false };
  }
  return { text: dateLabel, overdue: false, soon: false };
}

const RemindersPopupInner: React.FC<{ config: AppConfig | null }> = ({ config }) => {
  const { L } = useI18n();
  const reminders = config?.reminders || [];

  const [pinned, setPinned] = useState(false);
  const [filter, setFilter] = useState<FilterTab>('pending');
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<ReminderPriority>('normal');
  const [preset, setPreset] = useState<DuePreset>('none');
  const [customDate, setCustomDate] = useState(() => formatDateInput(Date.now() + 3600_000));
  const [customTime, setCustomTime] = useState(() => formatTimeInput(Date.now() + 3600_000));
  const [formError, setFormError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(true);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const saveReminders = (next: ReminderItem[]) => {
    void window.hubAPI.saveConfig({ reminders: next });
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setNotes('');
    setPriority('normal');
    setPreset('none');
    const nextHour = Date.now() + 3600_000;
    setCustomDate(formatDateInput(nextHour));
    setCustomTime(formatTimeInput(nextHour));
    setFormError(null);
  };

  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    window.hubAPI.remindersPopupSetPinned(next);
  };

  const counts = useMemo(() => {
    let pending = 0;
    let scheduled = 0;
    let completed = 0;
    let due = 0;
    for (const r of reminders) {
      if (r.completed) {
        completed += 1;
      } else {
        pending += 1;
        if (typeof r.dueAt === 'number' && Number.isFinite(r.dueAt)) {
          scheduled += 1;
          if (r.dueAt <= nowTick) due += 1;
        }
      }
    }
    return { pending, scheduled, completed, due };
  }, [reminders, nowTick]);

  const visibleItems = useMemo(() => {
    const filtered = reminders.filter((r) => {
      if (filter === 'completed') return r.completed;
      if (filter === 'scheduled') return !r.completed && typeof r.dueAt === 'number' && Number.isFinite(r.dueAt);
      return !r.completed;
    });

    return [...filtered].sort((a, b) => {
      if (filter === 'completed') {
        return (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt);
      }
      const aHasDue = typeof a.dueAt === 'number' && Number.isFinite(a.dueAt);
      const bHasDue = typeof b.dueAt === 'number' && Number.isFinite(b.dueAt);
      const aOverdue = aHasDue && (a.dueAt as number) <= nowTick;
      const bOverdue = bHasDue && (b.dueAt as number) <= nowTick;

      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
      if (aHasDue && bHasDue) {
        const diff = (a.dueAt as number) - (b.dueAt as number);
        if (diff !== 0) return diff;
      } else if (aHasDue !== bHasDue) {
        return aHasDue ? -1 : 1;
      }
      const pr = priorityRank(a.priority) - priorityRank(b.priority);
      if (pr !== 0) return pr;
      return b.createdAt - a.createdAt;
    });
  }, [reminders, filter, nowTick]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError(L('Escribí un título para el recordatorio.', 'Enter a title for the reminder.'));
      return;
    }
    const now = Date.now();
    const dueResult = computePresetDueAt(preset, customDate, customTime, now);
    if (dueResult === 'invalid') {
      setFormError(
        L('Fecha u hora inválida. Usá DD/MM/AAAA y HH:MM.', 'Invalid date or time. Use DD/MM/YYYY and HH:MM.'),
      );
      return;
    }
    setFormError(null);

    if (editingId) {
      const next = reminders.map((r) => {
        if (r.id !== editingId) return r;
        const dueChanged = (r.dueAt ?? null) !== dueResult;
        return {
          ...r,
          title: cleanTitle,
          notes: notes.trim() || undefined,
          priority,
          dueAt: dueResult,
          notifiedAt: dueChanged ? null : r.notifiedAt ?? null,
          updatedAt: now,
        };
      });
      saveReminders(next);
      resetForm();
      return;
    }

    const item: ReminderItem = {
      id: `rem-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      notes: notes.trim() || undefined,
      dueAt: dueResult,
      priority,
      completed: false,
      completedAt: null,
      notifiedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    saveReminders([item, ...reminders]);
    resetForm();
    if (filter === 'completed') setFilter('pending');
  };

  const toggleComplete = (id: string) => {
    const now = Date.now();
    saveReminders(
      reminders.map((r) =>
        r.id === id
          ? {
              ...r,
              completed: !r.completed,
              completedAt: !r.completed ? now : null,
              updatedAt: now,
            }
          : r,
      ),
    );
  };

  const snooze = (id: string, minutes: number) => {
    const now = Date.now();
    saveReminders(
      reminders.map((r) =>
        r.id === id
          ? {
              ...r,
              completed: false,
              completedAt: null,
              dueAt: now + minutes * 60_000,
              notifiedAt: null,
              updatedAt: now,
            }
          : r,
      ),
    );
  };

  const startEdit = (item: ReminderItem) => {
    setFormOpen(true);
    setEditingId(item.id);
    setTitle(item.title);
    setNotes(item.notes || '');
    setPriority(item.priority);
    if (typeof item.dueAt === 'number' && Number.isFinite(item.dueAt)) {
      setPreset('custom');
      setCustomDate(formatDateInput(item.dueAt));
      setCustomTime(formatTimeInput(item.dueAt));
    } else {
      setPreset('none');
    }
    setFormError(null);
  };

  const deleteReminder = (id: string) => {
    saveReminders(reminders.filter((r) => r.id !== id));
    if (editingId === id) resetForm();
  };

  const clearCompleted = () => {
    saveReminders(reminders.filter((r) => !r.completed));
  };

  const priorityChipClass = (p: ReminderPriority, active: boolean) => {
    if (!active) return 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]';
    if (p === 'high') return 'border-red-500/50 bg-red-500/15 text-red-400 font-semibold';
    if (p === 'low') return 'border-sky-500/50 bg-sky-500/15 text-sky-400 font-semibold';
    return 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold';
  };

  const priorityDotClass = (p: ReminderPriority) => {
    if (p === 'high') return 'bg-red-500';
    if (p === 'low') return 'bg-sky-400';
    return 'bg-[var(--accent)]';
  };

  const PRESETS: Array<{ id: DuePreset; labelEs: string; labelEn: string }> = [
    { id: 'none', labelEs: 'Sin hora', labelEn: 'No alarm' },
    { id: '15m', labelEs: '+15m', labelEn: '+15m' },
    { id: '30m', labelEs: '+30m', labelEn: '+30m' },
    { id: '1h', labelEs: '+1h', labelEn: '+1h' },
    { id: '3h', labelEs: '+3h', labelEn: '+3h' },
    { id: 'tomorrow9', labelEs: 'Mañana 09:00', labelEn: 'Tomorrow 09:00' },
    { id: 'custom', labelEs: 'Personalizada', labelEn: 'Custom' },
  ];

  return (
    <div
      className="w-screen h-screen flex flex-col rounded-xl border shadow-2xl overflow-hidden select-none"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
      }}
    >
      {/* Header */}
      <div
        className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlarmClock
            size={15}
            className={counts.due > 0 ? 'text-amber-400 shrink-0 animate-pulse' : 'text-[var(--accent)] shrink-0'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                {L('Recordatorios', 'Reminders')}
              </span>
              <span
                className="px-1.5 py-[1px] rounded text-[9px] font-semibold flex items-center gap-0.5 shrink-0 border"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Lock size={8} />
                {L('Solo tuyos', 'Personal')}
              </span>
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              {L(`${counts.pending} pendientes`, `${counts.pending} pending`)}
              {counts.due > 0 && (
                <span className="text-amber-400 font-semibold">
                  {` · ${counts.due} ${counts.due === 1 ? L('vencido', 'due') : L('vencidos', 'due')}`}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!formOpen) setFormOpen(true);
              else if (editingId) resetForm();
              else setFormOpen(false);
            }}
            title={formOpen ? L('Ocultar formulario', 'Hide form') : L('Nuevo recordatorio', 'New reminder')}
            className={`win-btn h-7 px-2 text-[10.5px] flex items-center gap-1 ${formOpen && !editingId ? 'win-btn-pressed' : ''}`}
          >
            <Plus size={11} />
            <span>{L('Nuevo', 'New')}</span>
          </button>
          <button
            type="button"
            onClick={togglePin}
            title={
              pinned
                ? L('Desfijar ventana (se ocultará al salir)', 'Unpin popup (auto-hide on blur)')
                : L('Fijar ventana visible', 'Pin popup open')
            }
            className={`win-btn h-7 w-7 flex items-center justify-center ${pinned ? 'win-btn-pressed text-[var(--accent)]' : ''}`}
          >
            {pinned ? <PinOff size={12} /> : <Pin size={12} />}
          </button>
          <button
            type="button"
            onClick={() => window.hubAPI.remindersPopupClose()}
            title={L('Cerrar (Esc)', 'Close (Esc)')}
            className="win-btn h-7 w-7 flex items-center justify-center"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Quick-add / Edit form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="px-3 py-2.5 border-b space-y-2 shrink-0"
          style={{
            backgroundColor: 'var(--bg-surface-2)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="space-y-1.5">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder={
                editingId
                  ? L('Editar título del recordatorio...', 'Edit reminder title...')
                  : L('¿Qué necesitás recordar? (Enter para guardar)', 'What do you need to remember? (Enter to save)')
              }
              autoFocus
              className="w-full h-8 px-2.5 rounded-md border text-[12px] outline-none select-text"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: formError ? 'rgba(239,68,68,0.7)' : 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={L('Nota opcional (IP, ticket, detalle...)', 'Optional note (IP, ticket, details...)')}
              className="w-full h-7 px-2.5 rounded-md border text-[11px] outline-none select-text"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            />
          </div>

          {/* Priority pills */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-[var(--text-muted)] mr-0.5">{L('Prioridad:', 'Priority:')}</span>
              {(['low', 'normal', 'high'] as ReminderPriority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer transition-colors ${priorityChipClass(
                    p,
                    priority === p,
                  )}`}
                >
                  {p === 'low' ? L('Baja', 'Low') : p === 'high' ? L('Alta', 'High') : L('Normal', 'Normal')}
                </button>
              ))}
            </div>
          </div>

          {/* Schedule presets */}
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPreset(p.id);
                  if (formError) setFormError(null);
                  if (p.id === 'custom' && !customDate) {
                    const nextH = Date.now() + 3600_000;
                    setCustomDate(formatDateInput(nextH));
                    setCustomTime(formatTimeInput(nextH));
                  }
                }}
                className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer transition-colors ${
                  preset === p.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {L(p.labelEs, p.labelEn)}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="DD/MM/AAAA"
                aria-label={L('Fecha', 'Date')}
                className="flex-1 h-7 px-2 rounded border text-[11px] font-mono outline-none select-text"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="text"
                value={customTime}
                onChange={(e) => {
                  setCustomTime(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="HH:MM"
                aria-label={L('Hora', 'Time')}
                className="w-[74px] h-7 px-2 rounded border text-[11px] font-mono outline-none select-text"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          {formError && <div className="text-[10.5px] text-red-400">{formError}</div>}

          <div className="flex items-center justify-end gap-1.5">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="win-btn h-7 px-2.5 text-[11px]"
              >
                {L('Cancelar', 'Cancel')}
              </button>
            )}
            <button
              type="submit"
              className="h-7 px-3 rounded-md bg-[var(--accent)] text-white text-[11px] font-semibold hover:opacity-90 flex items-center gap-1 cursor-pointer"
            >
              {editingId ? <Check size={12} /> : <Plus size={12} />}
              <span>{editingId ? L('Guardar cambios', 'Save changes') : L('Agregar', 'Add')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter tabs */}
      <div
        className="px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'pending', label: L(`Pendientes (${counts.pending})`, `Pending (${counts.pending})`) },
              { id: 'scheduled', label: L(`Con alarma (${counts.scheduled})`, `Alarm (${counts.scheduled})`) },
              { id: 'completed', label: L(`Completados (${counts.completed})`, `Done (${counts.completed})`) },
            ] as Array<{ id: FilterTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2 py-1 rounded text-[10.5px] cursor-pointer transition-colors ${
                filter === tab.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filter === 'completed' && counts.completed > 0 && (
          <button
            type="button"
            onClick={clearCompleted}
            className="text-[10px] text-red-400 hover:underline cursor-pointer shrink-0"
          >
            {L('Limpiar completados', 'Clear completed')}
          </button>
        )}
      </div>

      {/* Reminders list */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {visibleItems.length === 0 ? (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-4 gap-1.5 opacity-75">
            <AlarmClock size={22} className="text-[var(--text-muted)]" />
            <div className="text-[11.5px] font-semibold text-[var(--text-primary)]">
              {filter === 'completed'
                ? L('Sin recordatorios completados', 'No completed reminders')
                : filter === 'scheduled'
                  ? L('Sin recordatorios con alarma', 'No scheduled reminders')
                  : L('Sin recordatorios pendientes', 'No pending reminders')}
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)]">
              {L(
                'Agregá uno arriba con o sin hora. Solo se guarda en tu usuario.',
                'Add one above with or without an alarm. Saved privately for your user.',
              )}
            </div>
          </div>
        ) : (
          visibleItems.map((item) => {
            const hasDue = typeof item.dueAt === 'number' && Number.isFinite(item.dueAt);
            const dueBadge = hasDue ? formatDueBadge(item.dueAt as number, nowTick, L) : null;

            return (
              <div
                key={item.id}
                className="rounded-lg border px-2.5 py-2 space-y-1.5 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor:
                    !item.completed && dueBadge?.overdue
                      ? 'rgba(245,158,11,0.55)'
                      : !item.completed && item.priority === 'high'
                        ? 'rgba(239,68,68,0.35)'
                        : 'var(--border-subtle)',
                  opacity: item.completed ? 0.68 : 1,
                }}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => toggleComplete(item.id)}
                    title={item.completed ? L('Marcar como pendiente', 'Mark pending') : L('Marcar como completado', 'Mark complete')}
                    className="mt-0.5 text-[var(--text-muted)] hover:text-emerald-400 shrink-0 cursor-pointer"
                  >
                    {item.completed ? (
                      <CheckCircle2 size={14} className="text-emerald-400" />
                    ) : (
                      <Circle size={14} />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${priorityDotClass(item.priority)}`} />
                      <span
                        className={`text-[11.5px] font-semibold break-words select-text ${
                          item.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    {item.notes && (
                      <div className="text-[10.5px] text-[var(--text-secondary)] break-words whitespace-pre-wrap pl-3 select-text">
                        {item.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      title={L('Editar', 'Edit')}
                      className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteReminder(item.id)}
                      title={L('Eliminar', 'Delete')}
                      className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {(dueBadge || (!item.completed && hasDue)) && (
                  <div className="flex items-center justify-between gap-2 pl-5">
                    {dueBadge ? (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-[1px] rounded border inline-flex items-center gap-1 ${
                          item.completed
                            ? 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                            : dueBadge.overdue
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-400 font-semibold'
                              : dueBadge.soon
                                ? 'border-sky-500/40 bg-sky-500/15 text-sky-400 font-semibold'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <Clock size={9.5} />
                        {dueBadge.text}
                      </span>
                    ) : (
                      <span />
                    )}

                    {!item.completed && hasDue && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => snooze(item.id, 15)}
                          title={L('Posponer 15 minutos', 'Snooze 15 minutes')}
                          className="px-1.5 py-[1px] rounded border border-[var(--border-subtle)] text-[9.5px] font-mono text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          +15m
                        </button>
                        <button
                          type="button"
                          onClick={() => snooze(item.id, 60)}
                          title={L('Posponer 1 hora', 'Snooze 1 hour')}
                          className="px-1.5 py-[1px] rounded border border-[var(--border-subtle)] text-[9.5px] font-mono text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          +1h
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div
        className="px-3 py-1.5 border-t text-[9.5px] text-[var(--text-muted)] flex items-center justify-center gap-1 shrink-0"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <Lock size={9} />
        <span>
          {L('Guardado localmente en tu perfil · sin compartir', 'Saved locally in your profile · not shared')}
        </span>
      </div>
    </div>
  );
};

export const RemindersPopup: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('companion-mode');
    void window.hubAPI.getConfig().then(setConfig);
    const unsubCfg = window.hubAPI.onConfigUpdated(setConfig);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.hubAPI.remindersPopupClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.classList.remove('companion-mode');
      unsubCfg();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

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

  return (
    <I18nProvider language={config?.language}>
      <RemindersPopupInner config={config} />
    </I18nProvider>
  );
};
