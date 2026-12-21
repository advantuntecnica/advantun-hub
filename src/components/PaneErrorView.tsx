import React from 'react';
import { ExternalLink, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import type { WebAppItem, WebLoadError } from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface PaneErrorViewProps {
  web: WebAppItem;
  error: WebLoadError;
  onRetry: () => void;
  onOpenExternal: () => void;
  onTrustCert: () => void;
}

export const PaneErrorView: React.FC<PaneErrorViewProps> = ({
  web,
  error,
  onRetry,
  onOpenExternal,
  onTrustCert,
}) => {
  const { L } = useI18n();

  const getHelpfulHint = (err: WebLoadError): string => {
    if (err.isCertError) {
      return L(
        'Este servidor utiliza un certificado SSL autofirmado o de autoridad interna. Si confías en esta red interna, puedes autorizarlo de forma permanente.',
        'This server uses a self-signed or internal authority SSL certificate. If you trust this internal network, you can trust it permanently.',
      );
    }
    const desc = err.description.toUpperCase();
    if (desc.includes('NAME_NOT_RESOLVED') || desc.includes('TIMED_OUT') || desc.includes('CONNECTION_REFUSED')) {
      return L(
        'No se pudo establecer conexión con el servidor. Si es una plataforma interna de Advantun, verifica que tu VPN o acceso de red esté activo.',
        'Could not connect to the server. If this is an internal Advantun platform, verify your VPN or network access is active.',
      );
    }
    if (desc.includes('INTERNET_DISCONNECTED') || desc.includes('NETWORK_CHANGED')) {
      return L(
        'Parece que no hay conexión a internet o la interfaz de red cambió.',
        'It looks like there is no internet connection or the network interface changed.',
      );
    }
    return L(
      'Verifica tu conexión o vuelve a intentarlo en unos segundos.',
      'Check your connection or try again in a few seconds.',
    );
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-6" style={{ backgroundColor: 'var(--bg-app)' }}>
      <div className="win-raised w-full max-w-md overflow-hidden">
        <div
          className="h-[24px] px-2 flex items-center gap-1.5 text-[11px] font-bold"
          style={{ background: 'var(--titlebar-bg)', color: 'var(--titlebar-text)' }}
        >
          {error.isCertError ? <ShieldAlert size={13} /> : <WifiOff size={13} />}
          <span>
            {error.isCertError
              ? L(`Aviso SSL — ${web.name}`, `SSL Warning — ${web.name}`)
              : L(`Error de conexión — ${web.name}`, `Connection Error — ${web.name}`)}
          </span>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-start gap-3">
            <div
              className="w-9 h-9 flex items-center justify-center shrink-0"
              style={{ color: error.isCertError ? '#d97706' : '#dc2626' }}
            >
              {error.isCertError ? <ShieldAlert size={26} /> : <WifiOff size={26} />}
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                {error.isCertError
                  ? L(`Certificado SSL no reconocido en ${web.name}`, `Unrecognized SSL certificate on ${web.name}`)
                  : L(`No se pudo cargar ${web.name}`, `Could not load ${web.name}`)}
              </h3>
              <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">{getHelpfulHint(error)}</p>
            </div>
          </div>

          <div className="win-sunken px-2.5 py-1.5 text-[10.5px] font-mono break-all text-[var(--text-secondary)]">
            {error.validatedURL} · {error.description} ({error.code})
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
            <button onClick={onRetry} className="win-btn h-[26px] px-3 text-xs font-bold flex items-center gap-1.5">
              <RefreshCw size={12} />
              {L('Reintentar', 'Retry')}
            </button>

            {error.isCertError && (
              <button
                onClick={onTrustCert}
                className="win-btn h-[26px] px-3 text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5"
              >
                <ShieldAlert size={12} />
                {L('Confiar SSL interno', 'Trust internal SSL')}
              </button>
            )}

            <button onClick={onOpenExternal} className="win-btn h-[26px] px-3 text-xs flex items-center gap-1.5">
              <ExternalLink size={12} />
              {L('Abrir fuera', 'Open external')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
