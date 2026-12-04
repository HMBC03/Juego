/*
 * Almacén local para el servidor de desarrollo y las pruebas (solo Node).
 * Implementa el mismo contrato que el almacén de Supabase (ver el bloque JSDoc de
 * supabase/functions/_shared/api.js): una sala activa, control optimista de versión,
 * copias de seguridad por motivo o cada hora con cambios (500 por sala) y cierre sin borrar datos.
 *
 * - createMemoryStore(): todo en memoria (pruebas).
 * - createFileStore({file}): el estado en un JSON (por defecto .dev-state.json) y las copias en
 *   <nombre>.snapshots.json. La presencia solo vive en memoria.
 *   Si el archivo tiene el formato antiguo (Drive simulado de Apps Script), se convierte una vez y
 *   se deja el original en <archivo>.v1.bak.
 */
const fs = require('fs');
const path = require('path');

const FORMAT = '2080-local-v2';
const SNAPSHOT_KEEP = 500;
const SNAPSHOT_EVERY_MS = 3600000;
const LEGACY_BACKUP_FOLDER = '2080 · respaldos';

const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const int = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.floor(n) : d; };

function emptyData() {
  return { format: FORMAT, seq: 0, games: {} };
}

function createMemoryStore(options) {
  const opts = options || {};
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const keep = opts.snapshotKeep || SNAPSHOT_KEEP;
  const every = opts.snapshotEveryMs || SNAPSHOT_EVERY_MS;
  const data = opts.data || emptyData();
  const snapshots = opts.snapshots || [];
  const presence = {};
  const onGames = opts.onGamesChange || (() => {});
  const onSnapshots = opts.onSnapshotsChange || (() => {});
  const stats = { commits: 0, conflicts: 0, creates: 0, touches: 0, snapshots: 0, replaces: 0 };

  const active = () => Object.values(data.games).find(g => g.active) || null;
  const newest = code => snapshots.filter(x => x.code === code).sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)[0] || null;

  function addSnapshot(game, reason) {
    data.seq = int(data.seq, 0) + 1;
    const st = game.state || {};
    snapshots.push({ id: data.seq, code: game.code, version: game.version, round: int(st.round, 0), phase: st.phase || '', reason: reason || null, state: clone(st), createdAt: now() });
    const mine = snapshots.filter(x => x.code === game.code).sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
    mine.slice(keep).forEach(old => { snapshots.splice(snapshots.indexOf(old), 1); });
    stats.snapshots++;
    onSnapshots();
  }
  function maybeSnapshot(game, reason) {
    const last = newest(game.code);
    if (reason || !last || now() - last.createdAt >= every) addSnapshot(game, reason);
  }
  const meta = x => ({ id: x.id, code: x.code, version: x.version, round: x.round, phase: x.phase, reason: x.reason, createdAt: x.createdAt });
  function activateGame(code, state, extra) {
    const key = String(code);
    const prev = data.games[key];
    const t = now();
    const g = { code: key, active: true, state: clone(state), version: int(state && state.version, 1), nextDeadlineAt: (extra && extra.nextDeadlineAt) || null, createdAt: prev ? prev.createdAt : t, updatedAt: t };
    data.games[key] = g;
    stats.creates++;
    maybeSnapshot(g, extra && extra.snapshotReason);
    return g;
  }
  function closeGame(g) {
    addSnapshot(g, 'cerrada');
    g.active = false;
    g.nextDeadlineAt = null;
    g.updatedAt = now();
  }

  return {
    stats,
    data,
    snapshots,
    async loadActive() {
      const g = active();
      if (!g) return null;
      return { code: g.code, state: clone(g.state), version: g.version, presence: Object.assign({}, presence[g.code] || {}) };
    },
    async createRoom(code, state, extra) {
      if (active()) return false;
      activateGame(code, state, extra);
      onGames();
      return true;
    },
    async commit(args) {
      const g = data.games[String(args.code)];
      if (!g || !g.active || g.version !== args.expectedVersion) { stats.conflicts++; return false; }
      g.state = clone(args.state);
      g.version = args.version != null ? args.version : args.expectedVersion + 1;
      g.nextDeadlineAt = args.nextDeadlineAt || null;
      g.updatedAt = now();
      stats.commits++;
      maybeSnapshot(g, args.snapshotReason);
      onGames();
      return true;
    },
    async touch(code, ids) {
      const map = presence[code] = presence[code] || {};
      (ids || []).forEach(id => { map[id] = now(); });
      stats.touches++;
    },
    async listSnapshots(code, limit) {
      return snapshots.filter(x => !code || x.code === String(code))
        .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
        .slice(0, Math.max(1, int(limit, 50)))
        .map(meta);
    },
    async getSnapshot(id) {
      const x = snapshots.find(s => String(s.id) === String(id));
      return x ? Object.assign(meta(x), { state: clone(x.state) }) : null;
    },
    async closeActive(code) {
      const g = data.games[String(code)];
      if (!g || !g.active) return false;
      closeGame(g);
      onGames();
      return true;
    },
    // Cierre y activación en un solo paso: el archivo de partidas se escribe una sola vez (escritura atómica).
    async replaceRoom(oldCode, code, state, extra) {
      const old = data.games[String(oldCode)];
      if (!old || !old.active) return false;
      const others = Object.values(data.games).some(g => g.active && g !== old);
      if (others) return false;
      closeGame(old);
      activateGame(code, state, extra);
      stats.replaces++;
      onGames();
      return true;
    },
    async exportPage(afterId, limit) {
      const after = Math.max(0, int(afterId, 0));
      const n = Math.max(1, int(limit, 20));
      const page = snapshots.filter(x => x.id > after).sort((a, b) => a.id - b.id).slice(0, n);
      return {
        exportedAt: new Date(now()).toISOString(),
        games: after === 0 ? clone(Object.values(data.games)) : [],
        snapshots: clone(page),
        nextId: page.length === n ? page[page.length - 1].id : null
      };
    }
  };
}

