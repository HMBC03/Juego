/*
 * 2080 · Los últimos días
 * Capa HTTP de la Edge Function 'game' (Request -> Response estándar de la web, igual en Deno y Node 24).
 * CORS, límite de tamaño, lectura de {fn, args}, secretos por cabecera y respuesta JSON comprimida con gzip.
 * No registra cuerpos de petición ni respuestas (llevan PIN y estados completos).
 */
import { safeEqual } from './api.js';

export const MAX_BODY_BYTES = 64 * 1024;
// Importar una partida completa puede superar 64 KB: se permite solo con el secreto de administración correcto.
export const MAX_ADMIN_BODY_BYTES = 8 * 1024 * 1024;
export const GZIP_MIN_BYTES = 1024;
export const ALLOWED_HEADERS = 'content-type, x-cron-secret, x-admin-secret, apikey, authorization, x-client-info';
export const DEFAULT_TIME_ZONE = 'America/Bogota';

// Clave secreta del proyecto: SUPABASE_SECRET_KEYS (JSON, clave 'default') o la heredada SUPABASE_SERVICE_ROLE_KEY.
export function readServiceKey(getEnv) {
  const raw = getEnv('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const keys = JSON.parse(raw);
      if (keys && typeof keys.default === 'string' && keys.default) return keys.default;
    } catch (e) { /* formato inesperado: se usa la clave heredada */ }
  }
  return getEnv('SUPABASE_SERVICE_ROLE_KEY') || '';
}

export function readConfig(getEnv) {
  const get = name => {
    const v = getEnv(name);
    return typeof v === 'string' ? v.trim() : '';
  };
  const origins = get('GAME_ALLOWED_ORIGIN') || '*';
  return {
    url: get('SUPABASE_URL'),
    serviceKey: readServiceKey(get),
    cronSecret: get('GAME_CRON_SECRET'),
    adminSecret: get('GAME_ADMIN_SECRET'),
    timeZone: get('GAME_TIMEZONE') || DEFAULT_TIME_ZONE,
    allowedOrigins: origins.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean)
  };
}

export function corsHeaders(origin, allowedOrigins) {
  const list = allowedOrigins && allowedOrigins.length ? allowedOrigins : ['*'];
  const h = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Max-Age': '86400'
  };
  if (list.includes('*')) {
    h['Access-Control-Allow-Origin'] = '*';
  } else {
    h['Vary'] = 'Origin';
    if (origin && list.includes(String(origin).replace(/\/+$/, ''))) h['Access-Control-Allow-Origin'] = origin;
  }
  return h;
}

class BodyTooLarge extends Error {}

async function readLimited(req, limit) {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new BodyTooLarge();
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      try { await reader.cancel(); } catch (e) { /* nada */ }
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  chunks.forEach(c => { bytes.set(c, offset); offset += c.byteLength; });
  return new TextDecoder().decode(bytes);
}

function jsonResponse(req, status, value, cors) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors);
  const vary = headers['Vary'] ? [headers['Vary']] : [];
  const accept = req.headers.get('accept-encoding') || '';
  if (bytes.byteLength > GZIP_MIN_BYTES && /\bgzip\b/i.test(accept) && typeof CompressionStream === 'function') {
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = vary.concat('Accept-Encoding').join(', ');
    const body = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(body, { status, headers });
  }
  if (!vary.length) delete headers['Vary'];
  return new Response(bytes, { status, headers });
}

// handler(Request) -> Response. api = createApi(...) (solo se usa api.handle).
// secrets es el mismo objeto que recibió createApi; refreshSecrets (opcional) lo completa antes de las llamadas
// con cabecera secreta (cron o administración). Las llamadas públicas nunca lo usan.
export function createHttpHandler(options) {
  const opts = options || {};
  const api = opts.api;
  const secrets = opts.secrets || {};
  const refreshSecrets = typeof opts.refreshSecrets === 'function' ? opts.refreshSecrets : null;
  const allowedOrigins = opts.allowedOrigins || ['*'];
  const maxBody = opts.maxBodyBytes || MAX_BODY_BYTES;
  const maxAdminBody = opts.maxAdminBodyBytes || MAX_ADMIN_BODY_BYTES;
  // Huella del código (texto o promesa) que se envía en X-Game-Build para comprobar el despliegue.
  let build = '';
  Promise.resolve(opts.build || '').then(v => { build = String(v || ''); }, () => { build = ''; });

  return async function handler(req) {
    const cors = corsHeaders(req.headers.get('origin'), allowedOrigins);
    if (build) cors['X-Game-Build'] = build;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return jsonResponse(req, 405, { ok: false, error: 'Método no permitido.' }, Object.assign({ 'Allow': 'POST, OPTIONS' }, cors));

    const auth = {
      cronSecret: req.headers.get('x-cron-secret') || undefined,
      adminSecret: req.headers.get('x-admin-secret') || undefined
    };
    if (refreshSecrets && (auth.cronSecret || auth.adminSecret)) await refreshSecrets();
    const limit = secrets.adminSecret && safeEqual(auth.adminSecret, secrets.adminSecret) ? maxAdminBody : maxBody;
    let payload;
    try {
      const text = await readLimited(req, limit);
      payload = text ? JSON.parse(text) : {};
    } catch (e) {
      if (e instanceof BodyTooLarge) return jsonResponse(req, 413, { ok: false, error: 'La petición es demasiado grande.' }, cors);
      return jsonResponse(req, 400, { ok: false, error: 'Petición no válida.' }, cors);
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return jsonResponse(req, 400, { ok: false, error: 'Petición no válida.' }, cors);
    }
    const out = await api.handle({ fn: payload.fn, args: Array.isArray(payload.args) ? payload.args : [], auth });
    return jsonResponse(req, 200, out, cors);
  };
}
