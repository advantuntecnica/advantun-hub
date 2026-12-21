import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Inbox,
  KeyRound,
  LogOut,
  Mail,
  MailOpen,
  MapPin,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings,
  Star,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  isDarkTheme,
  type AppTheme,
  type GoogleCalendarEvent,
  type GoogleDriveFile,
  type GoogleHubTab,
  type GoogleMailDetail,
  type GoogleMailSummary,
  type GoogleOAuthStatus,
  type GoogleSheetData,
} from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface GoogleHubViewProps {
  theme: AppTheme;
  initialTab?: GoogleHubTab;
  tabRequestKey?: number;
  status: GoogleOAuthStatus | null;
  onStatusRefresh: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatShortDate(isoOrTs: string | number | undefined, locale: string): string {
  if (!isoOrTs) return '';
  const d = new Date(isoOrTs);
  if (Number.isNaN(d.getTime())) return String(isoOrTs);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(locale, { day: '2-digit', month: 'short' });
}

function extractSenderName(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*</);
  if (match && match[1].trim()) return match[1].trim();
  return from.replace(/[<>]/g, '').trim();
}

function extractEmailAddress(from: string): string {
  const match = from.match(/<([^>]+)>/);
  return match ? match[1].trim() : from.trim();
}

function colLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function daysSince(ts?: number): number {
  if (!ts) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
}

