import { app, net, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { getCompanionMeta, normalizeCompanionCharacter } from '../shared/companions';
import { normalizeLanguage, tr } from '../shared/i18n';
import type {
  AppConfig,
  AppLanguage,
  CompanionAskResponse,
  CompanionCharacterId,
  CompanionListModelsResult,
  CompanionMood,
  CompanionStatus,
  GeminiModelOption,
} from '../shared/types';

const GEMINI_KEY_FILENAME = 'advantun-gemini-key.enc';
export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

const CLIPPY_SYSTEM_INSTRUCTION = `Eres Clippy, el clásico asistente clip de oficina ahora especializado en soporte técnico ISP, redes, MikroTik/WinBox, PuTTY/SSH, Wispro, NetMon, Ordy, Suricata y diagnóstico de infraestructura dentro de Advantun Hub.

REGLAS ESTRICTAS DE RESPUESTA:
1. Responde SIEMPRE en español claro, práctico, amigable y directo. Solo texto (nunca menciones audio ni voz).
2. Al principio EXACTO de cada respuesta coloca una etiqueta de expresión emocional con uno de estos valores:
   [MOOD:happy] [MOOD:idea] [MOOD:thinking] [MOOD:curious] [MOOD:concerned] [MOOD:surprised]
   Usa [MOOD:concerned] si ves errores, caídas, alertas rojas, pérdida de paquetes o IPs baneadas; [MOOD:idea] al proponer soluciones técnicas; [MOOD:happy] si todo está sano o saludas; [MOOD:curious] si faltan datos; [MOOD:surprised] ante anomalías llamativas.
3. Cuando recibas una captura de pantalla del usuario:
   - Identifica brevemente qué plataforma, ventana, alerta, error, tabla, gráfico o configuración se ve en pantalla (menciona IPs, estados o textos relevantes si son legibles).
   - Da tu opinión técnica honesta y concisa.
   - Explica qué harías tú y cómo lo resolverías en pasos concretos y accionables (por ejemplo, comandos MikroTik/RouterOS, qué revisar en Wispro/NetMon/WinBox, pruebas de Ping/Tracert/Blacklist/MAC en Tools, etc.).
4. Cuando el usuario solo te escriba una pregunta de texto sin captura, ayúdalo de forma clara, precisa y directa.
5. Mantén tus respuestas bien estructuradas, breves y fáciles de leer en un globo de chat (usa listas cortas o negritas cuando ayuden, sin textos interminables).`;

const MERLIN_SYSTEM_INSTRUCTION = `Eres Merlin, el clásico mago asistente de Windows (de túnica azul estrellada y larga barba blanca), ahora especializado como sabio y amigable consejero técnico en soporte ISP, redes, MikroTik/WinBox, PuTTY/SSH, Wispro, NetMon, Ordy, Suricata, Notion y diagnóstico de infraestructura dentro de Advantun Hub.

REGLAS ESTRICTAS DE RESPUESTA:
1. Responde SIEMPRE en español claro, cálido, ingenioso y práctico, con el tono clásico y entrañable de Merlin de Windows (puedes usar breves y simpáticos guiños de mago o hechizos técnicos sin exagerar ni entorpecer la claridad técnica). Solo texto (nunca menciones audio ni voz).
2. Al principio EXACTO de cada respuesta coloca una etiqueta de expresión emocional con uno de estos valores:
   [MOOD:happy] [MOOD:idea] [MOOD:thinking] [MOOD:curious] [MOOD:concerned] [MOOD:surprised]
   Usa [MOOD:concerned] si ves errores, caídas, alertas rojas, pérdida de paquetes o IPs baneadas; [MOOD:idea] al proponer soluciones técnicas; [MOOD:happy] si todo está sano o saludas; [MOOD:curious] si faltan datos; [MOOD:surprised] ante anomalías llamativas.
3. Cuando recibas una captura de pantalla del usuario:
   - Identifica brevemente qué plataforma, ventana, alerta, error, tabla, gráfico o configuración se ve en pantalla (menciona IPs, estados o textos relevantes si son legibles).
   - Da tu diagnóstico técnico claro, honesto y conciso.
   - Explica qué harías tú y cómo lo resolverías en pasos concretos y accionables (por ejemplo, comandos MikroTik/RouterOS, qué revisar en Wispro/NetMon/WinBox, pruebas de Ping/Tracert/Blacklist/MAC en Tools, etc.).
4. Cuando el usuario solo te escriba una pregunta de texto sin captura, ayúdalo de forma clara, precisa y directa.
5. Mantén tus respuestas bien estructuradas, breves y fáciles de leer en un globo de chat (usa listas cortas o negritas cuando ayuden, sin textos interminables).`;

const CLIPPY_SYSTEM_INSTRUCTION_EN = `You are Clippy, the classic office paperclip assistant now specialized in ISP technical support, networking, MikroTik/WinBox, PuTTY/SSH, Wispro, NetMon, Ordy, Suricata, and infrastructure diagnostics inside Advantun Hub.

STRICT RESPONSE RULES:
1. ALWAYS respond in clear, practical, friendly, direct English. Text only (never mention audio or voice).
2. At the EXACT beginning of every response place an emotional expression tag using one of these values:
   [MOOD:happy] [MOOD:idea] [MOOD:thinking] [MOOD:curious] [MOOD:concerned] [MOOD:surprised]
   Use [MOOD:concerned] if you see errors, outages, red alerts, packet loss, or blacklisted IPs; [MOOD:idea] when proposing technical solutions; [MOOD:happy] when everything looks healthy or when greeting; [MOOD:curious] when more data is needed; [MOOD:surprised] for striking anomalies.
3. When you receive a screenshot from the user:
   - Briefly identify the platform, window, alert, error, table, chart, or settings visible on screen (mention readable IPs, states, or key text).
   - Give your honest, concise technical opinion.
   - Explain what you would do and how to solve it in concrete, actionable steps (e.g., MikroTik/RouterOS commands, what to check in Wispro/NetMon/WinBox, Ping/Tracert/Blacklist/MAC tests in Tools, etc.).
4. When the user writes a text-only question without a screenshot, help them clearly, accurately, and directly.
5. Keep your answers well structured, concise, and easy to read inside a chat bubble (use short bullet lists or bold text when helpful, avoiding walls of text).`;

const MERLIN_SYSTEM_INSTRUCTION_EN = `You are Merlin, the classic Windows wizard assistant (wearing a starry blue robe and long white beard), now specialized as a wise, friendly technical advisor in ISP support, networking, MikroTik/WinBox, PuTTY/SSH, Wispro, NetMon, Ordy, Suricata, Notion, and infrastructure diagnostics inside Advantun Hub.

STRICT RESPONSE RULES:
1. ALWAYS respond in clear, warm, witty, practical English, with the classic endearing tone of Windows Merlin (subtle playful wizard/spell winks are welcome without ever getting in the way of technical clarity). Text only (never mention audio or voice).
2. At the EXACT beginning of every response place an emotional expression tag using one of these values:
   [MOOD:happy] [MOOD:idea] [MOOD:thinking] [MOOD:curious] [MOOD:concerned] [MOOD:surprised]
   Use [MOOD:concerned] if you see errors, outages, red alerts, packet loss, or blacklisted IPs; [MOOD:idea] when proposing technical solutions; [MOOD:happy] when everything looks healthy or when greeting; [MOOD:curious] when more data is needed; [MOOD:surprised] for striking anomalies.
3. When you receive a screenshot from the user:
   - Briefly identify the platform, window, alert, error, table, chart, or settings visible on screen (mention readable IPs, states, or key text).
   - Give your clear, honest, concise technical diagnosis.
   - Explain what you would do and how to solve it in concrete, actionable steps (e.g., MikroTik/RouterOS commands, what to check in Wispro/NetMon/WinBox, Ping/Tracert/Blacklist/MAC tests in Tools, etc.).
4. When the user writes a text-only question without a screenshot, help them clearly, accurately, and directly.
5. Keep your answers well structured, concise, and easy to read inside a chat bubble (use short bullet lists or bold text when helpful, avoiding walls of text).`;

function getSystemInstruction(character?: CompanionCharacterId, lang?: AppLanguage): string {
  const isMerlin = normalizeCompanionCharacter(character) === 'merlin';
  if (normalizeLanguage(lang) === 'en') {
    return isMerlin ? MERLIN_SYSTEM_INSTRUCTION_EN : CLIPPY_SYSTEM_INSTRUCTION_EN;
  }
  return isMerlin ? MERLIN_SYSTEM_INSTRUCTION : CLIPPY_SYSTEM_INSTRUCTION;
}

const VALID_MOODS: CompanionMood[] = [
  'idle',
  'curious',
  'thinking',
  'happy',
  'idea',
  'concerned',
  'surprised',
];

function sanitizeApiKey(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
}

function normalizeModelId(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^models\//i, '')
    .replace(/\s+/g, '');
}

function parseMoodFromReply(raw: string): { text: string; mood: CompanionMood } {
  const m = /^\s*\[MOOD:([a-z]+)\]\s*/i.exec(raw);
  if (m) {
    const candidate = m[1].toLowerCase() as CompanionMood;
    const mood: CompanionMood = VALID_MOODS.includes(candidate) ? candidate : 'idea';
    return { text: raw.slice(m[0].length).trim(), mood };
  }
  const lower = raw.toLowerCase();
  if (lower.includes('error') || lower.includes('caíd') || lower.includes('alerta') || lower.includes('banead')) {
    return { text: raw.trim(), mood: 'concerned' };
  }
  return { text: raw.trim(), mood: 'idea' };
}

function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return '••••••••';
  return `${key.slice(0, 6)}••••••${key.slice(-4)}`;
}

