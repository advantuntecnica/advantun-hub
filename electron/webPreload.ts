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

// Automatic credential capture: strict login-form classifier to prevent false positives on WiFi/router/settings forms
export interface LoginCaptureField {
  type?: string;
  value: string;
  autocomplete?: string;
  hint: string;
  trustedEdited: boolean;
  beforePassword?: boolean;
}

export interface LoginCaptureCandidate {
  url: string;
  title?: string;
  trigger: 'submit' | 'enter' | 'click';
  triggerButtonText?: string;
  triggerButtonType?: string;
  containerHint?: string;
  visiblePasswordInputs: LoginCaptureField[];
  visibleNonPasswordInputs: LoginCaptureField[];
  visibleTextareasCount: number;
  visibleSelectsCount: number;
  totalVisibleInputsCount: number;
  pendingStepUser?: string;
}

export interface LoginCaptureDecision {
  accept: boolean;
  isStepOneUserOnly?: boolean;
  reason: string;
  username: string;
  password: string;
}

const RX_NON_LOGIN_SECRET =
  /(^|[\s._\-:/])(wifi|wi-?fi|wlan|wireless|inal[aá]mbric|ssid|essid|bssid|wpa2?|wpa3|wep|psk|pre-?shared|passphrase|key[_\s-]?index|network[_\s-]?key|clave[_\s-]*(de[_\s-]*)?(la[_\s-]*)?(red|wi-?fi)|contrase[ñn]a[_\s-]*(de[_\s-]*)?(la[_\s-]*)?(red|wi-?fi)|pppoe|ppp\b|wan|lan|vlan|vpn|l2tp|pptp|ipsec|wireguard|openvpn|radius|snmp|community|tr-?069|cwmp|acs|sip|voip|smtp|imap|pop3|proxy|ddns|hotspot|guest|invitado|captive|api[_\s-]?key|apikey|secret[_\s-]?key|webhook|bot[_\s-]?token|bearer|ssh[_\s-]?key|private[_\s-]?key|cert|shared[_\s-]?secret|encryption|cipher|puk|sim[_\s-]?pin|otp|2fa|totp|mfa|verification|captcha|new[_\s-]?pass|confirm[_\s-]?pass|repeat[_\s-]?pass|old[_\s-]?pass|current[_\s-]?pin)/i;

const RX_NON_LOGIN_USER =
  /(^|[\s._\-:/])(ssid|essid|bssid|wifi|wi-?fi|wlan|wireless|network[_\s-]?name|nombre[_\s-]*(de[_\s-]*)?(la[_\s-]*)?red|channel|canal|bandwidth|ancho|frequency|frecuencia|mac\b|ip[_\s-]?addr|gateway|subnet|netmask|mask|dns|mtu|vlan|port|puerto|host(name)?|server|servidor|url|domain|dominio|router|device|equipo|pppoe|vpn|snmp|community|search|buscar|filter|filtrar|cliente|customer|razon|direccion|address|phone|telefono|ciudad|provincia|nota|note|comment|comentario|descrip|plan|tarifa|precio|monto)/i;

const RX_NON_LOGIN_BUTTON =
  /(^|\b)(guardar|save|aplicar|apply|actualizar|update|modificar|modify|cambiar|change|crear|create|agregar|add|a[ñn]adir|nuevo|new|eliminar|delete|borrar|remove|reiniciar|reboot|restart|reset|restablecer|restore|export|import|backup|descargar|download|subir|upload|probar|test|ping|buscar|search|filtrar|filter|desconectar|disconnect|cancelar|cancel)(\b|$)/i;

const RX_LOGIN_BUTTON =
  /(^|\b)(iniciar\s*sesi[oó]n|ingresar|entrar|acceder|log\s*in|login|logon|sign\s*in|signin|autenticar|authenticate|unlock|desbloquear)(\b|$)/i;

const RX_STEP_NEXT_BUTTON = /(^|\b)(continuar|continue|siguiente|next)(\b|$)/i;

