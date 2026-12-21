import React, { useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  Copy,
  Globe,
  Pin,
  Plus,
  Router,
  Search,
  StickyNote,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { LocalToolItem, NetToolTab, ShiftNoteItem } from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface ShiftNotesDrawerProps {
  notes: ShiftNoteItem[];
  tools: LocalToolItem[];
  onSaveNotes: (next: ShiftNoteItem[]) => void;
  onLaunchTool: (toolId: string, target?: string, protocol?: 'ssh' | 'telnet') => void;
  onOpenQuickWeb: (address: string, protocol?: 'http' | 'https') => void;
  onOpenToolsTab: (tab: NetToolTab, target?: string) => void;
  onClose: () => void;
}

const NOTE_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b'];

interface DetectedEntity {
  kind: 'ip' | 'url' | 'mac';
  value: string;
}

function extractEntities(text: string): DetectedEntity[] {
  const seen = new Set<string>();
  const out: DetectedEntity[] = [];

  const urls = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  for (const u of urls) {
    const clean = u.replace(/[.,;)]+$/, '');
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push({ kind: 'url', value: clean });
    }
  }

  const ips = text.match(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g) || [];
  for (const ip of ips) {
    if (!seen.has(ip)) {
      seen.add(ip);
      out.push({ kind: 'ip', value: ip });
    }
  }

  const macs = text.match(/\b(?:[0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}\b/g) || [];
  for (const mac of macs) {
    const up = mac.toUpperCase();
    if (!seen.has(up)) {
      seen.add(up);
      out.push({ kind: 'mac', value: up });
    }
  }

  return out.slice(0, 12);
}

