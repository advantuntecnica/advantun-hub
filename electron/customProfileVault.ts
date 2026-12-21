import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import type {
  CustomProfileInput,
  CustomProfileSummary,
  VaultProfileType,
} from '../shared/types';
import type { StoredVaultEntry } from './passwordVault';

export interface StoredCustomProfile {
  id: string;
  name: string;
  username: string;
  password: string;
  profileType?: VaultProfileType;
  note?: string;
}

const CUSTOM_VAULT_FILENAME = 'advantun-custom-profiles.enc';

function inferProfileType(username: string, password: string, explicit?: VaultProfileType): VaultProfileType {
  const hasU = Boolean(username.trim());
  const hasP = Boolean(password);
  if (hasU && hasP) return 'both';
  if (hasU) return 'user';
  if (hasP) return 'pass';
  return explicit || 'both';
}

/**
 * Independent DPAPI-encrypted store strictly for custom user-configured credential profiles
 * shown in the TopBar "Passwords" dropdown. Completely separate from the CSV/URL PasswordVault.
 */
export class CustomProfileVault {
  private filePath: string;
  private entries: StoredCustomProfile[] = [];

  constructor(legacySeedEntries?: StoredVaultEntry[]) {
    this.filePath = path.join(app.getPath('userData'), CUSTOM_VAULT_FILENAME);
    const existed = fs.existsSync(this.filePath);
    if (existed) {
      this.entries = this.load();
    } else {
      // First-time migration: preserve any standalone custom profiles (no URL or single-field)
      // that the user previously created before the split, without pulling in CSV URL passwords.
      if (legacySeedEntries && legacySeedEntries.length > 0) {
        const standalone = legacySeedEntries.filter(
          (e) => !e.url?.trim() || e.profileType === 'user' || e.profileType === 'pass',
        );
        if (standalone.length > 0) {
          this.entries = standalone.map((e) => ({
            id: `cprof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: e.name,
            username: e.username || '',
            password: e.password || '',
            profileType: inferProfileType(e.username || '', e.password || '', e.profileType),
            note: e.note,
          }));
        }
      }
      this.persist();
    }
  }

  private load(): StoredCustomProfile[] {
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
        return {
          id: String(item.id || `cprof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
          name: String(item.name || username || 'Perfil'),
          username,
          password,
          profileType: inferProfileType(username, password, item.profileType),
          note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
        };
      });
    } catch (err) {
      console.error('[CustomProfileVault] Error loading custom profiles:', err);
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
      console.error('[CustomProfileVault] Failed saving custom profiles:', err);
    }
  }

  private toSummary(e: StoredCustomProfile): CustomProfileSummary {
    const hasUsername = Boolean(e.username && e.username.trim());
    const hasPassword = Boolean(e.password);
    return {
      id: e.id,
      name: e.name,
      username: e.username || '',
      note: e.note,
      hasUsername,
      hasPassword,
      profileType: inferProfileType(e.username || '', e.password || '', e.profileType),
    };
  }

  public list(): CustomProfileSummary[] {
    return this.entries.map((e) => this.toSummary(e));
  }

  public getRaw(id: string): StoredCustomProfile | undefined {
    return this.entries.find((e) => e.id === id);
  }

  public findCaptureMatch(hostname: string, username: string, password: string): {
    exact: boolean;
    conflict?: { id: string; name: string; username: string; sameUser: boolean; samePassword: boolean };
  } {
    const hNorm = hostname.trim().toLowerCase();
    const uNorm = username.trim().toLowerCase();
    if (!hNorm && !uNorm) return { exact: false };

    for (const c of this.entries) {
      const sameUser = (c.username || '').trim().toLowerCase() === uNorm;
      const samePassword = (c.password || '') === password;
      if (sameUser && samePassword && (uNorm || password)) {
        return { exact: true };
      }
    }

    const bySiteOrUser = this.entries.find((c) => {
      const nameL = (c.name || '').toLowerCase();
      const noteL = (c.note || '').toLowerCase();
      const userL = (c.username || '').trim().toLowerCase();
      return (hNorm && (nameL.includes(hNorm) || noteL.includes(hNorm))) || (uNorm && userL === uNorm);
    });
    if (!bySiteOrUser) return { exact: false };
    return {
      exact: false,
      conflict: {
        id: bySiteOrUser.id,
        name: bySiteOrUser.name,
        username: bySiteOrUser.username,
        sameUser: (bySiteOrUser.username || '').trim().toLowerCase() === uNorm,
        samePassword: (bySiteOrUser.password || '') === password,
      },
    };
  }

  public save(input: CustomProfileInput): CustomProfileSummary[] {
    const requestedType = input.profileType;
    const username = requestedType === 'pass' ? '' : (input.username || '').trim();
    const incomingPassword = requestedType === 'user' ? '' : input.password || '';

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
        const name = input.name.trim() || nextUsername || existing.name || 'Perfil';
        return {
          ...existing,
          name,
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
      const name = input.name.trim() || username || 'Perfil';
      const entry: StoredCustomProfile = {
        id: `cprof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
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

  public delete(id: string): CustomProfileSummary[] {
    this.entries = this.entries.filter((e) => e.id !== id);
    this.persist();
    return this.list();
  }
}