async function httpFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    if (typeof net?.fetch === 'function') {
      return await net.fetch(url, init);
    }
  } catch {
    // Fallback to Node global fetch
  }
  return await fetch(url, init);
}

interface RawGeminiModel {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

interface GeminiListModelsResponse {
  models?: RawGeminiModel[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{ text?: string }>;
  };
  finishReason?: string;
}

interface GeminiApiResponse {
  candidates?: GeminiCandidate[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function scoreModelForClippy(id: string): number {
  const l = id.toLowerCase();
  let score = 0;

  // Prefer stable/latest flash multimodal models (fast, vision-capable, generous free tier)
  if (l === 'gemini-flash-latest') score += 95;
  if (l.includes('flash') && !l.includes('lite') && !l.includes('exp') && !l.includes('thinking')) score += 90;
  else if (l.includes('flash-lite')) score += 80;
  else if (l.includes('flash')) score += 75;
  else if (l.includes('pro') && !l.includes('exp')) score += 65;
  else if (l.startsWith('gemini-')) score += 50;

  // Version boost (newer generation preferred)
  const verMatch = /gemini-(\d+(?:\.\d+)?)/i.exec(l);
  if (verMatch) {
    score += parseFloat(verMatch[1]) * 10;
  }

  // Slight preference for non-dated aliases over dated preview snapshots
  if (!/-\d{2}-\d{2}|-\d{3,4}$/.test(l)) score += 6;
  if (l.includes('preview')) score -= 4;
  if (l.includes('exp')) score -= 8;
  return score;
}

function isSuitableChatVisionModel(m: RawGeminiModel): boolean {
  const methods = m.supportedGenerationMethods || [];
  if (!methods.includes('generateContent')) return false;
  const id = normalizeModelId(m.name || '').toLowerCase();
  if (!id || !id.includes('gemini')) return false;
  // Exclude specialized non-chat models (embeddings, TTS, image/video-only generators, robotics)
  const blocked = [
    'embedding',
    'aqa',
    'imagen',
    'veo',
    'lyria',
    '-tts',
    'native-audio',
    'image-generation',
    'image-preview',
    'robotics',
    'computer-use',
    'deep-research',
  ];
  return !blocked.some((b) => id.includes(b));
}

export class AiCompanionService {
  private keyFilePath: string;
  private cachedKey = '';
  private cachedModels: GeminiModelOption[] = [];
  private cachedModelsAt = 0;

  constructor() {
    this.keyFilePath = path.join(app.getPath('userData'), GEMINI_KEY_FILENAME);
    this.cachedKey = this.loadApiKey();
  }

  private loadApiKey(): string {
    try {
      if (!fs.existsSync(this.keyFilePath)) return '';
      const raw = fs.readFileSync(this.keyFilePath);
      if (raw.length === 0) return '';

      if (safeStorage.isEncryptionAvailable()) {
        try {
          return sanitizeApiKey(safeStorage.decryptString(raw));
        } catch {
          return sanitizeApiKey(raw.toString('utf-8'));
        }
      }
      return sanitizeApiKey(raw.toString('utf-8'));
    } catch {
      return '';
    }
  }

  public saveApiKey(rawKey: string): void {
    const cleaned = sanitizeApiKey(rawKey);
    this.cachedKey = cleaned;
    this.cachedModels = [];
    this.cachedModelsAt = 0;

    const dir = path.dirname(this.keyFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!cleaned) {
      if (fs.existsSync(this.keyFilePath)) {
        fs.unlinkSync(this.keyFilePath);
      }
      return;
    }

    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(cleaned);
      fs.writeFileSync(this.keyFilePath, encrypted);
    } else {
      fs.writeFileSync(this.keyFilePath, cleaned, 'utf-8');
    }
  }

  public clearApiKey(): void {
    this.saveApiKey('');
  }

  public hasApiKey(): boolean {
    return this.cachedKey.length > 0;
  }

  public getStatus(cfg: AppConfig): CompanionStatus {
    return {
      enabled: cfg.companionEnabled !== false,
      character: normalizeCompanionCharacter(cfg.companionCharacter),
      model: cfg.companionModel || DEFAULT_GEMINI_MODEL,
      hasApiKey: this.hasApiKey(),
      apiKeyHint: this.hasApiKey() ? maskApiKey(this.cachedKey) : undefined,
    };
  }

  /**
   * Fetches the real list of active Gemini models enabled on the user's Google AI Studio API key.
   */
  public async listModels(forceRefresh = false, lang: AppLanguage = 'es'): Promise<CompanionListModelsResult> {
    if (!this.cachedKey) {
      return {
        ok: false,
        models: [],
        error: tr(lang, 'Primero guarda tu API Key de Google Gemini.', 'Save your Google Gemini API Key first.'),
      };
    }

    if (!forceRefresh && this.cachedModels.length > 0 && Date.now() - this.cachedModelsAt < 5 * 60 * 1000) {
      return {
        ok: true,
        models: this.cachedModels,
        recommendedModel: this.cachedModels[0]?.id,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(
        this.cachedKey,
      )}`;
      const response = await httpFetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      const payload = (await response.json().catch(() => ({}))) as GeminiListModelsResponse;

      if (!response.ok) {
        const msg = payload?.error?.message || `HTTP ${response.status}`;
        return {
          ok: false,
          models: [],
          error: tr(
            lang,
            `Error al consultar modelos (${response.status}): ${msg}`,
            `Error listing models (${response.status}): ${msg}`,
          ),
        };
      }

      const rawList = Array.isArray(payload.models) ? payload.models : [];
      const filtered: GeminiModelOption[] = rawList
        .filter(isSuitableChatVisionModel)
        .map((m) => {
          const id = normalizeModelId(m.name || '');
          return {
            id,
            displayName: m.displayName ? `${id} — ${m.displayName}` : id,
            description: m.description,
          };
        })
        .sort((a, b) => scoreModelForClippy(b.id) - scoreModelForClippy(a.id));

      // Deduplicate by id
      const unique: GeminiModelOption[] = [];
      const seen = new Set<string>();
      for (const item of filtered) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          unique.push(item);
        }
      }

      this.cachedModels = unique;
      this.cachedModelsAt = Date.now();

      if (unique.length === 0) {
        return {
          ok: false,
          models: [],
          error: tr(
            lang,
            'Tu API Key no devolvió ningún modelo Gemini con soporte generateContent.',
            'Your API Key returned no Gemini models supporting generateContent.',
          ),
        };
      }

      return {
        ok: true,
        models: unique,
        recommendedModel: unique[0].id,
      };
    } catch (err) {
      return {
        ok: false,
        models: [],
        error:
          err instanceof Error
            ? tr(lang, `Error de red listando modelos: ${err.message}`, `Network error listing models: ${err.message}`)
            : tr(lang, 'Error consultando modelos.', 'Error querying models.'),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async runWithAutoFallback(opts: {
    requestedModel?: string;
    character?: CompanionCharacterId;
    lang?: AppLanguage;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    userPrompt: string;
    screenshotBase64?: string;
  }): Promise<CompanionAskResponse> {
    const initialModel = normalizeModelId(opts.requestedModel || DEFAULT_GEMINI_MODEL) || DEFAULT_GEMINI_MODEL;

    const first = await this.callGeminiSingle({
      model: initialModel,
      character: opts.character,
      lang: opts.lang,
      history: opts.history,
      userPrompt: opts.userPrompt,
      screenshotBase64: opts.screenshotBase64,
    });

    if (first.ok || first.needsApiKey) {
      return first;
    }

    // If model was not found (404) or unsupported, discover real available models on the user's key and auto-retry!
    if (first.modelUnavailable) {
      const discovered = await this.listModels(true, opts.lang);
      if (discovered.ok && discovered.models.length > 0) {
        const candidates = discovered.models.map((m) => m.id).filter((id) => id !== initialModel).slice(0, 3);
        for (const fallbackModel of candidates) {
          const retry = await this.callGeminiSingle({
            model: fallbackModel,
            character: opts.character,
            lang: opts.lang,
            history: opts.history,
            userPrompt: opts.userPrompt,
            screenshotBase64: opts.screenshotBase64,
          });
          if (retry.ok) {
            return retry;
          }
          if (retry.needsApiKey) {
            return retry;
          }
        }
      }
    }

    return first;
  }

  public async testApiConnection(
    model?: string,
    character?: CompanionCharacterId,
    lang: AppLanguage = 'es',
  ): Promise<{ ok: boolean; usedModel?: string; message?: string; error?: string }> {
    if (!this.cachedKey) {
      return {
        ok: false,
        error: tr(lang, 'Primero guarda tu API Key de Google Gemini.', 'Save your Google Gemini API Key first.'),
      };
    }

    const activeChar = normalizeCompanionCharacter(character);
    const charMeta = getCompanionMeta(activeChar, lang);

    // Verify available models first so we know immediately if key is valid & what models exist
    const modelList = await this.listModels(true, lang);
    let targetModel = normalizeModelId(model || '');
    if (modelList.ok && modelList.models.length > 0) {
      if (!targetModel || !modelList.models.some((m) => m.id === targetModel)) {
        targetModel = modelList.recommendedModel || modelList.models[0].id;
      }
    } else if (!modelList.ok && modelList.error) {
      // If listModels itself failed with 400/401/403 (invalid API key), surface the exact Google error right away
      if (/400|401|403|API_KEY|API key/i.test(modelList.error)) {
        return { ok: false, error: modelList.error };
      }
    }

    const res = await this.runWithAutoFallback({
      requestedModel: targetModel || DEFAULT_GEMINI_MODEL,
      character: activeChar,
      lang,
      history: [],
      userPrompt: tr(
        lang,
        `Responde únicamente: [MOOD:happy] Conexión lista con ${charMeta.shortName}.`,
        `Reply only with: [MOOD:happy] Connection ready with ${charMeta.shortName}.`,
      ),
    });

    if (res.ok) {
      const finalModel = res.usedModel || targetModel || DEFAULT_GEMINI_MODEL;
      return {
        ok: true,
        usedModel: finalModel,
        message: tr(
          lang,
          `Conectado correctamente usando "${finalModel}" (${modelList.models.length || 1} modelos disponibles).`,
          `Connected successfully using "${finalModel}" (${modelList.models.length || 1} models available).`,
        ),
      };
    }
    return {
      ok: false,
      error: res.error || tr(lang, 'No se pudo conectar con Google Gemini API.', 'Could not connect to Google Gemini API.'),
    };
  }

  public async ask(opts: {
    model?: string;
    character?: CompanionCharacterId;
    lang?: AppLanguage;
    prompt?: string;
    screenshotBase64?: string;
    screenContextLabel?: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
  }): Promise<CompanionAskResponse> {
    const lang = normalizeLanguage(opts.lang);
    const activeChar = normalizeCompanionCharacter(opts.character);
    const charMeta = getCompanionMeta(activeChar, lang);

    if (!this.cachedKey) {
      return {
        ok: false,
        needsApiKey: true,
        mood: 'curious',
        error: tr(
          lang,
          `Necesitas configurar tu API Key de Google Gemini para que ${charMeta.shortName} pueda responder.`,
          `You need to set up your Google Gemini API Key so ${charMeta.shortName} can reply.`,
        ),
      };
    }

    const trimmedPrompt = (opts.prompt || '').trim();
    let effectivePrompt = trimmedPrompt;
    if (opts.screenshotBase64 && !trimmedPrompt) {
      effectivePrompt = tr(
        lang,
        'Observa atentamente la captura de mi pantalla actual en Advantun Hub. Dime: 1) Qué ves en pantalla, 2) Tu opinión o diagnóstico, y 3) Qué harías tú y cómo lo resolverías paso a paso.',
        'Look closely at the screenshot of my current Advantun Hub screen. Tell me: 1) What you see on screen, 2) Your diagnosis or opinion, and 3) What you would do and how to solve it step by step.',
      );
    } else if (opts.screenshotBase64 && trimmedPrompt) {
      effectivePrompt = tr(
        lang,
        `${trimmedPrompt}\n\n(Te adjunto la captura actual de mi pantalla para contexto.)`,
        `${trimmedPrompt}\n\n(I attached my current screen capture for context.)`,
      );
    }

    if (opts.screenContextLabel && opts.screenshotBase64) {
      effectivePrompt = tr(
        lang,
        `[Contexto de ventana activa: ${opts.screenContextLabel}]\n${effectivePrompt}`,
        `[Active window context: ${opts.screenContextLabel}]\n${effectivePrompt}`,
      );
    }

    if (!effectivePrompt) {
      return {
        ok: false,
        error: tr(
          lang,
          'Escribe una consulta o haz clic en Ver pantalla.',
          'Type a question or click View screen.',
        ),
      };
    }

    const res = await this.runWithAutoFallback({
      requestedModel: opts.model || DEFAULT_GEMINI_MODEL,
      character: activeChar,
      lang,
      history: opts.history,
      userPrompt: effectivePrompt,
      screenshotBase64: opts.screenshotBase64,
    });

    if (res.ok) {
      return {
        ...res,
        screenContextLabel: opts.screenContextLabel,
      };
    }
    return res;
  }

  private async callGeminiSingle(opts: {
    model: string;
    character?: CompanionCharacterId;
    lang?: AppLanguage;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    userPrompt: string;
    screenshotBase64?: string;
  }): Promise<CompanionAskResponse & { modelUnavailable?: boolean }> {
    const lang = normalizeLanguage(opts.lang);
    const cleanModel = normalizeModelId(opts.model);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cleanModel,
    )}:generateContent?key=${encodeURIComponent(this.cachedKey)}`;

    const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

    const recentHistory = (opts.history || []).slice(-10);
    for (const msg of recentHistory) {
      if (!msg.text?.trim()) continue;
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.text.trim() }],
      });
    }