export const ShiftNotesDrawer: React.FC<ShiftNotesDrawerProps> = ({
  notes,
  tools,
  onSaveNotes,
  onLaunchTool,
  onOpenQuickWeb,
  onOpenToolsTab,
  onClose,
}) => {
  const { L } = useI18n();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => notes[0]?.id ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const winbox = tools.find((t) => t.kind === 'winbox4') || tools.find((t) => t.kind === 'winbox3');
  const putty = tools.find((t) => t.kind === 'putty');

  const sortedNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? notes.filter(
          (n) =>
            n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q),
        )
      : notes;
    return [...list].sort((a, b) => {
      const p = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (p !== 0) return p;
      return b.updatedAt - a.updatedAt;
    });
  }, [notes, search]);

  const activeNote =
    notes.find((n) => n.id === selectedId) ?? sortedNotes[0] ?? null;

  const detectedEntities = useMemo(
    () => (activeNote ? extractEntities(activeNote.content) : []),
    [activeNote?.content],
  );

  const createNote = () => {
    const now = new Date();
    const label = `${L('Turno', 'Shift')} ${now.toLocaleDateString()} ${now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const item: ShiftNoteItem = {
      id: `note-${Date.now()}`,
      title: label,
      content: '',
      color: NOTE_COLORS[notes.length % NOTE_COLORS.length],
      updatedAt: Date.now(),
    };
    onSaveNotes([item, ...notes]);
    setSelectedId(item.id);
  };

  const updateNote = (id: string, patch: Partial<ShiftNoteItem>) => {
    onSaveNotes(
      notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
    );
  };

  const deleteNote = (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    onSaveNotes(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
    }
  };

  const insertTimestamp = () => {
    if (!activeNote) return;
    const stamp = `[${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] `;
    const prefix = activeNote.content && !activeNote.content.endsWith('\n') ? '\n' : '';
    updateNote(activeNote.id, { content: `${activeNote.content}${prefix}${stamp}` });
  };

  const copyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 1400);
  };

  return (
    <aside
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-strong)',
      }}
      className="fx-drawer-in w-[540px] max-w-[52vw] shrink-0 h-full border-l shadow-xl flex flex-col text-[var(--text-primary)] z-20"
    >
        {/* Header */}
        <div
          className="h-[46px] shrink-0 px-4 flex items-center justify-between border-b"
          style={{
            backgroundColor: 'var(--bg-topbar)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-amber-500/15 text-amber-400">
              <StickyNote size={15} />
            </span>
            <div>
              <div className="text-[13px] font-bold leading-tight">
                {L('Notas de Turno & Scratchpad', 'Shift Notes & Scratchpad')}
              </div>
              <div className="text-[10.5px] text-[var(--text-muted)]">
                {L(
                  'Detecta IPs, MACs y URLs automáticamente para conectar en 1 clic',
                  'Auto-detects IPs, MACs & URLs for 1-click actions',
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={createNote}
              className="exp-btn-surface h-[28px] px-2.5 text-[11.5px] font-semibold flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>{L('Nueva nota', 'New note')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title={L('Cerrar (Esc)', 'Close (Esc)')}
              className="exp-btn w-[28px] h-[28px] flex items-center justify-center"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex">
          {/* Left Notes List */}
          <div
            className="w-[230px] shrink-0 border-r flex flex-col"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="p-2 border-b border-[var(--border-subtle)]">
              <div className="exp-omnibar h-[28px] px-2 flex items-center gap-1.5">
                <Search size={12} className="opacity-55 shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={L('Buscar notas...', 'Search notes...')}
                  className="w-full bg-transparent text-[11.5px] outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sortedNotes.length === 0 ? (
                <div className="px-2 py-8 text-center space-y-2">
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    {L('Sin notas aún', 'No notes yet')}
                  </div>
                  <button
                    type="button"
                    onClick={createNote}
                    className="exp-btn-surface px-3 py-1.5 text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <Plus size={12} />
                    {L('Crear primera nota', 'Create first note')}
                  </button>
                </div>
              ) : (
                sortedNotes.map((note) => {
                  const isSelected = activeNote?.id === note.id;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => setSelectedId(note.id)}
                      className={`exp-card w-full p-2 text-left cursor-pointer relative ${
                        isSelected ? 'exp-card-active' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: note.color || '#0ea5e9' }}
                        />
                        {note.pinned && <Pin size={9.5} className="text-amber-400 shrink-0" />}
                        <span className="text-[11.5px] font-semibold truncate flex-1">
                          {note.title || L('Sin título', 'Untitled')}
                        </span>
                      </div>
                      <div
                        className="text-[10px] truncate mt-0.5"
                        style={{ opacity: isSelected ? 0.8 : 0.6 }}
                      >
                        {note.content.trim().split('\n')[0] || L('Nota vacía...', 'Empty note...')}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Editor + Smart Entity Bar */}
          <div className="flex-1 min-w-0 flex flex-col">
            {activeNote ? (
              <>
                <div
                  className="px-4 py-2.5 border-b flex items-center gap-2"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <input
                    type="text"
                    value={activeNote.title}
                    onChange={(e) => updateNote(activeNote.id, { title: e.target.value })}
                    placeholder={L('Título de la nota...', 'Note title...')}
                    className="flex-1 bg-transparent text-[14px] font-bold outline-none text-[var(--text-primary)]"
                  />
                  <div className="flex items-center gap-1">
                    {NOTE_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateNote(activeNote.id, { color: c })}
                        className="w-3.5 h-3.5 rounded-full cursor-pointer transition-transform hover:scale-125"
                        style={{
                          backgroundColor: c,
                          outline: activeNote.color === c ? '2px solid var(--text-primary)' : 'none',
                          outlineOffset: 1,
                        }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => updateNote(activeNote.id, { pinned: !activeNote.pinned })}
                    title={activeNote.pinned ? L('Desfijar', 'Unpin') : L('Fijar arriba', 'Pin to top')}
                    className={`exp-btn w-7 h-7 flex items-center justify-center ${
                      activeNote.pinned ? 'exp-btn-active' : ''
                    }`}
                  >
                    <Pin size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={insertTimestamp}
                    title={L('Insertar hora actual', 'Insert current time')}
                    className="exp-btn h-7 px-2 text-[11px] flex items-center gap-1"
                  >
                    <Clock size={12} />
                    <span>{L('Hora', 'Time')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(activeNote.content, activeNote.id)}
                    title={L('Copiar contenido', 'Copy content')}
                    className="exp-btn h-7 px-2 text-[11px] flex items-center gap-1"
                  >
                    <Copy size={12} />
                    <span>{copiedId === activeNote.id ? L('Copiado', 'Copied') : L('Copiar', 'Copy')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteNote(activeNote.id)}
                    title={L('Eliminar nota', 'Delete note')}
                    className="exp-btn w-7 h-7 flex items-center justify-center hover:!text-red-400"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <textarea
                  value={activeNote.content}
                  onChange={(e) => updateNote(activeNote.id, { content: e.target.value })}
                  placeholder={L(
                    'Escribí tickets, IPs de clientes, nodos, MACs, pasos de guardia o enlaces...\nEj: Revisar nodo 10.100.12.1 o https://netmon.advantun.com',
                    'Write tickets, customer IPs, nodes, MACs, shift logs or links...\nEx: Check node 10.100.12.1 or https://netmon.advantun.com',
                  )}
                  className="flex-1 w-full p-4 bg-transparent resize-none outline-none text-[13px] leading-relaxed font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />

                {/* Smart Detected Entities Bar */}
                {detectedEntities.length > 0 && (
                  <div
                    className="shrink-0 px-4 py-2.5 border-t space-y-1.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {L('Acciones rápidas detectadas en esta nota', 'Quick actions detected in this note')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detectedEntities.map((ent) => (
                        <div
                          key={`${ent.kind}:${ent.value}`}
                          className="flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[11px]"
                        >
                          <span className="font-mono font-semibold truncate max-w-[180px]">{ent.value}</span>
                          {ent.kind === 'url' ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenQuickWeb(ent.value);
                                onClose();
                              }}
                              title={L('Abrir en pestaña Web', 'Open in Web tab')}
                              className="exp-btn h-5 px-1.5 text-[10px] flex items-center gap-1 text-sky-400"
                            >
                              <Globe size={10} />
                              Web
                            </button>
                          ) : ent.kind === 'mac' ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenToolsTab('macvendor', ent.value);
                                onClose();
                              }}
                              title={L('Buscar fabricante MAC', 'Lookup MAC vendor')}
                              className="exp-btn h-5 px-1.5 text-[10px] flex items-center gap-1 text-violet-400"
                            >
                              MAC
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenToolsTab('ping', ent.value.split(':')[0]);
                                  onClose();
                                }}
                                title="Ping"
                                className="exp-btn h-5 px-1.5 text-[10px] flex items-center gap-0.5 text-emerald-400"
                              >
                                <Activity size={10} />
                                Ping
                              </button>
                              {winbox && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onLaunchTool(winbox.id, ent.value);
                                    onClose();
                                  }}
                                  title={winbox.name}
                                  className="exp-btn h-5 px-1.5 text-[10px] flex items-center gap-0.5 text-blue-400"
                                >
                                  <Router size={10} />
                                  WB
                                </button>
                              )}
                              {putty && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onLaunchTool(putty.id, ent.value.split(':')[0], 'ssh');
                                    onClose();
                                  }}
                                  title="SSH"
                                  className="exp-btn h-5 px-1.5 text-[10px] flex items-center gap-0.5 text-orange-400"
                                >
                                  <Terminal size={10} />
                                  SSH
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenQuickWeb(ent.value, 'http');
                                  onClose();
                                }}
                                title="HTTP"
                                className="exp-btn h-5 px-1.5 text-[10px] flex items-center gap-0.5 text-cyan-400"
                              >
                                <Globe size={10} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => copyText(ent.value, ent.value)}
                            title={L('Copiar', 'Copy')}
                            className="exp-btn w-5 h-5 flex items-center justify-center opacity-70 hover:opacity-100"
                          >
                            <Copy size={9.5} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
                <StickyNote size={32} className="opacity-30" />
                <div className="text-sm font-semibold">
                  {L('Tu bloc de notas rápido para el turno', 'Your quick shift scratchpad')}
                </div>
                <p className="text-xs text-[var(--text-muted)] max-w-sm">
                  {L(
                    'Anotá IPs, reclamos, tickets y enlaces. Advantun Hub detecta direcciones IP, MACs y URLs para lanzar Ping, WinBox, SSH o Web al instante.',
                    'Jot down IPs, tickets and links. Advantun Hub auto-detects IPs, MACs and URLs so you can launch Ping, WinBox, SSH or Web in 1 click.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={createNote}
                  className="exp-btn-surface px-4 py-2 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  {L('Crear nota ahora', 'Create note now')}
                </button>
              </div>
            )}
          </div>
        </div>
    </aside>
  );
};
