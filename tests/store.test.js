/*
 * Pruebas del backend de Supabase sin desplegar:
 * - comprobaciones estáticas de las migraciones SQL (RLS, permisos, search_path, programador),
 * - supabase-store.js contra un cliente rpc falso con la misma semántica que las funciones game_* del SQL,
 * - api.js completo sobre ese almacén (crear, unirse, conflictos, tick, copias, cierre, importación, exportación),
 * - la capa HTTP de la Edge Function (CORS, límites, gzip, secretos por cabecera),
 * - scripts/admin.js contra un servidor local que usa la misma capa HTTP.
 * Si @electric-sql/pglite está instalado se podría probar el SQL real; si no, se indica y se omite.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

(async () => {
const root = path.join(__dirname, '..');
const shared = path.join(root, 'supabase', 'functions', '_shared');
const load = file => import(pathToFileURL(path.join(shared, file)).href);
const { createApi } = await load('api.js');
const storeModule = await load('supabase-store.js');
const { createSupabaseStore, DB_ERROR_MESSAGE } = storeModule;
const httpModule = await load('http.js');
const { createHttpHandler, readConfig, readServiceKey, corsHeaders, MAX_BODY_BYTES } = httpModule;

let failures = 0;
function assert(condition, message) {
  if (!condition) { failures++; console.error('FAIL:', message); }
  else console.log('ok:', message);
}

// ---------------------------------------------------------------------------
// 1. Migraciones SQL (comprobación estática)
// ---------------------------------------------------------------------------
const migDir = path.join(root, 'supabase', 'migrations');
const migFiles = fs.readdirSync(migDir).filter(f => f.endsWith('.sql')).sort();
const schemaFile = migFiles.find(f => /_game_schema\.sql$/.test(f));
const schedulerFile = migFiles.find(f => /_game_scheduler\.sql$/.test(f));
const vaultFile = migFiles.find(f => /_game_vault_secrets\.sql$/.test(f));
assert(migFiles.every(f => /^\d{14}_[a-z0-9_]+\.sql$/.test(f)), 'migration files are named <YYYYMMDDHHMMSS>_<name>.sql');
assert(schemaFile && vaultFile && schedulerFile && migFiles.indexOf(schemaFile) < migFiles.indexOf(vaultFile) && migFiles.indexOf(vaultFile) < migFiles.indexOf(schedulerFile), 'migrations run in order: schema, Vault secrets, scheduler');
const vaultSql = fs.readFileSync(path.join(migDir, vaultFile), 'utf8');
assert(/function public\.game_vault_secrets\(\)[\s\S]*security definer[\s\S]*set search_path = ''/.test(vaultSql) && /revoke all on function public\.game_vault_secrets\(\) from anon;/.test(vaultSql) && /revoke all on function public\.game_vault_secrets\(\) from authenticated;/.test(vaultSql) && /revoke all on function public\.game_vault_secrets\(\) from public;/.test(vaultSql) && /grant execute on function public\.game_vault_secrets\(\) to service_role;/.test(vaultSql), 'game_vault_secrets is SECURITY DEFINER with an empty search_path and only service_role can run it');
assert(/s\.name in \('game_cron_secret', 'game_admin_secret'\)/.test(vaultSql) && !/[0-9a-f]{32,}/i.test(vaultSql), 'game_vault_secrets exposes only the two game secrets and the file has no secret values');
const schemaSql = fs.readFileSync(path.join(migDir, schemaFile), 'utf8');
const schedulerSql = fs.readFileSync(path.join(migDir, schedulerFile), 'utf8');
const tables = ['games', 'game_snapshots', 'player_presence', 'room_status'];
assert(tables.every(t => new RegExp('create table if not exists public\\.' + t + '\\b').test(schemaSql)), 'the schema creates the four tables');
assert(tables.every(t => new RegExp('alter table public\\.' + t + ' enable row level security').test(schemaSql)), 'RLS is enabled on every table');
assert(/create unique index if not exists games_single_active on public\.games \(\(true\)\) where active/.test(schemaSql), 'a partial unique index allows a single active game');
const fnDefs = [...schemaSql.matchAll(/create or replace function (public\.\w+)\s*\(([\s\S]*?)\)\s*returns[\s\S]*?\$\$;/g)];
const fnNames = fnDefs.map(m => m[1]);
['game_load', 'game_create', 'game_save', 'game_touch', 'game_close', 'game_snapshots_list', 'game_snapshot_get', 'game_export', 'game_due']
  .forEach(n => assert(fnNames.includes('public.' + n), 'the schema defines the RPC ' + n));
assert(fnDefs.every(m => /set search_path = ''/.test(m[0])), 'every function sets search_path = \'\'');
assert(!/security definer/i.test(schemaSql + schedulerSql), 'no function is SECURITY DEFINER');
const revokeList = (/foreach v_fn in array array\[([\s\S]*?)\] loop/.exec(schemaSql) || [])[1] || '';
assert(fnNames.every(n => revokeList.includes("'" + n + '(')), 'every function is in the revoke/grant list (public, anon, authenticated revoked; service_role granted)');
assert(/revoke all on function %s from anon/.test(schemaSql) && /grant execute on function %s to service_role/.test(schemaSql), 'functions are revoked from anon and granted to service_role');
assert(/revoke all on table %s from anon/.test(schemaSql) && /grant select on table public\.room_status to anon, authenticated/.test(schemaSql), 'tables are revoked from anon and only room_status is readable');
assert(/create policy "room_status lectura publica" on public\.room_status for select to anon, authenticated using \(true\)/.test(schemaSql) && (schemaSql.match(/create policy/g) || []).length === 1, 'room_status has the only (select) policy');
assert(/alter publication supabase_realtime add table public\.room_status/.test(schemaSql) && /pg_publication where pubname = 'supabase_realtime'/.test(schemaSql), 'room_status joins the realtime publication when it exists');
assert(/after insert or update on public\.games/.test(schemaSql) && !/'pin'/.test(schemaSql.slice(schemaSql.indexOf('function public.game_room_status_'), schemaSql.indexOf('drop trigger if exists games_sync_columns'))), 'room_status is filled by a trigger without PINs');
assert(/where g\.code = p_code\s+and g\.active\s+and g\.version = p_expected_version/.test(schemaSql), 'game_save is a single optimistic UPDATE that requires an active room');
assert(/on conflict \(code\) do update[\s\S]*?where not g\.active/.test(schemaSql), 'game_create reactivates an inactive row with the same code');
assert(/offset 500/.test(schemaSql) && /interval '1 hour'/.test(schemaSql), 'snapshots are hourly or by reason, pruned to 500');
assert(!/delete from public\.games/.test(schemaSql), 'games are never deleted');
assert(/cron\.schedule\(\s*'game-tick',\s*'\* \* \* \* \*'/.test(schedulerSql) && /where public\.game_due\(\)/.test(schedulerSql), 'the cron job runs every minute and only calls the function when game_due()');
assert(/vault\.decrypted_secrets s where s\.name = 'game_project_url'/.test(schedulerSql) && /vault\.decrypted_secrets s where s\.name = 'game_cron_secret'/.test(schedulerSql) && /'x-cron-secret'/.test(schedulerSql), 'the cron job reads the URL and the cron secret from Vault');
assert(/cron\.unschedule\(j\.jobid\) from cron\.job j where j\.jobname = 'game-tick'/.test(schedulerSql) && /cron\.job_run_details where end_time < now\(\) - interval '7 days'/.test(schedulerSql), 'the scheduler is idempotent and cleans its run history weekly');
assert(!/[0-9a-f]{32,}/i.test(schemaSql + schedulerSql) && !/sb_secret_/.test(schemaSql + schedulerSql), 'migrations contain no secret values');

// Migración de refuerzo: aditiva (la función desplegada antes sigue funcionando) e idempotente.
const hardeningFile = migFiles.find(f => /_game_hardening\.sql$/.test(f));
assert(hardeningFile && migFiles.indexOf(hardeningFile) > migFiles.indexOf(schedulerFile), 'the hardening migration exists and runs after the scheduler');
const hardSql = hardeningFile ? fs.readFileSync(path.join(migDir, hardeningFile), 'utf8') : '';
const hardCode = hardSql.replace(/--[^\n]*/g, '');
const hardUpdates = hardCode.match(/\bupdate public\.[^;]*;/gi) || [];
assert(!/\b(drop|truncate|delete)\b/i.test(hardCode) && hardUpdates.length === 1 && /^update public\.games g set active = false, next_deadline_at = null where g\.code = p_old_code;$/.test(hardUpdates[0]), 'the hardening migration has no DROP, TRUNCATE, DELETE or data rewrite (its only UPDATE closes the replaced room)');
const hardDefs = [...hardSql.matchAll(/create or replace function (public\.\w+)\s*\(([\s\S]*?)\)\s*returns[\s\S]*?\$\$;/g)];
const hardNames = hardDefs.map(m => m[1]);
assert(['public.game_rev_', 'public.game_load_since', 'public.game_replace'].every(n => hardNames.includes(n)), 'the hardening migration defines game_rev_, game_load_since and game_replace');
assert(hardNames.every(n => !fnNames.includes(n)), 'the hardening migration does not redefine any function of the schema used by the deployed function');
assert(hardDefs.every(m => /set search_path = ''/.test(m[0])) && !/security definer/i.test(hardSql), 'new functions set search_path = \'\' and none is SECURITY DEFINER');
const hardRevokes = (/foreach v_fn in array array\[([\s\S]*?)\] loop/.exec(hardSql) || [])[1] || '';
assert(hardNames.every(n => hardRevokes.includes("'" + n + '(')) && /revoke all on function %s from public/.test(hardSql) && /revoke all on function %s from anon/.test(hardSql) && /revoke all on function %s from authenticated/.test(hardSql) && /grant execute on function %s to service_role/.test(hardSql), 'every new function is revoked from public, anon and authenticated and granted to service_role');
assert(/create sequence if not exists public\.game_rev_seq/.test(hardSql) && /alter table public\.games add column if not exists rev bigint;/.test(hardSql) && /create or replace trigger games_rev\s+before insert or update on public\.games/.test(hardSql) && /new\.rev := nextval\('public\.game_rev_seq'\)/.test(hardSql), 'a BEFORE INSERT OR UPDATE trigger stamps every games write from a sequence');
assert(/revoke all on sequence public\.game_rev_seq from anon/.test(hardSql) && /grant usage, select on sequence public\.game_rev_seq to service_role/.test(hardSql), 'only service_role can use the stamp sequence');
assert(/'state', case when p_code is not null and p_stamp is not null and v_game\.code = p_code and v_stamp = p_stamp\s+then null else v_game\.state end/.test(hardSql), 'game_load_since omits the state only when code and stamp match');
assert(/perform 1 from public\.games g where g\.code = p_old_code and g\.active for update;/.test(hardSql) && /exception when unique_violation then\s+return false;/.test(hardSql) && /perform public\.game_snapshot_\(p_old_code, 'cerrada'\)/.test(hardSql), 'game_replace locks the old room, closes it with a snapshot and rolls back on conflict');
assert(/if to_regprocedure\('public\.rls_auto_enable\(\)'\) is not null then[\s\S]*revoke execute on function public\.rls_auto_enable\(\) from anon[\s\S]*from authenticated/.test(hardSql), 'rls_auto_enable() is revoked from anon and authenticated only if it exists');
assert(!/[0-9a-f]{32,}/i.test(hardSql) && !/sb_secret_/.test(hardSql), 'the hardening migration contains no secret values');