export const GoogleHubView: React.FC<GoogleHubViewProps> = ({
  theme,
  initialTab = 'gmail',
  tabRequestKey = 0,
  status,
  onStatusRefresh,
}) => {
  const { lang, L } = useI18n();
  const locale = lang === 'es' ? 'es-AR' : 'en-US';
  const dark = isDarkTheme(theme);

  const [activeTab, setActiveTab] = useState<GoogleHubTab>(initialTab);
  const [showSetup, setShowSetup] = useState(false);

  // Setup / OAuth state
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Global reconnect banner if any API reports needsReconnect
  const [needsReconnectBanner, setNeedsReconnectBanner] = useState(false);

  // ==================== GMAIL STATE ====================
  const [mailLabel, setMailLabel] = useState<'INBOX' | 'UNREAD' | 'STARRED' | 'SENT'>('INBOX');
  const [mailQuery, setMailQuery] = useState('');
  const [mails, setMails] = useState<GoogleMailSummary[]>([]);
  const [mailLoading, setMailLoading] = useState(false);
  const [mailError, setMailError] = useState<string | null>(null);
  const [selectedMailId, setSelectedMailId] = useState<string | null>(null);
  const [mailDetail, setMailDetail] = useState<GoogleMailDetail | null>(null);
  const [mailDetailLoading, setMailDetailLoading] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);
  const [composeSending, setComposeSending] = useState(false);

  // ==================== DRIVE STATE ====================
  const [driveFilter, setDriveFilter] = useState<'all' | 'folders' | 'sheets' | 'recent' | 'starred'>('all');
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFolderStack, setDriveFolderStack] = useState<Array<{ id: string; name: string }>>([
    { id: 'root', name: 'Mi unidad' },
  ]);
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // ==================== CALENDAR STATE ====================
  const [calDays, setCalDays] = useState<1 | 7 | 30>(14 as 7);
  const [calEvents, setCalEvents] = useState<GoogleCalendarEvent[]>([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [newEventOpen, setNewEventOpen] = useState(false);
  const [evSummary, setEvSummary] = useState('');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evStartTime, setEvStartTime] = useState('09:00');
  const [evEndTime, setEvEndTime] = useState('10:00');
  const [evAllDay, setEvAllDay] = useState(false);
  const [evLocation, setEvLocation] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evSaving, setEvSaving] = useState(false);

  // ==================== SHEETS STATE ====================
  const [sheetsList, setSheetsList] = useState<GoogleDriveFile[]>([]);
  const [sheetsQuery, setSheetsQuery] = useState('');
  const [sheetsListLoading, setSheetsListLoading] = useState(false);
  const [activeSheetData, setActiveSheetData] = useState<GoogleSheetData | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [editingCell, setEditingCell] = useState<{ r: number; c: number; val: string } | null>(null);
  const [savingCell, setSavingCell] = useState(false);
  const [newSheetName, setNewSheetName] = useState('');
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [showNewSheetInput, setShowNewSheetInput] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, tabRequestKey]);

  useEffect(() => {
    if (status?.needsReconnect) {
      setNeedsReconnectBanner(true);
    } else if (status?.connected) {
      setNeedsReconnectBanner(false);
    }
  }, [status?.connected, status?.needsReconnect]);

  const isConnected = Boolean(status?.connected);

  // ==================== AUTH HANDLERS ====================
  const handleSaveCreds = async () => {
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const res = await window.hubAPI.googleApiSaveCredentials(clientIdInput, clientSecretInput);
      if (res.ok) {
        setAuthMessage({
          type: 'ok',
          text: L('Credenciales guardadas cifradas. Ahora haz clic en "Conectar con Google".', 'Credentials saved encrypted. Now click "Connect with Google".'),
        });
        setClientIdInput('');
        setClientSecretInput('');
        onStatusRefresh();
      } else {
        setAuthMessage({ type: 'err', text: res.error || L('Error guardando credenciales.', 'Error saving credentials.') });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleImportJson = async () => {
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const res = await window.hubAPI.googleApiImportCredentialsJson();
      if (res.ok) {
        setAuthMessage({
          type: 'ok',
          text: L('Archivo JSON importado correctamente. Ahora haz clic en "Conectar con Google".', 'JSON imported successfully. Now click "Connect with Google".'),
        });
        onStatusRefresh();
      } else if (res.error !== 'canceled') {
        setAuthMessage({ type: 'err', text: res.error || L('Error importando JSON.', 'Error importing JSON.') });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConnect = async () => {
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const res = await window.hubAPI.googleApiConnect();
      if (res.ok) {
        setShowSetup(false);
        setNeedsReconnectBanner(false);
        setAuthMessage(null);
        onStatusRefresh();
      } else {
        setAuthMessage({ type: 'err', text: res.error || L('No se pudo completar la conexión.', 'Could not complete sign-in.') });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDisconnect = async () => {
    await window.hubAPI.googleApiDisconnect();
    setMails([]);
    setMailDetail(null);
    setDriveFiles([]);
    setCalEvents([]);
    setSheetsList([]);
    setActiveSheetData(null);
    onStatusRefresh();
  };

  const handleClearCreds = async () => {
    await window.hubAPI.googleApiClearCredentials();
    setAuthMessage(null);
    onStatusRefresh();
  };

  // ==================== GMAIL ACTIONS ====================
  const loadMails = useCallback(async () => {
    if (!isConnected) return;
    setMailLoading(true);
    setMailError(null);
    try {
      const res = await window.hubAPI.googleApiGmailList({
        label: mailLabel,
        query: mailQuery.trim() || undefined,
        maxResults: 30,
      });
      if (res.needsReconnect) setNeedsReconnectBanner(true);
      if (res.ok && res.data) {
        setMails(res.data);
      } else {
        setMailError(res.error || L('No se pudieron cargar los correos.', 'Could not load emails.'));
      }
    } finally {
      setMailLoading(false);
    }
  }, [isConnected, mailLabel, mailQuery, L]);

  const openMail = async (mail: GoogleMailSummary) => {
    setSelectedMailId(mail.id);
    setMailDetailLoading(true);
    try {
      const res = await window.hubAPI.googleApiGmailGet(mail.id);
      if (res.needsReconnect) setNeedsReconnectBanner(true);
      if (res.ok && res.data) {
        setMailDetail(res.data);
        if (mail.unread) {
          void window.hubAPI.googleApiGmailMarkRead(mail.id, false);
          setMails((prev) => prev.map((m) => (m.id === mail.id ? { ...m, unread: false } : m)));
        }
      }
    } finally {
      setMailDetailLoading(false);
    }
  };

  const toggleMailUnread = async (mail: GoogleMailSummary | GoogleMailDetail) => {
    const nextUnread = !mail.unread;
    const res = await window.hubAPI.googleApiGmailMarkRead(mail.id, nextUnread);
    if (res.ok) {
      setMails((prev) => prev.map((m) => (m.id === mail.id ? { ...m, unread: nextUnread } : m)));
      if (mailDetail?.id === mail.id) {
        setMailDetail({ ...mailDetail, unread: nextUnread });
      }
    }
  };

  const trashMail = async (mailId: string) => {
    const res = await window.hubAPI.googleApiGmailTrash(mailId);
    if (res.ok) {
      setMails((prev) => prev.filter((m) => m.id !== mailId));
      if (selectedMailId === mailId) {
        setSelectedMailId(null);
        setMailDetail(null);
      }
    }
  };

  const startCompose = (replyTo?: GoogleMailDetail) => {
    if (replyTo) {
      setComposeTo(extractEmailAddress(replyTo.replyTo || replyTo.from));
      setComposeSubject(replyTo.subject.toLowerCase().startsWith('re:') ? replyTo.subject : `Re: ${replyTo.subject}`);
      setComposeBody('');
      setComposeThreadId(replyTo.threadId);
    } else {
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeThreadId(undefined);
    }
    setComposeOpen(true);
  };

  const sendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposeSending(true);
    try {
      const res = await window.hubAPI.googleApiGmailSend({
        to: composeTo,
        subject: composeSubject,
        body: composeBody,
        threadId: composeThreadId,
      });
      if (res.ok) {
        setComposeOpen(false);
        void loadMails();
      } else {
        setMailError(res.error || L('No se pudo enviar el correo.', 'Could not send email.'));
      }
    } finally {
      setComposeSending(false);
    }
  };

  // ==================== DRIVE ACTIONS ====================
  const currentDriveFolder = driveFolderStack[driveFolderStack.length - 1];

  const loadDrive = useCallback(async () => {
    if (!isConnected) return;
    setDriveLoading(true);
    setDriveError(null);
    try {
      const res = await window.hubAPI.googleApiDriveList({
        folderId: currentDriveFolder?.id || 'root',
        query: driveQuery.trim() || undefined,
        filter: driveFilter,
      });
      if (res.needsReconnect) setNeedsReconnectBanner(true);
      if (res.ok && res.data) {
        setDriveFiles(res.data);
      } else {
        setDriveError(res.error || L('No se pudo listar Google Drive.', 'Could not list Google Drive.'));
      }
    } finally {
      setDriveLoading(false);
    }
  }, [isConnected, currentDriveFolder?.id, driveQuery, driveFilter, L]);

  // ==================== CALENDAR ACTIONS ====================
  const loadCalendar = useCallback(async () => {
    if (!isConnected) return;
    setCalLoading(true);
    setCalError(null);
    try {
      const res = await window.hubAPI.googleApiCalendarList(calDays);
      if (res.needsReconnect) setNeedsReconnectBanner(true);
      if (res.ok && res.data) {
        setCalEvents(res.data);
      } else {
        setCalError(res.error || L('No se pudo cargar Google Calendar.', 'Could not load Google Calendar.'));
      }
    } finally {
      setCalLoading(false);
    }
  }, [isConnected, calDays, L]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setEvSaving(true);
    try {
      const res = await window.hubAPI.googleApiCalendarCreate({
        summary: evSummary,
        date: evDate,
        startTime: evAllDay ? undefined : evStartTime,
        endTime: evAllDay ? undefined : evEndTime,
        allDay: evAllDay,
        location: evLocation,
        description: evDesc,
      });
      if (res.ok) {
        setNewEventOpen(false);
        setEvSummary('');
        setEvLocation('');
        setEvDesc('');
        void loadCalendar();
      } else {
        setCalError(res.error || L('No se pudo crear el evento.', 'Could not create event.'));
      }
    } finally {
      setEvSaving(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    const res = await window.hubAPI.googleApiCalendarDelete(id);
    if (res.ok) {
      setCalEvents((prev) => prev.filter((e) => e.id !== id));
    }
  };

  // ==================== SHEETS ACTIONS ====================
  const loadSheetsList = useCallback(async () => {
    if (!isConnected) return;
    setSheetsListLoading(true);
    try {
      const res = await window.hubAPI.googleApiSheetsList(sheetsQuery.trim() || undefined);
      if (res.needsReconnect) setNeedsReconnectBanner(true);
      if (res.ok && res.data) {
        setSheetsList(res.data);
      } else {
        setSheetError(res.error || L('No se pudieron listar las planillas.', 'Could not list spreadsheets.'));
      }
    } finally {
      setSheetsListLoading(false);
    }
  }, [isConnected, sheetsQuery, L]);

  const openSpreadsheet = useCallback(
    async (spreadsheetId: string, sheetTitle?: string) => {
      setSheetLoading(true);
      setSheetError(null);
      setEditingCell(null);
      try {
        const res = await window.hubAPI.googleApiSheetsRead(spreadsheetId, sheetTitle);
        if (res.needsReconnect) setNeedsReconnectBanner(true);
        if (res.ok && res.data) {
          setActiveSheetData(res.data);
        } else {
          setSheetError(res.error || L('No se pudo abrir la planilla.', 'Could not open spreadsheet.'));
        }
      } finally {
        setSheetLoading(false);
      }
    },
    [L],
  );

  const commitCellEdit = async () => {
    if (!editingCell || !activeSheetData) return;
    const { r, c, val } = editingCell;
    const prevVal = activeSheetData.values[r]?.[c] ?? '';
    setEditingCell(null);
    if (val === prevVal) return;

    // Optimistic update
    const nextValues = activeSheetData.values.map((row) => [...row]);
    while (nextValues.length <= r) nextValues.push([]);
    while (nextValues[r].length <= c) nextValues[r].push('');
    nextValues[r][c] = val;
    setActiveSheetData({ ...activeSheetData, values: nextValues });

    setSavingCell(true);
    try {
      const res = await window.hubAPI.googleApiSheetsUpdateCell(
        activeSheetData.spreadsheetId,
        activeSheetData.activeSheet,
        r,
        c,
        val,
      );
      if (!res.ok) {
        setSheetError(res.error || L('No se pudo guardar la celda.', 'Could not save cell.'));
      }
    } finally {
      setSavingCell(false);
    }
  };

  const handleAppendBlankRow = async () => {
    if (!activeSheetData) return;
    const cols = Math.max(activeSheetData.values[0]?.length || 4, 3);
    const emptyRow = Array.from({ length: cols }, (_, i) => (i === 0 ? 'Nuevo registro' : ''));
    setSavingCell(true);
    try {
      const res = await window.hubAPI.googleApiSheetsAppendRow(
        activeSheetData.spreadsheetId,
        activeSheetData.activeSheet,
        emptyRow,
      );
      if (res.ok) {
        void openSpreadsheet(activeSheetData.spreadsheetId, activeSheetData.activeSheet);
      } else {
        setSheetError(res.error || L('No se pudo agregar la fila.', 'Could not append row.'));
      }
    } finally {
      setSavingCell(false);
    }
  };

  const handleCreateSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSheetName.trim()) return;
    setCreatingSheet(true);
    try {
      const res = await window.hubAPI.googleApiSheetsCreate(newSheetName.trim());
      if (res.ok && res.data) {
        setNewSheetName('');
        setShowNewSheetInput(false);
        void loadSheetsList();
        void openSpreadsheet(res.data.spreadsheetId);
      } else {
        setSheetError(res.error || L('No se pudo crear la planilla.', 'Could not create spreadsheet.'));
      }
    } finally {
      setCreatingSheet(false);
    }
  };

  // Auto-load active tab data when connected or switching tabs
  useEffect(() => {
    if (!isConnected || showSetup) return;
    if (activeTab === 'gmail') void loadMails();
    else if (activeTab === 'drive') void loadDrive();
    else if (activeTab === 'calendar') void loadCalendar();
    else if (activeTab === 'sheets') void loadSheetsList();
  }, [activeTab, isConnected, showSetup, loadMails, loadDrive, loadCalendar, loadSheetsList]);

  // Group calendar events by day
  const groupedEvents = useMemo(() => {
    const map = new Map<string, GoogleCalendarEvent[]>();
    for (const ev of calEvents) {
      const key = (ev.start || '').slice(0, 10) || 'Sin fecha';
      const arr = map.get(key) || [];
      arr.push(ev);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [calEvents]);

  // Compute grid dimensions for Sheets
  const sheetGridDims = useMemo(() => {
    if (!activeSheetData) return { rows: 0, cols: 0 };
    const vals = activeSheetData.values;
    const maxCols = Math.max(
      8,
      ...vals.map((r) => r.length),
    );
    const maxRows = Math.max(20, vals.length + 3);
    return { rows: Math.min(maxRows, 200), cols: Math.min(maxCols, 26) };
  }, [activeSheetData]);

  const connectedDays = daysSince(status?.connectedAt);

  // ==================== SETUP / CONNECT VIEW ====================
  if (!isConnected || showSetup) {
    return (
      <div className="h-full w-full overflow-y-auto bg-[var(--bg-primary)] text-[var(--text-primary)] p-5">
        <div className="max-w-3xl mx-auto space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 font-black text-sm">
                  G
                </span>
                {L('Google Hub Nativo (APIs Oficiales)', 'Native Google Hub (Official APIs)')}
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {L(
                  'Conecta tu cuenta @gmail.com vía OAuth si deseas usar las APIs oficiales.',
                  'Connect your @gmail.com account via OAuth if you want to use official APIs.',
                )}
              </p>
            </div>
            {isConnected && (
              <button
                type="button"
                onClick={() => setShowSetup(false)}
                className="px-3 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                {L('Volver al Hub', 'Back to Hub')}
              </button>
            )}
          </div>

          <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={authBusy}
                onClick={handleImportJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Upload size={13} />
                {L('Importar JSON de Google Cloud', 'Import Google Cloud JSON')}
              </button>
              <button
                type="button"
                disabled={!status?.configured || authBusy}
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {authBusy ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                {L('Conectar con Google', 'Connect with Google')}
              </button>
              {status?.configured && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-500 text-xs font-mono">
                  <Check size={12} /> {status.clientIdHint}
                </span>
              )}
              {status?.configured && (
                <button
                  type="button"
                  onClick={handleClearCreds}
                  className="text-[11px] text-red-500 hover:underline ml-auto cursor-pointer"
                >
                  {L('Borrar credenciales', 'Clear credentials')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">Client ID</label>
                <input
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="1234567890-xxxx.apps.googleusercontent.com"
                  className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  Client Secret <span className="opacity-60">({L('recomendado', 'recommended')})</span>
                </label>
                <input
                  type="password"
                  value={clientSecretInput}
                  onChange={(e) => setClientSecretInput(e.target.value)}
                  placeholder="GOCSPX-..."
                  className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none focus:border-blue-500"
                />
              </div>
            </div>
            {(clientIdInput.trim() || clientSecretInput.trim()) && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={authBusy || !clientIdInput.trim()}
                  onClick={handleSaveCreds}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <KeyRound size={12} />
                  {L('Guardar credenciales', 'Save credentials')}
                </button>
              </div>
            )}
            {authMessage && (
              <div
                className={`p-2.5 rounded-lg text-xs border ${
                  authMessage.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                    : 'border-red-500/40 bg-red-500/10 text-red-500'
                }`}
              >
                {authMessage.text}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== CONNECTED MAIN HUB ====================
  return (
    <div className="h-full w-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden">
      {/* TOP BAR */}
      <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'gmail', label: 'Gmail', icon: Mail, color: '#ea4335', badge: status?.unreadGmailCount || 0 },
              { id: 'drive', label: 'Drive', icon: FolderOpen, color: '#1a73e8', badge: 0 },
              { id: 'calendar', label: 'Calendar', icon: Calendar, color: '#d97706', badge: 0 },
              { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet, color: '#0f9d58', badge: 0 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-sm border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-primary)]/50'
                }`}
              >
                <Icon size={14} style={{ color: active ? t.color : undefined }} />
                <span>{t.label}</span>
                {t.badge > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-red-500 text-white">
                    {t.badge > 99 ? '99+' : t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Account & Reconnect controls */}
        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="font-medium max-w-[180px] truncate">{status?.email || 'Google'}</span>
            <span
              className="text-[10px] text-[var(--text-muted)]"
              title={L('En modo Testing, Google renueva cada 7 días', 'In Testing mode, Google renews every 7 days')}
            >
              · {L(`Día ${Math.min(connectedDays + 1, 7)}/7`, `Day ${Math.min(connectedDays + 1, 7)}/7`)}
            </span>
          </div>
          <button
            type="button"
            disabled={authBusy}
            onClick={handleConnect}
            title={L('Renovar token de 7 días en 1 clic', 'Renew 7-day token in 1 click')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] text-[11px] cursor-pointer"
          >
            <RefreshCw size={11} className={authBusy ? 'animate-spin' : ''} />
            {L('Reconectar', 'Reconnect')}
          </button>
          <button
            type="button"
            onClick={() => setShowSetup(true)}
            title={L('Configurar credenciales OAuth', 'Configure OAuth credentials')}
            className="p-1.5 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] cursor-pointer"
          >
            <Settings size={12} />
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            title={L('Desconectar cuenta', 'Disconnect account')}
            className="p-1.5 rounded-md border border-[var(--border-subtle)] hover:bg-red-500/15 hover:text-red-500 cursor-pointer"
          >
            <LogOut size={12} />
          </button>
        </div>
      </div>

      {/* RECONNECT BANNER */}
      {needsReconnectBanner && (
        <div className="shrink-0 px-3 py-2 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-500 shrink-0" />
            <span>
              {L(
                'Tu sesión de 7 días expiró. Haz clic en Reconectar para renovar el acceso sin perder nada.',
                'Your 7-day session expired. Click Reconnect to renew access.',
              )}
            </span>
          </div>
          <button
            type="button"
            disabled={authBusy}
            onClick={handleConnect}
            className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-600 text-black font-semibold text-xs cursor-pointer"
          >
            {L('Reconectar (1 clic)', 'Reconnect (1 click)')}
          </button>
        </div>
      )}

      {/* ==================== TAB 1: GMAIL ==================== */}
      {activeTab === 'gmail' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => startCompose()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus size={13} /> {L('Redactar', 'Compose')}
            </button>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'INBOX', label: L('Recibidos', 'Inbox'), icon: Inbox },
                  { id: 'UNREAD', label: L('No leídos', 'Unread'), icon: Mail },
                  { id: 'STARRED', label: L('Destacados', 'Starred'), icon: Star },
                  { id: 'SENT', label: L('Enviados', 'Sent'), icon: Send },
                ] as const
              ).map((f) => {
                const Icon = f.icon;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMailLabel(f.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      mailLabel === f.id
                        ? 'bg-red-500/15 text-red-500 border border-red-500/30'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <Icon size={11} /> {f.label}
                  </button>
                );
              })}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadMails();
              }}
              className="flex-1 min-w-[160px] flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
            >
              <Search size={12} className="text-[var(--text-muted)]" />
              <input
                type="text"
                value={mailQuery}
                onChange={(e) => setMailQuery(e.target.value)}
                placeholder={L('Buscar correos (ej: from:cliente, factura)...', 'Search emails...')}
                className="w-full bg-transparent text-xs outline-none"
              />
              {mailQuery && (
                <button type="button" onClick={() => setMailQuery('')} className="opacity-60 hover:opacity-100 cursor-pointer">
                  <X size={11} />
                </button>
              )}
            </form>
            <button
              type="button"
              onClick={() => void loadMails()}
              className="p-1.5 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              title={L('Actualizar', 'Refresh')}
            >
              <RefreshCw size={13} className={mailLoading ? 'animate-spin' : ''} />
            </button>
          </div>

          {mailError && (
            <div className="shrink-0 px-3 py-1.5 text-xs bg-red-500/10 text-red-500 border-b border-red-500/20">
              {mailError}
            </div>
          )}

          <div className="flex-1 flex overflow-hidden">
            {/* Mail list */}
            <div className="w-[340px] shrink-0 border-r border-[var(--border-subtle)] overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {mailLoading && mails.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-muted)]">{L('Cargando correos…', 'Loading emails…')}</div>
              ) : mails.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-muted)]">{L('Sin correos para mostrar.', 'No emails found.')}</div>
              ) : (
                mails.map((m) => {
                  const selected = selectedMailId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void openMail(m)}
                      className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-500/15'
                          : m.unread
                            ? 'bg-[var(--bg-secondary)]/70 hover:bg-[var(--bg-secondary)]'
                            : 'hover:bg-[var(--bg-secondary)]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs truncate ${m.unread ? 'font-bold' : 'font-medium'}`}>
                          {extractSenderName(m.from)}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                          {formatShortDate(m.timestamp || m.date, locale)}
                        </span>
                      </div>
                      <div className={`text-xs truncate mt-0.5 ${m.unread ? 'font-semibold' : 'text-[var(--text-primary)]/90'}`}>
                        {m.subject}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">{m.snippet}</div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Mail reader */}
            <div className="flex-1 flex flex-col overflow-hidden">
              {!selectedMailId ? (
                <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-muted)] text-xs gap-2">
                  <Mail size={28} className="opacity-30" />
                  <span>{L('Selecciona un correo para leerlo', 'Select an email to read')}</span>
                </div>
              ) : mailDetailLoading || !mailDetail ? (
                <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
                  {L('Cargando mensaje…', 'Loading message…')}
                </div>
              ) : (
                <>
                  <div className="shrink-0 p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold leading-snug">{mailDetail.subject}</h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startCompose(mailDetail)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <Reply size={11} /> {L('Responder', 'Reply')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleMailUnread(mailDetail)}
                          title={mailDetail.unread ? L('Marcar como leído', 'Mark as read') : L('Marcar como no leído', 'Mark as unread')}
                          className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                        >
                          {mailDetail.unread ? <MailOpen size={12} /> : <Mail size={12} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void trashMail(mailDetail.id)}
                          title={L('Mover a la papelera', 'Move to trash')}
                          className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-red-500/15 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            window.hubAPI.companionOpenExternal(`https://mail.google.com/mail/u/0/#inbox/${mailDetail.id}`)
                          }
                          title={L('Abrir en Gmail web', 'Open in Gmail web')}
                          className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                        >
                          <ExternalLink size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap gap-x-4 gap-y-0.5">
                      <span>
                        <strong>{L('De:', 'From:')}</strong> {mailDetail.from}
                      </span>
                      {mailDetail.to && (
                        <span>
                          <strong>{L('Para:', 'To:')}</strong> {mailDetail.to}
                        </span>
                      )}
                      <span>{mailDetail.date}</span>
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto bg-white">
                    {mailDetail.bodyHtml ? (
                      <iframe
                        title="Email content"
                        sandbox="allow-popups allow-popups-to-escape-sandbox"
                        srcDoc={`<!doctype html><html><head><base target="_blank"><style>body{font-family:Segoe UI,Arial,sans-serif;font-size:13px;line-height:1.5;color:#111827;padding:16px;margin:0;word-break:break-word}img{max-width:100%;height:auto}</style></head><body>${mailDetail.bodyHtml}</body></html>`}
                        className="w-full h-full border-0"
                      />
                    ) : (
                      <pre className="p-4 text-xs font-sans whitespace-pre-wrap text-gray-900">
                        {mailDetail.bodyText || mailDetail.snippet}
                      </pre>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Compose Modal */}
          {composeOpen && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <form
                onSubmit={sendCompose}
                className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl overflow-hidden"
              >
                <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between">
                  <span className="text-xs font-bold">{L('Nuevo correo (Gmail)', 'New email (Gmail)')}</span>
                  <button type="button" onClick={() => setComposeOpen(false)} className="cursor-pointer opacity-70 hover:opacity-100">
                    <X size={14} />
                  </button>
                </div>
                <div className="p-4 space-y-2.5">
                  <input
                    type="text"
                    required
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder={L('Para (ej: cliente@gmail.com)', 'To (e.g. client@gmail.com)')}
                    className="w-full px-3 py-1.5 rounded-md text-xs bg-[var(--bg-secondary)] border border-[var(--border-subtle)] outline-none focus:border-blue-500"
                  />
                  <input
                    type="text"
                    required
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder={L('Asunto', 'Subject')}
                    className="w-full px-3 py-1.5 rounded-md text-xs bg-[var(--bg-secondary)] border border-[var(--border-subtle)] outline-none focus:border-blue-500"
                  />
                  <textarea
                    rows={8}
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder={L('Escribe tu mensaje...', 'Write your message...')}
                    className="w-full px-3 py-2 rounded-md text-xs bg-[var(--bg-secondary)] border border-[var(--border-subtle)] outline-none focus:border-blue-500 resize-y"
                  />
                </div>
                <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setComposeOpen(false)}
                    className="px-3 py-1.5 rounded-md text-xs border border-[var(--border-subtle)] cursor-pointer"
                  >
                    {L('Cancelar', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={composeSending}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Send size={12} /> {composeSending ? L('Enviando…', 'Sending…') : L('Enviar', 'Send')}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: GOOGLE DRIVE ==================== */}
      {activeTab === 'drive' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: L('Mi unidad', 'My Drive') },
                  { id: 'folders', label: L('Carpetas', 'Folders') },
                  { id: 'sheets', label: L('Planillas', 'Sheets') },
                  { id: 'recent', label: L('Recientes', 'Recent') },
                  { id: 'starred', label: L('Destacados', 'Starred') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setDriveFilter(f.id);
                    if (f.id === 'all') setDriveFolderStack([{ id: 'root', name: L('Mi unidad', 'My Drive') }]);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    driveFilter === f.id
                      ? 'bg-blue-500/15 text-blue-500 border border-blue-500/30'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadDrive();
              }}
              className="flex-1 min-w-[180px] flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
            >
              <Search size={12} className="text-[var(--text-muted)]" />
              <input
                type="text"
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                placeholder={L('Buscar archivos en Drive...', 'Search Drive files...')}
                className="w-full bg-transparent text-xs outline-none"
              />
              {driveQuery && (
                <button type="button" onClick={() => setDriveQuery('')} className="opacity-60 hover:opacity-100 cursor-pointer">
                  <X size={11} />
                </button>
              )}
            </form>
            <button
              type="button"
              onClick={() => void loadDrive()}
              className="p-1.5 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            >
              <RefreshCw size={13} className={driveLoading ? 'animate-spin' : ''} />
            </button>
          </div>

          {driveFilter === 'all' && !driveQuery.trim() && (
            <div className="shrink-0 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40 flex items-center gap-1 text-[11px] overflow-x-auto">
              {driveFolderStack.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && <ChevronRight size={11} className="text-[var(--text-muted)] shrink-0" />}
                  <button
                    type="button"
                    onClick={() => setDriveFolderStack((prev) => prev.slice(0, idx + 1))}
                    className={`hover:underline cursor-pointer ${
                      idx === driveFolderStack.length - 1 ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          {driveError && (
            <div className="shrink-0 px-3 py-1.5 text-xs bg-red-500/10 text-red-500 border-b border-red-500/20">
              {driveError}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2">
            {driveLoading && driveFiles.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">{L('Cargando Drive…', 'Loading Drive…')}</div>
            ) : driveFiles.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">{L('Carpeta vacía o sin resultados.', 'Empty folder or no results.')}</div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg overflow-hidden">
                {driveFiles.map((f) => (
                  <div
                    key={f.id}
                    className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-secondary)]/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (f.isFolder) {
                          setDriveFilter('all');
                          setDriveQuery('');
                          setDriveFolderStack((prev) => [...prev, { id: f.id, name: f.name }]);
                        } else if (f.isSheet) {
                          setActiveTab('sheets');
                          void openSpreadsheet(f.id);
                        } else if (f.webViewLink) {
                          void window.hubAPI.companionOpenExternal(f.webViewLink);
                        }
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      {f.isFolder ? (
                        <Folder size={16} className="text-amber-500 shrink-0" />
                      ) : f.isSheet ? (
                        <FileSpreadsheet size={16} className="text-emerald-500 shrink-0" />
                      ) : (
                        <FileText size={16} className="text-blue-500 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{f.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {formatShortDate(f.modifiedTime, locale)}
                          {f.size ? ` · ${formatBytes(f.size)}` : ''}
                          {f.isSheet ? ` · ${L('Abrir en Google Sheets nativo', 'Open in native Sheets')}` : ''}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {!f.isFolder && (
                        <button
                          type="button"
                          onClick={() => void window.hubAPI.googleApiDriveDownload(f.id, f.name, f.mimeType)}
                          title={L('Descargar / Exportar', 'Download / Export')}
                          className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] cursor-pointer"
                        >
                          <Download size={12} />
                        </button>
                      )}
                      {f.webViewLink && (
                        <button
                          type="button"
                          onClick={() => void window.hubAPI.companionOpenExternal(f.webViewLink!)}
                          title={L('Abrir en navegador web', 'Open in web browser')}
                          className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] cursor-pointer"
                        >
                          <ExternalLink size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: GOOGLE CALENDAR ==================== */}
      {activeTab === 'calendar' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNewEventOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus size={13} /> {L('Nuevo evento', 'New event')}
              </button>
              {([1, 7, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setCalDays(d)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    calDays === d
                      ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {d === 1 ? L('Hoy', 'Today') : L(`${d} días`, `${d} days`)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadCalendar()}
              className="p-1.5 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            >
              <RefreshCw size={13} className={calLoading ? 'animate-spin' : ''} />
            </button>
          </div>

          {newEventOpen && (
            <form
              onSubmit={handleCreateEvent}
              className="shrink-0 p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] grid grid-cols-1 sm:grid-cols-6 gap-2"
            >
              <input
                type="text"
                required
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder={L('Título del evento', 'Event title')}
                className="sm:col-span-2 px-2.5 py-1.5 rounded text-xs bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
              />
              <input
                type="date"
                required
                value={evDate}
                onChange={(e) => setEvDate(e.target.value)}
                className="px-2.5 py-1.5 rounded text-xs bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
              />
              {!evAllDay && (
                <>
                  <input
                    type="time"
                    value={evStartTime}
                    onChange={(e) => setEvStartTime(e.target.value)}
                    className="px-2 py-1.5 rounded text-xs bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
                  />
                  <input
                    type="time"
                    value={evEndTime}
                    onChange={(e) => setEvEndTime(e.target.value)}
                    className="px-2 py-1.5 rounded text-xs bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
                  />
                </>
              )}
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="checkbox" checked={evAllDay} onChange={(e) => setEvAllDay(e.target.checked)} />
                {L('Todo el día', 'All day')}
              </label>
              <input
                type="text"
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                placeholder={L('Ubicación (opcional)', 'Location (optional)')}
                className="sm:col-span-2 px-2.5 py-1.5 rounded text-xs bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
              />
              <input
                type="text"
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                placeholder={L('Descripción (opcional)', 'Description (optional)')}
                className="sm:col-span-3 px-2.5 py-1.5 rounded text-xs bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
              />
              <button
                type="submit"
                disabled={evSaving}
                className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {evSaving ? L('Guardando…', 'Saving…') : L('Guardar', 'Save')}
              </button>
            </form>
          )}

          {calError && (
            <div className="shrink-0 px-3 py-1.5 text-xs bg-red-500/10 text-red-500 border-b border-red-500/20">
              {calError}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {calLoading && calEvents.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">{L('Cargando agenda…', 'Loading calendar…')}</div>
            ) : groupedEvents.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">{L('No hay eventos próximos en este rango.', 'No upcoming events in this range.')}</div>
            ) : (
              groupedEvents.map(([dayKey, list]) => {
                const dayDate = new Date(`${dayKey}T12:00:00`);
                const dayLabel = Number.isNaN(dayDate.getTime())
                  ? dayKey
                  : dayDate.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
                return (
                  <div key={dayKey} className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] capitalize">
                      {dayLabel}
                    </div>
                    <div className="space-y-1.5">
                      {list.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="text-xs font-bold">{ev.summary}</div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                              <span className="inline-flex items-center gap-1">
                                <Clock size={11} />
                                {ev.allDay
                                  ? L('Todo el día', 'All day')
                                  : `${new Date(ev.start).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} – ${new Date(ev.end).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`}
                              </span>
                              {ev.location && (
                                <span className="inline-flex items-center gap-1 truncate max-w-[260px]">
                                  <MapPin size={11} /> {ev.location}
                                </span>
                              )}
                            </div>
                            {ev.description && (
                              <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">{ev.description}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {ev.hangoutLink && (
                              <button
                                type="button"
                                onClick={() => void window.hubAPI.companionOpenExternal(ev.hangoutLink!)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                <Video size={11} /> Meet
                              </button>
                            )}
                            {ev.htmlLink && (
                              <button
                                type="button"
                                onClick={() => void window.hubAPI.companionOpenExternal(ev.htmlLink!)}
                                className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] cursor-pointer"
                                title={L('Abrir en Calendar web', 'Open in Calendar web')}
                              >
                                <ExternalLink size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteEvent(ev.id)}
                              className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-red-500/15 hover:text-red-500 cursor-pointer"
                              title={L('Eliminar evento', 'Delete event')}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: GOOGLE SHEETS ==================== */}
      {activeTab === 'sheets' && (
        <div className="flex-1 flex overflow-hidden">
          {/* Left sidebar: spreadsheets list */}
          <div className="w-[250px] shrink-0 border-r border-[var(--border-subtle)] flex flex-col overflow-hidden bg-[var(--bg-secondary)]/30">
            <div className="p-2 border-b border-[var(--border-subtle)] space-y-1.5">
              <div className="flex items-center gap-1">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadSheetsList();
                  }}
                  className="flex-1 flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-subtle)]"
                >
                  <Search size={11} className="text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={sheetsQuery}
                    onChange={(e) => setSheetsQuery(e.target.value)}
                    placeholder={L('Buscar planilla...', 'Search sheet...')}
                    className="w-full bg-transparent text-[11px] outline-none"
                  />
                </form>
                <button
                  type="button"
                  onClick={() => setShowNewSheetInput((v) => !v)}
                  title={L('Nueva planilla', 'New spreadsheet')}
                  className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  <Plus size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => void loadSheetsList()}
                  className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] cursor-pointer"
                >
                  <RefreshCw size={11} className={sheetsListLoading ? 'animate-spin' : ''} />
                </button>
              </div>
              {showNewSheetInput && (
                <form onSubmit={handleCreateSpreadsheet} className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newSheetName}
                    onChange={(e) => setNewSheetName(e.target.value)}
                    placeholder={L('Nombre de la planilla...', 'Spreadsheet name...')}
                    className="flex-1 px-2 py-1 rounded text-[11px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={creatingSheet || !newSheetName.trim()}
                    className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {L('Crear', 'Create')}
                  </button>
                </form>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {sheetsListLoading && sheetsList.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--text-muted)]">{L('Cargando…', 'Loading…')}</div>
              ) : sheetsList.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--text-muted)]">{L('Sin planillas.', 'No spreadsheets.')}</div>
              ) : (
                sheetsList.map((s) => {
                  const selected = activeSheetData?.spreadsheetId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void openSpreadsheet(s.id)}
                      className={`w-full text-left px-2.5 py-2 flex items-center gap-2 cursor-pointer transition-colors ${
                        selected ? 'bg-emerald-500/15 text-emerald-500 font-semibold' : 'hover:bg-[var(--bg-secondary)]'
                      }`}
                    >
                      <FileSpreadsheet size={14} className="text-emerald-500 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs truncate">{s.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{formatShortDate(s.modifiedTime, locale)}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Interactive Spreadsheet Grid */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {sheetError && (
              <div className="shrink-0 px-3 py-1.5 text-xs bg-red-500/10 text-red-500 border-b border-red-500/20">
                {sheetError}
              </div>
            )}

            {!activeSheetData ? (
              <div className="flex-1 flex flex-col items-center justify-center text-xs text-[var(--text-muted)] gap-2">
                <FileSpreadsheet size={28} className="opacity-30" />
                <span>{L('Selecciona una planilla de la izquierda para ver y editar celdas', 'Select a spreadsheet on the left to view & edit cells')}</span>
              </div>
            ) : (
              <>
                <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet size={15} className="text-emerald-500 shrink-0" />
                    <span className="text-xs font-bold truncate">{activeSheetData.title}</span>
                    {savingCell && (
                      <span className="text-[10px] text-emerald-500">{L('Guardando…', 'Saving…')}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingCell}
                      onClick={() => void handleAppendBlankRow()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <Plus size={11} /> {L('Agregar fila', 'Add row')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openSpreadsheet(activeSheetData.spreadsheetId, activeSheetData.activeSheet)}
                      className="p-1.5 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] cursor-pointer"
                      title={L('Recargar planilla', 'Reload sheet')}
                    >
                      <RefreshCw size={12} className={sheetLoading ? 'animate-spin' : ''} />
                    </button>
                    {activeSheetData.spreadsheetUrl && (
                      <button
                        type="button"
                        onClick={() => void window.hubAPI.companionOpenExternal(activeSheetData.spreadsheetUrl!)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-primary)] text-[11px] cursor-pointer"
                      >
                        <ExternalLink size={11} /> {L('Web', 'Web')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Grid table */}
                <div className="flex-1 overflow-auto">
                  <table className="border-collapse text-xs min-w-full">
                    <thead className="sticky top-0 z-10 bg-[var(--bg-secondary)]">
                      <tr>
                        <th className="w-10 px-1.5 py-1 border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] font-mono">
                          #
                        </th>
                        {Array.from({ length: sheetGridDims.cols }, (_, c) => (
                          <th
                            key={c}
                            className="min-w-[110px] px-2 py-1 border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] font-mono text-center"
                          >
                            {colLetter(c)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: sheetGridDims.rows }, (_, r) => (
                        <tr key={r} className={r === 0 ? (dark ? 'bg-white/5 font-semibold' : 'bg-black/5 font-semibold') : ''}>
                          <td className="px-1.5 py-1 border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] font-mono text-center bg-[var(--bg-secondary)]/50">
                            {r + 1}
                          </td>
                          {Array.from({ length: sheetGridDims.cols }, (_, c) => {
                            const val = activeSheetData.values[r]?.[c] ?? '';
                            const isEditing = editingCell?.r === r && editingCell?.c === c;
                            return (
                              <td
                                key={c}
                                onClick={() => {
                                  if (!isEditing) setEditingCell({ r, c, val });
                                }}
                                className="border border-[var(--border-subtle)] p-0 max-w-[260px] cursor-text"
                              >
                                {isEditing ? (
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingCell.val}
                                    onChange={(e) => setEditingCell({ r, c, val: e.target.value })}
                                    onBlur={() => void commitCellEdit()}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void commitCellEdit();
                                      } else if (e.key === 'Escape') {
                                        setEditingCell(null);
                                      }
                                    }}
                                    className="w-full px-2 py-1 bg-blue-500/15 outline-2 outline-blue-500 text-xs"
                                  />
                                ) : (
                                  <div className="px-2 py-1 truncate min-h-[24px]" title={val}>
                                    {val}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Bottom Sheet Tabs */}
                <div className="shrink-0 px-2 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center gap-1 overflow-x-auto">
                  {activeSheetData.sheets.map((tab) => (
                    <button
                      key={tab.sheetId}
                      type="button"
                      onClick={() => void openSpreadsheet(activeSheetData.spreadsheetId, tab.title)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer shrink-0 ${
                        activeSheetData.activeSheet === tab.title
                          ? 'bg-emerald-600 text-white'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-primary)]'
                      }`}
                    >
                      {tab.title}
                    </button>
                  ))}
                  <span className="ml-auto text-[10px] text-[var(--text-muted)] pr-1">
                    {L('Haz clic en cualquier celda para editar · Enter guarda', 'Click any cell to edit · Enter saves')}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
