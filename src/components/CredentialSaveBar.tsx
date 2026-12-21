import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Plus, RefreshCw, X } from 'lucide-react';
import type { CredentialSavePromptEvent } from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface CredentialSaveBarProps {
  prompt: CredentialSavePromptEvent;
  onDismiss: () => void;
  onSaved: (message: string) => void;
}

export const CredentialSaveBar: React.FC<CredentialSaveBarProps> = ({
  prompt,
  onDismiss,
  onSaved,
}) => {
  const { L } = useI18n();
  const [name, setName] = useState(
    prompt.existingVaultMatch?.name ||
      prompt.existingCustomMatch?.name ||
      prompt.hostname ||
      prompt.pageTitle,
  );
  const [username, setUsername] = useState(prompt.username);
  const [password, setPassword] = useState(prompt.password);
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(
      prompt.existingVaultMatch?.name ||
        prompt.existingCustomMatch?.name ||
        prompt.hostname ||
        prompt.pageTitle,
    );
    setUsername(prompt.username);
    setPassword(prompt.password);
    setShowPass(false);
  }, [prompt]);

  const hasConflict = Boolean(prompt.existingVaultMatch || prompt.existingCustomMatch);
  const profileType = username.trim() && password ? 'both' : username.trim() ? 'user' : 'pass';

  const handleSaveCustom = async (replaceId?: string) => {
    setSaving(true);
    try {
      await window.hubAPI.customVaultSave({
        id: replaceId,
        name: name.trim() || prompt.hostname || username.trim() || 'Perfil',
        username: username.trim(),
        password,
        profileType,
        note: prompt.hostname ? `Sitio: ${prompt.hostname}` : undefined,
      });
      onSaved(
        replaceId
          ? L('Credencial personalizada actualizada.', 'Custom credential updated.')
          : L('Guardado en Contraseñas personalizadas.', 'Saved to Custom Passwords.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCsvVault = async (replaceId?: string) => {
    setSaving(true);
    try {
      await window.hubAPI.vaultSave({
        id: replaceId,
        name: name.trim() || prompt.hostname || username.trim() || 'Sitio',
        url: prompt.url,
        username: username.trim(),
        password,
        profileType,
      });
      onSaved(
        replaceId
          ? L('Credencial del CSV reemplazada.', 'CSV credential replaced.')
          : L('Credencial sumada al vault CSV.', 'Credential added to CSV vault.'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
      }}
      className="shrink-0 px-3 py-2 border-b flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-primary)] z-20"
    >
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="w-6 h-6 rounded-md bg-amber-500/15 text-amber-400 flex items-center justify-center">
          <KeyRound size={13} />
        </span>
        <div>
          <div className="font-bold leading-tight">
            {hasConflict
              ? L(
                  `Credencial diferente detectada en ${prompt.hostname}`,
                  `Updated credential detected for ${prompt.hostname}`,
                )
              : L(
                  `¿Guardar credenciales de ${prompt.hostname}?`,
                  `Save credentials for ${prompt.hostname}?`,
                )}
          </div>
          {hasConflict && (
            <div className="text-[10px] text-amber-400 leading-tight">
              {L(
                'Ya existe un registro guardado para esta página: podés reemplazarlo o guardarlo como agregado.',
                'An entry already exists for this site: replace it or save as an additional entry.',
              )}
            </div>
          )}
        </div>
      </div>

      {/* Editable fields */}
      <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[260px]">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={L('Nombre', 'Name')}
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          className="h-7 px-2 rounded border text-[11px] w-[125px] outline-none focus:border-[var(--accent)]"
        />
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={L('Usuario', 'Username')}
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          className="h-7 px-2 rounded border text-[11px] w-[135px] outline-none focus:border-[var(--accent)]"
        />
        <div className="relative flex items-center">
          <input
            type={showPass ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={L('Contraseña', 'Password')}
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            className="h-7 pl-2 pr-6 rounded border text-[11px] w-[125px] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            className="absolute right-1.5 opacity-65 hover:opacity-100"
            title={showPass ? L('Ocultar', 'Hide') : L('Mostrar', 'Show')}
          >
            {showPass ? <EyeOff size={11} /> : <Eye size={11} />}
          </button>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {hasConflict ? (
          <>
            {prompt.existingVaultMatch && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveCsvVault(prompt.existingVaultMatch!.id)}
                className="h-7 px-2.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
              >
                <RefreshCw size={11} />
                <span>{L('Reemplazar en CSV', 'Replace in CSV')}</span>
              </button>
            )}
            {prompt.existingCustomMatch && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveCustom(prompt.existingCustomMatch!.id)}
                className="h-7 px-2.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
              >
                <RefreshCw size={11} />
                <span>{L('Reemplazar en Personalizadas', 'Replace in Custom')}</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCustom()}
              className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
            >
              <Plus size={11} />
              <span>{L('Agregar a Personalizadas', 'Add to Custom')}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCsvVault()}
              className="exp-btn h-7 px-2.5 text-[11px] font-semibold flex items-center gap-1"
            >
              <Plus size={11} />
              <span>{L('Agregar al CSV', 'Add to CSV')}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCustom()}
              className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors"
            >
              {L('Guardar en Personalizadas', 'Save to Custom')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCsvVault()}
              className="h-7 px-2.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold transition-colors"
            >
              {L('Sumar al CSV', 'Add to CSV')}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onDismiss}
          title={L('Ahora no', 'Not now')}
          className="exp-btn w-7 h-7 flex items-center justify-center"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
};
