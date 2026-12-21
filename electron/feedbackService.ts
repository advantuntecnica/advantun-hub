import { app, safeStorage } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { tr } from '../shared/i18n';
import type {
  AppLanguage,
  AppToastEvent,
  FeedbackAdminConfigRequest,
  FeedbackCategory,
  FeedbackItem,
  FeedbackState,
  FeedbackStatus,
  FeedbackSubmitRequest,
  FeedbackUpdateRequest,
  MyFeedbackSubmission,
} from '../shared/types';

/**
 * URL pública de tu Google Apps Script Web App (termina en /exec).
 * Una vez que crees tu Sheet + Apps Script (scripts/feedback-apps-script.gs),
 * pegá la URL aquí antes de compilar el instalador para que todos los usuarios
 * puedan enviar comentarios sin configurar nada.
 */
export const DEFAULT_FEEDBACK_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbyRq6iFyppDakixUAUoeSY1S9MTIfDJHicXd7dg9gK07OyOiujqh2Hoe2dsfGRJVj1u/exec';

const ADMIN_STORE_FILENAME = 'feedback-admin.enc';
const INBOX_CACHE_FILENAME = 'feedback-inbox.json';
const MY_SUBMISSIONS_FILENAME = 'my-feedback-submissions.json';
const POLL_INITIAL_DELAY_MS = 4_000;
const ADMIN_BG_POLL_MS = 15_000; // 15s background polling for admin
const USER_BG_POLL_MS = 20_000; // 20s background polling for users with pending submissions
const LIVE_POLL_MS = 4_000; // 4s live polling while Feedback drawer is open
const REQUEST_TIMEOUT_MS = 20_000;

interface StoredFeedbackAdmin {
  endpointUrl?: string;
  adminToken?: string;
  adminEnabled?: boolean;
}

interface StoredInboxCache {
  lastSyncAt?: number;
  items: FeedbackItem[];
}

function normalizeEndpoint(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

function normalizeCategory(raw?: string): FeedbackCategory {
  if (raw === 'bug' || raw === 'suggestion' || raw === 'improvement' || raw === 'other') {
    return raw;
  }
  return 'other';
}

function normalizeStatus(raw?: string): FeedbackStatus {
  if (
    raw === 'new' ||
    raw === 'read' ||
    raw === 'in_progress' ||
    raw === 'resolved' ||
    raw === 'archived'
  ) {
    return raw;
  }
  return 'new';
}

function sanitizeItem(raw: unknown): FeedbackItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = String(r.id || '').trim();
  if (!id) return null;
  return {
    id,
    createdAt: Number(r.createdAt) || Date.now(),
    category: normalizeCategory(String(r.category || 'other')),
    author: String(r.author || 'Anónimo').trim() || 'Anónimo',
    machine: String(r.machine || '').trim(),
    appVersion: String(r.appVersion || '').trim(),
    message: String(r.message || '').trim(),
    status: normalizeStatus(String(r.status || 'new')),
    adminNote: typeof r.adminNote === 'string' ? r.adminNote : '',
    updatedAt: Number(r.updatedAt) || Number(r.createdAt) || Date.now(),
  };
}

