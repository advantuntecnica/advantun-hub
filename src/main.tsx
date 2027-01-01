import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode');
const winId = params.get('winId') || '';
const isCompanionMode = mode === 'companion';
const isVaultPopupMode = mode === 'vault-popup';
const isNetmonPopupMode = mode === 'netmon-popup';
const isRemindersPopupMode = mode === 'reminders-popup';
const isSecondaryMode = mode === 'secondary' && Boolean(winId);

if (isCompanionMode || isVaultPopupMode || isNetmonPopupMode || isRemindersPopupMode) {
  document.documentElement.classList.add('companion-mode');
}

// Dynamic route-level code splitting: popup, companion, and secondary windows
// ONLY load their own lightweight chunk instead of parsing the full main App bundle.
const LazyApp = lazy(() => import('./App'));
const LazyCompanion = lazy(() =>
  import('./components/CompanionOverlay').then((m) => ({ default: m.CompanionOverlay })),
);
const LazyVaultPopup = lazy(() =>
  import('./components/VaultPopup').then((m) => ({ default: m.VaultPopup })),
);
const LazyNetMonPopup = lazy(() =>
  import('./components/NetMonPopup').then((m) => ({ default: m.NetMonPopup })),
);
const LazyRemindersPopup = lazy(() =>
  import('./components/RemindersPopup').then((m) => ({ default: m.RemindersPopup })),
);
const LazySecondaryWindow = lazy(() =>
  import('./components/SecondaryWindow').then((m) => ({ default: m.SecondaryWindow })),
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {isCompanionMode ? (
        <LazyCompanion />
      ) : isVaultPopupMode ? (
        <LazyVaultPopup />
      ) : isNetmonPopupMode ? (
        <LazyNetMonPopup />
      ) : isRemindersPopupMode ? (
        <LazyRemindersPopup />
      ) : isSecondaryMode ? (
        <LazySecondaryWindow windowId={winId} />
      ) : (
        <LazyApp />
      )}
    </Suspense>
  </React.StrictMode>,
);