function snapshotsFileFor(file) {
  return file.replace(/\.json$/i, '') + '.snapshots.json';
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return fallback; }
}

function writeJsonAtomic(file, value) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
  fs.renameSync(tmp, file);
}

// Convierte el archivo del servidor local antiguo ({ROOM_CODE, STATE_FILE_ID, DRIVE:{files,folders}}).
function convertLegacy(raw) {
  const data = emptyData();
  const snapshots = [];
  const files = (raw.DRIVE && raw.DRIVE.files) || {};
  const folders = (raw.DRIVE && raw.DRIVE.folders) || {};
  const stateFile = raw.STATE_FILE_ID && files[raw.STATE_FILE_ID];
  const json = stateFile ? stateFile.content : (raw.STATE || null);
  let s = null;
  try { s = json ? JSON.parse(json) : null; } catch (e) { s = null; }
  if (s && s.code) {
    const t = Date.now();
    data.games[String(s.code)] = { code: String(s.code), active: !!raw.ROOM_CODE && String(raw.ROOM_CODE) === String(s.code), state: s, version: int(s.version, 1), nextDeadlineAt: null, createdAt: t, updatedAt: t };
  }
  const backupFolders = Object.keys(folders).filter(id => folders[id].name === LEGACY_BACKUP_FOLDER);
  Object.keys(files).filter(id => backupFolders.includes(files[id].parent) && !files[id].trashed)
    .sort((a, b) => files[a].created - files[b].created)
    .forEach(id => {
      const f = files[id];
      let st = null;
      try { st = JSON.parse(f.content); } catch (e) { return; }
      if (!st || !st.code) return;
      data.seq++;
      const reason = /-cerrada-/.test(f.name) ? 'cerrada' : /-fin-/.test(f.name) ? 'fin' : ('r' + int(st.round, 0));
      snapshots.push({ id: data.seq, code: String(st.code), version: int(st.version, 0), round: int(st.round, 0), phase: st.phase || '', reason, state: st, createdAt: int(f.created, Date.now()) });
    });
  return { data, snapshots };
}

function loadFiles(file) {
  const raw = readJson(file, null);
  const snapFile = snapshotsFileFor(file);
  if (raw && raw.format === FORMAT) {
    return { data: raw, snapshots: readJson(snapFile, []), migrated: false };
  }
  if (raw && (raw.DRIVE || raw.STATE || raw.ROOM_CODE || raw.STATE_FILE_ID)) {
    const bak = file + '.v1.bak';
    if (!fs.existsSync(bak)) fs.copyFileSync(file, bak);
    const converted = convertLegacy(raw);
    return { data: converted.data, snapshots: converted.snapshots, migrated: true };
  }
  return { data: emptyData(), snapshots: [], migrated: false };
}

function createFileStore(options) {
  const opts = options || {};
  const file = path.resolve(opts.file || path.join(__dirname, '..', '.dev-state.json'));
  const snapFile = snapshotsFileFor(file);
  const loaded = loadFiles(file);
  const save = () => { try { writeJsonAtomic(file, loaded.data); } catch (e) { console.error('No se pudo guardar el estado local:', e.message); } };
  const saveSnapshots = () => { try { writeJsonAtomic(snapFile, loaded.snapshots); } catch (e) { console.error('No se pudieron guardar las copias locales:', e.message); } };
  if (loaded.migrated) { saveSnapshots(); save(); }
  const store = createMemoryStore({ now: opts.now, data: loaded.data, snapshots: loaded.snapshots, onGamesChange: save, onSnapshotsChange: saveSnapshots });
  store.file = file;
  store.snapshotsFile = snapFile;
  store.migrated = loaded.migrated;
  return store;
}

// Para los scripts de prueba: estado completo de la sala activa guardada en el archivo local (o null).
function readActiveState(file) {
  const target = path.resolve(file || path.join(__dirname, '..', '.dev-state.json'));
  const raw = readJson(target, null);
  if (!raw) return null;
  const data = raw.format === FORMAT ? raw : convertLegacy(raw).data;
  const g = Object.values(data.games || {}).find(x => x.active);
  return g ? g.state : null;
}

function removeFileStore(file) {
  const target = path.resolve(file);
  [target, snapshotsFileFor(target), target + '.tmp', snapshotsFileFor(target) + '.tmp'].forEach(f => {
    try { fs.rmSync(f, { force: true }); } catch (e) {}
  });
}

module.exports = { createMemoryStore, createFileStore, readActiveState, removeFileStore, snapshotsFileFor, FORMAT, SNAPSHOT_KEEP, SNAPSHOT_EVERY_MS };
