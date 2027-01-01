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

export function detectNotifierPlatform(webId: string, url: string, webName?: string): NotifierPlatform | null {
  const id = (webId || '').toLowerCase();
  const name = (webName || '').toLowerCase();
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
  if (
    id === 'ordy' ||
    id.includes('opetec') ||
    name.includes('ordy') ||
    name.includes('opetec') ||
    host.includes('ordy.advantun.com') ||
    host.startsWith('ordy.') ||
    host.includes('opetec')
  ) {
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
    if (/dashboard|panel|tarea|task|orden|order|board|kanban|inicio|home|ticket|reclamo/.test(hay)) return 'Panel de tareas';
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

  const GRACE_MS = 15000;
  const OWN_ACTION_SUPPRESS_MS = 15000;
  const GLOBAL_COOLDOWN_MS = 60000;
  const SECTION_COOLDOWN_MS = 120000;
  const WS_DEDUP_MS = 300000;

  let ignoreUntil = Date.now() + GRACE_MS;
  let suppressOwnActionsUntil = 0;
  let lastHref = location.href;

  const bumpOwnAction = () => {
    const target = Date.now() + OWN_ACTION_SUPPRESS_MS;
    if (target > suppressOwnActionsUntil) suppressOwnActionsUntil = target;
  };
  window.addEventListener('pointerdown', bumpOwnAction, true);
  window.addEventListener('keydown', bumpOwnAction, true);
  window.addEventListener('submit', bumpOwnAction, true);

  const checkRouteChange = () => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      ignoreUntil = Date.now() + GRACE_MS;
      LOG('route changed -> grace 15s', lastHref);
    }
  };
  window.addEventListener('popstate', checkRouteChange, true);
  window.addEventListener('hashchange', checkRouteChange, true);
  window.setInterval(checkRouteChange, 2000);
  try {
    const origPush = history.pushState;
    if (typeof origPush === 'function' && !origPush.__advHubOrdyPatched) {
      const wrappedPush = function () {
        const r = origPush.apply(this, arguments);
        checkRouteChange();
        return r;
      };
      wrappedPush.__advHubOrdyPatched = true;
      history.pushState = wrappedPush;
    }
    const origReplace = history.replaceState;
    if (typeof origReplace === 'function' && !origReplace.__advHubOrdyPatched) {
      const wrappedReplace = function () {
        const r = origReplace.apply(this, arguments);
        checkRouteChange();
        return r;
      };
      wrappedReplace.__advHubOrdyPatched = true;
      history.replaceState = wrappedReplace;
    }
  } catch (_) {}

  const isSuppressed = () => {
    const now = Date.now();
    if (now < ignoreUntil || now < suppressOwnActionsUntil) return true;
    try {
      if (document.visibilityState === 'visible' && document.hasFocus()) return true;
    } catch (_) {}
    return false;
  };

  let lastGlobalSentAt = 0;
  const sectionLastSent = new Map();

  const emitOrdyChange = (kind, section, summary) => {
    if (isSuppressed()) return;
    const sec = section || getCurrentSection();
    const now = Date.now();
    if (lastGlobalSentAt > 0 && now - lastGlobalSentAt < GLOBAL_COOLDOWN_MS) {
      return;
    }
    const prevSecTs = sectionLastSent.get(sec) || 0;
    if (prevSecTs > 0 && now - prevSecTs < SECTION_COOLDOWN_MS) {
      return;
    }
    lastGlobalSentAt = now;
    sectionLastSent.set(sec, now);
    const payload = {
      platform: 'ordy',
      kind,
      title: sec,
      body: summary || ('Actualización en ' + sec),
      count: 1,
      section: sec,
      inOpenView: false,
    };
    LOG('emit', payload);
    try {
      window.dispatchEvent(new CustomEvent('__adv_hub_platform_notif__', { detail: payload }));
    } catch (_) {}
  };

  // Canonicalization & volatile-field stripping
  const VOLATILE_KEYS = new Set([
    'timestamp', 'ts', 'time', 'now', 'servertime', 'generatedat', 'fetchedat',
    'checkedat', 'syncedat', 'refreshedat', 'lastseen', 'lastactivity',
    'expiresat', 'ttl', 'uptime', 'elapsed', 'elapsedms', 'duration', 'durationms',
    'latency', 'requestid', 'traceid', 'spanid', 'csrf', 'csrftoken', 'nonce',
    'token', 'accesstoken', 'refreshtoken', 'sessionid', 'etag', 'onlineusers',
    'activeusers', 'presence', 'heartbeat', 'cursor', 'age', 'relativetime',
    'createdago', 'updatedago', 'lastupdated', 'buildtime', 'serverdate',
    'currentdate', 'currenttime', 'pollid', 'seq', 'version'
  ]);
  const VOLATILE_KEY_RE = /^(lastseen|onlineuser|activeuser|servertim|generatedat|fetchedat|checkedat|syncedat|refreshedat|expiresat|requestid|traceid|csrf)/;
  const RELATIVE_TIME_VAL_RE = /^(hace\s+\d+\s*\w+|\d+\s*(s|seg|sec|secs|m|min|mins|h|hr|hrs|hs|d|day|days)\s*(ago)?|ahora|just now)$/i;
  const RECORD_ARRAY_KEYS = [
    'data', 'items', 'results', 'rows', 'records', 'tasks', 'tareas',
    'orders', 'ordenes', 'pendientes', 'clientes', 'clients', 'events',
    'eventos', 'stock', 'products', 'productos', 'tickets'
  ];
  const RECORD_SIGNAL_KEYS = [
    'id', '_id', 'uuid', 'code', 'codigo', 'number', 'numero', 'title', 'titulo',
    'name', 'nombre', 'subject', 'asunto', 'status', 'estado', 'description', 'descripcion'
  ];
  const RECORD_ID_KEYS = ['id', '_id', 'uuid', 'code', 'codigo', 'number', 'numero', 'taskId', 'orderId', 'ticketId'];
  const RECORD_LABEL_KEYS = ['title', 'titulo', 'name', 'nombre', 'subject', 'asunto', 'code', 'codigo', 'description', 'descripcion'];

  const isVolatileKey = (k) => {
    const nk = String(k || '').toLowerCase().replace(/[_-]/g, '');
    return VOLATILE_KEYS.has(nk) || VOLATILE_KEY_RE.test(nk);
  };

  const stripVolatile = (val, depth) => {
    if (depth > 8 || val === null || val === undefined) return val;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (RELATIVE_TIME_VAL_RE.test(trimmed)) return undefined;
      return val;
    }
    if (typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      const arr = [];
      for (let i = 0; i < val.length; i++) {
        const cleaned = stripVolatile(val[i], depth + 1);
        if (cleaned !== undefined) arr.push(cleaned);
      }
      return arr;
    }
    const out = {};
    const keys = Object.keys(val).sort();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (isVolatileKey(k)) continue;
      const cleaned = stripVolatile(val[k], depth + 1);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  };

  const stableStringify = (val) => {
    if (val === null || val === undefined) return 'null';
    if (typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) {
      const parts = [];
      for (let i = 0; i < val.length; i++) parts.push(stableStringify(val[i]));
      return '[' + parts.join(',') + ']';
    }
    const keys = Object.keys(val).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      parts.push(JSON.stringify(k) + ':' + stableStringify(val[k]));
    }
    return '{' + parts.join(',') + '}';
  };

  const hasRecordSignal = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    for (let i = 0; i < RECORD_SIGNAL_KEYS.length; i++) {
      if (Object.prototype.hasOwnProperty.call(obj, RECORD_SIGNAL_KEYS[i])) return true;
    }
    return false;
  };

  const getItemIdAndLabel = (obj, fallbackSig) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { key: fallbackSig, label: '' };
    }
    let key = '';
    for (let i = 0; i < RECORD_ID_KEYS.length; i++) {
      const v = obj[RECORD_ID_KEYS[i]];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        key = String(v).trim();
        break;
      }
    }
    let label = '';
    for (let i = 0; i < RECORD_LABEL_KEYS.length; i++) {
      const v = obj[RECORD_LABEL_KEYS[i]];
      if (typeof v === 'string' && v.trim().length >= 2) {
        label = v.replace(/\s+/g, ' ').trim().slice(0, 75);
        break;
      }
    }
    return { key: key || fallbackSig, label };
  };

  const extractDomainArray = (cleaned, depth) => {
    if (!cleaned || typeof cleaned !== 'object' || depth > 2) return null;
    if (Array.isArray(cleaned)) return cleaned;
    for (let i = 0; i < RECORD_ARRAY_KEYS.length; i++) {
      const k = RECORD_ARRAY_KEYS[i];
      if (Array.isArray(cleaned[k])) return cleaned[k];
    }
    if (cleaned.data && typeof cleaned.data === 'object' && !Array.isArray(cleaned.data)) {
      return extractDomainArray(cleaned.data, depth + 1);
    }
    if (cleaned.result && typeof cleaned.result === 'object' && !Array.isArray(cleaned.result)) {
      return extractDomainArray(cleaned.result, depth + 1);
    }
    return null;
  };

  // 1) Network: fetch & XMLHttpRequest (semantic GET diff only; POST/PUT/PATCH/DELETE only suppress echoes)
  const IGNORE_URL_RE = /analytics|telemetry|heartbeat|health|ping|pong|presence|online|session|profile|\/me(\/|$|\?)|config|settings|\/meta(\/|$|\?)|metrics|stats|auth|login|refresh[-_]?token|logout|log(s)?\b|sockjs|socket\.io|hot-update|version|csrf|nonce|\.(js|css|png|jpg|jpeg|svg|woff2?|ico|map)(\?|$)/i;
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

  const endpointStates = new Map();

  const processNetworkResponse = (method, rawUrl, status, bodyText) => {
    if (status < 200 || status >= 300) return;
    const upperMethod = String(method || 'GET').toUpperCase();
    if (upperMethod === 'POST' || upperMethod === 'PUT' || upperMethod === 'PATCH' || upperMethod === 'DELETE') {
      // Never notify on outgoing mutations; suppress immediate GET refetch echoes
      bumpOwnAction();
      return;
    }
    if (upperMethod !== 'GET') return;

    const key = normalizeEndpointKey(rawUrl);
    if (!key) return;
    if (typeof bodyText !== 'string' || bodyText.length < 2 || bodyText.length > 512000) return;
    const trimmed = bodyText.trim();
    if (trimmed[0] !== '{' && trimmed[0] !== '[') return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (_) {
      return;
    }

    const cleaned = stripVolatile(parsed, 0);
    if (!cleaned || typeof cleaned !== 'object') return;

    const secFromUrl = classifySection(key);
    const prev = endpointStates.get(key);
    const arr = extractDomainArray(cleaned, 0);

    let sig = '';
    let itemCount = 0;
    let itemMap = null;

    if (arr !== null) {
      if (arr.length > 0 && !arr.some((it) => hasRecordSignal(it))) {
        return;
      }
      if (arr.length === 0 && !prev && !secFromUrl) {
        return;
      }
      itemCount = arr.length;
      itemMap = new Map();
      const itemSigs = [];
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        const iSig = djb2(stableStringify(item));
        itemSigs.push(iSig);
        const info = getItemIdAndLabel(item, iSig);
        if (!itemMap.has(info.key)) itemMap.set(info.key, info.label);
      }
      itemSigs.sort();
      sig = djb2('arr:' + itemSigs.join('|'));
    } else {
      // Non-array JSON: require recognizable domain endpoint and >= 3 stable keys
      if (!secFromUrl) return;
      const keys = Object.keys(cleaned);
      if (keys.length < 3) return;
      sig = djb2('obj:' + stableStringify(cleaned));
    }

    if (!prev) {
      endpointStates.set(key, {
        lastSig: sig,
        itemCount,
        itemMap,
        recentSigs: [sig],
        emptyDipCount: 0,
      });
      return;
    }

    if (prev.lastSig === sig) {
      prev.emptyDipCount = 0;
      return;
    }

    // Empty-dip guard (N -> 0 -> N reload phantom)
    if (prev.itemCount > 0 && itemCount === 0) {
      prev.emptyDipCount = (prev.emptyDipCount || 0) + 1;
      if (prev.emptyDipCount < 2) return;
      prev.lastSig = sig;
      prev.itemCount = 0;
      prev.itemMap = itemMap;
      prev.emptyDipCount = 0;
      prev.recentSigs.push(sig);
      if (prev.recentSigs.length > 4) prev.recentSigs.shift();
      return;
    }
    prev.emptyDipCount = 0;

    // Ping-pong guard (A -> B -> A -> B)
    if (prev.recentSigs.indexOf(sig) !== -1) {
      prev.lastSig = sig;
      prev.itemCount = itemCount;
      prev.itemMap = itemMap;
      return;
    }

    const prevItemCount = prev.itemCount;
    const prevItemMap = prev.itemMap;

    prev.recentSigs.push(sig);
    if (prev.recentSigs.length > 4) prev.recentSigs.shift();
    prev.lastSig = sig;
    prev.itemCount = itemCount;
    prev.itemMap = itemMap;

    if (isSuppressed()) return;

    const sec = secFromUrl || getCurrentSection();
    let summary = 'Actualización en ' + sec;
    if (itemMap && prevItemMap) {
      const addedLabels = [];
      itemMap.forEach((label, itemKey) => {
        if (!prevItemMap.has(itemKey)) addedLabels.push(label);
      });
      if (addedLabels.length === 1) {
        summary = addedLabels[0]
          ? ('+1 en ' + sec + ': ' + addedLabels[0])
          : ('+1 novedad en ' + sec);
      } else if (addedLabels.length > 1) {
        const first = addedLabels.find((l) => l);
        summary = '+' + addedLabels.length + ' novedades en ' + sec + (first ? (': ' + first) : '');
      } else if (itemCount < prevItemCount) {
        summary = 'Actualización en ' + sec + ' (' + itemCount + ' registros)';
      }
    }
    emitOrdyChange('data-change', sec, summary);
  };

  try {
    const nativeFetch = window.fetch;
    if (typeof nativeFetch === 'function' && !nativeFetch.__advHubOrdyPatched) {
      const wrappedFetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
        if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
          bumpOwnAction();
        }
        return nativeFetch.apply(this, arguments).then((res) => {
          try {
            const ct = (res.headers && res.headers.get('content-type')) || '';
            if (res.ok && method === 'GET' && ct.includes('json')) {
              res.clone().text().then((txt) => processNetworkResponse(method, url, res.status, txt)).catch(() => {});
            } else if (res.ok && method !== 'GET') {
              bumpOwnAction();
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
        const m = String(this.__advMethod || 'GET').toUpperCase();
        if (m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE') {
          bumpOwnAction();
        }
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

  // 2) Realtime: WebSocket and EventSource (strict JSON domain/mutation events only)
  const IGNORE_WS_EVENT_RE = /(ping|pong|heartbeat|keep.?alive|typing|presence|online|offline|phx_reply|phx_join|phx_leave|pusher:pong|pusher:ping|pusher:connection_established|subscription_succeeded|ack|read|delivered|sync|refresh|poll|status|auth|subscribe|unsubscribe|connected|reconnect|error|clock|time|metrics|stats|telemetry|cursor)/i;
  const DOMAIN_WS_EVENT_RE = /(create|created|update|updated|delete|deleted|assign|assigned|change|changed|new|add|added|remove|removed|move|moved|complete|completed|close|closed|reopen|reopened|task|tarea|order|orden|ticket|client|cliente|pendient|event|evento|agenda|calendar|stock|almacen|product|producto|inventar|comment|comentario|note|nota)/i;
  const recentWsHashes = new Map();

  const pruneWsHashes = (now) => {
    if (recentWsHashes.size > 150) {
      recentWsHashes.forEach((ts, h) => {
        if (now - ts > WS_DEDUP_MS) recentWsHashes.delete(h);
      });
    }
  };

  const hasIdAndChange = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    let hasId = false;
    for (let i = 0; i < RECORD_ID_KEYS.length; i++) {
      if (Object.prototype.hasOwnProperty.call(obj, RECORD_ID_KEYS[i]) && obj[RECORD_ID_KEYS[i]] !== null) {
        hasId = true;
        break;
      }
    }
    if (!hasId) return false;
    const changeKeys = ['action', 'event', 'type', 'status', 'estado', 'title', 'titulo', 'name', 'nombre', 'assignedTo', 'assignee'];
    for (let i = 0; i < changeKeys.length; i++) {
      if (Object.prototype.hasOwnProperty.call(obj, changeKeys[i]) && obj[changeKeys[i]] !== null && obj[changeKeys[i]] !== '') {
        return true;
      }
    }
    return false;
  };

  const handleRealtimeData = (raw) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (trimmed.length < 6) return;
    // Ignore Engine.IO control frames (0, 2, 3, 40, 41, 43)
    if (/^(0\{|2$|3$|40|41|43)/.test(trimmed)) return;

    let jsonStr = trimmed;
    const sioMatch = /^\d+(?:\/[^,\[]+,)?(\[[\s\S]*\]|\{[\s\S]*\})$/.exec(trimmed);
    if (sioMatch) jsonStr = sioMatch[1];
    if (jsonStr[0] !== '{' && jsonStr[0] !== '[') return;

    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (_) {
      return;
    }

    let eventName = '';
    let payloadObj = parsed;
    if (Array.isArray(parsed)) {
      if (typeof parsed[0] === 'string') {
        eventName = parsed[0];
        payloadObj = parsed.length > 1 ? parsed[1] : null;
      } else {
        return;
      }
    } else if (parsed && typeof parsed === 'object') {
      eventName = String(parsed.event || parsed.type || parsed.action || '');
    } else {
      return;
    }

    if (eventName && IGNORE_WS_EVENT_RE.test(eventName)) return;
    if (payloadObj && typeof payloadObj === 'object' && !Array.isArray(payloadObj)) {
      const innerEv = String(payloadObj.event || payloadObj.type || payloadObj.action || '');
      if (innerEv && IGNORE_WS_EVENT_RE.test(innerEv)) return;
      if (!eventName && innerEv) eventName = innerEv;
    }

    const candidateEntity =
      payloadObj && typeof payloadObj === 'object' && !Array.isArray(payloadObj)
        ? (payloadObj.data && typeof payloadObj.data === 'object' && !Array.isArray(payloadObj.data)
            ? payloadObj.data
            : payloadObj.payload && typeof payloadObj.payload === 'object' && !Array.isArray(payloadObj.payload)
              ? payloadObj.payload
              : payloadObj)
        : null;

    const isDomainEvent = Boolean(eventName && DOMAIN_WS_EVENT_RE.test(eventName));
    const isEntityChange = hasIdAndChange(candidateEntity) || hasIdAndChange(payloadObj);
    if (!isDomainEvent && !isEntityChange) return;

    const cleanedPayload = stripVolatile(payloadObj, 0);
    if (cleanedPayload === undefined || cleanedPayload === null) return;
    if (typeof cleanedPayload === 'object' && !Array.isArray(cleanedPayload) && Object.keys(cleanedPayload).length === 0) {
      return;
    }

    const canonical = stableStringify({ event: eventName, data: cleanedPayload });
    const hash = djb2(canonical);
    const now = Date.now();
    pruneWsHashes(now);
    const prevTs = recentWsHashes.get(hash);
    if (prevTs && now - prevTs < WS_DEDUP_MS) return;
    recentWsHashes.set(hash, now);

    if (isSuppressed()) return;

    const sec = classifySection(eventName + ' ' + canonical.slice(0, 200)) || getCurrentSection();
    const labelInfo = getItemIdAndLabel(candidateEntity, '');
    const summary = labelInfo.label
      ? ('Actualización en ' + sec + ': ' + labelInfo.label)
      : ('Cambio en tiempo real en ' + sec);
    emitOrdyChange('realtime', sec, summary);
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

  LOG('Ordy/OpeTec semantic notifier initialized');
})();
`;

export function getPlatformNotifierScript(platform: NotifierPlatform): string {
  return platform === 'suricata' ? SURICATA_NOTIFIER_SCRIPT : ORDY_NOTIFIER_SCRIPT;
}
