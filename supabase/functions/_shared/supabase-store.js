/*
 * 2080 · Los últimos días
 * Almacén sobre Postgres de Supabase. Implementa el contrato de store de api.js con una llamada RPC por
 * método (funciones game_* de supabase/migrations/*_game_schema.sql). Recibe cualquier cliente con
 * rpc(nombre, parámetros) -> {data, error} (supabase-js con la clave secreta, o uno falso en las pruebas).
 * Solo JS estándar: funciona en Deno (Edge Function) y en Node (pruebas).
 */

export const DB_ERROR_MESSAGE = 'No se pudo acceder a la base de datos. Inténtalo de nuevo en unos segundos.';
export const EXPORT_PAGE_SIZE = 50;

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

export function createSupabaseStore(client, options) {
  if (!client || typeof client.rpc !== 'function') throw new Error('createSupabaseStore necesita un cliente con rpc().');
  const opts = options || {};
  const pageSize = opts.exportPageSize || EXPORT_PAGE_SIZE;
  const log = typeof opts.log === 'function' ? opts.log : (...a) => console.error(...a);

  // Nunca se registran los parámetros (llevan estados con PIN); solo el nombre de la función y el código de error.
  async function rpc(name, params) {
    let res;
    try {
      res = await client.rpc(name, params || {});
    } catch (e) {
      log('RPC ' + name + ' sin respuesta:', e && e.name ? e.name : 'Error');
      throw dbError();
    }
    if (res && res.error) {
      log('RPC ' + name + ' falló:', res.error.code || '', res.error.message ? String(res.error.message).slice(0, 200) : '');
      throw dbError();
    }
    return res ? res.data : null;
  }

  return {
    async loadActive() {
      const d = await rpc('game_load', {});
      if (!d || !d.code) return null;
      return { code: String(d.code), state: d.state, version: Number(d.version), presence: d.presence || {} };
    },
    async createRoom(code, state, extra) {
      const x = extra || {};
      const ok = await rpc('game_create', {
        p_code: String(code),
        p_state: state,
        p_next_deadline: toIso(x.nextDeadlineAt),
        p_snapshot_reason: x.snapshotReason || null
      });
      return ok === true;
    },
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
    async closeActive(code) {
      const ok = await rpc('game_close', { p_code: String(code) });
      return ok === true;
    },
    async exportAll() {
      let after = 0;
      let games = [];
      let exportedAt = null;
      const snapshots = [];
      for (let page = 0; page < 100000; page++) {
        const d = (await rpc('game_export', { p_after_id: after, p_limit: pageSize })) || {};
        if (page === 0) {
          exportedAt = toMs(d.exported_at);
          games = (Array.isArray(d.games) ? d.games : []).map(g => ({
            code: g.code, active: !!g.active, state: g.state, version: g.version,
            nextDeadlineAt: toMs(g.next_deadline_at), createdAt: toMs(g.created_at), updatedAt: toMs(g.updated_at)
          }));
        }
        (Array.isArray(d.snapshots) ? d.snapshots : []).forEach(x => snapshots.push(Object.assign(snapshotMeta(x), { state: x.state })));
        if (d.next_id == null || Number(d.next_id) <= after) break;
        after = Number(d.next_id);
      }
      return { exportedAt: new Date(exportedAt || Date.now()).toISOString(), games, snapshots };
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
