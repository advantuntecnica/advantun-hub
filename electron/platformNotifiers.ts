/**
 * Detectores específicos de notificaciones para plataformas web embebidas:
 *  - SuricataCX (advantun.suricata.cloud): mensajes entrantes en el chat de un ticket
 *    (chat abierto, lista de tickets con contador/preview, y frames WebSocket).
 *  - Ordy (ordy.advantun.com): cualquier modificación en Panel de tareas, Calendario / Agenda,
 *    Clientes, Pendientes, Stock y Almacén u otros apartados (red fetch/XHR, WebSocket/SSE y DOM estable).
 *
 * Cada script corre en el MAIN WORLD de la página (inyectado por ViewManager en dom-ready /
 * did-finish-load / did-navigate-in-page) y despacha un CustomEvent '__adv_hub_platform_notif__'
 * que electron/webPreload.ts reenvía de forma segura al proceso Main vía IPC.
 *
 * Nota sobre sandboxed preload: en Electron con sandbox:true el preload no puede hacer require()
 * de módulos locales arbitrarios; por eso webPreload.ts actúa solo como puente IPC ligero y
 * ViewManager inyecta estos scripts directamente con webContents.executeJavaScript().
 */

export type NotifierPlatform = 'suricata' | 'ordy';

export function detectNotifierPlatform(webId: string, url: string): NotifierPlatform | null {
  const id = (webId || '').toLowerCase();
  const rawUrl = (url || '').toLowerCase();
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    host = rawUrl;
  }

  if (id === 'suricata' || host.includes('suricata')) {
    return 'suricata';
  }
  if (id === 'ordy' || host.includes('ordy.advantun.com') || host.startsWith('ordy.')) {
    return 'ordy';
  }
  return null;
}

