import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import type { FindResultEvent } from '../../shared/types';
import { useI18n } from '../utils/i18n';

interface FindBarProps {
  query: string;
  result: FindResultEvent | null;
  onChange: (value: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

export const FindBar: React.FC<FindBarProps> = ({ query, result, onChange, onNext, onPrev, onClose }) => {
  const { L } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div
      className="h-[32px] shrink-0 px-2 flex items-center justify-between gap-2 border-b"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--bevel-mid-dark)',
      }}
    >
      <div className="flex items-center gap-1.5 flex-1 max-w-md">
        <Search size={13} className="text-[var(--text-muted)] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (e.shiftKey) onPrev();
              else onNext();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          placeholder={L('Buscar texto en esta página...', 'Find text on this page...')}
          className="win-sunken flex-1 h-[22px] px-2 text-[11.5px] outline-none text-[var(--text-primary)]"
        />
        {query && (
          <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
            {result && result.matches > 0 ? `${result.activeMatchOrdinal} / ${result.matches}` : '0'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={onPrev}
          disabled={!query}
          title={L('Anterior (Shift+Enter)', 'Previous (Shift+Enter)')}
          className="win-btn h-[22px] w-[24px] flex items-center justify-center"
        >
          <ChevronUp size={13} />
        </button>
        <button
          onClick={onNext}
          disabled={!query}
          title={L('Siguiente (Enter)', 'Next (Enter)')}
          className="win-btn h-[22px] w-[24px] flex items-center justify-center"
        >
          <ChevronDown size={13} />
        </button>
        <button
          onClick={onClose}
          title={L('Cerrar búsqueda (Esc)', 'Close search (Esc)')}
          className="win-btn h-[22px] w-[24px] flex items-center justify-center"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  );
};
