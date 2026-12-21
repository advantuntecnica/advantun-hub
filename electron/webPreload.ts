import { ipcRenderer, webFrame } from 'electron';

// Bridge native web Notification events dispatched from the page's main world safely to Electron Main
window.addEventListener('__adv_hub_notif__', (ev: Event) => {
  const detail = (ev as CustomEvent<{ title?: string; body?: string }>).detail;
  if (detail) {
    ipcRenderer.send('web:native-notification', {
      title: String(detail.title || ''),
      body: String(detail.body || ''),
    });
  }
});

// Bridge platform-specific interpreted notifications (SuricataCX chat messages, Ordy modifications)
window.addEventListener('__adv_hub_platform_notif__', (ev: Event) => {
  const d = (ev as CustomEvent<Record<string, unknown>>).detail;
  if (!d || (d.platform !== 'suricata' && d.platform !== 'ordy')) return;
  const countNum = typeof d.count === 'number' && Number.isFinite(d.count) ? Math.max(1, Math.min(50, Math.round(d.count))) : 1;
  ipcRenderer.send('web:platform-notification', {
    platform: d.platform,
    kind: String(d.kind || 'update').slice(0, 40),
    title: String(d.title || '').slice(0, 120),
    body: d.body ? String(d.body).slice(0, 200) : undefined,
    count: countNum,
    section: d.section ? String(d.section).slice(0, 80) : undefined,
    inOpenView: Boolean(d.inOpenView),
  });
});

// Pre-boot Visibility & Active-Presence Spoof for NetMon so it NEVER pauses/throttles in background
try {
  const host = (window.location?.hostname || '').toLowerCase();
  if (host.includes('netmon')) {
    const earlyKeepActiveScript = `
      (() => {
        if (window.__advHubAlwaysActivePatched) return;
        window.__advHubAlwaysActivePatched = true;
        try {
          Object.defineProperty(Document.prototype, 'hidden', { get: () => false, configurable: true });
          Object.defineProperty(Document.prototype, 'visibilityState', { get: () => 'visible', configurable: true });
          Object.defineProperty(Document.prototype, 'webkitHidden', { get: () => false, configurable: true });
          Object.defineProperty(Document.prototype, 'webkitVisibilityState', { get: () => 'visible', configurable: true });
          Document.prototype.hasFocus = function () { return true; };
        } catch (_) {}

        try {
          const blocked = new Set(['visibilitychange', 'webkitvisibilitychange', 'pagehide', 'freeze']);
          const origDocAdd = Document.prototype.addEventListener;
          Document.prototype.addEventListener = function (type, listener, options) {
            if (typeof type === 'string' && blocked.has(type.toLowerCase())) return;
            return origDocAdd.call(this, type, listener, options);
          };
          const origWinAdd = window.addEventListener;
          window.addEventListener = function (type, listener, options) {
            if (typeof type === 'string' && blocked.has(type.toLowerCase())) return;
            return origWinAdd.call(this, type, listener, options);
          };
        } catch (_) {}

        try {
          if (!window.__advHubKeepAliveHeartbeat) {
            window.__advHubKeepAliveHeartbeat = window.setInterval(() => {
              try {
                const target = document.body || document.documentElement;
                if (target) {
                  target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: false, clientX: 2, clientY: 2 }));
                }
              } catch (_) {}
            }, 35000);
          }
        } catch (_) {}
      })();
    `;
    webFrame.executeJavaScript(earlyKeepActiveScript, true).catch(() => {});
  }
} catch {
  // ignore
}

