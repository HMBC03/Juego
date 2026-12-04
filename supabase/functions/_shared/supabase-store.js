/*
 * 2080 · Los últimos días
 * Almacén sobre Postgres de Supabase. Implementa el contrato de store de api.js con una llamada RPC por
 * método (funciones game_* de supabase/migrations/*_game_schema.sql). Recibe cualquier cliente con
 * rpc(nombre, parámetros) -> {data, error} (supabase-js con la clave secreta, o uno falso en las pruebas).
 * Solo JS estándar: funciona en Deno (Edge Function) y en Node (pruebas).
 *
 * Funciones de *_game_hardening.sql (game_load_since, game_replace): si la base de datos todavía no las tiene
 * (error PGRST202 o 42883), el almacén usa las de game_schema.sql (game_load; game_close + game_create).
 *
 * Caché de estado: cada instancia recuerda {code, stamp, state} de la última carga. loadActive() envía ese
 * código y sello a game_load_since; si la sala no cambió, la base de datos no reenvía el estado y se usa una
 * copia profunda del guardado en memoria (el motor modifica el estado que recibe, nunca el de la caché).
 */

export const DB_ERROR_MESSAGE = 'No se pudo acceder a la base de datos. Inténtalo de nuevo en unos segundos.';
export const EXPORT_PAGE_SIZE = 20;
export const EXPORT_PAGE_MAX = 50;
// Códigos de "la función no existe": PostgREST (PGRST202) y Postgres (42883).
export const MISSING_FUNCTION_CODES = ['PGRST202', '42883'];

function dbError() {
  const e = new Error(DB_ERROR_MESSAGE);
  e.expose = true;
  return e;
}

const toIso = ms => (ms == null || ms === '' || !Number.isFinite(Number(ms)) ? null : new Date(Number(ms)).toISOString());
const toMs = v => (v == null ? null : Number(v));

function snapshotMeta(x) {
  return { id: x.id, code: x.code, version: x.version, round: x.round, phase: x.phase, reason: x.reason, createdAt: toMs(x.created_at) };
}

