import React from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import type { SubTabItem, WebAppItem, WebRuntimeState } from '../../shared/types';
import { useI18n } from '../utils/i18n';
import { IconGlyph } from './IconGlyph';

interface TabBarProps {
  parentWeb: WebAppItem;
  mainState: WebRuntimeState | null;
  subTabs: SubTabItem[];
  activeTabId: string;
  webStates: Record<string, WebRuntimeState>;
  onSelectTab: (tabId: string) => void;
  onOpenNewTab: () => void;
  onCloseTab: (tabId: string) => void;
  experimentalLayout?: boolean;
}

export const TabBar: React.FC<TabBarProps> = React.memo(({
  parentWeb,
  mainState,
  subTabs,
  activeTabId,
  webStates,
  onSelectTab,
  onOpenNewTab,
  onCloseTab,
  experimentalLayout = false,
}) => {
  const { L } = useI18n();
  const isMainActive = activeTabId === parentWeb.id;

  if (experimentalLayout) {
    return (
      <div className="exp-tabbar h-[30px] shrink-0 px-1.5 flex items-center gap-1 overflow-x-auto select-none">
        <button
          onClick={() => onSelectTab(parentWeb.id)}
          title={`${parentWeb.name} (${L('Principal', 'Main')})`}
          className={`h-[23px] px-2.5 flex items-center gap-1.5 text-[11px] max-w-[190px] shrink-0 cursor-pointer ${
            isMainActive ? 'exp-tab-active font-semibold' : 'exp-tab'
          }`}
        >
          {mainState?.loading ? (
            <Loader2 size={11} className="animate-spin shrink-0" style={{ color: parentWeb.color }} />
          ) : mainState?.favicon ? (
            <img src={mainState.favicon} alt="" className="w-3.5 h-3.5 shrink-0 object-contain rounded-sm" />
          ) : (
            <IconGlyph name={parentWeb.icon} size={12} style={{ color: parentWeb.color }} className="shrink-0" />
          )}
          <span className="truncate">{parentWeb.name}</span>
          {isMainActive && (
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: parentWeb.color }} />
          )}
        </button>

        {subTabs.map((tab) => {
          const isActive = activeTabId === tab.id;
          const st = webStates[tab.id];
          const title = st?.title || tab.title || parentWeb.name;

          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              title={`${title}\n${st?.url || tab.url}\n(${L('Clic central para cerrar', 'Middle-click to close')})`}
              className={`group h-[23px] pl-2.5 pr-1 flex items-center gap-1.5 text-[11px] max-w-[210px] shrink-0 cursor-pointer ${
                isActive ? 'exp-tab-active font-semibold' : 'exp-tab'
              }`}
            >
              {st?.loading ? (
                <Loader2 size={11} className="animate-spin shrink-0" style={{ color: parentWeb.color }} />
              ) : st?.favicon || tab.favicon ? (
                <img src={st?.favicon || tab.favicon} alt="" className="w-3.5 h-3.5 shrink-0 object-contain rounded-sm" />
              ) : (
                <IconGlyph name={parentWeb.icon} size={11} style={{ color: parentWeb.color }} className="shrink-0" />
              )}
              <span className="truncate">{title}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
                title={L('Cerrar pestaña (Ctrl+W)', 'Close tab (Ctrl+W)')}
                className="w-4 h-4 rounded flex items-center justify-center opacity-60 group-hover:opacity-100 hover:bg-red-600 hover:text-white shrink-0"
              >
                <X size={10} />
              </button>
            </div>
          );
        })}

        <button
          onClick={onOpenNewTab}
          title={L(`Abrir nueva pestaña de ${parentWeb.name} (Ctrl+T)`, `Open new ${parentWeb.name} tab (Ctrl+T)`)}
          className="exp-btn h-[22px] w-[22px] flex items-center justify-center shrink-0"
        >
          <Plus size={12} />
        </button>
      </div>
    );
  }

  return (
    <div
      className="h-[28px] shrink-0 px-1.5 pt-1 flex items-end gap-0.5 overflow-x-auto border-b"
      style={{
        backgroundColor: 'var(--bg-topbar)',
        borderColor: 'var(--bevel-mid-dark)',
      }}
    >
      {/* Main pinned platform tab */}
      <button
        onClick={() => onSelectTab(parentWeb.id)}
        title={`${parentWeb.name} (${L('Principal', 'Main')})`}
        className={`h-[23px] px-2.5 flex items-center gap-1.5 text-[11px] max-w-[180px] shrink-0 cursor-pointer ${
          isMainActive ? 'win-tab-active font-bold h-[24px] -mb-px' : 'win-tab'
        }`}
      >
        {mainState?.loading ? (
          <Loader2 size={11} className="animate-spin shrink-0" style={{ color: parentWeb.color }} />
        ) : mainState?.favicon ? (
          <img src={mainState.favicon} alt="" className="w-3.5 h-3.5 shrink-0 object-contain" />
        ) : (
          <IconGlyph name={parentWeb.icon} size={12} style={{ color: parentWeb.color }} className="shrink-0" />
        )}
        <span className="truncate">{parentWeb.name}</span>
      </button>

      {/* Dynamic sub-tabs (e.g. Suricata tickets, Wispro clients, etc.) */}
      {subTabs.map((tab) => {
        const isActive = activeTabId === tab.id;
        const st = webStates[tab.id];
        const title = st?.title || tab.title || parentWeb.name;

        return (
          <div
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onCloseTab(tab.id);
              }
            }}
            title={`${title}\n${st?.url || tab.url}\n(${L('Clic central para cerrar', 'Middle-click to close')})`}
            className={`group h-[23px] pl-2 pr-1 flex items-center gap-1.5 text-[11px] max-w-[200px] shrink-0 cursor-pointer ${
              isActive ? 'win-tab-active font-bold h-[24px] -mb-px' : 'win-tab'
            }`}
          >
            {st?.loading ? (
              <Loader2 size={11} className="animate-spin shrink-0" style={{ color: parentWeb.color }} />
            ) : st?.favicon || tab.favicon ? (
              <img src={st?.favicon || tab.favicon} alt="" className="w-3.5 h-3.5 shrink-0 object-contain" />
            ) : (
              <IconGlyph name={parentWeb.icon} size={11} style={{ color: parentWeb.color }} className="shrink-0" />
            )}
            <span className="truncate">{title}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(tab.id);
              }}
              title={L('Cerrar pestaña (Ctrl+W)', 'Close tab (Ctrl+W)')}
              className="w-4 h-4 flex items-center justify-center hover:bg-red-600 hover:text-white shrink-0"
            >
              <X size={10} />
            </button>
          </div>
        );
      })}

      {/* + Open new internal tab in this platform */}
      <button
        onClick={onOpenNewTab}
        title={L(`Abrir nueva pestaña de ${parentWeb.name} (Ctrl+T)`, `Open new ${parentWeb.name} tab (Ctrl+T)`)}
        className="win-btn h-[21px] w-[22px] mb-[1px] ml-0.5 flex items-center justify-center shrink-0"
      >
        <Plus size={12} />
      </button>
    </div>
  );
});