export class FeedbackService {
  private readonly adminStorePath: string;
  private readonly inboxCachePath: string;
  private readonly mySubmissionsPath: string;
  private adminData: StoredFeedbackAdmin = {};
  private items: FeedbackItem[] = [];
  private mySubmissions: MyFeedbackSubmission[] = [];
  private savedAuthor = '';
  private seenIds = new Set<string>();
  private hasInitialSync = false;
  private syncing = false;
  private liveMode = false;
  private lastSyncAt?: number;
  private lastError?: string;
  private initialTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private userPollTimer: NodeJS.Timeout | null = null;
  private liveTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly getLang: () => AppLanguage,
    private readonly getGoogleAuthorHint: () => string | undefined,
    private readonly onStateChanged: (state: FeedbackState) => void,
    private readonly onToast: (toast: AppToastEvent) => void,
  ) {
    const userData = app.getPath('userData');
    this.adminStorePath = path.join(userData, ADMIN_STORE_FILENAME);
    this.inboxCachePath = path.join(userData, INBOX_CACHE_FILENAME);
    this.mySubmissionsPath = path.join(userData, MY_SUBMISSIONS_FILENAME);
    this.loadAdminStore();
    this.loadMySubmissions();
    if (this.isAdminEnabled()) {
      this.loadInboxCache();
    }
  }

  private getEffectiveEndpoint(): string {
    return normalizeEndpoint(this.adminData.endpointUrl) || normalizeEndpoint(DEFAULT_FEEDBACK_ENDPOINT);
  }

  private isAdminEnabled(): boolean {
    return Boolean(this.adminData.adminEnabled && this.adminData.adminToken);
  }

  private getDefaultAuthor(): string {
    if (this.savedAuthor.trim()) return this.savedAuthor.trim();
    const googleHint = (this.getGoogleAuthorHint() || '').trim();
    if (googleHint) return googleHint;
    return '';
  }

  private getMachineLabel(): string {
    try {
      const host = os.hostname();
      const user = os.userInfo().username;
      if (user && host) return `${user}@${host}`;
      return host || user || '';
    } catch {
      return '';
    }
  }

  private loadAdminStore(): void {
    try {
      if (!fs.existsSync(this.adminStorePath)) {
        this.adminData = {};
        return;
      }
      const raw = fs.readFileSync(this.adminStorePath);
      let jsonStr = '';
      if (safeStorage.isEncryptionAvailable()) {
        try {
          jsonStr = safeStorage.decryptString(raw);
        } catch {
          jsonStr = raw.toString('utf-8');
        }
      } else {
        jsonStr = raw.toString('utf-8');
      }
      const parsed = JSON.parse(jsonStr) as StoredFeedbackAdmin;
      this.adminData = {
        endpointUrl: normalizeEndpoint(parsed.endpointUrl),
        adminToken: typeof parsed.adminToken === 'string' ? parsed.adminToken.trim() : '',
        adminEnabled: Boolean(parsed.adminEnabled && parsed.adminToken),
      };
    } catch {
      this.adminData = {};
    }
  }

  private saveAdminStore(): void {
    try {
      const jsonStr = JSON.stringify(this.adminData);
      if (safeStorage.isEncryptionAvailable()) {
        fs.writeFileSync(this.adminStorePath, safeStorage.encryptString(jsonStr));
      } else {
        fs.writeFileSync(this.adminStorePath, jsonStr, 'utf-8');
      }
    } catch (err) {
      console.error('[FeedbackService] Failed to save admin store:', err);
    }
  }

  private loadInboxCache(): void {
    try {
      if (!fs.existsSync(this.inboxCachePath)) return;
      const raw = fs.readFileSync(this.inboxCachePath, 'utf-8');
      const parsed = JSON.parse(raw) as StoredInboxCache;
      if (Array.isArray(parsed.items)) {
        this.items = parsed.items
          .map(sanitizeItem)
          .filter((x): x is FeedbackItem => x !== null)
          .sort((a, b) => b.createdAt - a.createdAt);
        for (const it of this.items) {
          this.seenIds.add(it.id);
        }
      }
      if (typeof parsed.lastSyncAt === 'number') {
        this.lastSyncAt = parsed.lastSyncAt;
      }
    } catch {
      this.items = [];
    }
  }

  private saveInboxCache(): void {
    if (!this.isAdminEnabled()) return;
    try {
      const payload: StoredInboxCache = {
        lastSyncAt: this.lastSyncAt,
        items: this.items,
      };
      fs.writeFileSync(this.inboxCachePath, JSON.stringify(payload, null, 2), 'utf-8');
    } catch (err) {
      console.error('[FeedbackService] Failed to save inbox cache:', err);
    }
  }

  private clearInboxCacheFile(): void {
    try {
      if (fs.existsSync(this.inboxCachePath)) {
        fs.unlinkSync(this.inboxCachePath);
      }
    } catch {}
  }

  private loadMySubmissions(): void {
    try {
      if (!fs.existsSync(this.mySubmissionsPath)) return;
      const raw = fs.readFileSync(this.mySubmissionsPath, 'utf-8');
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { submissions?: unknown[] }).submissions)
          ? (parsed as { submissions: unknown[] }).submissions
          : [];
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const sa = (parsed as { savedAuthor?: unknown }).savedAuthor;
        if (typeof sa === 'string' && sa.trim()) {
          this.savedAuthor = sa.trim().slice(0, 120);
        }
      }
      this.mySubmissions = list
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && x.id))
        .map((r) => ({
          id: String(r.id),
          createdAt: Number(r.createdAt) || Date.now(),
          category: normalizeCategory(String(r.category || 'other')),
          author: String(r.author || 'Anónimo'),
          appVersion: String(r.appVersion || ''),
          message: String(r.message || ''),
          status: normalizeStatus(String(r.status || 'new')),
          updatedAt: Number(r.updatedAt) || Number(r.createdAt) || Date.now(),
        }))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 50);
    } catch {
      this.mySubmissions = [];
    }
  }

  private saveMySubmissions(): void {
    try {
      const payload = {
        savedAuthor: this.savedAuthor,
        submissions: this.mySubmissions.slice(0, 50),
      };
      fs.writeFileSync(this.mySubmissionsPath, JSON.stringify(payload, null, 2), 'utf-8');
    } catch (err) {
      console.error('[FeedbackService] Failed to save my submissions:', err);
    }
  }

  getState(): FeedbackState {
    const endpoint = this.getEffectiveEndpoint();
    const admin = this.isAdminEnabled();
    const unreadCount = admin ? this.items.filter((it) => it.status === 'new').length : 0;
    return {
      configured: Boolean(endpoint),
      hasDefaultEndpoint: Boolean(normalizeEndpoint(DEFAULT_FEEDBACK_ENDPOINT)),
      adminEnabled: admin,
      endpointUrl: admin ? endpoint : undefined,
      defaultAuthor: this.getDefaultAuthor(),
      appVersion: app.getVersion(),
      unreadCount,
      syncing: admin ? this.syncing : false,
      lastSyncAt: admin ? this.lastSyncAt : undefined,
      lastError: admin ? this.lastError : undefined,
      items: admin ? [...this.items] : [],
      mySubmissions: [...this.mySubmissions],
    };
  }

  private emitState(): void {
    this.onStateChanged(this.getState());
  }

  private async postJson<T extends { ok?: boolean; error?: string }>(
    endpoint: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new Error(
          tr(
            this.getLang(),
            'Respuesta inválida del Apps Script. Verificá que la implementación sea "Cualquier persona" y la URL termine en /exec.',
            'Invalid response from Apps Script. Verify the Web App access is set to "Anyone" and the URL ends with /exec.',
          ),
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(tr(this.getLang(), 'Tiempo de espera agotado al conectar con el servidor.', 'Request timed out.'));
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Public: any user can submit a private comment. Never returns other users' comments. */
  async submit(req: FeedbackSubmitRequest): Promise<{ ok: boolean; id?: string; error?: string }> {
    const lang = this.getLang();
    const endpoint = this.getEffectiveEndpoint();
    if (!endpoint) {
      return {
        ok: false,
        error: tr(
          lang,
          'El Centro de Comentarios todavía no tiene una URL de Apps Script configurada.',
          'The Feedback Center does not have an Apps Script URL configured yet.',
        ),
      };
    }

    const authorName = (req.author || '').trim().slice(0, 120);
    if (!authorName) {
      return {
        ok: false,
        error: tr(lang, 'Ingresá tu nombre antes de enviar.', 'Please enter your name before sending.'),
      };
    }

    const message = (req.message || '').trim();
    if (!message) {
      return {
        ok: false,
        error: tr(lang, 'Escribí un mensaje antes de enviar.', 'Please write a message before sending.'),
      };
    }

    try {
      const data = await this.postJson<{ ok: boolean; id?: string; error?: string }>(endpoint, {
        action: 'submit',
        category: normalizeCategory(req.category),
        author: authorName,
        machine: this.getMachineLabel(),
        appVersion: app.getVersion(),
        message: message.slice(0, 4000),
      });
      if (!data.ok) {
        return { ok: false, error: data.error || tr(lang, 'No se pudo enviar el comentario.', 'Could not send feedback.') };
      }

      // Persist chosen author name for future comments
      this.savedAuthor = authorName;

      // Save this user's own submission locally so they can track its status (read/in_progress/resolved/archived)
      if (data.id) {
        const now = Date.now();
        const mine: MyFeedbackSubmission = {
          id: data.id,
          createdAt: now,
          category: normalizeCategory(req.category),
          author: authorName,
          appVersion: app.getVersion(),
          message: message.slice(0, 4000),
          status: 'new',
          updatedAt: now,
        };
        this.mySubmissions = [mine, ...this.mySubmissions.filter((x) => x.id !== data.id)].slice(0, 50);
        this.saveMySubmissions();
        this.emitState();
      }

      // If this PC happens to be the admin PC testing submission, sync inbox in background.
      if (this.isAdminEnabled()) {
        setTimeout(() => {
          void this.syncInbox(false);
        }, 1200);
      }
      return { ok: true, id: data.id };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /** Public: refresh status of ONLY this user's own previously submitted feedback IDs. */
  async refreshMySubmissions(silentToast = false): Promise<FeedbackState> {
    const endpoint = this.getEffectiveEndpoint();
    if (!endpoint || this.mySubmissions.length === 0) {
      return this.getState();
    }
    const lang = this.getLang();
    try {
      const res = await this.postJson<{
        ok: boolean;
        statuses?: Array<{ id: string; status: string; updatedAt?: number }>;
      }>(endpoint, {
        action: 'my_status',
        ids: this.mySubmissions.map((s) => s.id),
      });
      if (res.ok && Array.isArray(res.statuses)) {
        const map = new Map(res.statuses.map((s) => [s.id, s]));
        let changed = false;
        let statusChangedItem: { status: FeedbackStatus; message: string } | null = null;
        this.mySubmissions = this.mySubmissions.map((sub) => {
          const remote = map.get(sub.id);
          if (!remote) return sub;
          const nextStatus = normalizeStatus(remote.status);
          const nextUpdated = Number(remote.updatedAt) || sub.updatedAt;
          if (nextStatus !== sub.status || nextUpdated !== sub.updatedAt) {
            if (nextStatus !== sub.status && !statusChangedItem) {
              statusChangedItem = { status: nextStatus, message: sub.message };
            }
            changed = true;
            return { ...sub, status: nextStatus, updatedAt: nextUpdated };
          }
          return sub;
        });
        if (changed) {
          this.saveMySubmissions();
          this.emitState();
          if (!silentToast && !this.isAdminEnabled() && statusChangedItem) {
            const stLabels: Record<FeedbackStatus, string> = {
              new: tr(lang, 'Pendiente', 'Pending'),
              read: tr(lang, 'Leído', 'Read'),
              in_progress: tr(lang, 'En progreso', 'In progress'),
              resolved: tr(lang, 'Resuelto', 'Resolved'),
              archived: tr(lang, 'Archivado', 'Archived'),
            };
            const changedInfo = statusChangedItem as { status: FeedbackStatus; message: string };
            this.onToast({
              id: `fb-status-${Date.now()}`,
              type: 'info',
              title: tr(
                lang,
                `Tu comentario pasó a: ${stLabels[changedInfo.status]}`,
                `Your feedback status: ${stLabels[changedInfo.status]}`,
              ),
              message: changedInfo.message.slice(0, 110),
            });
          }
        }
      }
    } catch {
      // ignore transient network errors
    }
    return this.getState();
  }

  /** Enables high-frequency 4s live polling while the Feedback drawer is open (both Admin & User). */
  setLiveMode(active: boolean): void {
    this.liveMode = active;
    if (this.liveTimer) {
      clearInterval(this.liveTimer);
      this.liveTimer = null;
    }
    if (!active || !this.getEffectiveEndpoint()) return;

    const tick = () => {
      if (this.isAdminEnabled()) {
        void this.syncInbox(false);
      } else if (this.mySubmissions.length > 0) {
        void this.refreshMySubmissions(false);
      }
    };
    tick();
    this.liveTimer = setInterval(tick, LIVE_POLL_MS);
  }

  /** Admin only: verify endpoint + secret token and enable Admin Mode locally on this PC. */
  async configureAdmin(
    req: FeedbackAdminConfigRequest,
  ): Promise<{ ok: boolean; state?: FeedbackState; error?: string }> {
    const lang = this.getLang();
    const endpoint =
      normalizeEndpoint(req.endpointUrl) ||
      normalizeEndpoint(this.adminData.endpointUrl) ||
      normalizeEndpoint(DEFAULT_FEEDBACK_ENDPOINT);

    if (!endpoint) {
      return {
        ok: false,
        error: tr(
          lang,
          'Ingresá una URL válida de Google Apps Script (debe terminar en /exec).',
          'Enter a valid Google Apps Script Web App URL (ending in /exec).',
        ),
      };
    }

    const token = (req.adminToken || '').trim();
    if (!token) {
      return {
        ok: false,
        error: tr(lang, 'Ingresá tu clave secreta de administrador.', 'Enter your secret admin token.'),
      };
    }

    try {
      const verify = await this.postJson<{ ok: boolean; count?: number; error?: string }>(endpoint, {
        action: 'verify',
        adminToken: token,
      });
      if (!verify.ok) {
        return {
          ok: false,
          error:
            verify.error === 'Unauthorized'
              ? tr(lang, 'Clave secreta incorrecta.', 'Invalid admin token.')
              : verify.error || tr(lang, 'No se pudo verificar el acceso de administrador.', 'Could not verify admin access.'),
        };
      }

      this.adminData = {
        endpointUrl: endpoint,
        adminToken: token,
        adminEnabled: true,
      };
      this.saveAdminStore();
      this.lastError = undefined;
      this.startBackgroundPolling();
      await this.syncInbox(true);
      return { ok: true, state: this.getState() };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /** Admin only: disable Admin Mode on this PC and remove local token & inbox cache. */
  disableAdmin(): FeedbackState {
    this.stop();
    const keepEndpoint = this.adminData.endpointUrl;
    this.adminData = {
      endpointUrl: keepEndpoint,
      adminToken: '',
      adminEnabled: false,
    };
    this.saveAdminStore();
    this.items = [];
    this.seenIds.clear();
    this.hasInitialSync = false;
    this.lastSyncAt = undefined;
    this.lastError = undefined;
    this.clearInboxCacheFile();
    this.emitState();
    return this.getState();
  }

  /** Admin only: fetch all comments from the private Google Sheet and save local cache. */
  async syncInbox(manual = false): Promise<{ ok: boolean; state: FeedbackState; error?: string }> {
    const lang = this.getLang();
    if (!this.isAdminEnabled()) {
      return { ok: false, state: this.getState(), error: 'Admin mode disabled' };
    }
    const endpoint = this.getEffectiveEndpoint();
    if (!endpoint) {
      return { ok: false, state: this.getState(), error: 'Missing endpoint' };
    }
    if (this.syncing) {
      return { ok: true, state: this.getState() };
    }

    this.syncing = true;
    if (manual) this.lastError = undefined;
    this.emitState();

    try {
      const res = await this.postJson<{ ok: boolean; items?: unknown[]; error?: string }>(endpoint, {
        action: 'list',
        adminToken: this.adminData.adminToken,
      });
      if (!res.ok) {
        const msg =
          res.error === 'Unauthorized'
            ? tr(lang, 'Clave de administrador rechazada.', 'Admin token rejected.')
            : res.error || tr(lang, 'Error al sincronizar comentarios.', 'Failed to sync feedback.');
        this.lastError = msg;
        this.syncing = false;
        this.emitState();
        return { ok: false, state: this.getState(), error: msg };
      }

      const nextItems = (Array.isArray(res.items) ? res.items : [])
        .map(sanitizeItem)
        .filter((x): x is FeedbackItem => x !== null)
        .sort((a, b) => b.createdAt - a.createdAt);

      const newlyArrived = nextItems.filter(
        (it) => it.status === 'new' && !this.seenIds.has(it.id),
      );

      for (const it of nextItems) {
        this.seenIds.add(it.id);
      }

      this.items = nextItems;
      this.lastSyncAt = Date.now();
      this.lastError = undefined;
      this.syncing = false;
      this.saveInboxCache();
      this.emitState();

      // Notify admin on newly arrived comments (skip flood on first boot unless manual=false and already had cache)
      if (!manual && newlyArrived.length > 0 && (this.hasInitialSync || this.seenIds.size > newlyArrived.length)) {
        const latest = newlyArrived[0];
        this.onToast({
          id: `feedback-${Date.now()}`,
          type: 'info',
          title:
            newlyArrived.length === 1
              ? tr(lang, `Nuevo comentario de ${latest.author}`, `New feedback from ${latest.author}`)
              : tr(lang, `${newlyArrived.length} comentarios nuevos recibidos`, `${newlyArrived.length} new feedback items`),
          message: latest.message.slice(0, 140),
        });
      }
      this.hasInitialSync = true;

      return { ok: true, state: this.getState() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.syncing = false;
      this.emitState();
      return { ok: false, state: this.getState(), error: msg };
    }
  }

  /** Admin only: update status and/or private admin note for a comment. */
  async updateItem(
    req: FeedbackUpdateRequest,
  ): Promise<{ ok: boolean; state?: FeedbackState; error?: string }> {
    const lang = this.getLang();
    if (!this.isAdminEnabled()) {
      return { ok: false, error: 'Unauthorized' };
    }
    const endpoint = this.getEffectiveEndpoint();
    if (!endpoint) return { ok: false, error: 'Missing endpoint' };

    try {
      const res = await this.postJson<{ ok: boolean; error?: string }>(endpoint, {
        action: 'update',
        adminToken: this.adminData.adminToken,
        id: req.id,
        status: req.status,
        adminNote: req.adminNote,
      });
      if (!res.ok) {
        return { ok: false, error: res.error || tr(lang, 'No se pudo actualizar.', 'Could not update item.') };
      }

      this.items = this.items.map((it) => {
        if (it.id !== req.id) return it;
        return {
          ...it,
          status: req.status ? normalizeStatus(req.status) : it.status,
          adminNote: typeof req.adminNote === 'string' ? req.adminNote : it.adminNote,
          updatedAt: Date.now(),
        };
      });
      this.saveInboxCache();
      this.emitState();
      return { ok: true, state: this.getState() };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Admin only: delete a comment from the Google Sheet and local cache. */
  async deleteItem(id: string): Promise<{ ok: boolean; state?: FeedbackState; error?: string }> {
    const lang = this.getLang();
    if (!this.isAdminEnabled()) {
      return { ok: false, error: 'Unauthorized' };
    }
    const endpoint = this.getEffectiveEndpoint();
    if (!endpoint) return { ok: false, error: 'Missing endpoint' };

    try {
      const res = await this.postJson<{ ok: boolean; error?: string }>(endpoint, {
        action: 'delete',
        adminToken: this.adminData.adminToken,
        id,
      });
      if (!res.ok) {
        return { ok: false, error: res.error || tr(lang, 'No se pudo eliminar.', 'Could not delete item.') };
      }

      this.items = this.items.filter((it) => it.id !== id);
      this.saveInboxCache();
      this.emitState();
      return { ok: true, state: this.getState() };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  startBackgroundPolling(): void {
    this.stop();
    if (!this.getEffectiveEndpoint()) {
      return;
    }
    if (this.isAdminEnabled()) {
      this.initialTimer = setTimeout(() => {
        this.initialTimer = null;
        void this.syncInbox(false);
      }, POLL_INITIAL_DELAY_MS);

      this.pollTimer = setInterval(() => {
        if (!this.liveMode) {
          void this.syncInbox(false);
        }
      }, ADMIN_BG_POLL_MS);
    } else {
      this.userPollTimer = setInterval(() => {
        if (!this.liveMode && this.mySubmissions.some((s) => s.status !== 'archived')) {
          void this.refreshMySubmissions(false);
        }
      }, USER_BG_POLL_MS);
    }
  }

  stop(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.userPollTimer) {
      clearInterval(this.userPollTimer);
      this.userPollTimer = null;
    }
    if (this.liveTimer) {
      clearInterval(this.liveTimer);
      this.liveTimer = null;
    }
  }
}