const SURICATA_NOTIFIER_SCRIPT = String.raw`
(() => {
  if (window.__advHubPlatformNotifier === 'suricata') return;
  window.__advHubPlatformNotifier = 'suricata';

  const LOG = (...args) => {
    try { console.debug('[AdvHub notif][Suricata]', ...args); } catch (_) {}
  };

  const normalizeText = (raw) =>
    String(raw || '')
      .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/gi, '')
      .replace(/\b\d+\s*(s|seg|sec|m|min|h|hr|hs|d)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

  const recentKeys = new Map();
  const isDuplicate = (key, ttlMs = 12000) => {
    const now = Date.now();
    for (const [k, ts] of recentKeys.entries()) {
      if (now - ts > 30000) recentKeys.delete(k);
    }
    const prev = recentKeys.get(key);
    if (prev && now - prev < ttlMs) return true;
    recentKeys.set(key, now);
    return false;
  };

  const emitNotif = (payload) => {
    try {
      LOG('emit', payload);
      window.dispatchEvent(new CustomEvent('__adv_hub_platform_notif__', { detail: payload }));
    } catch (_) {}
  };

  let lastHref = location.href;
  let ignoreDomUntil = Date.now() + 3000;
  const seenChatKeys = new Set();

  const checkRouteChange = () => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      ignoreDomUntil = Date.now() + 3000;
      seenChatKeys.clear();
      LOG('route changed -> grace 3s', lastHref);
    }
  };
  window.setInterval(checkRouteChange, 1000);

  const OUTGOING_RE = /\b(out(going|bound)?|sent|from-?me|is-?me|mine|own|self|agent|operator|advisor|asesor|me-message|msg-out|message-out)\b/i;
  const INCOMING_RE = /\b(in(coming|bound)?|received|from-?(customer|client|contact)|customer|client|cliente|contact|contacto|visitor|guest|lead|msg-in|message-in)\b/i;
  const CHAT_CONTAINER_RE = /chat|conversation|messages|thread|ticket|inbox|timeline|mensajes/i;
  const MSG_SELECTOR = '[data-message-id],[data-testid*="message" i],[class*="message" i],[class*="msg" i],[class*="bubble" i],[role="listitem"]';

  const getAttrBlob = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const cls = typeof el.className === 'string' ? el.className : '';
    const id = el.id || '';
    const testId = el.getAttribute('data-testid') || '';
    const dir = el.getAttribute('data-direction') || el.getAttribute('data-from') || el.getAttribute('data-sender') || el.getAttribute('data-author') || '';
    const aria = el.getAttribute('aria-label') || '';
    return (cls + ' ' + id + ' ' + testId + ' ' + dir + ' ' + aria).trim();
  };

  const findChatContainer = (el) => {
    let cur = el ? el.parentElement : null;
    let depth = 0;
    while (cur && depth < 12) {
      const blob = getAttrBlob(cur);
      if (CHAT_CONTAINER_RE.test(blob)) {
        const r = cur.getBoundingClientRect();
        if (r.width > 180 && r.height > 120) return cur;
      }
      cur = cur.parentElement;
      depth++;
    }
    return null;
  };

  const classifyDirection = (el, container) => {
    let cur = el;
    for (let i = 0; i < 6 && cur && cur !== container; i++) {
      const blob = getAttrBlob(cur);
      if (OUTGOING_RE.test(blob)) return 'out';
      if (INCOMING_RE.test(blob)) return 'in';
      cur = cur.parentElement;
    }
    // Check double-check / read receipt icons typical of outgoing agent messages
    if (el.querySelector('[data-icon*="check-double" i], [class*="double-check" i], [class*="read-receipt" i]')) {
      return 'out';
    }
    // Positional fallback: bubble center relative to chat container center
    if (container) {
      const cr = container.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (cr.width > 200 && er.width > 10 && er.width < cr.width * 0.82) {
        const elCenter = er.left + er.width / 2;
        const contCenter = cr.left + cr.width / 2;
        if (elCenter > contCenter + cr.width * 0.08) return 'out';
        if (elCenter < contCenter - cr.width * 0.08) return 'in';
      }
    }
    return 'unknown';
  };

  const isVisible = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const extractMessageText = (el) => {
    const raw = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const norm = normalizeText(raw);
    if (!norm || norm.length < 2) return '';
    if (/^(escribiendo|typing|en l[ií]nea|online|hoy|ayer|today|yesterday)$/i.test(norm)) return '';
    return raw.slice(0, 120);
  };

  // 1) MutationObserver para mensajes entrantes en el chat abierto
  const seedInitialMessages = () => {
    try {
      document.querySelectorAll(MSG_SELECTOR).forEach((el) => {
        const txt = normalizeText(el.textContent || '');
        if (txt) seenChatKeys.add(txt.slice(0, 100));
      });
    } catch (_) {}
  };
  if (document.body) seedInitialMessages();

  const observer = new MutationObserver((mutations) => {
    checkRouteChange();
    const candidates = new Set();
    for (const m of mutations) {
      if (m.type !== 'childList' || !m.addedNodes.length) continue;
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches && node.matches(MSG_SELECTOR)) {
          candidates.add(node);
        }
        if (node.querySelectorAll) {
          node.querySelectorAll(MSG_SELECTOR).forEach((child) => candidates.add(child));
        }
      }
    }
    if (candidates.size === 0) return;

    // Keep only leaf message elements (not parent wrappers containing other messages)
    const leafMsgs = Array.from(candidates).filter((el) => {
      for (const other of candidates) {
        if (other !== el && el.contains(other)) return false;
      }
      return isVisible(el);
    });

    if (leafMsgs.length === 0) return;

    // Anti-historial: si llegan > 5 mensajes de golpe o estamos en ventana de gracia, solo seedear
    if (Date.now() < ignoreDomUntil || leafMsgs.length > 5) {
      for (const el of leafMsgs) {
        const k = normalizeText(el.textContent || '').slice(0, 100);
        if (k) seenChatKeys.add(k);
      }
      return;
    }

    for (const el of leafMsgs) {
      const container = findChatContainer(el);
      if (!container) continue;
      const dir = classifyDirection(el, container);
      if (dir !== 'in') continue;

      const text = extractMessageText(el);
      if (!text) continue;
      const key = 'chat:' + normalizeText(text).slice(0, 90);
      if (seenChatKeys.has(key) || isDuplicate(key)) continue;
      seenChatKeys.add(key);

      emitNotif({
        platform: 'suricata',
        kind: 'chat-message',
        title: 'Nuevo mensaje en ticket (SuricataCX)',
        body: text,
        count: 1,
        section: 'Chat de ticket',
        inOpenView: document.visibilityState === 'visible' && document.hasFocus(),
      });
    }
  });

  const attachObserver = () => {
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    } else {
      window.setTimeout(attachObserver, 500);
    }
  };
  attachObserver();

  // 2) Monitor ligero de la lista de tickets (contadores no leídos que incrementan)
  const ticketBadgeMap = new Map();
  let ticketListSeeded = false;
  const TICKET_ROW_SEL = '[class*="ticket" i], [class*="conversation" i], [class*="chat-item" i], [class*="inbox" i] li, [role="listitem"]';
  const BADGE_SEL = '[class*="badge" i], [class*="unread" i], [class*="count" i]';

  window.setInterval(() => {
    try {
      const rows = document.querySelectorAll(TICKET_ROW_SEL);
      if (!rows.length) return;
      const currentSeen = new Set();
      let newCount = 0;
      let latestBody = '';

      rows.forEach((row, idx) => {
        if (!isVisible(row)) return;
        const badge = row.querySelector(BADGE_SEL);
        if (!badge || !isVisible(badge)) return;
        const numMatch = /^(\d{1,3})\+?$/.exec((badge.textContent || '').trim());
        if (!numMatch) return;
        const count = Number(numMatch[1]);
        if (count <= 0 || count > 200) return;

        const rowId = row.getAttribute('data-id') || row.getAttribute('data-ticket-id') || row.id || ('row-' + idx + '-' + normalizeText(row.textContent || '').slice(0, 32));
        currentSeen.add(rowId);
        const prev = ticketBadgeMap.get(rowId) || 0;
        ticketBadgeMap.set(rowId, count);

        if (ticketListSeeded && count > prev) {
          const diff = count - prev;
          const preview = (row.innerText || row.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 105);
          const dedupKey = 'ticket:' + normalizeText(preview).slice(0, 80);
          if (!isDuplicate(dedupKey, 8000)) {
            newCount += diff;
            latestBody = preview;
          }
        }
      });

      for (const oldId of Array.from(ticketBadgeMap.keys())) {
        if (!currentSeen.has(oldId)) ticketBadgeMap.delete(oldId);
      }
      ticketListSeeded = true;

      if (newCount > 0) {
        emitNotif({
          platform: 'suricata',
          kind: 'chat-message',
          title: newCount === 1 ? 'Nuevo mensaje en ticket (SuricataCX)' : newCount + ' mensajes nuevos en tickets (SuricataCX)',
          body: latestBody || 'Mensaje recibido en la bandeja de tickets',
          count: newCount,
          section: 'Bandeja de tickets',
          inOpenView: false,
        });
      }
    } catch (_) {}
  }, 3000);

  // 3) Hook de WebSocket (incluye tramas Socket.IO '42[...]')
  const IGNORE_WS_EVENTS = /^(ping|pong|typing|presence|ack|read|delivered|status|heartbeat|keepalive)$/i;
  const inspectWsObject = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      for (const item of obj) inspectWsObject(item);
      return;
    }
    const evType = String(obj.event || obj.type || obj.action || '');
    if (evType && IGNORE_WS_EVENTS.test(evType)) return;

    const textRaw = obj.text || obj.body || obj.message || obj.msg || obj.content;
    const text = typeof textRaw === 'string' ? textRaw.trim() : '';
    if (text && text.length >= 2) {
      const dirVal = String(obj.direction || obj.sender_type || obj.senderType || obj.author_type || obj.role || '').toLowerCase();
      const isOut =
        obj.fromMe === true ||
        obj.from_me === true ||
        obj.outgoing === true ||
        /^(out|outgoing|outbound|sent|agent|operator|bot|system)$/.test(dirVal);
      const isIn =
        obj.fromMe === false ||
        obj.from_me === false ||
        obj.inbound === true ||
        /^(in|incoming|inbound|received|customer|client|contact|visitor|guest)$/.test(dirVal);

      if (isIn && !isOut) {
        const sender = String(obj.senderName || obj.fromName || obj.customerName || obj.contactName || obj.author || obj.from || '').trim();
        const key = 'chat:' + normalizeText(text).slice(0, 90);
        if (!isDuplicate(key)) {
          emitNotif({
            platform: 'suricata',
            kind: 'chat-message',
            title: sender ? 'Mensaje de ' + sender.slice(0, 40) + ' (SuricataCX)' : 'Nuevo mensaje en ticket (SuricataCX)',
            body: text.slice(0, 115),
            count: 1,
            section: 'Chat de ticket',
            inOpenView: document.visibilityState === 'visible' && document.hasFocus(),
          });
        }
        return;
      }
    }

    // Recurse into common nested containers
    if (obj.data && typeof obj.data === 'object') inspectWsObject(obj.data);
    if (obj.payload && typeof obj.payload === 'object') inspectWsObject(obj.payload);
  };

  const handleWsFrame = (data) => {
    if (typeof data !== 'string' || data.length < 6) return;
    let jsonStr = data.trim();
    // Socket.IO v3/v4 event packet: 42["event", {...}]
    const sioMatch = /^\d+(\[[\s\S]*\]|\{[\s\S]*\})$/.exec(jsonStr);
    if (sioMatch) jsonStr = sioMatch[1];
    if (jsonStr[0] !== '{' && jsonStr[0] !== '[') return;
    try {
      const parsed = JSON.parse(jsonStr);
      inspectWsObject(parsed);
    } catch (_) {}
  };

  try {
    const NativeWS = window.WebSocket;
    if (NativeWS && !NativeWS.__advHubPatched) {
      const PatchedWS = function (url, protocols) {
        const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
        try {
          ws.addEventListener('message', (ev) => handleWsFrame(ev.data));
        } catch (_) {}
        return ws;
      };
      PatchedWS.prototype = NativeWS.prototype;
      PatchedWS.CONNECTING = NativeWS.CONNECTING;
      PatchedWS.OPEN = NativeWS.OPEN;
      PatchedWS.CLOSING = NativeWS.CLOSING;
      PatchedWS.CLOSED = NativeWS.CLOSED;
      PatchedWS.__advHubPatched = true;
      window.WebSocket = PatchedWS;
    }
  } catch (_) {}

  LOG('SuricataCX notifier initialized');
})();
`;

