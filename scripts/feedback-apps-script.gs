/**
 * ============================================================================
 * Advantun Hub — Centro de Comentarios Privado (Google Apps Script)
 * ============================================================================
 *
 * INSTRUCCIONES RÁPIDAS (2 minutos):
 * 1. Creá un Google Sheet NUEVO y PRIVADO en tu Google Drive (ej: "Advantun Hub - Comentarios").
 * 2. En el menú superior del Sheet: Extensiones → Apps Script.
 * 3. Borrá el código que aparece por defecto y pegá TODO este archivo.
 * 4. Cambiá el valor de ADMIN_TOKEN abajo por una clave secreta tuya (larga y difícil).
 * 5. Guardá (Ctrl+S) y hacé clic en: Implementar → Nueva implementación.
 *    - Tipo: "Aplicación web"
 *    - Ejecutar como: "Yo" (tu cuenta)
 *    - Quién tiene acceso: "Cualquier persona"
 *    (Tranquilo: nadie puede leer los comentarios sin tu ADMIN_TOKEN;
 *     el acceso público solo permite que la app de los usuarios haga POST para enviar.)
 * 6. Autorizá los permisos que te pide Google y copiá la "URL de la aplicación web"
 *    (termina en /exec).
 * 7. En Advantun Hub → Centro de Comentarios → ícono de candado (Modo Admin)
 *    pegá esa URL y tu ADMIN_TOKEN.
 * ============================================================================
 */

const ADMIN_TOKEN = 'CAMBIAR_POR_TU_CLAVE_SECRETA_AQUI';
const SHEET_NAME = 'Comentarios';

const HEADERS = [
  'id',
  'createdAt',
  'category',
  'author',
  'machine',
  'appVersion',
  'message',
  'status',
  'adminNote',
  'updatedAt',
];

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function isAdminAuthorized(token) {
  if (!ADMIN_TOKEN || ADMIN_TOKEN === 'CAMBIAR_POR_TU_CLAVE_SECRETA_AQUI') {
    return false;
  }
  return typeof token === 'string' && token.trim() === ADMIN_TOKEN;
}

function sanitizeText(val, maxLen) {
  return String(val == null ? '' : val).trim().slice(0, maxLen);
}

