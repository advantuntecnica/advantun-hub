import React, { useMemo, useState } from 'react';
import { Clock, ExternalLink, History, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { ActivityHistoryItem } from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { IconGlyph } from './IconGlyph';

interface ActivityHistoryDrawerProps {
  items: ActivityHistoryItem[];
  onReopen: (item: ActivityHistoryItem) => void;
  onClear: () => void;
  onClose: () => void;
}

export const ActivityHistoryDrawer: React.FC<ActivityHistoryDrawerProps> = ({
  items,
  onReopen,
  onClear,
  onClose,
}) => {
  const { L, locale } = useI18n();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        (i.subtitle || '').toLowerCase().includes(q) ||
        (i.url || '').toLowerCase().includes(q),
    );
  }, [items, query]);

  const kindLabel = (kind: ActivityHistoryItem['kind']) => {
    switch (kind) {
      case 'web':
        return L('Plataforma', 'Platform');
      case 'subtab':
        return L('Pestaña', 'Sub-tab');
      case 'quickweb':
        return L('Web rápida', 'Quick Web');
      case 'tool':
        return '.EXE';
      case 'nettools':
        return 'NetTools';
      case 'google':
        return 'Google';
    }
  };

  return (
    <aside
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-strong)',
      }}
      className="fx-drawer-in w-[390px] max-w-[44vw] shrink-0 h-full border-l shadow-xl flex flex-col text-[var(--text-primary)] z-20"
    >
        {/* Header */}
        <div
          className="h-[46px] shrink-0 px-4 flex items-center justify-between border-b"
          style={{
            backgroundColor: 'var(--bg-topbar)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-sky-500/15 text-sky-400 shrink-0">
              <History size={15} />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-bold leading-tight truncate">
                {L('Historial reciente (Últimas 20)', 'Recent Activity (Last 20)')}
              </div>
              <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                {L('Clic en cualquier item para volver a abrirlo al instante', 'Click any item to reopen it instantly')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                title={L('Limpiar historial', 'Clear history')}
                className="exp-btn w-7 h-7 flex items-center justify-center hover:!text-red-400"
              >
                <Trash2 size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title={L('Cerrar (Esc)', 'Close (Esc)')}
              className="exp-btn w-7 h-7 flex items-center justify-center"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="p-2.5 border-b border-[var(--border-subtle)] shrink-0">
          <div className="exp-omnibar h-[28px] px-2.5 flex items-center gap-1.5">
            <Search size={12} className="opacity-55 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L('Filtrar historial por nombre o URL...', 'Filter history by name or URL...')}
              className="w-full bg-transparent text-[11.5px] outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-[var(--text-muted)]">
              <Clock size={28} className="mx-auto opacity-30" />
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {items.length === 0
                  ? L('Todavía no hay actividad registrada', 'No recent activity yet')
                  : L('Sin coincidencias en el historial', 'No matching items')}
              </div>
              <p className="text-[11px] max-w-[260px] mx-auto">
                {L(
                  'Cada web, pestaña o aplicación .exe que abras o cierres se guarda acá automáticamente.',
                  'Every web, tab or .exe app you open or close is recorded here automatically.',
                )}
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const timeStr = new Date(item.timestamp).toLocaleTimeString(locale, {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              const isClosed = item.action === 'closed';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onReopen(item);
                    onClose();
                  }}
                  className="exp-card w-full p-2 text-left flex items-center gap-2.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] cursor-pointer group"
                >
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `${item.color || '#0ea5e9'}1e`,
                      border: `1px solid ${item.color || '#0ea5e9'}38`,
                    }}
                  >
                    <IconGlyph
                      name={item.icon || 'globe'}
                      size={14}
                      style={{ color: item.color || '#0ea5e9' }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-semibold truncate text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <span className="text-[9px] font-bold px-1.5 py-[0.5px] rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                        {kindLabel(item.kind)}
                      </span>
                      {isClosed && (
                        <span className="text-[9px] font-bold px-1.5 py-[0.5px] rounded bg-amber-500/20 text-amber-400 shrink-0">
                          {L('Cerrada', 'Closed')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-[var(--text-muted)]">
                      <span className="truncate font-mono">{item.subtitle || item.url || '—'}</span>
                      <span className="font-mono shrink-0 opacity-75">{timeStr}</span>
                    </div>
                  </div>
                  <span className="opacity-0 group-hover:opacity-100 text-[var(--accent)] shrink-0 transition-opacity">
                    {isClosed ? <RotateCcw size={13} /> : <ExternalLink size={13} />}
                  </span>
                </button>
              );
            })
          )}
        </div>
    </aside>
  );
};