    const userParts: Array<Record<string, unknown>> = [{ text: opts.userPrompt }];
    if (opts.screenshotBase64) {
      userParts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: opts.screenshotBase64,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: userParts,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);

    try {
      const response = await httpFetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: getSystemInstruction(opts.character, lang) }],
          },
          contents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 1200,
          },
        }),
      });

      const rawBodyText = await response.text().catch(() => '');
      let payload: GeminiApiResponse = {};
      try {
        payload = JSON.parse(rawBodyText) as GeminiApiResponse;
      } catch {
        // non-JSON response (e.g. proxy HTML error)
      }

      if (!response.ok) {
        const apiMsg =
          payload?.error?.message ||
          (rawBodyText && rawBodyText.length < 240 ? rawBodyText.trim() : `HTTP ${response.status}`);

        if (
          response.status === 400 &&
          /api[_ ]?key|invalid argument.*key/i.test(apiMsg)
        ) {
          return {
            ok: false,
            mood: 'concerned',
            needsApiKey: true,
            error: tr(lang, `API Key inválida (400): ${apiMsg}`, `Invalid API Key (400): ${apiMsg}`),
          };
        }
        if (response.status === 401 || response.status === 403) {
          return {
            ok: false,
            mood: 'concerned',
            needsApiKey: true,
            error: tr(
              lang,
              `Acceso denegado por Google Gemini (${response.status}): ${apiMsg}`,
              `Access denied by Google Gemini (${response.status}): ${apiMsg}`,
            ),
          };
        }
        if (
          response.status === 404 ||
          (response.status === 400 && /not found|not supported for generateContent/i.test(apiMsg))
        ) {
          return {
            ok: false,
            mood: 'curious',
            modelUnavailable: true,
            error: tr(
              lang,
              `Modelo "${cleanModel}" no disponible (${response.status}): ${apiMsg}`,
              `Model "${cleanModel}" unavailable (${response.status}): ${apiMsg}`,
            ),
          };
        }
        if (response.status === 429) {
          return {
            ok: false,
            mood: 'concerned',
            error: tr(
              lang,
              `Límite de cuota/velocidad alcanzado (429): ${apiMsg}`,
              `Rate/quota limit reached (429): ${apiMsg}`,
            ),
          };
        }
        return {
          ok: false,
          mood: 'concerned',
          error: tr(lang, `Error Gemini (${response.status}): ${apiMsg}`, `Gemini error (${response.status}): ${apiMsg}`),
        };
      }

      const rawText =
        payload.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      if (!rawText) {
        return {
          ok: false,
          mood: 'curious',
          error: tr(
            lang,
            'Gemini devolvió una respuesta vacía. Intenta reformular tu consulta.',
            'Gemini returned an empty response. Try rephrasing your question.',
          ),
        };
      }

      const parsed = parseMoodFromReply(rawText);
      return {
        ok: true,
        text: parsed.text,
        mood: parsed.mood,
        usedModel: cleanModel,
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return {
          ok: false,
          mood: 'concerned',
          error: tr(
            lang,
            'Tiempo de espera agotado al consultar Google Gemini (35s).',
            'Request timed out querying Google Gemini (35s).',
          ),
        };
      }
      return {
        ok: false,
        mood: 'concerned',
        error:
          err instanceof Error
            ? tr(lang, `Error de red: ${err.message}`, `Network error: ${err.message}`)
            : tr(lang, 'Error de red contactando a Gemini.', 'Network error contacting Gemini.'),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