function doGet() {
  // No expone ningún dato por GET público.
  return jsonResponse({
    ok: true,
    service: 'Advantun Hub Feedback API',
    status: 'online',
  });
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || 'submit').trim().toLowerCase();

    // ------------------------------------------------------------------------
    // 1. ENVIAR COMENTARIO (Público: solo escribe, nunca devuelve otros datos)
    // ------------------------------------------------------------------------
    if (action === 'submit') {
      const message = sanitizeText(body.message, 4000);
      if (!message) {
        return jsonResponse({ ok: false, error: 'El mensaje no puede estar vacío.' });
      }
      const allowedCategories = ['bug', 'suggestion', 'improvement', 'other'];
      const rawCat = sanitizeText(body.category, 32).toLowerCase();
      const category = allowedCategories.indexOf(rawCat) >= 0 ? rawCat : 'other';
      const author = sanitizeText(body.author, 120) || 'Anónimo';
      const machine = sanitizeText(body.machine, 120);
      const appVersion = sanitizeText(body.appVersion, 40);

      const now = Date.now();
      const id = 'fb_' + now + '_' + Math.random().toString(36).slice(2, 8);
      const sheet = getOrCreateSheet();
      sheet.appendRow([
        id,
        now,
        category,
        author,
        machine,
        appVersion,
        message,
        'new',
        '',
        now,
      ]);

      return jsonResponse({ ok: true, id: id, createdAt: now });
    }

    // ------------------------------------------------------------------------
    // 1B. CONSULTAR ESTADO DE MIS PROPIOS ENVÍOS (Público por ID exacto)
    //     Solo devuelve { id, status, updatedAt } para los IDs exactos pedidos.
    //     Nunca expone adminNote ni comentarios de otros usuarios.
    // ------------------------------------------------------------------------
    if (action === 'my_status') {
      const reqIds = Array.isArray(body.ids) ? body.ids.slice(0, 50) : [];
      const wanted = {};
      for (let k = 0; k < reqIds.length; k++) {
        const cleanId = sanitizeText(reqIds[k], 120);
        if (cleanId) wanted[cleanId] = true;
      }
      const sheet = getOrCreateSheet();
      const lastRow = sheet.getLastRow();
      const statuses = [];
      if (lastRow > 1) {
        const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
        for (let i = 0; i < values.length; i++) {
          const row = values[i];
          const id = String(row[0] || '').trim();
          if (id && wanted[id]) {
            statuses.push({
              id: id,
              status: String(row[7] || 'new'),
              updatedAt: Number(row[9]) || Number(row[1]) || 0,
            });
          }
        }
      }
      return jsonResponse({ ok: true, statuses: statuses });
    }

    // ------------------------------------------------------------------------
    // A partir de acá TODAS las acciones requieren ADMIN_TOKEN válido
    // ------------------------------------------------------------------------
    if (!isAdminAuthorized(body.adminToken)) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    const sheet = getOrCreateSheet();

    // 2. VERIFICAR TOKEN ADMIN
    if (action === 'verify') {
      const count = Math.max(0, sheet.getLastRow() - 1);
      return jsonResponse({ ok: true, count: count });
    }

    // 3. LISTAR TODOS LOS COMENTARIOS (Solo Admin)
    if (action === 'list') {
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: true, items: [] });
      }
      const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
      const items = [];
      for (let i = 0; i < values.length; i++) {
        const row = values[i];
        const id = String(row[0] || '').trim();
        if (!id) continue;
        items.push({
          id: id,
          createdAt: Number(row[1]) || 0,
          category: String(row[2] || 'other'),
          author: String(row[3] || 'Anónimo'),
          machine: String(row[4] || ''),
          appVersion: String(row[5] || ''),
          message: String(row[6] || ''),
          status: String(row[7] || 'new'),
          adminNote: String(row[8] || ''),
          updatedAt: Number(row[9]) || Number(row[1]) || 0,
        });
      }
      items.sort(function (a, b) {
        return b.createdAt - a.createdAt;
      });
      return jsonResponse({ ok: true, items: items });
    }

    // 4. ACTUALIZAR ESTADO O NOTA INTERNA (Solo Admin)
    if (action === 'update') {
      const targetId = sanitizeText(body.id, 120);
      if (!targetId) {
        return jsonResponse({ ok: false, error: 'Missing id' });
      }
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: false, error: 'Not found' });
      }
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0] || '').trim() === targetId) {
          const rowNum = i + 2;
          const allowedStatuses = ['new', 'read', 'in_progress', 'resolved', 'archived'];
          if (body.status && allowedStatuses.indexOf(String(body.status)) >= 0) {
            sheet.getRange(rowNum, 8).setValue(String(body.status));
          }
          if (typeof body.adminNote === 'string') {
            sheet.getRange(rowNum, 9).setValue(sanitizeText(body.adminNote, 2000));
          }
          sheet.getRange(rowNum, 10).setValue(Date.now());
          return jsonResponse({ ok: true });
        }
      }
      return jsonResponse({ ok: false, error: 'Not found' });
    }

    // 5. ELIMINAR COMENTARIO (Solo Admin)
    if (action === 'delete') {
      const targetId = sanitizeText(body.id, 120);
      if (!targetId) {
        return jsonResponse({ ok: false, error: 'Missing id' });
      }
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: false, error: 'Not found' });
      }
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0] || '').trim() === targetId) {
          sheet.deleteRow(i + 2);
          return jsonResponse({ ok: true });
        }
      }
      return jsonResponse({ ok: false, error: 'Not found' });
    }

    return jsonResponse({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? String(err.message) : String(err),
    });
  }
}