const RX_NON_LOGIN_URL_OR_HEADING =
  /(^|[/#?&=_\s-])(wi-?fi|wlan|wireless|inal[aá]mbric|network|lan|wan|dhcp|dns|nat|firewall|routing|vlan|vpn|pppoe|qos|voip|tr-?069|snmp|system|settings|config(uration|uraci[oó]n)?|ajustes|preferencias|preferences|profile|perfil|change[-_\s]?pass|cambiar[-_\s]?contrase|password[-_\s]?change|register|signup|sign[-_\s]?up|registrarse|crear[-_\s]?cuenta|clients?|clientes?|customers?|subscribers?|contracts?|contratos?|plans?|planes?|tickets?|orders?|ordenes?|invoices?|facturas?|devices?|equipos?|users?\/(new|edit|create))([/#?&=_\s-]|$)/i;

const RX_LOGIN_CONTEXT =
  /(^|[/#?&=_\s-])(log\s*in|login|logon|sign\s*in|signin|auth|iniciar\s*sesi[oó]n|ingresar|acceder|entrar|session|sesi[oó]n)([/#?&=_\s-]|$)/i;

const RX_EXPLICIT_USER_HINT =
  /(^|[\s._\-:/])(user(name)?|usr|uname|login|logon|e-?mail|mail|correo|usuario|account|cuenta|dni|cuit|rut|uid|handle|member|operator|operador|admin)(\b|$)/i;

function extractUrlPathAndHash(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.pathname || ''}${u.search || ''}${u.hash || ''}`.toLowerCase();
  } catch {
    return rawUrl.toLowerCase();
  }
}

export function classifyLoginCaptureCandidate(candidate: LoginCaptureCandidate): LoginCaptureDecision {
  const url = (candidate.url || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    return { accept: false, reason: 'non-http-url', username: '', password: '' };
  }

  const btnText = (candidate.triggerButtonText || '').trim();
  const hasLoginBtn = btnText.length > 0 && RX_LOGIN_BUTTON.test(btnText);
  const hasNonLoginBtn = btnText.length > 0 && RX_NON_LOGIN_BUTTON.test(btnText);
  if (hasNonLoginBtn && !hasLoginBtn) {
    return { accept: false, reason: 'non-login-button', username: '', password: '' };
  }

  const urlPathHash = extractUrlPathAndHash(url);
  const urlHasLoginContext = RX_LOGIN_CONTEXT.test(urlPathHash);
  if (!urlHasLoginContext && RX_NON_LOGIN_URL_OR_HEADING.test(urlPathHash)) {
    return { accept: false, reason: 'non-login-url', username: '', password: '' };
  }

  const containerHint = (candidate.containerHint || '').toLowerCase();
  if (containerHint && RX_NON_LOGIN_URL_OR_HEADING.test(containerHint)) {
    return { accept: false, reason: 'non-login-heading', username: '', password: '' };
  }

  if (candidate.visibleTextareasCount > 0) {
    return { accept: false, reason: 'has-textarea', username: '', password: '' };
  }
  if (candidate.totalVisibleInputsCount > 3 || candidate.visibleSelectsCount > 2) {
    return { accept: false, reason: 'complex-form', username: '', password: '' };
  }

  const pwInputs = candidate.visiblePasswordInputs || [];

  // Silent two-step login support (step 1: username/email only — never prompts save bar)
  if (pwInputs.length === 0) {
    if (candidate.totalVisibleInputsCount <= 2 && candidate.visibleSelectsCount <= 1) {
      const userCandidates = (candidate.visibleNonPasswordInputs || []).filter((i) => {
        const t = (i.type || 'text').toLowerCase();
        const ac = (i.autocomplete || '').toLowerCase();
        if (!i.trustedEdited || !i.value.trim()) return false;
        if (t === 'search' || t === 'number' || t === 'url') return false;
        if (RX_NON_LOGIN_USER.test(i.hint || '')) return false;
        return t === 'email' || ac === 'username' || ac === 'email' || RX_EXPLICIT_USER_HINT.test(i.hint || '');
      });
      const stepContextOk =
        urlHasLoginContext ||
        hasLoginBtn ||
        RX_LOGIN_CONTEXT.test(containerHint) ||
        (btnText.length > 0 && RX_STEP_NEXT_BUTTON.test(btnText));
      if (userCandidates.length === 1 && stepContextOk) {
        return {
          accept: false,
          isStepOneUserOnly: true,
          reason: 'step-one-user',
          username: userCandidates[0].value.trim(),
          password: '',
        };
      }
    }
    return { accept: false, reason: 'no-password-input', username: '', password: '' };
  }

  // Reject password change, registration, dual-band WiFi (2.4GHz + 5GHz), etc.
  if (pwInputs.length !== 1) {
    return { accept: false, reason: 'multiple-password-inputs', username: '', password: '' };
  }

  const passInput = pwInputs[0];
  if (!passInput.value) {
    return { accept: false, reason: 'empty-password', username: '', password: '' };
  }
  if (!passInput.trustedEdited) {
    return { accept: false, reason: 'password-not-trusted-edited', username: '', password: '' };
  }

  const passAc = (passInput.autocomplete || '').toLowerCase();
  if (passAc.includes('new-password') || passAc.includes('one-time-code')) {
    return { accept: false, reason: 'non-login-password-autocomplete', username: '', password: '' };
  }

  if (RX_NON_LOGIN_SECRET.test(passInput.hint || '')) {
    return { accept: false, reason: 'non-login-secret-field', username: '', password: '' };
  }

  const safeNonPw = (candidate.visibleNonPasswordInputs || []).filter((i) => {
    const t = (i.type || 'text').toLowerCase();
    if (t === 'search' || t === 'number' || t === 'url') return false;
    return !RX_NON_LOGIN_USER.test(i.hint || '');
  });

  // Also reject if any visible non-password field is explicitly a WiFi/SSID/PPPoE/router config field
  if ((candidate.visibleNonPasswordInputs || []).some((i) => RX_NON_LOGIN_USER.test(i.hint || ''))) {
    const hasExplicitSsidOrNet = (candidate.visibleNonPasswordInputs || []).some((i) =>
      /(^|[\s._\-:/])(ssid|essid|bssid|wifi|wi-?fi|wlan|wireless|pppoe|snmp|vlan|channel|canal|gateway|netmask|subnet|dns|mtu|network[_\s-]?name|nombre[_\s-]*(de[_\s-]*)?(la[_\s-]*)?red)/i.test(
        i.hint || '',
      ),
    );
    if (hasExplicitSsidOrNet) {
      return { accept: false, reason: 'non-login-network-field', username: '', password: '' };
    }
  }

  const beforePw = safeNonPw.filter((i) => i.beforePassword && i.value.trim().length > 0);
  const explicitUser =
    beforePw.find((i) => {
      const t = (i.type || 'text').toLowerCase();
      const ac = (i.autocomplete || '').toLowerCase();
      return t === 'email' || ac === 'username' || ac === 'email' || RX_EXPLICIT_USER_HINT.test(i.hint || '');
    }) ||
    safeNonPw.find((i) => {
      const t = (i.type || 'text').toLowerCase();
      const ac = (i.autocomplete || '').toLowerCase();
      return (
        i.value.trim().length > 0 &&
        (t === 'email' || ac === 'username' || ac === 'email' || RX_EXPLICIT_USER_HINT.test(i.hint || ''))
      );
    });

  const pickedUser = explicitUser || beforePw[beforePw.length - 1] || null;
  const username = pickedUser ? pickedUser.value.trim() : (candidate.pendingStepUser || '').trim();

  return {
    accept: true,
    reason: 'login-form',
    username,
    password: passInput.value,
  };
}

try {
  const TRUSTED_EDIT_WINDOW_MS = 10 * 60 * 1000;
  const STEP_USER_TTL_MS = 90 * 1000;
  const trustedEditedAt = new WeakMap<HTMLInputElement, number>();
  let pendingStepUser: { host: string; username: string; at: number } | null = null;
  let lastClickedBtn: { text: string; type: string; at: number } | null = null;
  let lastSentSig = '';
  let lastSentAt = 0;

  const isVisibleElement = (el: HTMLElement): boolean => {
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const isVisibleInput = (el: HTMLInputElement): boolean => {
    if (el.disabled || el.readOnly) return false;
    const t = (el.type || 'text').toLowerCase();
    if (
      t === 'hidden' ||
      t === 'checkbox' ||
      t === 'radio' ||
      t === 'submit' ||
      t === 'button' ||
      t === 'reset' ||
      t === 'file' ||
      t === 'image' ||
      t === 'range' ||
      t === 'color'
    ) {
      return false;
    }
    return isVisibleElement(el);
  };

  const isRecentlyTrustedEdited = (el: HTMLInputElement): boolean => {
    const ts = trustedEditedAt.get(el);
    return typeof ts === 'number' && Date.now() - ts <= TRUSTED_EDIT_WINDOW_MS;
  };

  const getLabelTextForInput = (el: HTMLInputElement): string => {
    const parts: string[] = [];
    if (el.id) {
      try {
        const escaped = CSS.escape(el.id);
        const lbl = document.querySelector(`label[for="${escaped}"]`);
        if (lbl?.textContent) parts.push(lbl.textContent);
      } catch {
        // ignore invalid selector
      }
    }
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) parts.push(parentLabel.textContent);

    const td = el.closest('td');
    if (td?.previousElementSibling?.textContent) {
      const t = td.previousElementSibling.textContent.trim();
      if (t.length < 80) parts.push(t);
    }

    const prev = el.previousElementSibling;
    if (prev?.textContent) {
      const t = prev.textContent.trim();
      if (t.length < 60) parts.push(t);
    } else if (el.parentElement?.previousElementSibling?.textContent) {
      const t = el.parentElement.previousElementSibling.textContent.trim();
      if (t.length < 60) parts.push(t);
    }

    const legend = el.closest('fieldset')?.querySelector('legend');
    if (legend?.textContent) {
      const t = legend.textContent.trim();
      if (t.length < 80) parts.push(t);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };

  const getInputSemanticHint = (el: HTMLInputElement): string => {
    return [
      el.name || '',
      el.id || '',
      el.placeholder || '',
      el.autocomplete || '',
      el.getAttribute('aria-label') || '',
      el.title || '',
      getLabelTextForInput(el),
    ]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  const getContainerHint = (scope: ParentNode): string => {
    const parts: string[] = [];
    if (scope instanceof HTMLElement) {
      if (scope.tagName === 'FORM') {
        const f = scope as HTMLFormElement;
        parts.push(f.id || '', f.name || '', f.className || '', f.getAttribute('action') || '');
      }
      const headings = scope.querySelectorAll('h1, h2, h3, legend, [role="heading"]');
      headings.forEach((h) => {
        if (h instanceof HTMLElement && h.textContent) {
          const t = h.textContent.trim();
          if (t.length <= 80) parts.push(t);
        }
      });
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
  };

  const resolveFormScope = (originEl: Element | null): ParentNode | null => {
    if (!originEl) return null;
    const form = originEl.closest('form');
    if (form) return form;

    // SPA / router pages without <form>: climb to nearest compact container with exactly 1 visible password input
    let cur: HTMLElement | null = originEl instanceof HTMLElement ? originEl : originEl.parentElement;
    let bestSinglePwScope: HTMLElement | null = null;
    while (cur && cur !== document.documentElement) {
      const visibleInputs = Array.from(cur.querySelectorAll('input')).filter(isVisibleInput);
      const pwCount = visibleInputs.filter((i) => (i.type || '').toLowerCase() === 'password').length;
      if (pwCount > 1 || visibleInputs.length > 5) {
        break;
      }
      if (pwCount === 1) {
        bestSinglePwScope = cur;
      }
      cur = cur.parentElement;
    }
    if (bestSinglePwScope) return bestSinglePwScope;

    if (document.body) {
      const bodyInputs = Array.from(document.body.querySelectorAll('input')).filter(isVisibleInput);
      if (bodyInputs.length <= 3) return document.body;
    }
    return null;
  };

  const getButtonText = (el: HTMLElement): string => {
    return `${el.textContent || ''} ${(el as HTMLInputElement).value || ''} ${el.getAttribute('aria-label') || ''}`
      .replace(/\s+/g, ' ')
      .trim();
  };

  const emitCapture = (
    originEl: Element | null,
    trigger: 'submit' | 'enter' | 'click',
    triggerButtonText = '',
    triggerButtonType = '',
  ) => {
    const scope = resolveFormScope(originEl);
    if (!scope) return;

    const url = window.location?.href || '';
    const host = (window.location?.hostname || '').toLowerCase();
    const visibleInputs = Array.from(scope.querySelectorAll('input')).filter(isVisibleInput);
    const visibleTextareasCount = Array.from(scope.querySelectorAll('textarea')).filter((t) =>
      isVisibleElement(t),
    ).length;
    const visibleSelectsCount = Array.from(scope.querySelectorAll('select')).filter((s) =>
      isVisibleElement(s),
    ).length;

    const firstPwIdx = visibleInputs.findIndex((i) => (i.type || '').toLowerCase() === 'password');
    const visiblePasswordInputs: LoginCaptureField[] = [];
    const visibleNonPasswordInputs: LoginCaptureField[] = [];

    visibleInputs.forEach((inp, idx) => {
      const t = (inp.type || 'text').toLowerCase();
      const field: LoginCaptureField = {
        type: t,
        value: inp.value,
        autocomplete: inp.autocomplete || '',
        hint: getInputSemanticHint(inp),
        trustedEdited: isRecentlyTrustedEdited(inp),
        beforePassword: firstPwIdx >= 0 && idx < firstPwIdx,
      };
      if (t === 'password') {
        visiblePasswordInputs.push(field);
      } else {
        visibleNonPasswordInputs.push(field);
      }
    });

    const activeStepUser =
      pendingStepUser &&
      pendingStepUser.host === host &&
      Date.now() - pendingStepUser.at <= STEP_USER_TTL_MS
        ? pendingStepUser.username
        : '';

    const decision = classifyLoginCaptureCandidate({
      url,
      title: document.title || host,
      trigger,
      triggerButtonText,
      triggerButtonType,
      containerHint: getContainerHint(scope),
      visiblePasswordInputs,
      visibleNonPasswordInputs,
      visibleTextareasCount,
      visibleSelectsCount,
      totalVisibleInputsCount: visibleInputs.length,
      pendingStepUser: activeStepUser,
    });

    if (decision.isStepOneUserOnly && decision.username) {
      pendingStepUser = { host, username: decision.username, at: Date.now() };
      return;
    }

    if (!decision.accept || !decision.password) return;

    const sig = `${host}|${decision.username}|${decision.password}`;
    const now = Date.now();
    if (sig === lastSentSig && now - lastSentAt < 4000) return;
    lastSentSig = sig;
    lastSentAt = now;
    pendingStepUser = null;

    ipcRenderer.send('web:credential-captured', {
      url,
      title: document.title || host,
      username: decision.username.slice(0, 200),
      password: decision.password.slice(0, 300),
    });
  };

  window.addEventListener(
    'input',
    (ev) => {
      if (!ev.isTrusted) return;
      const target = ev.target as HTMLInputElement | null;
      if (!target || target.tagName !== 'INPUT') return;
      trustedEditedAt.set(target, Date.now());
    },
    true,
  );

  window.addEventListener(
    'keydown',
    (ev) => {
      if (!ev.isTrusted) return;
      const target = ev.target as HTMLInputElement | null;
      if (!target || target.tagName !== 'INPUT') return;
      if (ev.key === 'Backspace' || ev.key === 'Delete' || ev.key.length === 1) {
        trustedEditedAt.set(target, Date.now());
      }
      if (ev.key === 'Enter') {
        emitCapture(target, 'enter');
      }
    },
    true,
  );

  window.addEventListener(
    'submit',
    (ev) => {
      const form = ev.target as HTMLFormElement | null;
      if (!form) return;
      const submitter = (ev as SubmitEvent).submitter as HTMLElement | null;
      let btnText = '';
      let btnType = '';
      if (submitter) {
        btnText = getButtonText(submitter);
        btnType = (submitter as HTMLButtonElement).type || '';
      } else if (lastClickedBtn && Date.now() - lastClickedBtn.at <= 600) {
        btnText = lastClickedBtn.text;
        btnType = lastClickedBtn.type;
      }
      emitCapture(form, 'submit', btnText, btnType);
    },
    true,
  );

  window.addEventListener(
    'click',
    (ev) => {
      if (!ev.isTrusted) return;
      const el = (ev.target as HTMLElement | null)?.closest(
        'button, input[type="submit"], [role="button"]',
      ) as HTMLElement | null;
      if (!el) return;
      const text = getButtonText(el);
      const btnType = ((el as HTMLButtonElement).type || '').toLowerCase();
      lastClickedBtn = { text, type: btnType, at: Date.now() };

      const hasNonLogin = RX_NON_LOGIN_BUTTON.test(text);
      const hasLogin = RX_LOGIN_BUTTON.test(text);
      if (hasNonLogin && !hasLogin) return;

      const isRelevantClick =
        hasLogin ||
        btnType === 'submit' ||
        (!hasNonLogin && RX_STEP_NEXT_BUTTON.test(text));
      if (!isRelevantClick) return;

      emitCapture(el, 'click', text, btnType);
    },
    true,
  );
} catch {
  // ignore
}