// ---------------------------------------------------------------------------
// 2. Cliente rpc falso con la semántica de las funciones game_* del SQL
// ---------------------------------------------------------------------------
const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
function sqlInt(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.floor(v);
  if (typeof v === 'string' && /^-?[0-9]{1,9}$/.test(v)) return Number(v);
  return null;
}
function createFakeSupabase(now) {
  const db = { games: {}, snapshots: [], presence: {}, roomStatus: {}, seq: 0, revSeq: 0, calls: [], replies: [] };
  const ts = iso => (iso == null ? null : Date.parse(iso));
  const active = () => Object.values(db.games).find(g => g.active) || null;
  function writeGame(g) {
    g.rev = ++db.revSeq; // disparador games_rev de *_game_hardening.sql
    g.phase = g.state.phase == null ? null : String(g.state.phase);
    g.round = sqlInt(g.state.round);
    g.updated_at = now();
    const players = Array.isArray(g.state.players) ? g.state.players.filter(p => String(p && p.expelled) !== 'true').length : 0;
    db.roomStatus[g.code] = { code: g.code, active: g.active, version: g.version, phase: g.phase, round: g.round, total_rounds: sqlInt(g.state.totalRounds), players, updated_at: now() };
  }
  function snapshot(code, reason) {
    if (reason == null) {
      const mine = db.snapshots.filter(s => s.code === code);
      const last = mine.length ? Math.max(...mine.map(s => s.created_at)) : null;
      if (last != null && last > now() - 3600000) return;
    }
    const g = db.games[code];
    db.snapshots.push({ id: ++db.seq, code, version: g.version, round: g.round, phase: g.phase, reason: reason == null ? null : reason, state: clone(g.state), created_at: now() });
    const mine = db.snapshots.filter(s => s.code === code).sort((a, b) => b.created_at - a.created_at || b.id - a.id);
    mine.slice(500).forEach(old => db.snapshots.splice(db.snapshots.indexOf(old), 1));
  }
  const meta = s => ({ id: s.id, code: s.code, version: s.version, round: s.round, phase: s.phase, reason: s.reason, created_at: s.created_at });
  const fns = {
    game_load() {
      const g = active();
      if (!g) return null;
      return { code: g.code, state: g.state, version: g.version, presence: Object.assign({}, db.presence[g.code] || {}) };
    },
    game_load_since({ p_code, p_stamp }) {
      const g = active();
      if (!g) return null;
      const stamp = String(g.rev || 0);
      const same = p_code != null && p_stamp != null && g.code === p_code && stamp === p_stamp;
      return { code: g.code, version: g.version, presence: Object.assign({}, db.presence[g.code] || {}), stamp, state: same ? null : g.state };
    },
    game_replace({ p_old_code, p_code, p_state, p_next_deadline, p_snapshot_reason }) {
      if (!p_code || !p_state || typeof p_state !== 'object' || Array.isArray(p_state)) throw new Error('estado no válido');
      const old = db.games[p_old_code];
      if (!old || !old.active) return false;
      snapshot(p_old_code, 'cerrada');
      old.active = false;
      old.next_deadline_at = null;
      writeGame(old);
      const prev = db.games[p_code];
      const g = { code: p_code, active: true, state: p_state, version: sqlInt(p_state.version) || 1, next_deadline_at: ts(p_next_deadline), created_at: prev ? prev.created_at : now() };
      db.games[p_code] = g;
      writeGame(g);
      snapshot(p_code, p_snapshot_reason);
      return true;
    },
    game_create({ p_code, p_state, p_next_deadline, p_snapshot_reason }) {
      if (!p_code || !p_state || typeof p_state !== 'object' || Array.isArray(p_state)) throw new Error('estado no válido');
      if (active()) return false;
      const prev = db.games[p_code];
      if (prev && prev.active) return false;
      const g = { code: p_code, active: true, state: p_state, version: sqlInt(p_state.version) || 1, next_deadline_at: ts(p_next_deadline), created_at: prev ? prev.created_at : now() };
      db.games[p_code] = g;
      writeGame(g);
      snapshot(p_code, p_snapshot_reason);
      return true;
    },
    game_save({ p_code, p_expected_version, p_state, p_next_deadline, p_snapshot_reason, p_version }) {
      if (!p_state || typeof p_state !== 'object' || Array.isArray(p_state)) throw new Error('estado no válido');
      const g = db.games[p_code];
      if (!g || !g.active || g.version !== p_expected_version) return false;
      g.state = p_state;
      g.version = p_version != null ? p_version : p_expected_version + 1;
      g.next_deadline_at = ts(p_next_deadline);
      writeGame(g);
      snapshot(p_code, p_snapshot_reason);
      return true;
    },
    game_touch({ p_code, p_player_ids }) {
      if (!db.games[p_code]) return null;
      const map = db.presence[p_code] = db.presence[p_code] || {};
      (p_player_ids || []).slice(0, 100).forEach(id => { if (id != null) map[id] = now(); });
      return null;
    },
    game_close({ p_code }) {
      const g = db.games[p_code];
      if (!g || !g.active) return false;
      snapshot(p_code, 'cerrada');
      g.active = false;
      g.next_deadline_at = null;
      writeGame(g);
      return true;
    },
    game_snapshots_list({ p_code, p_limit }) {
      const n = Math.max(1, Math.min(p_limit == null ? 50 : p_limit, 500));
      return db.snapshots.filter(s => p_code == null || s.code === p_code).sort((a, b) => b.created_at - a.created_at || b.id - a.id).slice(0, n).map(meta);
    },
    game_snapshot_get({ p_id }) {
      const s = db.snapshots.find(x => x.id === p_id);
      return s ? Object.assign(meta(s), { state: s.state }) : null;
    },
    game_export({ p_after_id, p_limit }) {
      const limit = Math.max(1, Math.min(p_limit == null ? 50 : p_limit, 200));
      const games = (p_after_id || 0) === 0 ? Object.values(db.games).map(g => ({ code: g.code, active: g.active, state: g.state, version: g.version, phase: g.phase, round: g.round, next_deadline_at: g.next_deadline_at, created_at: g.created_at, updated_at: g.updated_at })) : null;
      const page = db.snapshots.filter(s => s.id > (p_after_id || 0)).sort((a, b) => a.id - b.id).slice(0, limit);
      return { exported_at: now(), games, snapshots: page.map(s => Object.assign(meta(s), { state: s.state })), next_id: page.length === limit ? page[page.length - 1].id : null };
    },
    game_due() {
      const g = active();
      return !!g && g.next_deadline_at != null && g.next_deadline_at <= now();
    }
  };
  return {
    db,
    fail: null,
    // Funciones que la base de datos "todavía no tiene" (para probar el respaldo sin migrar).
    disabled: new Set(),
    // Error fijo por función: {nombre: código}.
    errors: {},
    async rpc(name, params) {
      db.calls.push(name);
      if (this.fail) return this.fail(name, params);
      if (this.errors[name]) return { data: null, error: { code: this.errors[name], message: 'error simulado en ' + name } };
      if (!fns[name] || this.disabled.has(name)) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + name } };
      try {
        const data = clone(fns[name](clone(params) || {}));
        db.replies.push({ name, data });
        return { data, error: null };
      }
      catch (e) { return { data: null, error: { code: 'P0001', message: e.message } }; }
    }
  };
}

