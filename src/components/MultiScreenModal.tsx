import React, { useMemo, useState } from 'react';
import {
  ArrowLeftToLine,
  Columns2,
  ExternalLink,
  Focus,
  LayoutGrid,
  Monitor,
  MonitorUp,
  Plus,
  Wrench,
  X,
} from 'lucide-react';
import {
  TOOLS_ITEM_ID,
  isDarkTheme,
  type AppTheme,
  type EmbeddedSession,
  type MultiScreenPreset,
  type MultiScreenSnapshot,
  type WebAppItem,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { IconGlyph } from './IconGlyph';

interface MultiScreenModalProps {
  snapshot: MultiScreenSnapshot;
  theme: AppTheme;
  webs: WebAppItem[];
  quickWebs: WebAppItem[];
  embeddedSessions: EmbeddedSession[];
  onClose: () => void;
  onApplyPreset: (preset: MultiScreenPreset, secondaryItemId?: string, thirdItemId?: string) => Promise<void>;
  onOpenInNewWindow: (itemId: string, opts?: { displayId?: number; targetWindowId?: string }) => Promise<void>;
  onMoveItemToWindow: (itemId: string, targetWindowId: string) => Promise<void>;
  onDockItemToMain: (itemId: string) => Promise<void>;
  onCloseWindow: (windowId: string) => Promise<void>;
  onFocusWindow: (windowId: string) => void;
  onMoveWindowToDisplay: (windowId: string, displayId: number, maximize?: boolean) => Promise<void>;
}

interface ItemMeta {
  id: string;
  name: string;
  icon?: string;
  color: string;
  kindLabel: string;
}

export const MultiScreenModal: React.FC<MultiScreenModalProps> = ({
  snapshot,
  theme,
  webs,
  quickWebs,
  embeddedSessions,
  onClose,
  onApplyPreset,
  onOpenInNewWindow,
  onMoveItemToWindow,
  onDockItemToMain,
  onCloseWindow,
  onFocusWindow,
  onMoveWindowToDisplay,
}) => {
  const { L } = useI18n();
  const isDark = isDarkTheme(theme);
  const optionStyle = {
    backgroundColor: isDark ? '#1f2124' : '#ffffff',
    color: isDark ? '#e8eaed' : '#000000',
  };

  const allItems = useMemo<ItemMeta[]>(() => {
    const list: ItemMeta[] = [];
    for (const w of webs) {
      if (w.useNativeBrowser) continue;
      list.push({ id: w.id, name: w.name, icon: w.icon, color: w.color, kindLabel: 'Web' });
    }
    for (const q of quickWebs) {
      list.push({ id: q.id, name: q.name, icon: q.icon || 'globe', color: q.color, kindLabel: L('Rápida', 'Quick') });
    }
    for (const s of embeddedSessions) {
      list.push({ id: s.id, name: s.title, icon: s.icon, color: s.color, kindLabel: 'App' });
    }
    list.push({
      id: TOOLS_ITEM_ID,
      name: L('Tools de Red', 'Network Tools'),
      icon: 'wrench',
      color: '#0284c7',
      kindLabel: 'Tools',
    });
    return list;
  }, [webs, quickWebs, embeddedSessions, L]);

  const itemById = useMemo(() => {
    const map = new Map<string, ItemMeta>();
    for (const it of allItems) map.set(it.id, it);
    return map;
  }, [allItems]);

  const defaultSecondaryPick = useMemo(() => {
    const mainWin = snapshot.windows.find((w) => w.isMain);
    const preferred = ['netmon', 'whatsapp', 'suricata', 'ordy'];
    for (const id of preferred) {
      if (itemById.has(id) && mainWin?.activeItemId !== id) return id;
    }
    return allItems.find((i) => i.id !== mainWin?.activeItemId)?.id || allItems[0]?.id || '';
  }, [allItems, itemById, snapshot.windows]);

  const [selectedItemId, setSelectedItemId] = useState<string>(defaultSecondaryPick);
  const [selectedDisplayId, setSelectedDisplayId] = useState<number>(() => {
    const mainWin = snapshot.windows.find((w) => w.isMain);
    const otherDisp = snapshot.displays.find((d) => d.id !== mainWin?.displayId);
    return otherDisp?.id ?? snapshot.displays[0]?.id ?? 0;
  });
  const [busy, setBusy] = useState(false);

  const secondaryWins = snapshot.windows.filter((w) => !w.isMain);
  const displays = snapshot.displays;

  // Compute proportional bounding box for visual physical monitors diagram
  const monitorDiagram = useMemo(() => {
    if (displays.length === 0) return { minX: 0, minY: 0, width: 1920, height: 1080 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const d of displays) {
      minX = Math.min(minX, d.bounds.x);
      minY = Math.min(minY, d.bounds.y);
      maxX = Math.max(maxX, d.bounds.x + d.bounds.width);
      maxY = Math.max(maxY, d.bounds.y + d.bounds.height);
    }
    return {
      minX,
      minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }, [displays]);

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="w-full h-full overflow-y-auto p-5 select-none"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header */}
        <div className="win-raised p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 flex items-center justify-center shrink-0 win-sunken"
              style={{ color: 'var(--accent)' }}
            >
              <Monitor size={19} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm font-bold tracking-tight">
                  {L('División Multipantalla — Advantun Hub', 'Multi-Screen Workspace — Advantun Hub')}
                </h1>
                <span className="text-[10px] font-bold px-1.5 py-0.5 bg-sky-600/20 text-sky-700 dark:text-sky-300">
                  {displays.length === 1
                    ? L('1 pantalla detectada', '1 monitor detected')
                    : L(`${displays.length} pantallas detectadas`, `${displays.length} monitors detected`)}
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 bg-emerald-600/20 text-emerald-700 dark:text-emerald-300">
                  {snapshot.windows.length === 1
                    ? L('1 ventana activa', '1 active window')
                    : L(`${snapshot.windows.length} ventanas activas`, `${snapshot.windows.length} active windows`)}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {L(
                  'Divide el programa en ventanas ordenadas para varios monitores sin recargar tus sesiones abiertas ni perder tu trabajo.',
                  'Split the app into orderly windows across multiple monitors without reloading open sessions or losing work.',
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="win-btn h-[28px] px-3 text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <X size={13} />
            <span>{L('Volver al trabajo', 'Back to workspace')}</span>
          </button>
        </div>

        {/* SECTION 1: VISUAL PHYSICAL MONITORS MAP + 1-CLICK PRESETS */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Detected Monitors Diagram */}
          <div className="lg:col-span-7 win-raised p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <LayoutGrid size={13} style={{ color: 'var(--accent)' }} />
                <span>{L('Mapa de tus pantallas', 'Your Monitor Layout')}</span>
              </div>
              <span className="text-[10.5px] text-[var(--text-muted)]">
                {L('Detectado en tiempo real por Windows', 'Live Windows display topology')}
              </span>
            </div>

            <div
              className="win-sunken relative w-full h-[156px] overflow-hidden p-3"
              style={{ backgroundColor: 'var(--bg-surface-2)' }}
            >
              <div className="relative w-full h-full">
                {displays.map((disp) => {
                  const leftPct = ((disp.bounds.x - monitorDiagram.minX) / monitorDiagram.width) * 100;
                  const topPct = ((disp.bounds.y - monitorDiagram.minY) / monitorDiagram.height) * 100;
                  const widthPct = (disp.bounds.width / monitorDiagram.width) * 100;
                  const heightPct = (disp.bounds.height / monitorDiagram.height) * 100;
                  const hostedWins = snapshot.windows.filter((w) => w.displayId === disp.id);
                  const isTarget = selectedDisplayId === disp.id;

                  return (
                    <button
                      key={disp.id}
                      type="button"
                      onClick={() => setSelectedDisplayId(disp.id)}
                      title={`${disp.label} — ${disp.bounds.width}×${disp.bounds.height}`}
                      className="absolute p-1.5 flex flex-col justify-between text-left transition-all cursor-pointer overflow-hidden"
                      style={{
                        left: `calc(${leftPct}% + 3px)`,
                        top: `calc(${topPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                        height: `calc(${heightPct}% - 6px)`,
                        backgroundColor: isTarget ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        border: isTarget ? '2px solid var(--accent)' : '1px solid var(--border-strong)',
                        borderRadius: 'var(--radius-ui)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1 w-full min-w-0">
                        <span className="text-[11px] font-bold truncate">
                          {L(`Pantalla ${disp.index}`, `Monitor ${disp.index}`)}
                          {disp.primary && (
                            <span className="ml-1 text-[9px] px-1 py-[1px] bg-sky-600 text-white">
                              {L('Principal', 'Primary')}
                            </span>
                          )}
                        </span>
                        <span className="text-[9.5px] font-mono text-[var(--text-muted)] shrink-0">
                          {disp.bounds.width}×{disp.bounds.height}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1 mt-1 overflow-hidden">
                        {hostedWins.length === 0 ? (
                          <span className="text-[10px] text-[var(--text-muted)] italic">
                            {L('Libre para dividir aquí', 'Available for split window')}
                          </span>
                        ) : (
                          hostedWins.map((w) => {
                            const activeMeta = w.activeItemId ? itemById.get(w.activeItemId) : null;
                            return (
                              <span
                                key={w.id}
                                className="text-[9.5px] font-bold px-1.5 py-0.5 truncate max-w-full"
                                style={{
                                  backgroundColor: w.isMain ? 'var(--bg-active)' : '#059669',
                                  color: w.isMain ? 'var(--text-on-active)' : '#ffffff',
                                }}
                              >
                                {w.isMain ? L('V1 · Principal', 'W1 · Main') : `V${w.index}`}
                                {activeMeta ? ` (${activeMeta.name})` : ''}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 1-Click Distribution Presets */}
          <div className="lg:col-span-5 win-raised p-3.5 space-y-2.5 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Columns2 size={13} style={{ color: 'var(--accent)' }} />
                <span>{L('Distribución rápida en 1 clic', '1-Click Quick Layouts')}</span>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      onClose();
                      await onApplyPreset('dual-monitors', selectedItemId || undefined);
                    })
                  }
                  className="win-btn w-full p-2.5 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <MonitorUp size={13} style={{ color: 'var(--accent)' }} />
                      <span>
                        {displays.length >= 2
                          ? L('Dividir en 2 pantallas (Ordenado)', 'Split across 2 monitors (Orderly)')
                          : L('Dividir en 2 ventanas (50 / 50)', 'Split into 2 windows (50 / 50)')}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                      {displays.length >= 2
                        ? L(
                            'Maximiza Principal en Pantalla 1 y abre Ventana 2 limpia en Pantalla 2.',
                            'Maximizes Main on Monitor 1 and opens clean Window 2 on Monitor 2.',
                          )
                        : L(
                            'Acomoda Principal a la izquierda y Ventana 2 a la derecha automáticamente.',
                            'Tiles Main on the left half and Window 2 on the right half automatically.',
                          )}
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 bg-sky-600/20 text-sky-700 dark:text-sky-300 shrink-0">
                    2×
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      onClose();
                      await onApplyPreset('side-by-side', selectedItemId || undefined);
                    })
                  }
                  className="win-btn w-full p-2 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Columns2 size={12} />
                      <span>{L('Mosaico 50% / 50% en pantalla actual', 'Side-by-side 50% / 50% on current screen')}</span>
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)]">
                      {L(
                        'Ideal para monitores ultrawide o dos ventanas independientes juntas.',
                        'Ideal for ultrawide monitors or two independent windows side by side.',
                      )}
                    </div>
                  </div>
                </button>

                {displays.length >= 3 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        onClose();
                        await onApplyPreset('triple-monitors', selectedItemId || undefined);
                      })
                    }
                    className="win-btn w-full p-2 text-left flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Monitor size={12} className="text-emerald-600 dark:text-emerald-400" />
                        <span>{L('Dividir en 3 pantallas', 'Split across 3 monitors')}</span>
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)]">
                        {L('Ventana Principal + Ventana 2 + Ventana 3 maximizadas.', 'Main + Window 2 + Window 3 maximized.')}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                      3×
                    </span>
                  </button>
                )}

                {secondaryWins.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        onClose();
                        await onApplyPreset('gather-all');
                      })
                    }
                    className="win-btn w-full p-2 text-left flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <ArrowLeftToLine size={13} />
                      <span>{L('Reunir todo en la Ventana Principal', 'Gather everything into Main Window')}</span>
                    </div>
                    <span className="text-[10px] opacity-80">{L('Sin recargar', 'No reload')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 2: SEND ANY PLATFORM TO A NEW WINDOW / MONITOR */}
        <div className="win-raised p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Plus size={13} style={{ color: 'var(--accent)' }} />
              <span>{L('Enviar plataforma o herramienta a una ventana nueva', 'Send platform or tool to a new window')}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-[var(--text-muted)]">{L('Pantalla destino:', 'Target monitor:')}</span>
              <select
                value={selectedDisplayId}
                onChange={(e) => setSelectedDisplayId(Number(e.target.value))}
                className="win-sunken h-[24px] px-2 text-[11px] font-bold outline-none"
              >
                {displays.map((d) => (
                  <option key={d.id} value={d.id} style={optionStyle}>
                    {L(`Pantalla ${d.index}`, `Monitor ${d.index}`)} ({d.bounds.width}×{d.bounds.height})
                    {d.primary ? ` · ${L('Principal', 'Primary')}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
            {allItems.map((item) => {
              const hostWin = snapshot.windows.find((w) => !w.isMain && w.items.includes(item.id));
              const isSelected = selectedItemId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedItemId(item.id)}
                  className={`win-sunken p-2 flex items-center justify-between gap-1.5 cursor-pointer ${
                    isSelected ? 'ring-1 ring-[var(--accent)]' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.id === TOOLS_ITEM_ID ? (
                      <Wrench size={13} className="text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : (
                      <IconGlyph name={item.icon} size={13} style={{ color: item.color }} className="shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold truncate">{item.name}</div>
                      <div className="text-[9.5px] text-[var(--text-muted)] truncate">
                        {hostWin
                          ? L(`En Ventana ${hostWin.index} (P${hostWin.displayIndex})`, `In Window ${hostWin.index} (M${hostWin.displayIndex})`)
                          : L('En Principal', 'In Main')}
                      </div>
                    </div>
                  </div>

                  {hostWin ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void runAction(() => onDockItemToMain(item.id));
                      }}
                      title={L('Traer de vuelta a la Ventana Principal', 'Dock back to Main Window')}
                      className="win-btn h-[22px] px-1.5 text-[10px] font-bold shrink-0"
                    >
                      <ArrowLeftToLine size={11} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void runAction(async () => {
                          onClose();
                          await onOpenInNewWindow(item.id, { displayId: selectedDisplayId });
                        });
                      }}
                      title={L('Abrir en nueva ventana en la pantalla seleccionada', 'Open in new window on selected monitor')}
                      className="win-btn h-[22px] px-1.5 text-[10px] font-bold shrink-0 flex items-center gap-0.5"
                      style={{ color: 'var(--accent)' }}
                    >
                      <ExternalLink size={10} />
                      <span>{L('Abrir', 'Pop')}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 3: ACTIVE WINDOWS ORGANIZER */}
        <div className="win-raised p-3.5 space-y-2.5">
          <div className="text-xs font-bold flex items-center justify-between gap-2">
            <span>{L('Ventanas abiertas actualmente', 'Currently Open Windows')}</span>
            <span className="text-[10.5px] font-normal text-[var(--text-muted)]">
              {L(
                'Cada ventana secundaria también admite vista dividida interna, pestañas y contraseñas rápidas.',
                'Each secondary window also supports internal split view, tabs, and quick passwords.',
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.windows.map((win) => {
              const activeMeta = win.activeItemId ? itemById.get(win.activeItemId) : null;
              const rightMeta = win.splitEnabled && win.splitRightItemId ? itemById.get(win.splitRightItemId) : null;

              return (
                <div
                  key={win.id}
                  className="win-sunken p-3 space-y-2.5"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-[10px] font-bold px-1.5 py-0.5 shrink-0"
                        style={{
                          backgroundColor: win.isMain ? 'var(--bg-active)' : '#059669',
                          color: win.isMain ? 'var(--text-on-active)' : '#ffffff',
                        }}
                      >
                        {win.isMain ? 'V1' : `V${win.index}`}
                      </span>
                      <span className="text-xs font-bold truncate">{win.title}</span>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        · {L(`Pantalla ${win.displayIndex}`, `Monitor ${win.displayIndex}`)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFocusWindow(win.id)}
                        title={L('Traer ventana al frente', 'Bring window to front')}
                        className="win-btn h-[22px] px-2 text-[10px] font-bold flex items-center gap-1"
                      >
                        <Focus size={10} />
                        <span>{L('Ver', 'Focus')}</span>
                      </button>
                      {!win.isMain && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(() => onCloseWindow(win.id))}
                          title={L('Reacoplar todo a la ventana principal y cerrar esta ventana', 'Dock all back to Main and close this window')}
                          className="win-btn h-[22px] px-2 text-[10px] font-bold flex items-center gap-1"
                        >
                          <ArrowLeftToLine size={10} />
                          <span>{L('Reacoplar', 'Dock')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Active content summary */}
                  <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--text-muted)]">{L('Mostrando:', 'Showing:')}</span>
                    <span className="font-bold">{activeMeta?.name || L('Ninguna', 'None')}</span>
                    {rightMeta && (
                      <>
                        <span className="text-[var(--text-muted)]">+</span>
                        <span className="font-bold">{rightMeta.name}</span>
                        <span className="text-[9.5px] px-1 bg-sky-600/20 text-sky-700 dark:text-sky-300 font-bold">
                          {L('Dividida', 'Split')}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Items inside secondary window + move monitor control */}
                  {!win.isMain && win.items.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {win.items.map((itId) => {
                        const meta = itemById.get(itId);
                        if (!meta) return null;
                        return (
                          <span
                            key={itId}
                            className="win-well px-1.5 py-0.5 text-[10.5px] flex items-center gap-1"
                          >
                            <IconGlyph name={meta.icon} size={10} style={{ color: meta.color }} />
                            <span>{meta.name}</span>
                            <button
                              type="button"
                              onClick={() => void runAction(() => onDockItemToMain(itId))}
                              title={L('Devolver a Principal', 'Return to Main')}
                              className="hover:text-red-500 cursor-pointer ml-0.5"
                            >
                              <X size={9} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Move Window to Another Monitor + Pull Item */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    {displays.length > 1 ? (
                      <div className="flex items-center gap-1 text-[10.5px]">
                        <span className="text-[var(--text-muted)]">{L('Mover a:', 'Move to:')}</span>
                        {displays.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(() => onMoveWindowToDisplay(win.id, d.id, true))}
                            className={`win-btn h-[20px] px-1.5 text-[10px] ${
                              win.displayId === d.id ? 'win-btn-pressed font-bold' : ''
                            }`}
                          >
                            P{d.index}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {L('Conecta otro monitor para mover entre pantallas', 'Connect another monitor to move across displays')}
                      </span>
                    )}

                    {!win.isMain && (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void runAction(() => onMoveItemToWindow(e.target.value, win.id));
                          }
                        }}
                        className="win-sunken h-[21px] px-1.5 text-[10.5px] outline-none"
                      >
                        <option value="" style={optionStyle}>
                          {L('+ Agregar plataforma aquí...', '+ Add platform here...')}
                        </option>
                        {allItems
                          .filter((it) => !win.items.includes(it.id))
                          .map((it) => (
                            <option key={it.id} value={it.id} style={optionStyle}>
                              {it.name}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
