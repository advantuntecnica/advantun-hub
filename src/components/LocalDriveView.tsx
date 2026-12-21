import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { LocalDriveEntry, LocalDriveRootInfo } from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface LocalDriveViewProps {
  onNotifyCopy?: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function renderFileIcon(entry: LocalDriveEntry) {
  if (entry.isDirectory) return <Folder size={15} className="text-amber-400 shrink-0" />;
  const ext = entry.ext.toLowerCase();
  if (['xls', 'xlsx', 'csv', 'gsheet', 'ods'].includes(ext)) {
    return <FileSpreadsheet size={15} className="text-emerald-500 shrink-0" />;
  }
  if (['doc', 'docx', 'gdoc', 'pdf', 'txt', 'md'].includes(ext)) {
    return <FileText size={15} className="text-sky-400 shrink-0" />;
  }
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
    return <ImageIcon size={15} className="text-pink-400 shrink-0" />;
  }
  return <File size={15} className="text-[var(--text-muted)] shrink-0" />;
}

export const LocalDriveView: React.FC<LocalDriveViewProps> = ({ onNotifyCopy }) => {
  const { L, locale } = useI18n();
  const [info, setInfo] = useState<LocalDriveRootInfo | null>(null);
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState<LocalDriveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [isSearchMode, setIsSearchMode] = useState(false);

  const loadDirectory = useCallback(async (dirPath: string) => {
    setLoading(true);
    setError(null);
    setIsSearchMode(false);
    try {
      const res = await window.hubAPI.localDriveList(dirPath);
      if (res.ok) {
        setCurrentPath(res.currentPath);
        setEntries(res.entries);
      } else {
        setEntries([]);
        setError(res.error || 'Error');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rootInfo = await window.hubAPI.localDriveGetInfo();
      setInfo(rootInfo);
      if (rootInfo.available && rootInfo.rootPath) {
        await loadDirectory(rootInfo.rootPath);
      } else {
        setEntries([]);
        setCurrentPath('');
        setLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  }, [loadDirectory]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    if (!q) {
      if (currentPath) void loadDirectory(currentPath);
      return;
    }
    setLoading(true);
    setError(null);
    setIsSearchMode(true);
    try {
      const res = await window.hubAPI.localDriveSearch(q, currentPath || info?.rootPath);
      if (res.ok) setEntries(res.entries);
      else setError(res.error || 'Error');
    } finally {
      setLoading(false);
    }
  };

  const handleGoUp = () => {
    if (!currentPath || !info?.rootPath) return;
    if (currentPath.toLowerCase() === info.rootPath.toLowerCase()) return;
    const parent = currentPath.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]+$/, '');
    if (parent && parent.length >= 2) {
      const normalized = parent.endsWith(':') ? `${parent}\\` : parent;
      void loadDirectory(normalized);
    }
  };

  const handlePickRoot = async () => {
    const res = await window.hubAPI.localDrivePickRoot();
    if (res.ok && res.path) {
      await bootstrap();
    }
  };

  const handleLaunchDriveApp = async () => {
    const res = await window.hubAPI.localDriveLaunchApp();
    if (!res.ok && res.error) {
      setError(res.error);
    } else {
      window.setTimeout(() => void bootstrap(), 3000);
    }
  };

  const breadcrumbs = (() => {
    if (!currentPath) return [];
    const parts = currentPath.split(/[\\/]+/).filter(Boolean);
    const out: Array<{ label: string; fullPath: string }> = [];
    let acc = '';
    for (let i = 0; i < parts.length; i++) {
      acc = i === 0 ? `${parts[i]}\\` : `${acc}${acc.endsWith('\\') ? '' : '\\'}${parts[i]}`;
      out.push({ label: parts[i], fullPath: acc });
    }
    return out;
  })();

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden text-[var(--text-primary)]"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {/* Top Toolbar */}
      <div
        className="shrink-0 px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--bg-topbar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-blue-500/15 text-blue-400 shrink-0">
            <HardDrive size={15} />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-bold leading-tight flex items-center gap-1.5">
              <span>{L('Google Drive (Aplicación Nativa)', 'Google Drive (Native App)')}</span>
              {info?.available && (
                <span className="text-[9.5px] font-bold px-1.5 py-[1px] rounded bg-emerald-600/20 text-emerald-400">
                  {info.driveLetter || L('Conectado', 'Mounted')}
                </span>
              )}
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)] truncate">
              {info?.available
                ? L('Sincronizado directo con tu cuenta en Google Drive para Escritorio', 'Synced directly with your Google Drive for Desktop account')
                : L('Detecta tu unidad montada de Google Drive para Escritorio', 'Detects your mounted Google Drive for Desktop drive')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {info && info.allRoots.length > 1 && (
            <select
              value={info.allRoots.find((r) => currentPath.toLowerCase().startsWith(r.path.toLowerCase()))?.path || info.rootPath}
              onChange={(e) => void loadDirectory(e.target.value)}
              className="exp-omnibar h-[27px] px-2 text-[11px] outline-none cursor-pointer"
            >
              {info.allRoots.map((r) => (
                <option key={r.path} value={r.path} style={{ backgroundColor: '#171c28', color: '#f1f5f9' }}>
                  {r.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handlePickRoot}
            className="exp-btn-surface h-[27px] px-2.5 text-[11px] font-medium flex items-center gap-1.5"
          >
            <FolderOpen size={12} />
            <span>{L('Elegir carpeta', 'Pick folder')}</span>
          </button>

          {currentPath && (
            <button
              type="button"
              onClick={() => void window.hubAPI.openPath(currentPath)}
              className="exp-btn-surface h-[27px] px-2.5 text-[11px] font-medium flex items-center gap-1.5"
            >
              <ExternalLink size={12} />
              <span>{L('Explorador', 'Explorer')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => (currentPath ? void loadDirectory(currentPath) : void bootstrap())}
            title={L('Actualizar', 'Refresh')}
            className="exp-btn-surface h-[27px] w-[27px] flex items-center justify-center"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Navigation & Search Strip */}
      {info?.available && (
        <div
          className="shrink-0 px-3 py-1.5 border-b flex flex-wrap items-center gap-2"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleGoUp}
              disabled={!currentPath || currentPath.toLowerCase() === info.rootPath.toLowerCase()}
              title={L('Subir una carpeta', 'Go up one folder')}
              className="exp-btn w-6 h-6 flex items-center justify-center"
            >
              <ArrowLeft size={12} />
            </button>
            <button
              type="button"
              onClick={() => void loadDirectory(info.rootPath)}
              title={L('Ir a la raíz de Drive', 'Go to Drive root')}
              className="exp-btn w-6 h-6 flex items-center justify-center"
            >
              <Home size={12} />
            </button>
          </div>

          {/* Breadcrumbs */}
          <div className="flex-1 min-w-[160px] flex items-center gap-0.5 overflow-x-auto text-[11px]">
            {breadcrumbs.map((b, i) => (
              <React.Fragment key={b.fullPath}>
                {i > 0 && <ChevronRight size={11} className="opacity-45 shrink-0" />}
                <button
                  type="button"
                  onClick={() => void loadDirectory(b.fullPath)}
                  className="px-1.5 py-0.5 rounded hover:bg-[var(--bg-hover)] truncate max-w-[160px] cursor-pointer font-medium"
                >
                  {b.label}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Search */}
          <form onSubmit={handleRunSearch} className="w-full sm:w-[240px] shrink-0">
            <div className="exp-omnibar h-[26px] px-2 flex items-center gap-1.5">
              <Search size={11.5} className="opacity-55 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={L('Buscar archivos en Drive...', 'Search files in Drive...')}
                className="flex-1 min-w-0 bg-transparent text-[11px] outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    if (currentPath) void loadDirectory(currentPath);
                  }}
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X size={10.5} />
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
            <Loader2 size={22} className="animate-spin text-[var(--accent)]" />
            <span className="text-xs">{L('Leyendo archivos de Google Drive...', 'Reading Google Drive files...')}</span>
          </div>
        ) : !info?.available ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6 max-w-md mx-auto">
            <HardDrive size={36} className="text-blue-400 opacity-75" />
            <div className="text-sm font-bold">
              {L('Google Drive para Escritorio no detectado aún', 'Google Drive for Desktop not detected yet')}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {L(
                'Iniciá sesión en la aplicación nativa de Google Drive para Escritorio (monta tu unidad G:\\Mi unidad) o seleccioná manualmente tu carpeta sincronizada.',
                'Sign in to Google Drive for Desktop (mounts G:\\My Drive) or pick your synced folder manually.',
              )}
            </p>
            {error && <div className="text-xs text-red-400 font-medium">{error}</div>}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {info?.driveAppPath && (
                <button
                  type="button"
                  onClick={handleLaunchDriveApp}
                  className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <HardDrive size={13} />
                  <span>{L('Iniciar Google Drive', 'Launch Google Drive')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handlePickRoot}
                className="exp-btn-surface h-8 px-3.5 text-xs font-semibold flex items-center gap-1.5"
              >
                <FolderOpen size={13} />
                <span>{L('Seleccionar carpeta de Drive', 'Select Drive folder')}</span>
              </button>
              <button
                type="button"
                onClick={() => void bootstrap()}
                className="exp-btn-surface h-8 px-3 text-xs flex items-center gap-1.5"
              >
                <RefreshCw size={12} />
                <span>{L('Reintentar', 'Retry')}</span>
              </button>
            </div>
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
            {error}
          </div>
        ) : entries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-[var(--text-muted)]">
            <Folder size={28} className="opacity-30" />
            <div className="text-xs">
              {isSearchMode
                ? L('No se encontraron archivos con ese nombre.', 'No files matched your search.')
                : L('Esta carpeta está vacía.', 'This folder is empty.')}
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            {isSearchMode && (
              <div className="text-[11px] text-[var(--text-muted)] pb-1">
                {L(`Resultados de búsqueda (${entries.length}):`, `Search results (${entries.length}):`)}
              </div>
            )}
            {entries.map((entry) => (
              <div
                key={entry.path}
                onDoubleClick={() => {
                  if (entry.isDirectory) void loadDirectory(entry.path);
                  else void window.hubAPI.openPath(entry.path);
                }}
                className="exp-card group px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] flex items-center justify-between gap-3 cursor-pointer"
              >
                <div
                  onClick={() => {
                    if (entry.isDirectory) void loadDirectory(entry.path);
                    else void window.hubAPI.openPath(entry.path);
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1"
                >
                  {renderFileIcon(entry)}
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-medium truncate text-[var(--text-primary)]">{entry.name}</div>
                    {isSearchMode && (
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">{entry.path}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-[10.5px] text-[var(--text-muted)]">
                  <span className="hidden sm:inline font-mono w-16 text-right">
                    {entry.isDirectory ? L('Carpeta', 'Folder') : formatBytes(entry.sizeBytes)}
                  </span>
                  <span className="hidden md:inline font-mono w-28 text-right">
                    {entry.modifiedAt ? new Date(entry.modifiedAt).toLocaleDateString(locale) : '—'}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void window.hubAPI.showItemInFolder(entry.path);
                      }}
                      title={L('Mostrar en el Explorador', 'Show in Explorer')}
                      className="exp-btn w-6 h-6 flex items-center justify-center"
                    >
                      <FolderOpen size={11.5} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard?.writeText(entry.path).catch(() => {});
                        onNotifyCopy?.(entry.name);
                      }}
                      title={L('Copiar ruta', 'Copy path')}
                      className="exp-btn w-6 h-6 flex items-center justify-center"
                    >
                      <Copy size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