const ORDY_NOTIFIER_SCRIPT = String.raw`
(() => {
  if (window.__advHubPlatformNotifier === 'ordy') return;
  window.__advHubPlatformNotifier = 'ordy';

  const LOG = (...args) => {
    try { console.debug('[AdvHub notif][Ordy]', ...args); } catch (_) {}
  };

  const djb2 = (str) => {
    let h = 5381;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) + h) ^ str.charCodeAt(i);
    }
    return (h >>> 0).toString(36);
  };

  const classifySection = (rawHint) => {
    const hay = String(rawHint || '').toLowerCase();
    if (/calendar|calendario|agenda|schedule|cita|turno/.test(hay)) return 'Calendario / Agenda';
    if (/client|cliente|customer|abonado/.test(hay)) return 'Clientes';
    if (/pendient|pending|backlog|por[-_ ]?hacer/.test(hay)) return 'Pendientes';
    if (/stock|almac[eé]n|inventar|warehouse|dep[oó]sito|material|producto/.test(hay)) return 'Stock y Almacén';
    if (/dashboard|panel|tarea|task|orden|order|board|kanban|inicio|home/.test(hay)) return 'Panel de tareas';
    return '';
  };

  const getCurrentSection = () => {
    const byUrl = classifySection(location.pathname + ' ' + location.hash);
    if (byUrl) return byUrl;
    try {
      const activeNav = document.querySelector(
        'nav a.active, aside a.active, [role="navigation"] [aria-current="page"], .sidebar .active, .router-link-active, [class*="sidebar" i] [class*="active" i]'
      );
      if (activeNav) {
        const navText = (activeNav.textContent || '').replace(/\s+/g, ' ').trim();
        const mapped = classifySection(navText);
        if (mapped) return mapped;
        if (navText && navText.length <= 40) return navText;
      }
    } catch (_) {}
    const byTitle = classifySection(document.title);
    if (byTitle) return byTitle;
    return 'Panel de tareas';
  };

  let lastUserInputAt = 0;
  const markUserInput = () => { lastUserInputAt = Date.now(); };
  window.addEventListener('pointerdown', markUserInput, true);
  window.addEventListener('keydown', markUserInput, true);
  window.addEventListener('submit', markUserInput, true);

  let lastHref = location.href;
  let ignoreDomUntil = Date.now() + 3000;

  // Cooldown / agrupación por sección (10 s)
  const sectionCooldown = new Map();
  const emitOrdyChange = (kind, section, summary, isOwnRecentAction) => {
    const sec = section || getCurrentSection();
    const curSec = getCurrentSection();
    const inOpenView = Boolean(
      sec === curSec &&
      document.visibilityState === 'visible' &&
      document.hasFocus() &&
      isOwnRecentAction
    );
    const now = Date.now();
    const entry = sectionCooldown.get(sec);
    if (entry && now - entry.lastSent < 10000) {
      entry.pendingCount += 1;
      return;
    }
    sectionCooldown.set(sec, { lastSent: now, pendingCount: 0 });
    const payload = {
      platform: 'ordy',
      kind,
      title: 'Ordy · ' + sec,
      body: summary || ('Modificación detectada en ' + sec),
      count: 1,
      section: sec,
      inOpenView,
    };
    LOG('emit', payload);
    try {
      window.dispatchEvent(new CustomEvent('__adv_hub_platform_notif__', { detail: payload }));
    } catch (_) {}
  };

  // 1) Red: fetch & XMLHttpRequest
  const IGNORE_URL_RE = /analytics|telemetry|heartbeat|health|ping|auth|login|refresh[-_]?token|logout|log(s)?\b|sockjs|hot-update|\.(js|css|png|jpg|jpeg|svg|woff2?|ico|map)(\?|$)/i;
  const VOLATILE_PARAMS = new Set(['_', 't', 'ts', 'timestamp', 'nocache', 'cb', 'v', 'r', 'rand', 'token', 'nonce']);

  const normalizeEndpointKey = (rawUrl) => {
    try {
      const u = new URL(rawUrl, location.href);
      if (IGNORE_URL_RE.test(u.pathname + u.search)) return null;
      const params = [];
      u.searchParams.forEach((val, key) => {
        if (!VOLATILE_PARAMS.has(key.toLowerCase())) {
          params.push(key + '=' + val);
        }
      });
      params.sort();
      return u.pathname + (params.length ? '?' + params.join('&') : '');
    } catch (_) {
      return null;
    }
  };

  const endpointHashes = new Map();
  const processNetworkResponse = (method, rawUrl, status, bodyText) => {
    if (status < 200 || status >= 300) return;
    const key = normalizeEndpointKey(rawUrl);
    if (!key) return;
    const upperMethod = String(method || 'GET').toUpperCase();
    const secFromUrl = classifySection(key) || getCurrentSection();
    const recentUser = Date.now() - lastUserInputAt < 4000;

    if (upperMethod === 'POST' || upperMethod === 'PUT' || upperMethod === 'PATCH' || upperMethod === 'DELETE') {
      emitOrdyChange('data-change', secFromUrl, 'Cambios guardados en ' + secFromUrl, recentUser);
      return;
    }

    if (upperMethod === 'GET' && typeof bodyText === 'string' && bodyText.length > 2 && bodyText.length < 512000) {
      const trimmed = bodyText.trim();
      if (trimmed[0] !== '{' && trimmed[0] !== '[') return;
      const hash = djb2(trimmed);
      const prevHash = endpointHashes.get(key);
      endpointHashes.set(key, hash);
      if (prevHash !== undefined && prevHash !== hash) {
        emitOrdyChange('data-change', secFromUrl, 'Actualización de datos en ' + secFromUrl, recentUser);
      }
    }
  };

  try {
    const nativeFetch = window.fetch;
    if (typeof nativeFetch === 'function' && !nativeFetch.__advHubOrdyPatched) {
      const wrappedFetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const method = (init && init.method) || (input && typeof input === 'object' && input.method) || 'GET';
        return nativeFetch.apply(this, arguments).then((res) => {
          try {
            const ct = (res.headers && res.headers.get('content-type')) || '';
            if (res.ok && (ct.includes('json') || method.toUpperCase() !== 'GET')) {
              res.clone().text().then((txt) => processNetworkResponse(method, url, res.status, txt)).catch(() => {});
            }
          } catch (_) {}
          return res;
        });
      };
      wrappedFetch.__advHubOrdyPatched = true;
      window.fetch = wrappedFetch;
    }
  } catch (_) {}

  try {
    const XHR = window.XMLHttpRequest;
    if (XHR && !XHR.prototype.__advHubOrdyPatched) {
      const origOpen = XHR.prototype.open;
      const origSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        this.__advMethod = method;
        this.__advUrl = url;
        return origOpen.apply(this, arguments);
      };
      XHR.prototype.send = function () {
        this.addEventListener('load', function () {
          try {
            const txt = typeof this.responseText === 'string' ? this.responseText : '';
            processNetworkResponse(this.__advMethod || 'GET', String(this.__advUrl || ''), this.status, txt);
          } catch (_) {}
        });
        return origSend.apply(this, arguments);
      };
      XHR.prototype.__advHubOrdyPatched = true;
    }
  } catch (_) {}

  // 2) Tiempo real: WebSocket y EventSource
  const HEARTBEAT_RE = /^\s*("?(ping|pong|heartbeat|keep.?alive|typing|presence|ack)"?|\d{1,3})\s*$/i;
  const handleRealtimeData = (raw) => {
    if (typeof raw !== 'string' || raw.length < 6 || HEARTBEAT_RE.test(raw)) return;
    if (/"(ping|pong|heartbeat|typing|presence)"/i.test(raw) && raw.length < 80) return;
    const sec = classifySection(raw) || getCurrentSection();
    emitOrdyChange('realtime', sec, 'Cambio en tiempo real en ' + sec, Date.now() - lastUserInputAt < 3500);
  };

  try {
    const NativeWS = window.WebSocket;
    if (NativeWS && !NativeWS.__advHubOrdyPatched) {
      const PatchedWS = function (url, protocols) {
        const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
        try { ws.addEventListener('message', (ev) => handleRealtimeData(ev.data)); } catch (_) {}
        return ws;
      };
      PatchedWS.prototype = NativeWS.prototype;
      PatchedWS.CONNECTING = NativeWS.CONNECTING;
      PatchedWS.OPEN = NativeWS.OPEN;
      PatchedWS.CLOSING = NativeWS.CLOSING;
      PatchedWS.CLOSED = NativeWS.CLOSED;
      PatchedWS.__advHubOrdyPatched = true;
      window.WebSocket = PatchedWS;
    }
  } catch (_) {}

  try {
    const NativeES = window.EventSource;
    if (NativeES && !NativeES.__advHubOrdyPatched) {
      const PatchedES = function (url, cfg) {
        const es = cfg !== undefined ? new NativeES(url, cfg) : new NativeES(url);
        try { es.addEventListener('message', (ev) => handleRealtimeData(ev.data)); } catch (_) {}
        return es;
      };
      PatchedES.prototype = NativeES.prototype;
      PatchedES.__advHubOrdyPatched = true;
      window.EventSource = PatchedES;
    }
  } catch (_) {}

  // 3) DOM estable (MutationObserver + diff de líneas normalizadas)
  const NOISE_SEL = 'input,textarea,select,[class*="clock" i],[class*="timer" i],[class*="spinner" i],[class*="loader" i],[class*="loading" i],[class*="progress" i],[class*="toast" i],[class*="tooltip" i],[class*="dropdown" i]';
  const normalizeDomLine = (s) =>
    String(s || '')
      .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '')
      .replace(/\b(hace\s+\d+\s*\w+|\d+\s*(s|seg|sec|m|min|h|hr|hs|d)\s*(ago)?|ahora|just now)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

  const captureMainLines = () => {
    const root = document.querySelector('main, [role="main"], #app, #root, .content') || document.body;
    if (!root) return [];
    const rawText = root.innerText || '';
    const lines = rawText
      .split(/\r?\n/)
      .map(normalizeDomLine)
      .filter((l) => l.length >= 3 && l.length <= 160);
    return lines.slice(0, 400);
  };

  let domDirty = false;
  let baselineSig = '';
  let baselineLines = [];
  let pendingSig = '';
  let pendingLines = [];

  const isNoiseNode = (node) => {
    const el = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!el || !el.closest) return false;
    return Boolean(el.closest(NOISE_SEL));
  };

  const domObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (!isNoiseNode(m.target)) {
        domDirty = true;
        break;
      }
    }
  });

  const attachDomObserver = () => {
    if (document.body) {
      domObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
      baselineLines = captureMainLines();
      baselineSig = djb2(baselineLines.join('\n'));
    } else {
      window.setTimeout(attachDomObserver, 500);
    }
  };
  attachDomObserver();

  window.setInterval(() => {
    try {
      if (location.href !== lastHref) {
        lastHref = location.href;
        ignoreDomUntil = Date.now() + 3000;
        domDirty = false;
        pendingSig = '';
        baselineLines = captureMainLines();
        baselineSig = djb2(baselineLines.join('\n'));
        return;
      }
      if (Date.now() < ignoreDomUntil) {
        baselineLines = captureMainLines();
        baselineSig = djb2(baselineLines.join('\n'));
        domDirty = false;
        return;
      }
      if (!domDirty && !pendingSig) return;
      domDirty = false;

      const lines = captureMainLines();
      const sig = djb2(lines.join('\n'));
      if (sig === baselineSig) {
        pendingSig = '';
        return;
      }

      // Requerir estabilidad en 2 ciclos consecutivos para descartar animaciones/transiciones
      if (pendingSig !== sig) {
        pendingSig = sig;
        pendingLines = lines;
        return;
      }

      // Cambio estable confirmado
      const prevSet = new Set(baselineLines);
      const addedLine = pendingLines.find((l) => !prevSet.has(l));
      baselineLines = pendingLines;
      baselineSig = sig;
      pendingSig = '';

      const recentUser = Date.now() - lastUserInputAt < 4500;
      if (recentUser && document.hasFocus() && document.visibilityState === 'visible') {
        return;
      }

      const sec = getCurrentSection();
      const summary = addedLine
        ? ('Cambio en ' + sec + ': ' + addedLine.slice(0, 85))
        : ('Modificación detectada en ' + sec);
      emitOrdyChange('dom-change', sec, summary, recentUser);
    } catch (_) {}
  }, 2500);

  LOG('Ordy notifier initialized');
})();
`;

export function getPlatformNotifierScript(platform: NotifierPlatform): string {
  return platform === 'suricata' ? SURICATA_NOTIFIER_SCRIPT : ORDY_NOTIFIER_SCRIPT;
}