// ---------------------------------------------------------------------------
// 3. supabase-store.js
// ---------------------------------------------------------------------------
let clock = Date.parse('2026-12-04T15:00:00Z');
const now = () => clock;
const logs = [];
const quietLog = (...a) => logs.push(a.join(' '));
let fake = createFakeSupabase(now);
let store = createSupabaseStore(fake, { log: quietLog, exportPageSize: 7 });
assert(Object.keys(storeModule).includes('createSupabaseStore'), 'supabase-store.js exports createSupabaseStore');
assert((await store.loadActive()) === null, 'loadActive returns null when there is no active game');
const st = (code, version, extra) => Object.assign({ code, version, phase: 'lobby', round: 0, totalRounds: 5, players: [{ id: 'p1', name: 'Ana', pin: '1234' }, { id: 'p2', name: 'Beto', pin: '5678', expelled: true }] }, extra || {});
assert(await store.createRoom('100001', st('100001', 1), { nextDeadlineAt: null }), 'createRoom creates the active game');
let room = await store.loadActive();
assert(room.code === '100001' && room.version === 1 && room.state.players.length === 2 && JSON.stringify(room.presence) === '{}', 'create + load roundtrip');
assert(fake.db.snapshots.length === 1 && fake.db.snapshots[0].reason === null, 'the first save keeps an hourly snapshot');
assert(!(await store.createRoom('100002', st('100002', 1))), 'createRoom fails while another game is active');
assert(await store.commit({ code: '100001', expectedVersion: 1, version: 2, state: st('100001', 2, { phase: 'action', round: 1 }), nextDeadlineAt: clock + 60000, snapshotReason: 'r1' }), 'commit with the current version saves');
assert(fake.db.games['100001'].next_deadline_at === clock + 60000, 'nextDeadlineAt travels as a timestamp');
assert(!(await store.commit({ code: '100001', expectedVersion: 1, version: 2, state: st('100001', 2, { phase: 'summary' }), nextDeadlineAt: null })), 'a stale expected version returns false');
room = await store.loadActive();
assert(room.version === 2 && room.state.phase === 'action', 'a stale commit leaves the state unchanged');
const rs = fake.db.roomStatus['100001'];
assert(rs.version === 2 && rs.phase === 'action' && rs.round === 1 && rs.total_rounds === 5 && rs.players === 1 && !JSON.stringify(rs).includes('pin'), 'room_status mirrors version/phase/round and has no PIN');
assert(fake.db.snapshots.length === 2 && fake.db.snapshots[1].reason === 'r1', 'a commit with a reason stores a snapshot');
await store.commit({ code: '100001', expectedVersion: 2, version: 3, state: st('100001', 3, { phase: 'action', round: 1 }), nextDeadlineAt: clock + 60000 });
assert(fake.db.snapshots.length === 2, 'a commit within the hour without reason stores no snapshot');
clock += 3600000;
await store.commit({ code: '100001', expectedVersion: 3, version: 4, state: st('100001', 4, { phase: 'action', round: 1 }), nextDeadlineAt: clock + 60000 });
assert(fake.db.snapshots.length === 3 && fake.db.snapshots[2].reason === null, 'a commit one hour after the last snapshot stores another');
await store.touch('100001', ['p1', 'p1', null]);
room = await store.loadActive();
assert(room.presence.p1 === clock && room.version === 4, 'touch records presence without changing the version');
const touchCalls = fake.db.calls.length;
await store.touch('100001', []);
assert(fake.db.calls.length === touchCalls, 'touch with no players does not call the database');
assert(!(await fake.rpc('game_due')).data, 'game_due() is false before the deadline');
clock += 61000;
assert((await fake.rpc('game_due')).data === true, 'game_due() is true once the deadline passed');
let list = await store.listSnapshots('100001', 2);
assert(list.length === 2 && list[0].createdAt >= list[1].createdAt && list.every(x => x.state === undefined && typeof x.createdAt === 'number'), 'listSnapshots returns metadata newest first with createdAt in ms');
const snap = await store.getSnapshot(list[1].id);
assert(snap && snap.id === list[1].id && snap.state && snap.state.code === '100001' && typeof snap.createdAt === 'number', 'getSnapshot returns the state and createdAt in ms');
assert((await store.getSnapshot('1; drop table games')) === null && (await store.getSnapshot(99999)) === null, 'getSnapshot returns null for invalid or unknown ids');
assert(await store.closeActive('100001'), 'closeActive closes the active game');
assert(fake.db.games['100001'] && fake.db.games['100001'].active === false && fake.db.snapshots[fake.db.snapshots.length - 1].reason === 'cerrada', 'closeActive keeps the row and stores a cerrada snapshot');
assert(fake.db.roomStatus['100001'].active === false, 'room_status shows the closed game as inactive');
assert(!(await store.closeActive('100001')) && (await store.loadActive()) === null, 'closing twice is safe and no game stays active');
assert(!(await store.commit({ code: '100001', expectedVersion: 5, version: 6, state: st('100001', 6), nextDeadlineAt: null })), 'commit is refused on an inactive game');
assert(await store.createRoom('100002', st('100002', 1)), 'a new game can be created after closing');
await store.closeActive('100002');
assert(await store.createRoom('100001', st('100001', 9)) && (await store.loadActive()).version === 9, 'createRoom reactivates an inactive game with the same code');
const snapsBefore = fake.db.snapshots.length;
for (let v = 9; v < 9 + 505; v++) await store.commit({ code: '100001', expectedVersion: v, version: v + 1, state: st('100001', v + 1), nextDeadlineAt: null, snapshotReason: 'r' + v });
assert(fake.db.snapshots.filter(s => s.code === '100001').length === 500 && fake.db.snapshots.some(s => s.code === '100002'), 'snapshots are pruned to the newest 500 per room only');
assert(snapsBefore > 0, 'older snapshots existed before pruning');
const exportCallsBefore = fake.db.calls.filter(c => c === 'game_export').length;
const firstPage = await store.exportPage();
assert(firstPage.games.length === 2 && firstPage.games.every(g => typeof g.createdAt === 'number' && g.state) && firstPage.snapshots.length === 7 && firstPage.nextId === firstPage.snapshots[6].id && !Number.isNaN(Date.parse(firstPage.exportedAt)), 'exportPage() returns the games and the first page of snapshots (default size) with nextId');
const pagedSnaps = firstPage.snapshots.slice();
let pageAfter = firstPage.nextId;
let laterPagesHaveGames = false;
while (pageAfter != null) {
  const p = await store.exportPage(pageAfter, 7);
  if (p.games.length) laterPagesHaveGames = true;
  pagedSnaps.push(...p.snapshots);
  pageAfter = p.nextId;
}
assert(pagedSnaps.length === fake.db.snapshots.length && pagedSnaps.every((s, i) => i === 0 || s.id > pagedSnaps[i - 1].id) && pagedSnaps.every(s => s.state && typeof s.createdAt === 'number') && !laterPagesHaveGames, 'paging exportPage(nextId) returns every snapshot once in id order, games only on the first page');
assert(fake.db.calls.filter(c => c === 'game_export').length - exportCallsBefore === Math.ceil(fake.db.snapshots.length / 7) + (fake.db.snapshots.length % 7 === 0 ? 1 : 0), 'each exportPage call is a single game_export RPC');
const bigPage = await store.exportPage(0, 999);
assert(bigPage.snapshots.length === storeModule.EXPORT_PAGE_MAX && (await store.exportPage('x; drop', 2)).games.length === 2, 'exportPage caps the page at 50 snapshots and treats an invalid afterId as 0');