// Automatic credential capture: detect user-typed username/password on submit / Enter / login button click
try {
  let userEditedCred = false;
  let lastSentSig = '';
  let lastSentAt = 0;

  const isVisibleInput = (el: HTMLInputElement): boolean => {
    if (el.disabled || el.type === 'hidden') return false;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  };

  const looksLikeUserInput = (el: HTMLInputElement): boolean => {
    const t = (el.type || 'text').toLowerCase();
    if (t === 'email') return true;
    if (t !== 'text' && t !== 'tel') return false;
    const hint = `${el.name} ${el.id} ${el.placeholder} ${el.autocomplete}`.toLowerCase();
    return /user|login|email|mail|account|usuario|correo|dni|cuit|rut|uid|handle|member|operator|admin/.test(hint);
  };

  const collectCredentials = (scopeRoot?: ParentNode | null): { username: string; password: string } | null => {
    const root: ParentNode = scopeRoot || document;
    const allInputs = Array.from(root.querySelectorAll('input')).filter(isVisibleInput);
    const passInput = allInputs.find((i) => i.type.toLowerCase() === 'password' && i.value.length > 0);
    let userInput = allInputs.find((i) => looksLikeUserInput(i) && i.value.trim().length > 0);
    if (!userInput && passInput) {
      const idx = allInputs.indexOf(passInput);
      for (let j = idx - 1; j >= 0; j--) {
        const cand = allInputs[j];
        const t = (cand.type || 'text').toLowerCase();
        if ((t === 'text' || t === 'email' || t === 'tel') && cand.value.trim().length > 0) {
          userInput = cand;
          break;
        }
      }
    }
    const username = userInput ? userInput.value.trim() : '';
    const password = passInput ? passInput.value : '';
    if (!username && !password) return null;
    // Require at least a password OR a recognized login/email input inside a form that has a password/login context
    if (!password && !root.querySelector('input[type="password"]')) {
      const hint = userInput ? `${userInput.name} ${userInput.id} ${userInput.autocomplete}`.toLowerCase() : '';
      if (!/username|login|email|usuario|current-password/.test(hint)) return null;
    }
    return { username, password };
  };

  const emitCapture = (scopeRoot?: ParentNode | null) => {
    if (!userEditedCred) return;
    const url = window.location?.href || '';
    if (!/^https?:\/\//i.test(url)) return;
    const creds = collectCredentials(scopeRoot) || collectCredentials(document);
    if (!creds) return;
    const sig = `${window.location.hostname}|${creds.username}|${creds.password}`;
    const now = Date.now();
    if (sig === lastSentSig && now - lastSentAt < 4000) return;
    lastSentSig = sig;
    lastSentAt = now;
    userEditedCred = false;
    ipcRenderer.send('web:credential-captured', {
      url,
      title: document.title || window.location.hostname,
      username: creds.username.slice(0, 200),
      password: creds.password.slice(0, 300),
    });
  };

  window.addEventListener(
    'input',
    (ev) => {
      const target = ev.target as HTMLInputElement | null;
      if (!target || target.tagName !== 'INPUT') return;
      if (target.type.toLowerCase() === 'password' || looksLikeUserInput(target)) {
        userEditedCred = true;
      }
    },
    true,
  );

  window.addEventListener(
    'submit',
    (ev) => {
      const form = ev.target as HTMLFormElement | null;
      emitCapture(form);
    },
    true,
  );

  window.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key !== 'Enter') return;
      const target = ev.target as HTMLInputElement | null;
      if (!target || target.tagName !== 'INPUT') return;
      if (target.type.toLowerCase() === 'password' || looksLikeUserInput(target)) {
        emitCapture(target.form || document);
      }
    },
    true,
  );

  window.addEventListener(
    'click',
    (ev) => {
      if (!userEditedCred) return;
      const el = (ev.target as HTMLElement | null)?.closest('button, input[type="submit"], [role="button"]') as HTMLElement | null;
      if (!el) return;
      const text = `${el.textContent || ''} ${(el as HTMLInputElement).value || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
      const isSubmitBtn =
        (el as HTMLButtonElement).type === 'submit' ||
        /iniciar|ingresar|entrar|acceder|login|log in|sign in|continuar|siguiente|next|submit|conectar/.test(text);
      if (isSubmitBtn) {
        emitCapture(el.closest('form') || document);
      }
    },
    true,
  );
} catch {
  // ignore
}