// Copia profunda e independiente (el motor modifica el estado que recibe).
const deepCopy = v => (v == null ? v : typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

// Marca devuelta por rpc() con {optional: true} cuando la función todavía no existe en la base de datos.
const MISSING = Symbol('missing');

export function createSupabaseStore(client, options) {
  if (!client || typeof client.rpc !== 'function') throw new Error('createSupabaseStore necesita un cliente con rpc().');
  const opts = options || {};
  const pageSize = Math.max(1, Math.min(EXPORT_PAGE_MAX, Math.floor(Number(opts.exportPageSize)) || EXPORT_PAGE_SIZE));
  const log = typeof opts.log === 'function' ? opts.log : (...a) => console.error(...a);
  // Funciones opcionales que resultaron no existir en esta base de datos (se deja de intentarlas en esta instancia).
  const missing = {};
  // Última sala cargada con game_load_since: {code, stamp, state}. Nunca se entrega este objeto state al motor.
  let cache = null;

  // Nunca se registran los parámetros (llevan estados con PIN); solo el nombre de la función y el código de error.
  async function rpc(name, params, rpcOptions) {
    let res;
    try {
      res = await client.rpc(name, params || {});
    } catch (e) {
      log('RPC ' + name + ' sin respuesta:', e && e.name ? e.name : 'Error');
      throw dbError();
    }
    if (res && res.error) {
      if (rpcOptions && rpcOptions.optional && MISSING_FUNCTION_CODES.includes(String(res.error.code || ''))) {
        missing[name] = true;
        log('RPC ' + name + ' no existe todavía (' + res.error.code + '); se usa la función anterior. Aplica la migración *_game_hardening.sql.');
        return MISSING;
      }
      log('RPC ' + name + ' falló:', res.error.code || '', res.error.message ? String(res.error.message).slice(0, 200) : '');
      throw dbError();
    }
    return res ? res.data : null;
  }

  async function createRoom(code, state, extra) {
    const x = extra || {};
    const ok = await rpc('game_create', {
      p_code: String(code),
      p_state: state,
      p_next_deadline: toIso(x.nextDeadlineAt),
      p_snapshot_reason: x.snapshotReason || null
    });
    return ok === true;
  }

  async function closeActive(code) {
    const ok = await rpc('game_close', { p_code: String(code) });
    return ok === true;
  }

  async function loadFull() {
    const d = await rpc('game_load', {});
    if (!d || !d.code) return null;
    return { code: String(d.code), state: d.state, version: Number(d.version), presence: d.presence || {} };
  }

  return {
    async loadActive() {
      if (missing.game_load_since) return loadFull();
      const sent = cache;
      const d = await rpc('game_load_since', { p_code: sent ? sent.code : null, p_stamp: sent ? sent.stamp : null }, { optional: true });
      if (d === MISSING) { cache = null; return loadFull(); }
      if (!d || !d.code) { cache = null; return null; }
      const code = String(d.code);
      const stamp = d.stamp == null ? null : String(d.stamp);
      let state = d.state;
      if (state == null) {
        // La base de datos confirma que la sala y su sello son los de la caché enviada.
        if (!sent || sent.code !== code || sent.stamp !== stamp) { cache = null; return loadFull(); }
        state = sent.state;
      } else if (stamp != null) {
        cache = { code, stamp, state };
      }
      return { code, state: deepCopy(state), version: Number(d.version), presence: d.presence || {} };
    },
    createRoom,
    async commit(args) {
      const ok = await rpc('game_save', {
        p_code: String(args.code),
        p_expected_version: args.expectedVersion,
        p_state: args.state,
        p_next_deadline: toIso(args.nextDeadlineAt),
        p_snapshot_reason: args.snapshotReason || null,
        p_version: args.version != null ? args.version : args.expectedVersion + 1
      });
      return ok === true;
    },
    async touch(code, playerIds) {
      const ids = (playerIds || []).filter(Boolean).map(String);
      if (!code || !ids.length) return;
      await rpc('game_touch', { p_code: String(code), p_player_ids: ids });
    },
    async listSnapshots(code, limit) {
      const n = Math.max(1, Math.min(500, Math.floor(Number(limit)) || 50));
      const rows = await rpc('game_snapshots_list', { p_code: code ? String(code) : null, p_limit: n });
      return (Array.isArray(rows) ? rows : []).map(snapshotMeta);
    },
    async getSnapshot(id) {
      if (!/^\d{1,18}$/.test(String(id == null ? '' : id))) return null;
      const d = await rpc('game_snapshot_get', { p_id: Number(id) });
      if (!d || d.id == null) return null;
      return Object.assign(snapshotMeta(d), { state: d.state });
    },
    closeActive,
    // Cierra oldCode (copia 'cerrada') y activa code en una sola transacción. false si oldCode ya no está activa
    // o si otra petición activó una sala a la vez (no cambia nada y la API repite).
    async replaceRoom(oldCode, code, state, extra) {
      const x = extra || {};
      if (!missing.game_replace) {
        const ok = await rpc('game_replace', {
          p_old_code: String(oldCode),
          p_code: String(code),
          p_state: state,
          p_next_deadline: toIso(x.nextDeadlineAt),
          p_snapshot_reason: x.snapshotReason || null
        }, { optional: true });
        if (ok !== MISSING) return ok === true;
      }
      // Base de datos sin migrar: dos llamadas (si la segunda falla, hay que repetir el comando de administración).
      await closeActive(oldCode);
      return createRoom(code, state, extra);
    },
    // Una página de la exportación: las partidas solo en la primera (afterId 0) y hasta limit copias con id > afterId.
    // nextId es el afterId de la página siguiente o null si no quedan más.
    async exportPage(afterId, limit) {
      const after = /^\d{1,18}$/.test(String(afterId == null ? '' : afterId)) ? Number(afterId) : 0;
      const n = Math.max(1, Math.min(EXPORT_PAGE_MAX, Math.floor(Number(limit)) || pageSize));
      const d = (await rpc('game_export', { p_after_id: after, p_limit: n })) || {};
      const games = after === 0 ? (Array.isArray(d.games) ? d.games : []).map(g => ({
        code: g.code, active: !!g.active, state: g.state, version: g.version,
        nextDeadlineAt: toMs(g.next_deadline_at), createdAt: toMs(g.created_at), updatedAt: toMs(g.updated_at)
      })) : [];
      const snapshots = (Array.isArray(d.snapshots) ? d.snapshots : []).map(x => Object.assign(snapshotMeta(x), { state: x.state }));
      const next = d.next_id == null ? null : Number(d.next_id);
      return {
        exportedAt: new Date(toMs(d.exported_at) || Date.now()).toISOString(),
        games,
        snapshots,
        nextId: next != null && Number.isFinite(next) && next > after ? next : null
      };
    }
  };
}

export const SECRETS_TTL_MS = 5 * 60 * 1000;

// Completa secrets.cronSecret / secrets.adminSecret desde Supabase Vault (RPC game_vault_secrets) cuando no
// llegaron como secretos de la Edge Function. Los valores del entorno tienen prioridad. Se cachean SECRETS_TTL_MS.
// Devuelve refresh(): async, nunca lanza (si Vault falla, los secretos quedan vacíos y la API rechaza la llamada).
export function createSecretsLoader(client, secrets, options) {
  const opts = options || {};
  const ttl = opts.ttlMs || SECRETS_TTL_MS;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const log = typeof opts.log === 'function' ? opts.log : (...a) => console.error(...a);
  const fromEnv = { cronSecret: !!secrets.cronSecret, adminSecret: !!secrets.adminSecret };
  let loadedAt = 0;
  let pending = null;

  async function load() {
    try {
      const res = await client.rpc('game_vault_secrets', {});
      if (res && res.error) {
        log('No se pudieron leer los secretos de Vault:', res.error.code || '');
        return;
      }
      const d = (res && res.data) || {};
      if (!fromEnv.cronSecret) secrets.cronSecret = typeof d.game_cron_secret === 'string' ? d.game_cron_secret : '';
      if (!fromEnv.adminSecret) secrets.adminSecret = typeof d.game_admin_secret === 'string' ? d.game_admin_secret : '';
      loadedAt = now();
    } catch (e) {
      log('No se pudieron leer los secretos de Vault:', e && e.name ? e.name : 'Error');
    }
  }

  return async function refresh() {
    if (fromEnv.cronSecret && fromEnv.adminSecret) return secrets;
    if (loadedAt && now() - loadedAt < ttl) return secrets;
    if (!pending) pending = load().finally(() => { pending = null; });
    await pending;
    return secrets;
  };
}