// Caché de estado con sello (game_load_since): sin reenviar el estado si la sala no cambió.
{
  const cf = createFakeSupabase(now);
  const cs = createSupabaseStore(cf, { log: quietLog });
  const lastReply = name => cf.db.replies.filter(x => x.name === name).slice(-1)[0];
  await cs.createRoom('300001', st('300001', 1, { phase: 'action', round: 1 }));
  const a = await cs.loadActive();
  assert(lastReply('game_load_since').data.state !== null && a.state.phase === 'action' && !cf.db.calls.includes('game_load'), 'the first load uses game_load_since and receives the full state');
  a.state.phase = 'modificado';
  a.state.players.push({ id: 'intruso' });
  const b = await cs.loadActive();
  assert(lastReply('game_load_since').data.state === null && b.state.phase === 'action' && b.state.players.length === 2 && b.version === 1, 'an unchanged room is not resent and the cached state is returned as an independent copy');
  b.state.round = 99;
  const b2 = await cs.loadActive();
  assert(b2.state.round === 1 && b2.state !== b.state, 'every cache hit returns a fresh deep copy (the engine never touches the cached object)');
  await cs.touch('300001', ['p1']);
  const b3 = await cs.loadActive();
  assert(lastReply('game_load_since').data.state === null && b3.presence.p1 === clock, 'presence changes do not resend the state but presence is always fresh');
  assert(await cs.commit({ code: '300001', expectedVersion: 1, version: 2, state: st('300001', 2, { phase: 'summary', round: 1 }), nextDeadlineAt: null }), 'commit through the caching store');
  const c = await cs.loadActive();
  assert(lastReply('game_load_since').data.state !== null && c.state.phase === 'summary' && c.version === 2, 'after a write the new stamp forces a full reload');
  // Restaurar reutilizando un número de versión antiguo: misma sala y misma versión, contenido distinto.
  const other = createSupabaseStore(cf, { log: quietLog });
  await other.closeActive('300001');
  await other.createRoom('300001', st('300001', 2, { phase: 'action', round: 7 }));
  const d = await cs.loadActive();
  assert(d.version === 2 && d.state.round === 7 && d.state.phase === 'action', 'a restore that reuses an older version number but has a new stamp is reloaded (version alone would be stale)');
  // replaceRoom: cierre y activación en una sola RPC.
  const callsBefore = cf.db.calls.length;
  assert(await cs.replaceRoom('300001', '300002', st('300002', 5), { snapshotReason: 'importada' }), 'replaceRoom activates the new room');
  const replaceCalls = cf.db.calls.slice(callsBefore);
  assert(replaceCalls.length === 1 && replaceCalls[0] === 'game_replace', 'replaceRoom is a single game_replace RPC');
  assert(cf.db.games['300001'].active === false && cf.db.games['300002'].active && cf.db.snapshots.some(x => x.code === '300001' && x.reason === 'cerrada') && cf.db.snapshots[cf.db.snapshots.length - 1].reason === 'importada', 'game_replace closes the old room with a cerrada snapshot and stores the new one');
  assert(!(await cs.replaceRoom('300001', '300003', st('300003', 1))) && !cf.db.games['300003'] && cf.db.games['300002'].active, 'replaceRoom returns false and changes nothing when the old room is no longer active');
  assert((await cs.loadActive()).code === '300002', 'the replaced room is loaded');
  // Base de datos sin la migración: se usan las funciones anteriores.
  const nf = createFakeSupabase(now);
  nf.disabled = new Set(['game_load_since', 'game_replace']);
  const missingLogs = [];
  const ns = createSupabaseStore(nf, { log: (...x) => missingLogs.push(x.join(' ')) });
  await ns.createRoom('400001', st('400001', 1));
  const e1 = await ns.loadActive();
  const e2 = await ns.loadActive();
  assert(e1.code === '400001' && e2.version === 1 && nf.db.calls.filter(x => x === 'game_load_since').length === 1 && nf.db.calls.filter(x => x === 'game_load').length === 2, 'without game_load_since the store falls back to game_load and stops trying the missing RPC');
  assert(await ns.replaceRoom('400001', '400002', st('400002', 3), { snapshotReason: 'importada' }) && nf.db.calls.includes('game_close') && nf.db.games['400002'].active && !nf.db.games['400001'].active, 'without game_replace the store falls back to game_close + game_create');
  assert(missingLogs.length === 2 && missingLogs.every(l => /no existe todavía/.test(l) && /game_hardening/.test(l)), 'a missing RPC is logged once with a hint to apply the migration');
  const of = createFakeSupabase(now);
  of.errors.game_load_since = '42883';
  const os_ = createSupabaseStore(of, { log: quietLog });
  await os_.createRoom('500001', st('500001', 1));
  const e3 = await os_.loadActive();
  assert(e3 && e3.code === '500001' && of.db.calls.includes('game_load'), 'the Postgres code 42883 (function does not exist) also falls back to game_load');
  const xf = createFakeSupabase(now);
  xf.errors.game_load_since = '57014';
  const xs = createSupabaseStore(xf, { log: quietLog });
  let loadError = null;
  try { await xs.loadActive(); } catch (err) { loadError = err; }
  assert(loadError && loadError.message === DB_ERROR_MESSAGE && !xf.db.calls.includes('game_load'), 'other errors of game_load_since are not mistaken for a missing function');
}

