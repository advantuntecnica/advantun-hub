import crypto from 'crypto';
import { app, dialog, safeStorage, shell } from 'electron';
import fs from 'fs';
import http from 'http';
import path from 'path';
import type {
  GoogleApiResult,
  GoogleCalendarCreateRequest,
  GoogleCalendarEvent,
  GoogleDriveFile,
  GoogleMailDetail,
  GoogleMailSendRequest,
  GoogleMailSummary,
  GoogleOAuthStatus,
  GoogleSheetData,
  GoogleSheetTabInfo,
} from '../shared/types';

const STORE_FILENAME = 'google-oauth-store.enc';

const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/spreadsheets',
].join(' ');

interface StoredGoogleAuth {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  connectedAt?: number;
  needsReconnect?: boolean;
  email?: string;
  name?: string;
  picture?: string;
  lastError?: string;
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): string {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf-8');
}

function maskClientId(id: string): string {
  const t = (id || '').trim();
  if (!t) return '';
  if (t.length <= 16) return `${t.slice(0, 4)}…${t.slice(-4)}`;
  return `${t.slice(0, 10)}…${t.slice(-14)}`;
}

function colIndexToLetter(colIndex: number): string {
  let n = colIndex + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function quoteSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

function encodeMimeWord(text: string): string {
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, 'utf-8').toString('base64')}?=`;
}

function extractHeader(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => (h.name || '').toLowerCase() === target);
  return found?.value || '';
}

interface GmailPayloadPart {
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name?: string; value?: string }>;
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPayloadPart[];
}

function extractGmailBodies(payload?: GmailPayloadPart): {
  bodyText: string;
  bodyHtml?: string;
  hasAttachments: boolean;
} {
  let bodyText = '';
  let bodyHtml = '';
  let hasAttachments = false;

  const walk = (part?: GmailPayloadPart) => {
    if (!part) return;
    if (part.filename && part.filename.trim()) {
      hasAttachments = true;
    }
    const mime = (part.mimeType || '').toLowerCase();
    if (part.body?.data) {
      const decoded = base64UrlDecode(part.body.data);
      if (mime === 'text/plain' && !bodyText) {
        bodyText = decoded;
      } else if (mime === 'text/html' && !bodyHtml) {
        bodyHtml = decoded;
      } else if (!bodyText && !mime.startsWith('multipart/')) {
        bodyText = decoded;
      }
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };

  walk(payload);
  return {
    bodyText,
    bodyHtml: bodyHtml || undefined,
    hasAttachments,
  };
}

function escapeQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export class GoogleApiService {
  private filePath: string;
  private store: StoredGoogleAuth = { clientId: '', clientSecret: '' };
  private unreadGmailCount = 0;
  private activeAuthServer: http.Server | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private onStatusChange?: (status: GoogleOAuthStatus) => void;
  private onNewGmail?: (count: number) => void;
  private onFocusApp?: () => void;

  constructor(callbacks?: {
    onStatusChange?: (status: GoogleOAuthStatus) => void;
    onNewGmail?: (count: number) => void;
    onFocusApp?: () => void;
  }) {
    this.filePath = path.join(app.getPath('userData'), STORE_FILENAME);
    this.onStatusChange = callbacks?.onStatusChange;
    this.onNewGmail = callbacks?.onNewGmail;
    this.onFocusApp = callbacks?.onFocusApp;
    this.store = this.load();
    this.startPolling();
  }

  private load(): StoredGoogleAuth {
    try {
      if (!fs.existsSync(this.filePath)) return { clientId: '', clientSecret: '' };
      const raw = fs.readFileSync(this.filePath);
      if (raw.length === 0) return { clientId: '', clientSecret: '' };
      const jsonText = safeStorage.isEncryptionAvailable()
        ? safeStorage.decryptString(raw)
        : raw.toString('utf-8');
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object') return { clientId: '', clientSecret: '' };
      return {
        clientId: typeof parsed.clientId === 'string' ? parsed.clientId : '',
        clientSecret: typeof parsed.clientSecret === 'string' ? parsed.clientSecret : '',
        accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : undefined,
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
        expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : undefined,
        connectedAt: typeof parsed.connectedAt === 'number' ? parsed.connectedAt : undefined,
        needsReconnect: Boolean(parsed.needsReconnect),
        email: typeof parsed.email === 'string' ? parsed.email : undefined,
        name: typeof parsed.name === 'string' ? parsed.name : undefined,
        picture: typeof parsed.picture === 'string' ? parsed.picture : undefined,
        lastError: typeof parsed.lastError === 'string' ? parsed.lastError : undefined,
      };
    } catch {
      return { clientId: '', clientSecret: '' };
    }
  }

  private save(): void {
    try {
      const jsonText = JSON.stringify(this.store);
      const data = safeStorage.isEncryptionAvailable()
        ? safeStorage.encryptString(jsonText)
        : Buffer.from(jsonText, 'utf-8');
      fs.writeFileSync(this.filePath, data);
    } catch {
      // ignore write errors
    }
    this.emitStatus();
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  public getStatus(): GoogleOAuthStatus {
    const configured = Boolean(this.store.clientId.trim());
    const hasTokens = Boolean(this.store.refreshToken || this.store.accessToken);
    const connected = configured && hasTokens && !this.store.needsReconnect;
    return {
      configured,
      connected,
      needsReconnect: Boolean(this.store.needsReconnect),
      clientIdHint: configured ? maskClientId(this.store.clientId) : undefined,
      hasClientSecret: Boolean(this.store.clientSecret.trim()),
      email: this.store.email,
      name: this.store.name,
      picture: this.store.picture,
      connectedAt: this.store.connectedAt,
      unreadGmailCount: connected ? this.unreadGmailCount : 0,
      lastError: this.store.lastError,
    };
  }

  public saveCredentials(clientId: string, clientSecret?: string): GoogleApiResult<GoogleOAuthStatus> {
    const cleanId = (clientId || '').trim();
    const cleanSecret = (clientSecret || '').trim();
    if (!cleanId) {
      return { ok: false, error: 'El Client ID no puede estar vacío.' };
    }
    if (!cleanId.includes('.apps.googleusercontent.com')) {
      return {
        ok: false,
        error: 'El Client ID debe terminar en ".apps.googleusercontent.com" (tipo App de escritorio en Google Cloud).',
      };
    }
    const changed = cleanId !== this.store.clientId;
    this.store.clientId = cleanId;
    if (cleanSecret || changed) {
      this.store.clientSecret = cleanSecret;
    }
    if (changed) {
      this.store.accessToken = undefined;
      this.store.refreshToken = undefined;
      this.store.expiresAt = undefined;
      this.store.connectedAt = undefined;
      this.store.needsReconnect = false;
      this.store.email = undefined;
      this.store.name = undefined;
      this.store.picture = undefined;
    }
    this.store.lastError = undefined;
    this.save();
    return { ok: true, data: this.getStatus() };
  }

  public async importCredentialsJson(): Promise<GoogleApiResult<GoogleOAuthStatus>> {
    const picked = await dialog.showOpenDialog({
      title: 'Importar credenciales OAuth de Google Cloud (.json)',
      filters: [{ name: 'Google OAuth JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || !picked.filePaths[0]) {
      return { ok: false, error: 'canceled' };
    }
    try {
      const raw = fs.readFileSync(picked.filePaths[0], 'utf-8');
      const parsed = JSON.parse(raw);
      const block = parsed.installed || parsed.web || parsed;
      const clientId = typeof block?.client_id === 'string' ? block.client_id.trim() : '';
      const clientSecret = typeof block?.client_secret === 'string' ? block.client_secret.trim() : '';
      if (!clientId) {
        return {
          ok: false,
          error: 'El archivo JSON no contiene un campo "client_id" válido de Google Cloud OAuth.',
        };
      }
      return this.saveCredentials(clientId, clientSecret);
    } catch (err) {
      return {
        ok: false,
        error: `No se pudo leer el archivo JSON: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  public clearCredentials(): GoogleOAuthStatus {
    this.closeAuthServer();
    this.store = { clientId: '', clientSecret: '' };
    this.unreadGmailCount = 0;
    this.save();
    return this.getStatus();
  }

  public disconnect(): GoogleOAuthStatus {
    this.closeAuthServer();
    this.store.accessToken = undefined;
    this.store.refreshToken = undefined;
    this.store.expiresAt = undefined;
    this.store.connectedAt = undefined;
    this.store.needsReconnect = false;
    this.store.email = undefined;
    this.store.name = undefined;
    this.store.picture = undefined;
    this.store.lastError = undefined;
    this.unreadGmailCount = 0;
    this.save();
    return this.getStatus();
  }

  private closeAuthServer(): void {
    if (this.activeAuthServer) {
      try {
        this.activeAuthServer.close();
      } catch {
        // ignore
      }
      this.activeAuthServer = null;
    }
  }

  public async connect(): Promise<GoogleApiResult<GoogleOAuthStatus>> {
    if (!this.store.clientId.trim()) {
      return { ok: false, error: 'Primero configura tu Client ID de Google Cloud.' };
    }

    this.closeAuthServer();

    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
    const state = base64UrlEncode(crypto.randomBytes(16));

    return new Promise<GoogleApiResult<GoogleOAuthStatus>>((resolve) => {
      let settled = false;
      const finish = (result: GoogleApiResult<GoogleOAuthStatus>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.closeAuthServer();
        resolve(result);
      };

      const server = http.createServer(async (req, res) => {
        try {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
          if (reqUrl.pathname !== '/callback') {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }

          const errParam = reqUrl.searchParams.get('error');
          const returnedState = reqUrl.searchParams.get('state');
          const code = reqUrl.searchParams.get('code');

          if (errParam) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              `<!doctype html><html><body style="font-family:Segoe UI,sans-serif;background:#111827;color:#f3f4f6;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center;max-width:420px;padding:32px;background:#1f2937;border-radius:12px;border:1px solid #374151"><h2 style="color:#f87171;margin-top:0">Autorización cancelada</h2><p>Google devolvió: <b>${errParam}</b></p><p style="color:#9ca3af;font-size:13px">Puedes cerrar esta pestaña y volver a Advantun Hub.</p></div></body></html>`,
            );
            this.onFocusApp?.();
            finish({ ok: false, error: `Autorización cancelada (${errParam}).` });
            return;
          }

          if (!code || returnedState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('Estado OAuth inválido.');
            finish({ ok: false, error: 'Respuesta OAuth inválida (state/code).' });
            return;
          }

          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          const redirectUri = `http://127.0.0.1:${port}/callback`;

          const tokenBody = new URLSearchParams({
            code,
            client_id: this.store.clientId.trim(),
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            code_verifier: codeVerifier,
          });
          if (this.store.clientSecret.trim()) {
            tokenBody.set('client_secret', this.store.clientSecret.trim());
          }

          const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: tokenBody.toString(),
          });
          const tokenJson = (await tokenRes.json()) as Record<string, unknown>;

          if (!tokenRes.ok || !tokenJson.access_token) {
            const desc = String(tokenJson.error_description || tokenJson.error || `HTTP ${tokenRes.status}`);
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              `<!doctype html><html><body style="font-family:Segoe UI,sans-serif;background:#111827;color:#f3f4f6;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center;max-width:440px;padding:32px;background:#1f2937;border-radius:12px;border:1px solid #374151"><h2 style="color:#f87171;margin-top:0">Error al conectar</h2><p>${desc}</p><p style="color:#9ca3af;font-size:13px">Puedes cerrar esta pestaña y revisar la configuración en Advantun Hub.</p></div></body></html>`,
            );
            this.store.lastError = desc;
            this.save();
            this.onFocusApp?.();
            finish({ ok: false, error: desc });
            return;
          }

          const accessToken = String(tokenJson.access_token);
          const refreshToken = typeof tokenJson.refresh_token === 'string' ? tokenJson.refresh_token : this.store.refreshToken;
          const expiresIn = typeof tokenJson.expires_in === 'number' ? tokenJson.expires_in : 3600;

          // Fetch user profile
          let email = this.store.email;
          let name = this.store.name;
          let picture = this.store.picture;
          try {
            const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (profileRes.ok) {
              const p = (await profileRes.json()) as Record<string, unknown>;
              if (typeof p.email === 'string') email = p.email;
              if (typeof p.name === 'string') name = p.name;
              if (typeof p.picture === 'string') picture = p.picture;
            }
          } catch {
            // non-fatal
          }

          this.store.accessToken = accessToken;
          this.store.refreshToken = refreshToken;
          this.store.expiresAt = Date.now() + expiresIn * 1000;
          this.store.connectedAt = Date.now();
          this.store.needsReconnect = false;
          this.store.email = email;
          this.store.name = name;
          this.store.picture = picture;
          this.store.lastError = undefined;
          this.save();

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            `<!doctype html><html><body style="font-family:Segoe UI,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center;max-width:440px;padding:34px;background:#1e293b;border-radius:14px;border:1px solid #334155;box-shadow:0 20px 50px rgba(0,0,0,0.4)"><div style="font-size:40px;margin-bottom:8px">✅</div><h2 style="color:#4ade80;margin:0 0 8px">¡Conectado a Advantun Hub!</h2><p style="margin:0 0 12px;color:#cbd5e1">${email || 'Cuenta de Google vinculada'}</p><p style="color:#94a3b8;font-size:13px;margin:0">Ya puedes cerrar esta pestaña y volver a Advantun Hub.</p></div><script>setTimeout(()=>window.close(),2200)</script></body></html>`,
          );

          this.onFocusApp?.();
          void this.refreshUnreadCount(false);
          finish({ ok: true, data: this.getStatus() });
        } catch (err) {
          res.writeHead(500);
          res.end('Internal error');
          finish({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      });

      this.activeAuthServer = server;

      const timeout = setTimeout(() => {
        finish({
          ok: false,
          error: 'Tiempo de espera agotado (3 min). Intenta conectar de nuevo.',
        });
      }, 180_000);

      server.on('error', (err) => {
        finish({ ok: false, error: `No se pudo abrir el puerto local OAuth: ${err.message}` });
      });

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const redirectUri = `http://127.0.0.1:${port}/callback`;
        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', this.store.clientId.trim());
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', GOOGLE_SCOPES);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('code_challenge', codeChallenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        authUrl.searchParams.set('state', state);
        if (this.store.email) {
          authUrl.searchParams.set('login_hint', this.store.email);
        }

        shell.openExternal(authUrl.toString()).catch((err) => {
          finish({ ok: false, error: `No se pudo abrir el navegador del sistema: ${String(err)}` });
        });
      });
    });
  }

  private async getValidAccessToken(): Promise<GoogleApiResult<string>> {
    if (!this.store.clientId.trim()) {
      return { ok: false, error: 'Cuenta de Google no configurada.' };
    }
    if (this.store.needsReconnect || (!this.store.accessToken && !this.store.refreshToken)) {
      return {
        ok: false,
        needsReconnect: true,
        error: 'La sesión de Google expiró (modo Testing · 7 días). Haz clic en Reconectar.',
      };
    }

    const now = Date.now();
    if (this.store.accessToken && this.store.expiresAt && this.store.expiresAt > now + 60_000) {
      return { ok: true, data: this.store.accessToken };
    }

    if (!this.store.refreshToken) {
      this.store.needsReconnect = true;
      this.save();
      return {
        ok: false,
        needsReconnect: true,
        error: 'Token expirado sin refresh token. Haz clic en Reconectar.',
      };
    }

    try {
      const body = new URLSearchParams({
        client_id: this.store.clientId.trim(),
        refresh_token: this.store.refreshToken,
        grant_type: 'refresh_token',
      });
      if (this.store.clientSecret.trim()) {
        body.set('client_secret', this.store.clientSecret.trim());
      }

      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      const json = (await res.json()) as Record<string, unknown>;

      if (!res.ok || !json.access_token) {
        const errCode = String(json.error || '');
        const isExpired = errCode === 'invalid_grant' || res.status === 400 || res.status === 401;
        if (isExpired) {
          this.store.accessToken = undefined;
          this.store.refreshToken = undefined;
          this.store.expiresAt = undefined;
          this.store.needsReconnect = true;
          this.store.lastError = 'Sesión de 7 días vencida. Haz clic en Reconectar.';
          this.save();
          return {
            ok: false,
            needsReconnect: true,
            error: 'La sesión de Google venció (ciclo de 7 días en modo Testing). Haz clic en Reconectar.',
          };
        }
        return {
          ok: false,
          error: String(json.error_description || errCode || `Error renovando token (${res.status})`),
        };
      }

      const accessToken = String(json.access_token);
      const expiresIn = typeof json.expires_in === 'number' ? json.expires_in : 3600;
      this.store.accessToken = accessToken;
      this.store.expiresAt = Date.now() + expiresIn * 1000;
      this.store.needsReconnect = false;
      this.store.lastError = undefined;
      this.save();
      return { ok: true, data: accessToken };
    } catch (err) {
      return {
        ok: false,
        error: `Error de red renovando sesión de Google: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  private async apiFetchJson<T>(url: string, init?: RequestInit): Promise<GoogleApiResult<T>> {
    const tokenRes = await this.getValidAccessToken();
    if (!tokenRes.ok || !tokenRes.data) {
      return { ok: false, error: tokenRes.error, needsReconnect: tokenRes.needsReconnect };
    }

    try {
      const res = await fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${tokenRes.data}`,
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
        },
      });

      if (res.status === 204) {
        return { ok: true, data: undefined as T };
      }

      const text = await res.text();
      const json = text ? JSON.parse(text) : {};

      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.error_description ||
          (typeof json?.error === 'string' ? json.error : '') ||
          `HTTP ${res.status}`;
        if (res.status === 401) {
          this.store.accessToken = undefined;
          this.store.expiresAt = undefined;
          this.save();
          return { ok: false, needsReconnect: true, error: `Sesión inválida (401): ${msg}` };
        }
        return { ok: false, error: msg };
      }

      return { ok: true, data: json as T };
    } catch (err) {
      return {
        ok: false,
        error: `Error de red consultando Google API: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // ==================== BACKGROUND POLLING (GMAIL UNREAD) ====================

  private startPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (this.getStatus().connected) {
        void this.refreshUnreadCount(true);
      }
    }, 90_000);
    // Initial check 6s after startup
    setTimeout(() => {
      if (this.getStatus().connected) {
        void this.refreshUnreadCount(false);
      }
    }, 6_000);
  }

  public dispose(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.closeAuthServer();
  }

  public async refreshUnreadCount(notifyOnIncrease: boolean): Promise<void> {
    const res = await this.apiFetchJson<{ messagesUnread?: number }>(
      'https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX',
    );
    if (!res.ok || !res.data) return;
    const nextCount = typeof res.data.messagesUnread === 'number' ? res.data.messagesUnread : 0;
    const prev = this.unreadGmailCount;
    this.unreadGmailCount = nextCount;
    if (nextCount !== prev) {
      this.emitStatus();
      if (notifyOnIncrease && nextCount > prev) {
        this.onNewGmail?.(nextCount - prev);
      }
    }
  }

  // ==================== GMAIL ====================

  public async gmailList(opts?: {
    query?: string;
    label?: string;
    maxResults?: number;
  }): Promise<GoogleApiResult<GoogleMailSummary[]>> {
    const max = Math.min(Math.max(opts?.maxResults || 25, 1), 50);
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    url.searchParams.set('maxResults', String(max));
    if (opts?.label && opts.label !== 'ALL') {
      url.searchParams.set('labelIds', opts.label);
    }
    if (opts?.query?.trim()) {
      url.searchParams.set('q', opts.query.trim());
    }

    const listRes = await this.apiFetchJson<{ messages?: Array<{ id: string; threadId: string }> }>(url.toString());
    if (!listRes.ok) {
      return { ok: false, error: listRes.error, needsReconnect: listRes.needsReconnect };
    }

    const refs = listRes.data?.messages || [];
    if (refs.length === 0) {
      return { ok: true, data: [] };
    }

    const summaries: GoogleMailSummary[] = [];
    // Fetch metadata in parallel chunks of 8
    const chunkSize = 8;
    for (let i = 0; i < refs.length; i += chunkSize) {
      const slice = refs.slice(i, i + chunkSize);
      const batch = await Promise.all(
        slice.map(async (ref) => {
          const metaUrl = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}`);
          metaUrl.searchParams.set('format', 'metadata');
          for (const h of ['From', 'To', 'Subject', 'Date']) {
            metaUrl.searchParams.append('metadataHeaders', h);
          }
          const m = await this.apiFetchJson<{
            id: string;
            threadId: string;
            snippet?: string;
            internalDate?: string;
            labelIds?: string[];
            payload?: GmailPayloadPart;
          }>(metaUrl.toString());
          if (!m.ok || !m.data) return null;
          const headers = m.data.payload?.headers;
          const labelIds = m.data.labelIds || [];
          return {
            id: m.data.id,
            threadId: m.data.threadId,
            from: extractHeader(headers, 'From') || '(Sin remitente)',
            to: extractHeader(headers, 'To'),
            subject: extractHeader(headers, 'Subject') || '(Sin asunto)',
            snippet: m.data.snippet || '',
            date: extractHeader(headers, 'Date'),
            timestamp: Number(m.data.internalDate || 0),
            unread: labelIds.includes('UNREAD'),
            starred: labelIds.includes('STARRED'),
            labelIds,
            hasAttachments: Boolean(m.data.payload?.parts?.some((p) => Boolean(p.filename))),
          } as GoogleMailSummary;
        }),
      );
      for (const item of batch) {
        if (item) summaries.push(item);
      }
    }

    void this.refreshUnreadCount(false);
    return { ok: true, data: summaries };
  }

  public async gmailGetMessage(messageId: string): Promise<GoogleApiResult<GoogleMailDetail>> {
    const res = await this.apiFetchJson<{
      id: string;
      threadId: string;
      snippet?: string;
      internalDate?: string;
      labelIds?: string[];
      payload?: GmailPayloadPart;
    }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`);

    if (!res.ok || !res.data) {
      return { ok: false, error: res.error, needsReconnect: res.needsReconnect };
    }

    const headers = res.data.payload?.headers;
    const labelIds = res.data.labelIds || [];
    const { bodyText, bodyHtml, hasAttachments } = extractGmailBodies(res.data.payload);

    return {
      ok: true,
      data: {
        id: res.data.id,
        threadId: res.data.threadId,
        from: extractHeader(headers, 'From') || '(Sin remitente)',
        to: extractHeader(headers, 'To'),
        cc: extractHeader(headers, 'Cc') || undefined,
        replyTo: extractHeader(headers, 'Reply-To') || undefined,
        subject: extractHeader(headers, 'Subject') || '(Sin asunto)',
        snippet: res.data.snippet || '',
        date: extractHeader(headers, 'Date'),
        timestamp: Number(res.data.internalDate || 0),
        unread: labelIds.includes('UNREAD'),
        starred: labelIds.includes('STARRED'),
        labelIds,
        hasAttachments,
        bodyText,
        bodyHtml,
      },
    };
  }

  public async gmailSend(req: GoogleMailSendRequest): Promise<GoogleApiResult<{ id: string }>> {
    const to = (req.to || '').trim();
    if (!to) return { ok: false, error: 'Ingresa al menos un destinatario.' };

    const lines: string[] = [
      `To: ${to}`,
      ...(req.cc?.trim() ? [`Cc: ${req.cc.trim()}`] : []),
      `Subject: ${encodeMimeWord(req.subject || '(Sin asunto)')}`,
      ...(req.inReplyTo ? [`In-Reply-To: ${req.inReplyTo}`, `References: ${req.inReplyTo}`] : []),
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      req.body || '',
    ];

    const raw = base64UrlEncode(Buffer.from(lines.join('\r\n'), 'utf-8'));
    const payload: Record<string, string> = { raw };
    if (req.threadId) payload.threadId = req.threadId;

    return this.apiFetchJson<{ id: string }>('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public async gmailMarkRead(messageId: string, unread: boolean): Promise<GoogleApiResult<void>> {
    const res = await this.apiFetchJson<unknown>(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        body: JSON.stringify(unread ? { addLabelIds: ['UNREAD'] } : { removeLabelIds: ['UNREAD'] }),
      },
    );
    if (res.ok) void this.refreshUnreadCount(false);
    return { ok: res.ok, error: res.error, needsReconnect: res.needsReconnect };
  }

  public async gmailTrash(messageId: string): Promise<GoogleApiResult<void>> {
    const res = await this.apiFetchJson<unknown>(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
      { method: 'POST' },
    );
    if (res.ok) void this.refreshUnreadCount(false);
    return { ok: res.ok, error: res.error, needsReconnect: res.needsReconnect };
  }

  // ==================== GOOGLE DRIVE ====================

  public async driveList(opts?: {
    folderId?: string;
    query?: string;
    filter?: 'all' | 'folders' | 'sheets' | 'recent' | 'starred';
  }): Promise<GoogleApiResult<GoogleDriveFile[]>> {
    const conditions: string[] = ['trashed = false'];
    const filter = opts?.filter || 'all';
    const qText = (opts?.query || '').trim();

    if (qText) {
      conditions.push(`name contains '${escapeQueryValue(qText)}'`);
    } else if (filter === 'folders') {
      conditions.push(`mimeType = 'application/vnd.google-apps.folder'`);
    } else if (filter === 'sheets') {
      conditions.push(`mimeType = 'application/vnd.google-apps.spreadsheet'`);
    } else if (filter === 'starred') {
      conditions.push('starred = true');
    } else if (filter === 'all') {
      const parent = opts?.folderId || 'root';
      conditions.push(`'${escapeQueryValue(parent)}' in parents`);
    }

    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.set('pageSize', '60');
    url.searchParams.set('orderBy', filter === 'recent' ? 'modifiedTime desc' : 'folder,modifiedTime desc');
    url.searchParams.set(
      'fields',
      'files(id,name,mimeType,modifiedTime,size,webViewLink,parents,starred,owners(displayName))',
    );
    url.searchParams.set('q', conditions.join(' and '));

    const res = await this.apiFetchJson<{
      files?: Array<{
        id: string;
        name: string;
        mimeType: string;
        modifiedTime?: string;
        size?: string;
        webViewLink?: string;
        parents?: string[];
        starred?: boolean;
        owners?: Array<{ displayName?: string }>;
      }>;
    }>(url.toString());

    if (!res.ok) {
      return { ok: false, error: res.error, needsReconnect: res.needsReconnect };
    }

    const files: GoogleDriveFile[] = (res.data?.files || []).map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      modifiedTime: f.modifiedTime,
      size: f.size ? Number(f.size) : undefined,
      webViewLink: f.webViewLink,
      parents: f.parents,
      isFolder: f.mimeType === 'application/vnd.google-apps.folder',
      isSheet: f.mimeType === 'application/vnd.google-apps.spreadsheet',
      starred: Boolean(f.starred),
      ownerName: f.owners?.[0]?.displayName,
    }));

    return { ok: true, data: files };
  }

  public async driveDownload(
    fileId: string,
    fileName: string,
    mimeType: string,
  ): Promise<GoogleApiResult<{ filePath: string }>> {
    const tokenRes = await this.getValidAccessToken();
    if (!tokenRes.ok || !tokenRes.data) {
      return { ok: false, error: tokenRes.error, needsReconnect: tokenRes.needsReconnect };
    }

    let downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
    let suggestedName = fileName;

    if (mimeType === 'application/vnd.google-apps.spreadsheet') {
      downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`;
      if (!suggestedName.toLowerCase().endsWith('.xlsx')) suggestedName += '.xlsx';
    } else if (mimeType === 'application/vnd.google-apps.document') {
      downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`;
      if (!suggestedName.toLowerCase().endsWith('.pdf')) suggestedName += '.pdf';
    } else if (mimeType === 'application/vnd.google-apps.presentation') {
      downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`;
      if (!suggestedName.toLowerCase().endsWith('.pdf')) suggestedName += '.pdf';
    }

    const saveRes = await dialog.showSaveDialog({
      title: 'Descargar desde Google Drive',
      defaultPath: suggestedName,
    });
    if (saveRes.canceled || !saveRes.filePath) {
      return { ok: false, error: 'canceled' };
    }

    try {
      const res = await fetch(downloadUrl, {
        headers: { Authorization: `Bearer ${tokenRes.data}` },
      });
      if (!res.ok) {
        return { ok: false, error: `Error descargando archivo (HTTP ${res.status})` };
      }
      const arrBuf = await res.arrayBuffer();
      fs.writeFileSync(saveRes.filePath, Buffer.from(arrBuf));
      return { ok: true, data: { filePath: saveRes.filePath } };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  // ==================== GOOGLE CALENDAR ====================

  public async calendarListEvents(days = 14): Promise<GoogleApiResult<GoogleCalendarEvent[]>> {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endRange = new Date(startOfToday.getTime() + Math.max(days, 1) * 86_400_000);

    const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    url.searchParams.set('timeMin', startOfToday.toISOString());
    url.searchParams.set('timeMax', endRange.toISOString());
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    url.searchParams.set('maxResults', '100');

    const res = await this.apiFetchJson<{
      items?: Array<{
        id: string;
        summary?: string;
        description?: string;
        location?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
        htmlLink?: string;
        hangoutLink?: string;
        status?: string;
        attendees?: unknown[];
      }>;
    }>(url.toString());

    if (!res.ok) {
      return { ok: false, error: res.error, needsReconnect: res.needsReconnect };
    }

    const events: GoogleCalendarEvent[] = (res.data?.items || []).map((ev) => ({
      id: ev.id,
      summary: ev.summary || '(Sin título)',
      description: ev.description,
      location: ev.location,
      start: ev.start?.dateTime || ev.start?.date || '',
      end: ev.end?.dateTime || ev.end?.date || '',
      allDay: Boolean(ev.start?.date && !ev.start?.dateTime),
      htmlLink: ev.htmlLink,
      hangoutLink: ev.hangoutLink,
      status: ev.status,
      attendeesCount: ev.attendees?.length || 0,
    }));

    return { ok: true, data: events };
  }

  public async calendarCreateEvent(req: GoogleCalendarCreateRequest): Promise<GoogleApiResult<GoogleCalendarEvent>> {
    const summary = (req.summary || '').trim();
    if (!summary) return { ok: false, error: 'El título del evento es obligatorio.' };
    if (!req.date) return { ok: false, error: 'Selecciona una fecha para el evento.' };

    const body: Record<string, unknown> = {
      summary,
      ...(req.description?.trim() ? { description: req.description.trim() } : {}),
      ...(req.location?.trim() ? { location: req.location.trim() } : {}),
    };

    if (req.allDay || !req.startTime) {
      const startDate = new Date(`${req.date}T00:00:00`);
      const nextDay = new Date(startDate.getTime() + 86_400_000);
      const endDateStr = nextDay.toISOString().slice(0, 10);
      body.start = { date: req.date };
      body.end = { date: endDateStr };
    } else {
      const startLocal = new Date(`${req.date}T${req.startTime}:00`);
      const endLocal = req.endTime
        ? new Date(`${req.date}T${req.endTime}:00`)
        : new Date(startLocal.getTime() + 60 * 60_000);
      body.start = { dateTime: startLocal.toISOString() };
      body.end = { dateTime: endLocal.toISOString() };
    }

    const res = await this.apiFetchJson<{
      id: string;
      summary?: string;
      description?: string;
      location?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      htmlLink?: string;
      hangoutLink?: string;
      status?: string;
    }>('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    if (!res.ok || !res.data) {
      return { ok: false, error: res.error, needsReconnect: res.needsReconnect };
    }

    return {
      ok: true,
      data: {
        id: res.data.id,
        summary: res.data.summary || summary,
        description: res.data.description,
        location: res.data.location,
        start: res.data.start?.dateTime || res.data.start?.date || '',
        end: res.data.end?.dateTime || res.data.end?.date || '',
        allDay: Boolean(res.data.start?.date && !res.data.start?.dateTime),
        htmlLink: res.data.htmlLink,
        hangoutLink: res.data.hangoutLink,
        status: res.data.status,
      },
    };
  }

  public async calendarDeleteEvent(eventId: string): Promise<GoogleApiResult<void>> {
    return this.apiFetchJson<void>(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' },
    );
  }

  // ==================== GOOGLE SHEETS ====================

  public async sheetsList(query?: string): Promise<GoogleApiResult<GoogleDriveFile[]>> {
    return this.driveList({ query, filter: 'sheets' });
  }

  public async sheetsRead(spreadsheetId: string, sheetTitle?: string): Promise<GoogleApiResult<GoogleSheetData>> {
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))`;
    const metaRes = await this.apiFetchJson<{
      spreadsheetId: string;
      properties?: { title?: string };
      spreadsheetUrl?: string;
      sheets?: Array<{
        properties?: {
          sheetId?: number;
          title?: string;
          gridProperties?: { rowCount?: number; columnCount?: number };
        };
      }>;
    }>(metaUrl);

    if (!metaRes.ok || !metaRes.data) {
      return { ok: false, error: metaRes.error, needsReconnect: metaRes.needsReconnect };
    }

    const sheets: GoogleSheetTabInfo[] = (metaRes.data.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Hoja ${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount ?? 100,
      colCount: s.properties?.gridProperties?.columnCount ?? 26,
    }));

    const activeSheet =
      (sheetTitle && sheets.find((s) => s.title === sheetTitle)?.title) || sheets[0]?.title || 'Sheet1';

    const range = `${quoteSheetTitle(activeSheet)}!A1:Z200`;
    const valUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`;
    const valRes = await this.apiFetchJson<{ values?: string[][] }>(valUrl);

    if (!valRes.ok) {
      return { ok: false, error: valRes.error, needsReconnect: valRes.needsReconnect };
    }

    return {
      ok: true,
      data: {
        spreadsheetId: metaRes.data.spreadsheetId,
        title: metaRes.data.properties?.title || 'Sin título',
        spreadsheetUrl: metaRes.data.spreadsheetUrl,
        sheets,
        activeSheet,
        values: valRes.data?.values || [],
      },
    };
  }

  public async sheetsUpdateCell(
    spreadsheetId: string,
    sheetTitle: string,
    rowIndex: number,
    colIndex: number,
    value: string,
  ): Promise<GoogleApiResult<void>> {
    const cellRef = `${colIndexToLetter(colIndex)}${rowIndex + 1}`;
    const range = `${quoteSheetTitle(sheetTitle)}!${cellRef}`;
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`;
    const res = await this.apiFetchJson<unknown>(url, {
      method: 'PUT',
      body: JSON.stringify({ values: [[value]] }),
    });
    return { ok: res.ok, error: res.error, needsReconnect: res.needsReconnect };
  }

  public async sheetsAppendRow(
    spreadsheetId: string,
    sheetTitle: string,
    values: string[],
  ): Promise<GoogleApiResult<void>> {
    const range = `${quoteSheetTitle(sheetTitle)}!A1`;
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await this.apiFetchJson<unknown>(url, {
      method: 'POST',
      body: JSON.stringify({ values: [values] }),
    });
    return { ok: res.ok, error: res.error, needsReconnect: res.needsReconnect };
  }

  public async sheetsCreate(
    title: string,
  ): Promise<GoogleApiResult<{ spreadsheetId: string; title: string; spreadsheetUrl?: string }>> {
    const cleanTitle = (title || '').trim() || 'Nueva planilla';
    const res = await this.apiFetchJson<{
      spreadsheetId: string;
      properties?: { title?: string };
      spreadsheetUrl?: string;
    }>('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      body: JSON.stringify({ properties: { title: cleanTitle } }),
    });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error, needsReconnect: res.needsReconnect };
    }
    return {
      ok: true,
      data: {
        spreadsheetId: res.data.spreadsheetId,
        title: res.data.properties?.title || cleanTitle,
        spreadsheetUrl: res.data.spreadsheetUrl,
      },
    };
  }
}
