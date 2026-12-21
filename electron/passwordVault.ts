import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { tr } from '../shared/i18n';
import type {
  AppLanguage,
  VaultEntryInput,
  VaultEntrySummary,
  VaultImportResult,
  VaultProfileType,
} from '../shared/types';

export interface StoredVaultEntry {
  id: string;
  name: string;
  url: string;
  hostname: string;
  username: string;
  password: string;
  profileType?: VaultProfileType;
  note?: string;
}

const VAULT_FILENAME = 'advantun-vault.enc';

function extractHostname(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return trimmed.toLowerCase().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
  }
}

function inferProfileType(username: string, password: string, explicit?: VaultProfileType): VaultProfileType {
  const hasU = Boolean(username.trim());
  const hasP = Boolean(password);
  if (hasU && hasP) return 'both';
  if (hasU) return 'user';
  if (hasP) return 'pass';
  return explicit || 'both';
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  // Strip UTF-8 BOM if present
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export class PasswordVault {
  private filePath: string;
  private entries: StoredVaultEntry[] = [];

  constructor() {
    this.filePath = path.join(app.getPath('userData'), VAULT_FILENAME);
    this.entries = this.load();
  }

  private load(): StoredVaultEntry[] {
    try {
      if (!fs.existsSync(this.filePath)) return [];
      const raw = fs.readFileSync(this.filePath);
      if (raw.length === 0) return [];

      let jsonText: string;
      if (safeStorage.isEncryptionAvailable()) {
        jsonText = safeStorage.decryptString(raw);
      } else {
        jsonText = raw.toString('utf-8');
      }
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item) => {
        const username = typeof item.username === 'string' ? item.username : '';
        const password = typeof item.password === 'string' ? item.password : '';
        const url = typeof item.url === 'string' ? item.url : '';
        const hostname = typeof item.hostname === 'string' ? item.hostname : extractHostname(url);
        return {
          id: String(item.id || `cred-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
          name: String(item.name || hostname || username || 'Perfil'),
          url,
          hostname,
          username,
          password,
          profileType: inferProfileType(username, password, item.profileType),
          note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
        };
      });
    } catch (err) {
      console.error('[PasswordVault] Error loading vault:', err);
      return [];
    }
  }

  private persist(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const jsonText = JSON.stringify(this.entries);
      if (safeStorage.isEncryptionAvailable()) {
        const encrypted = safeStorage.encryptString(jsonText);
        fs.writeFileSync(this.filePath, encrypted);
      } else {
        fs.writeFileSync(this.filePath, jsonText, 'utf-8');
      }
    } catch (err) {
      console.error('[PasswordVault] Failed saving vault:', err);
    }
  }

  private toSummary(e: StoredVaultEntry): VaultEntrySummary {
    const hasUsername = Boolean(e.username && e.username.trim());
    const hasPassword = Boolean(e.password);
    return {
      id: e.id,
      name: e.name,
      url: e.url || '',
      hostname: e.hostname || '',
      username: e.username || '',
      note: e.note,
      hasUsername,
      hasPassword,
      profileType: inferProfileType(e.username || '', e.password || '', e.profileType),
    };
  }

  public listRaw(): StoredVaultEntry[] {
    return this.entries;
  }

  public list(): VaultEntrySummary[] {
    return this.entries.map((e) => this.toSummary(e));
  }

  public getRaw(id: string): StoredVaultEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  public findForUrl(targetUrl: string): VaultEntrySummary[] {
    const host = extractHostname(targetUrl);
    if (!host) return [];

    const exact: StoredVaultEntry[] = [];
    const domain: StoredVaultEntry[] = [];

    const hostParts = host.split('.');
    const baseDomain = hostParts.length >= 2 ? hostParts.slice(-2).join('.') : host;

    for (const entry of this.entries) {
      if (!entry.hostname) continue;
      if (entry.hostname === host) {
        exact.push(entry);
      } else if (
        host.endsWith(`.${entry.hostname}`) ||
        entry.hostname.endsWith(`.${host}`) ||
        (baseDomain.includes('.') && entry.hostname.endsWith(`.${baseDomain}`))
      ) {
        domain.push(entry);
      }
    }

    return [...exact, ...domain].map((e) => this.toSummary(e));
  }

  public save(input: VaultEntryInput): VaultEntrySummary[] {
    const url = (input.url || '').trim();
    const hostname = extractHostname(url);
    const requestedType = input.profileType;

    let username = requestedType === 'pass' ? '' : (input.username || '').trim();
    let incomingPassword = requestedType === 'user' ? '' : input.password || '';

    if (input.id) {
      this.entries = this.entries.map((existing) => {
        if (existing.id !== input.id) return existing;
        const nextPassword =
          requestedType === 'user' || input.clearPassword
            ? ''
            : incomingPassword !== ''
              ? incomingPassword
              : existing.password;
        const nextUsername = requestedType === 'pass' ? '' : username;
        const nextType = inferProfileType(nextUsername, nextPassword, requestedType);
        const name = input.name.trim() || hostname || nextUsername || existing.name || 'Perfil';
        return {
          ...existing,
          name,
          url,
          hostname,
          username: nextUsername,
          password: nextPassword,
          profileType: nextType,
          note: input.note?.trim() || undefined,
        };
      });
    } else {
      if (!username && !incomingPassword) {
        return this.list();
      }
      const nextType = inferProfileType(username, incomingPassword, requestedType);
      const name = input.name.trim() || hostname || username || 'Perfil';
      const entry: StoredVaultEntry = {
        id: `cred-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        url,
        hostname,
        username,
        password: incomingPassword,
        profileType: nextType,
        note: input.note?.trim() || undefined,
      };
      this.entries = [entry, ...this.entries];
    }

    this.persist();
    return this.list();
  }

  public delete(id: string): VaultEntrySummary[] {
    this.entries = this.entries.filter((e) => e.id !== id);
    this.persist();
    return this.list();
  }

  public importGoogleCsvFile(csvPath: string, lang: AppLanguage = 'es'): VaultImportResult {
    try {
      if (!fs.existsSync(csvPath)) {
        return {
          ok: false,
          imported: 0,
          skipped: 0,
          error: tr(lang, 'Archivo CSV no encontrado.', 'CSV file not found.'),
        };
      }

      const content = fs.readFileSync(csvPath, 'utf-8');
      const rows = parseCsvRows(content);
      if (rows.length < 2) {
        return {
          ok: false,
          imported: 0,
          skipped: 0,
          error: tr(lang, 'El archivo CSV está vacío.', 'The CSV file is empty.'),
        };
      }

      const header = rows[0].map((h) => h.trim().toLowerCase());
      const idxName = header.indexOf('name');
      const idxUrl = header.indexOf('url');
      const idxUser = header.indexOf('username');
      const idxPass = header.indexOf('password');
      const idxNote = header.indexOf('note');

      if (idxUrl === -1 || idxUser === -1 || idxPass === -1) {
        return {
          ok: false,
          imported: 0,
          skipped: 0,
          error: tr(
            lang,
            'Formato no reconocido. Se esperan columnas de Google Chrome: name, url, username, password.',
            'Unrecognized format. Expected Google Chrome columns: name, url, username, password.',
          ),
        };
      }

      let imported = 0;
      let skipped = 0;

      for (let i = 1; i < rows.length; i++) {
        const cols = rows[i];
        if (!cols || cols.length < 3) continue;

        const url = (cols[idxUrl] || '').trim();
        const username = (cols[idxUser] || '').trim();
        const password = cols[idxPass] || '';
        const name = (idxName >= 0 ? cols[idxName] : '').trim();
        const note = (idxNote >= 0 ? cols[idxNote] : '').trim();

        if (!url || (!username && !password)) {
          skipped++;
          continue;
        }

        const hostname = extractHostname(url);
        const existingIdx = this.entries.findIndex(
          (e) => e.hostname === hostname && e.username.toLowerCase() === username.toLowerCase(),
        );

        const profileType = inferProfileType(username, password);

        if (existingIdx >= 0) {
          this.entries[existingIdx] = {
            ...this.entries[existingIdx],
            name: name || this.entries[existingIdx].name,
            url,
            password,
            profileType,
            note: note || this.entries[existingIdx].note,
          };
          imported++;
        } else {
          this.entries.push({
            id: `cred-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            name: name || hostname || url,
            url,
            hostname,
            username,
            password,
            profileType,
            note: note || undefined,
          });
          imported++;
        }
      }

      this.persist();
      return { ok: true, imported, skipped };
    } catch (err) {
      return {
        ok: false,
        imported: 0,
        skipped: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public findCaptureMatch(rawUrl: string, username: string, password: string): {
    exact: boolean;
    conflict?: { id: string; name: string; username: string; sameUser: boolean; samePassword: boolean };
  } {
    const host = extractHostname(rawUrl);
    if (!host) return { exact: false };
    const uNorm = username.trim().toLowerCase();
    const candidates = this.entries.filter((e) => {
      if (!e.hostname) return false;
      const eh = e.hostname.toLowerCase();
      return eh === host || host.endsWith(`.${eh}`) || eh.endsWith(`.${host}`);
    });
    if (candidates.length === 0) return { exact: false };

    for (const c of candidates) {
      const sameUser = (c.username || '').trim().toLowerCase() === uNorm;
      const samePassword = (c.password || '') === password;
      if (sameUser && samePassword) {
        return { exact: true };
      }
    }

    // Prefer a match with the same username (password changed), otherwise first entry for this site
    const sameUserEntry = candidates.find((c) => (c.username || '').trim().toLowerCase() === uNorm);
    const chosen = sameUserEntry || candidates[0];
    return {
      exact: false,
      conflict: {
        id: chosen.id,
        name: chosen.name,
        username: chosen.username,
        sameUser: (chosen.username || '').trim().toLowerCase() === uNorm,
        samePassword: (chosen.password || '') === password,
      },
    };
  }
}