// Errores de la base de datos: mensaje en español sin detalles de SQL.
fake.fail = () => ({ data: null, error: { code: '42P01', message: 'relation "public.games" does not exist' } });
let thrown = null;
try { await store.loadActive(); } catch (e) { thrown = e; }
assert(thrown && thrown.message === DB_ERROR_MESSAGE && thrown.expose === true && !/relation|games/.test(thrown.message), 'RPC errors become a Spanish message without SQL details');
fake.fail = () => { throw new TypeError('fetch failed'); };
thrown = null;
try { await store.commit({ code: 'x', expectedVersion: 1, state: {}, nextDeadlineAt: null }); } catch (e) { thrown = e; }
assert(thrown && thrown.message === DB_ERROR_MESSAGE, 'network failures become the same Spanish message');
assert(logs.length >= 2 && logs.every(l => !l.includes('1234') && !l.includes('5678')), 'database errors are logged without PINs or states');
fake.fail = null;

// ---------------------------------------------------------------------------
// 4. api.js completo sobre supabase-store.js
// ---------------------------------------------------------------------------
let randomSeed = 2080;
const random = () => { randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0; return randomSeed / 4294967296; };
let uid = 0;
const engineDeps = { now, random, uuid: () => 'id-' + (++uid), defaultTimeZone: 'America/Bogota' };
clock = Date.parse('2026-12-04T15:00:00Z');
fake = createFakeSupabase(now);
store = createSupabaseStore(fake, { log: quietLog, exportPageSize: 3 });
const secrets = { adminSecret: 'admin-secreto-de-prueba', cronSecret: 'cron-secreto-de-prueba' };
const api = createApi({ store, engineDeps, secrets, sleep: async () => {} });
const ADMIN = { adminSecret: secrets.adminSecret };
const CRON = { cronSecret: secrets.cronSecret };
const ok = async (fn, args, auth) => {
  const out = await api.handle({ fn, args, auth });
  if (!out.ok) throw new Error(fn + ': ' + out.error);
  return out.result;
};
assert((await ok('getRoomInfo', [])).active === false, 'API: getRoomInfo reports no active room on an empty database');
const made = await ok('createRoom', ['Nora', 'medico', '8001', { mode: 'live', totalRounds: 3, roundMinutes: 10 }]);
const N = { id: made.playerId, pin: '8001' };
const O = { id: (await ok('joinRoom', [made.code, 'Omar', 'agricultor', '8002'])).playerId, pin: '8002' };
room = await store.loadActive();
assert(room.code === made.code && room.version === 2 && room.presence[N.id] === clock && room.presence[O.id] === clock, 'API: create and join are stored with presence');
const savesBefore = fake.db.calls.filter(c => c === 'game_save').length;
const polled = await ok('getGameState', [made.code, N.id, N.pin, 2]);
assert(polled.unchanged === true && fake.db.calls.filter(c => c === 'game_save').length === savesBefore, 'API: an unchanged poll does not save');
// Conflicto: otra petición guarda entre la carga y el guardado.
const realRpc = fake.rpc.bind(fake);
let injected = false;
fake.rpc = async function (name, params) {
  if (name === 'game_save' && !injected) {
    injected = true;
    await api.handle({ fn: 'gameAction', args: [O.id, O.pin, 'chat', { channel: 'public', text: 'Mensaje de Omar' }] });
  }
  return realRpc(name, params);
};
const raced = await api.handle({ fn: 'gameAction', args: [N.id, N.pin, 'chat', { channel: 'public', text: 'Mensaje de Nora' }] });
fake.rpc = realRpc;
room = await store.loadActive();
assert(raced.ok && room.state.chats.some(c => c.text === 'Mensaje de Omar') && room.state.chats.some(c => c.text === 'Mensaje de Nora') && room.version === 4, 'API: a version conflict is retried and no message is lost');
await ok('gameAction', [N.id, N.pin, 'start', {}]);
room = await store.loadActive();
assert(room.state.phase === 'action' && fake.db.snapshots.some(s => s.reason === 'r1') && fake.db.games[made.code].next_deadline_at === room.state.roundEndsAt, 'API: start stores an r1 snapshot and the next deadline');
assert(!(await fake.rpc('game_due')).data && !(await ok('tick', [], CRON)).changed, 'API: nothing is due and tick is idle');
clock = room.state.roundEndsAt + 1000;
assert((await fake.rpc('game_due')).data === true, 'API: the deadline makes game_due() true');
assert((await ok('tick', [], CRON)).changed && !(await fake.rpc('game_due')).data, 'API: tick advances and the next deadline is in the future');
assert((await api.handle({ fn: 'tick', args: [] })).error === 'No autorizado.', 'API: tick without the cron secret is refused');
const backups = await ok('listBackups', [], ADMIN);
assert(backups.length >= 2 && backups[0].createdAt >= backups[backups.length - 1].createdAt, 'API: listBackups works over Supabase');
const restored = await ok('restoreBackup', [backups.find(b => b.reason === 'r1').id], ADMIN);
room = await store.loadActive();
assert(restored.round === 1 && room.state.paused && fake.db.snapshots[fake.db.snapshots.length - 1].reason === 'restaurada', 'API: restoreBackup restores paused with a restaurada snapshot');
const exported = await ok('exportData', [], ADMIN);
assert(exported.games.length === 1 && exported.snapshots.length === fake.db.snapshots.length && exported.nextId === null, 'API: exportData() returns the games and a first page of up to 20 snapshots');
const apiPages = [await ok('exportData', [0, 2], ADMIN)];
while (apiPages[apiPages.length - 1].nextId != null) apiPages.push(await ok('exportData', [apiPages[apiPages.length - 1].nextId, 2], ADMIN));
const apiSnaps = apiPages.flatMap(p => p.snapshots);
assert(apiPages.length > 1 && apiPages[0].games.length === 1 && apiPages.slice(1).every(p => p.games.length === 0) && apiSnaps.length === fake.db.snapshots.length && new Set(apiSnaps.map(s => s.id)).size === apiSnaps.length, 'API: exportData(afterId, 2) pages through every snapshot exactly once (' + apiPages.length + ' pages, ' + apiSnaps.length + '/' + fake.db.snapshots.length + ' snapshots)');
// Importar un estado tipo Apps Script, con configuración heredada 'continuous' que se conserva tal cual.
const legacy = clone(exported.games[0].state);
legacy.code = '246810'; legacy.version = 51; legacy.mode = 'continuous'; legacy.config = { mode: 'continuous', totalRounds: 3, roundMinutes: 1440, randomRoles: false };
legacy.phase = 'action'; legacy.paused = false; legacy.roundEndsAt = clock + 3600000;
delete legacy.offers; delete legacy.notifs;
const callsBeforeImport = fake.db.calls.length;
const imported = await ok('importState', [JSON.stringify(legacy)], ADMIN);
const importCalls = fake.db.calls.slice(callsBeforeImport);
assert(importCalls.filter(c => c === 'game_replace').length === 1 && !importCalls.includes('game_close') && !importCalls.includes('game_create'), 'API: importing another room uses one atomic game_replace RPC');
room = await store.loadActive();
assert(imported.code === '246810' && room.code === '246810' && room.version === 52 && room.state.paused, 'API: importState activates the imported game paused with a higher version');
assert(room.state.mode === 'continuous' && room.state.config.mode === 'continuous' && Array.isArray(room.state.offers), 'API: an imported legacy continuous config is kept as is and normalized');
assert(fake.db.games[made.code].active === false && fake.db.snapshots.some(s => s.code === made.code && s.reason === 'cerrada') && fake.db.snapshots[fake.db.snapshots.length - 1].reason === 'importada', 'API: import closes the previous game with a snapshot and stores an importada snapshot');
const host = room.state.players.find(p => p.isHost);
assert((await ok('getGameState', ['246810', host.id, String(host.pin)])).paused, 'API: imported players keep their PINs');
const closed = await ok('closeRoom', [], ADMIN);
assert(closed.closed && !(await ok('getRoomInfo', [])).active && Object.keys(fake.db.games).length === 2, 'API: closeRoom keeps every game row');
fake.fail = () => ({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
const failed = await api.handle({ fn: 'getRoomInfo', args: [] });
assert(!failed.ok && failed.error === DB_ERROR_MESSAGE, 'API: database failures reach the player as a Spanish message');
fake.fail = null;

// ---------------------------------------------------------------------------
// 5. Capa HTTP de la Edge Function
// ---------------------------------------------------------------------------
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_nuevo"}', SUPABASE_SERVICE_ROLE_KEY: 'jwt-heredado', GAME_ALLOWED_ORIGIN: 'https://a.github.io/, https://b.example' };
assert(readServiceKey(n => env[n]) === 'sb_secret_nuevo', 'the secret key comes from SUPABASE_SECRET_KEYS.default');
assert(readServiceKey(n => (n === 'SUPABASE_SECRET_KEYS' ? 'no-json' : env[n])) === 'jwt-heredado', 'it falls back to SUPABASE_SERVICE_ROLE_KEY');
const cfg = readConfig(n => env[n]);
assert(cfg.timeZone === 'America/Bogota' && cfg.cronSecret === '' && cfg.allowedOrigins.join('|') === 'https://a.github.io|https://b.example', 'readConfig defaults the time zone and parses the allowed origins');
assert(readConfig(() => undefined).allowedOrigins.join() === '*', 'without GAME_ALLOWED_ORIGIN every origin is allowed');
assert(corsHeaders('https://evil.example', cfg.allowedOrigins)['Access-Control-Allow-Origin'] === undefined && corsHeaders('https://b.example', cfg.allowedOrigins)['Access-Control-Allow-Origin'] === 'https://b.example', 'CORS only echoes allowed origins');

const seen = [];
const fakeApi = { async handle(req) { seen.push(req); return req.fn === 'big' ? { ok: true, result: 'x'.repeat(5000) } : { ok: true, result: { fn: req.fn } }; } };
const handlerSecrets = { adminSecret: 'admin-http' };
let refreshes = 0;
const handler = createHttpHandler({ api: fakeApi, secrets: handlerSecrets, refreshSecrets: async () => { refreshes++; }, allowedOrigins: ['*'] });
const URL_ = 'https://x.supabase.co/functions/v1/game';
const post = (body, headers) => new Request(URL_, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body });
let res = await handler(new Request(URL_, { method: 'OPTIONS', headers: { Origin: 'https://a.github.io' } }));
assert(res.status === 204 && res.headers.get('access-control-allow-origin') === '*' && /x-admin-secret/.test(res.headers.get('access-control-allow-headers')) && /apikey/.test(res.headers.get('access-control-allow-headers')) && /POST/.test(res.headers.get('access-control-allow-methods')), 'OPTIONS answers 204 with CORS headers');
res = await handler(new Request(URL_, { method: 'GET' }));
assert(res.status === 405 && (await res.json()).ok === false, 'GET is refused with 405');
res = await handler(post('x'.repeat(MAX_BODY_BYTES + 1)));
assert(res.status === 413 && (await res.json()).error.includes('demasiado grande'), 'bodies over 64 KB are refused with 413');
res = await handler(post(JSON.stringify({ fn: 'importState', args: ['x'.repeat(MAX_BODY_BYTES + 10)] }), { 'x-admin-secret': 'otro' }));
assert(res.status === 413, 'a wrong admin secret does not lift the 64 KB limit');
res = await handler(post(JSON.stringify({ fn: 'importState', args: ['x'.repeat(MAX_BODY_BYTES + 10)] }), { 'x-admin-secret': 'admin-http' }));
assert(res.status === 200 && seen[seen.length - 1].fn === 'importState', 'the admin secret allows importing a large state');
res = await handler(post('{no json'));
assert(res.status === 400 && (await res.json()).error === 'Petición no válida.', 'invalid JSON answers 400');
res = await handler(post(JSON.stringify({ fn: 'tick', args: [] }), { 'x-cron-secret': 'c1', 'x-admin-secret': 'a1' }));
const last = seen[seen.length - 1];
assert(res.status === 200 && last.fn === 'tick' && last.auth.cronSecret === 'c1' && last.auth.adminSecret === 'a1' && Array.isArray(last.args), 'secrets travel from headers to api.handle auth');
res = await handler(post(JSON.stringify({ fn: 'getRoomInfo', args: 'no-array' })));
assert(Array.isArray(seen[seen.length - 1].args) && seen[seen.length - 1].args.length === 0 && !res.headers.get('content-encoding'), 'non-array args become [] and small answers are not compressed');
const refreshesBefore = refreshes;
await handler(post(JSON.stringify({ fn: 'getRoomInfo', args: [] })));
assert(refreshes === refreshesBefore, 'public calls never load the secrets');
await handler(post(JSON.stringify({ fn: 'tick', args: [] }), { 'x-cron-secret': 'c1' }));
assert(refreshes === refreshesBefore + 1, 'calls with a secret header refresh the secrets first');
res = await handler(post(JSON.stringify({ fn: 'big', args: [] }), { 'Accept-Encoding': 'gzip, deflate, br' }));
const gz = Buffer.from(await res.arrayBuffer());
const unzipped = JSON.parse(require('zlib').gunzipSync(gz).toString('utf8'));
assert(res.headers.get('content-encoding') === 'gzip' && /Accept-Encoding/.test(res.headers.get('vary')) && unzipped.result.length === 5000 && gz.length < 1000, 'large answers are gzip-compressed when the client accepts gzip');
res = await handler(post(JSON.stringify({ fn: 'big', args: [] })));
assert(!res.headers.get('content-encoding') && (await res.json()).result.length === 5000, 'without Accept-Encoding the answer is plain JSON');
const { codeFingerprint } = await load('fingerprint.js');
const fingerprint = await codeFingerprint();
const buildPromise = codeFingerprint();
const buildHandler = createHttpHandler({ api: fakeApi, secrets: {}, build: buildPromise });
await buildPromise;
await new Promise(resolve => setTimeout(resolve, 0));
res = await buildHandler(post(JSON.stringify({ fn: 'getRoomInfo', args: [] })));
assert(/^[0-9a-f]{64}$/.test(fingerprint) && res.headers.get('x-game-build') === fingerprint && fingerprint === await codeFingerprint(), 'responses carry the X-Game-Build code fingerprint');
console.log('info: huella del código (X-Game-Build) = ' + fingerprint);

// Secretos desde Vault cuando no llegan como secretos de la Edge Function.
let vaultCalls = 0;
let vaultReply = { data: { game_cron_secret: 'cron-de-vault', game_admin_secret: 'admin-de-vault' }, error: null };
const vaultClient = { async rpc(name) { vaultCalls++; return name === 'game_vault_secrets' ? vaultReply : { data: null, error: { code: 'X' } }; } };
let vclock = 1000;
const vaultSecrets = { cronSecret: '', adminSecret: '' };
const refreshVault = storeModule.createSecretsLoader(vaultClient, vaultSecrets, { now: () => vclock, log: quietLog });
await Promise.all([refreshVault(), refreshVault()]);
assert(vaultSecrets.cronSecret === 'cron-de-vault' && vaultSecrets.adminSecret === 'admin-de-vault' && vaultCalls === 1, 'missing secrets are read once from Vault (concurrent calls share the read)');
await refreshVault();
assert(vaultCalls === 1, 'Vault secrets are cached');
vclock += storeModule.SECRETS_TTL_MS + 1;
vaultReply = { data: { game_cron_secret: 'cron-nuevo' }, error: null };
await refreshVault();
assert(vaultCalls === 2 && vaultSecrets.cronSecret === 'cron-nuevo' && vaultSecrets.adminSecret === '', 'Vault secrets are re-read after the TTL (a removed secret disables its calls)');
vclock += storeModule.SECRETS_TTL_MS + 1;
vaultReply = { data: null, error: { code: '42501', message: 'permission denied' } };
await refreshVault();
assert(vaultCalls === 3 && vaultSecrets.cronSecret === 'cron-nuevo', 'a Vault error keeps the previous secrets and does not throw');
const envSecrets = { cronSecret: 'cron-env', adminSecret: 'admin-env' };
const callsBeforeEnv = vaultCalls;
await storeModule.createSecretsLoader(vaultClient, envSecrets)();
assert(vaultCalls === callsBeforeEnv && envSecrets.cronSecret === 'cron-env', 'Edge Function secrets take priority and skip Vault');

const indexTs = fs.readFileSync(path.join(root, 'supabase', 'functions', 'game', 'index.ts'), 'utf8');
assert(/from 'npm:@supabase\/supabase-js@2\.120\.0'/.test(indexTs) && /persistSession: false/.test(indexTs) && /Deno\.serve\(createHttpHandler/.test(indexTs) && /createSecretsLoader\(client, secrets\)/.test(indexTs), 'index.ts pins supabase-js 2.120.0 and delegates to the shared handler');
const imports = [...indexTs.matchAll(/from '(\.\.\/_shared\/[^']+)'/g)].map(m => m[1]);
assert(imports.every(p => fs.existsSync(path.join(root, 'supabase', 'functions', 'game', p))), 'index.ts imports only existing shared modules');
assert(!/sb_secret_|eyJ[a-zA-Z0-9]/.test(indexTs + fs.readFileSync(path.join(shared, 'http.js'), 'utf8')), 'the function code has no hard-coded keys');
['api.js', 'engine.js', 'supabase-store.js', 'http.js', 'fingerprint.js'].forEach(f => {
  const src = fs.readFileSync(path.join(shared, f), 'utf8');
  assert(!/\brequire\(|\bprocess\.|from 'node:|\bBuffer\b/.test(src), f + ' uses no Node-only APIs (runs in Deno)');
});

// ---------------------------------------------------------------------------
// 6. scripts/admin.js contra un servidor local con la misma capa HTTP
// ---------------------------------------------------------------------------
const { parseEnvFile } = require('../scripts/admin.js');
const parsed = parseEnvFile('# comentario\nGAME_API_URL=https://x/functions/v1/game\nexport GAME_ADMIN_SECRET="abc def"\nGAME_API_KEY= sb_publishable_1 # nota\nmal linea\n');
assert(parsed.GAME_API_URL === 'https://x/functions/v1/game' && parsed.GAME_ADMIN_SECRET === 'abc def' && parsed.GAME_API_KEY === 'sb_publishable_1' && Object.keys(parsed).length === 3, 'admin.js parses .env files');
const adminHandler = createHttpHandler({ api, secrets, allowedOrigins: ['*'] });
async function startServer(handlerFn) {
  const srv = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request('http://127.0.0.1' + req.url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
    const response = await handlerFn(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  return { srv, url: 'http://127.0.0.1:' + srv.address().port + '/functions/v1/game' };
}
async function stopServer(srv) {
  srv.closeAllConnections();
  await new Promise(resolve => srv.close(resolve));
}
const { srv: server, url: apiUrl } = await startServer(adminHandler);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '2080-admin-'));
const { main: adminMain } = require('../scripts/admin.js');
const runAdmin = async (args, secret, extra) => {
  const lines = [];
  const x = extra || {};
  const code = await adminMain(args, {
    env: { GAME_API_URL: x.url || apiUrl, GAME_ADMIN_SECRET: secret === undefined ? secrets.adminSecret : secret, GAME_API_KEY: '' },
    envFile: path.join(tmp, 'no-existe.env'),
    log: (...a) => lines.push(a.join(' ')),
    error: (...a) => lines.push(a.join(' ')),
    backupPageSize: x.pageSize
  });
  return { code, out: lines.join('\n') };
};
clock = Date.now();
const sara = await ok('createRoom', ['Sara', 'medico', '9001', { mode: 'live', totalRounds: 3, roundMinutes: 10 }]);
const outFile = path.join(tmp, 'respaldo.json');
const exportCallsBeforeBackup = fake.db.calls.filter(c => c === 'game_export').length;
let r = await runAdmin(['backup', '--out', outFile], undefined, { pageSize: 3 });
const backupData = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
const backupPages = fake.db.calls.filter(c => c === 'game_export').length - exportCallsBeforeBackup;
assert(r.code === 0 && /Respaldo guardado/.test(r.out) && backupData && backupData.games.length === 3, 'admin backup writes every game to a file');
assert(backupData && backupData.snapshots.length === fake.db.snapshots.length && new Set(backupData.snapshots.map(s => s.id)).size === backupData.snapshots.length && backupData.snapshots.every(s => s.state) && backupPages >= Math.ceil(fake.db.snapshots.length / 3) && backupPages > 2, 'admin backup downloads the snapshots page by page and writes all of them once (' + backupPages + ' pages)');
assert(backupData && !Number.isNaN(Date.parse(backupData.exportedAt)) && backupData.nextId === undefined && !fs.existsSync(outFile + '.part') && new RegExp(backupData.snapshots.length + ' copias').test(r.out), 'the backup file keeps the {exportedAt, games, snapshots} shape and no partial file is left');
r = await runAdmin(['list']);
assert(r.code === 0 && /Copias/.test(r.out) && /#\d+/.test(r.out), 'admin list prints the snapshots');
r = await runAdmin(['restore']);
assert(r.code === 0 && /restaurado/.test(r.out), 'admin restore restores the newest snapshot');
const legacyFile = path.join(tmp, '2080 · estado.json');
fs.writeFileSync(legacyFile, '\uFEFF' + JSON.stringify(Object.assign(clone(legacy), { code: '135791', version: 70 })), 'utf8');
r = await runAdmin(['import', legacyFile]);
assert(r.code === 0 && /135791 importada/.test(r.out) && (await store.loadActive()).code === '135791', 'admin import loads an Apps Script state file');
r = await runAdmin(['import', outFile]);
assert(r.code === 0 && new RegExp('partida ' + sara.code + ' \\(la que estaba activa\\)').test(r.out) && (await store.loadActive()).code === sara.code, 'admin import of a backup file imports the game that was active');
const pickSnap = backupData.snapshots.find(s => s.code === '246810');
r = await runAdmin(['import', outFile, '--snapshot', String(pickSnap.id)]);
assert(r.code === 0 && new RegExp('copia #' + pickSnap.id).test(r.out) && (await store.loadActive()).code === '246810', 'admin import --snapshot imports that copy from a backup file');
r = await runAdmin(['import', outFile, '--snapshot', '999999']);
assert(r.code === 1 && /no tiene la copia #999999/.test(r.out), 'admin import --snapshot with an unknown id fails clearly');
r = await runAdmin(['close']);
assert(r.code === 0 && /cerrada/.test(r.out) && (await store.loadActive()) === null, 'admin close closes the active room');
r = await runAdmin(['list'], 'secreto-malo');
assert(r.code === 1 && /No autorizado/.test(r.out), 'admin commands fail with a wrong secret');
r = await runAdmin(['nada']);
assert(r.code === 1 && /Comando desconocido/.test(r.out), 'unknown admin commands show the help');
await stopServer(server);

// Función desplegada anterior: exportData ignora los argumentos y devuelve todo de una vez (sin nextId).
const oldShape = { exportedAt: '2026-12-04T15:00:00.000Z', games: [{ code: '777777', active: true, state: { code: '777777', players: [] }, version: 4 }], snapshots: [{ id: 1, code: '777777', reason: 'r1', state: { code: '777777' } }, { id: 2, code: '777777', reason: null, state: { code: '777777' } }] };
const oldCalls = [];
const oldServer = await startServer(createHttpHandler({ api: { async handle(req) { oldCalls.push(req); return { ok: true, result: oldShape }; } }, secrets: { adminSecret: secrets.adminSecret } }));
const oldFile = path.join(tmp, 'viejo.json');
r = await runAdmin(['backup', '--out', oldFile], undefined, { url: oldServer.url });
assert(r.code === 0 && oldCalls.length === 1 && fs.existsSync(oldFile) && JSON.stringify(JSON.parse(fs.readFileSync(oldFile, 'utf8'))) === JSON.stringify(oldShape), 'admin backup also works with the old one-shot exportData response');
await stopServer(oldServer.srv);

// Si una página falla, no queda ningún archivo (ni el parcial).
let failCalls = 0;
const failServer = await startServer(createHttpHandler({ api: { async handle() { failCalls++; return failCalls === 1 ? { ok: true, result: { exportedAt: oldShape.exportedAt, games: oldShape.games, snapshots: oldShape.snapshots.slice(0, 1), nextId: 1 } } : { ok: false, error: 'Fallo simulado' }; } }, secrets: { adminSecret: secrets.adminSecret } }));
const failFile = path.join(tmp, 'fallido.json');
r = await runAdmin(['backup', '--out', failFile], undefined, { url: failServer.url });
assert(r.code === 1 && /Fallo simulado/.test(r.out) && !fs.existsSync(failFile) && !fs.existsSync(failFile + '.part'), 'a failed backup page leaves neither the file nor a partial file');
await stopServer(failServer.srv);
fs.rmSync(tmp, { recursive: true, force: true });

// ---------------------------------------------------------------------------
// 7. SQL real con PGlite (opcional)
// ---------------------------------------------------------------------------
let pglite = null;
try { pglite = require.resolve('@electric-sql/pglite'); } catch (e) { pglite = null; }
if (!pglite) {
  console.log('skip: PGlite no instalado (@electric-sql/pglite); se omiten las pruebas del SQL en un Postgres local. Las funciones SQL se verificaron en el proyecto de Supabase.');
} else {
  console.log('skip: PGlite está instalado, pero estas pruebas no ejecutan el SQL localmente todavía.');
}

console.log(failures === 0 ? 'STORE TESTS PASSED' : 'STORE TESTS FAILED: ' + failures);
// Sin process.exit(): en Windows salir con sockets de fetch aún cerrándose dispara una aserción de libuv.
process.exitCode = failures === 0 ? 0 : 1;
})().catch(error => { console.error('TEST CRASH:', error); process.exitCode = 1; });
