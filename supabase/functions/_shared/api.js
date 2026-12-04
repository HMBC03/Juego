/*
 * 2080 · Los últimos días
 * Capa de API común al servidor local (Node) y a la Edge Function de Supabase (Deno).
 * Recibe {fn, args, auth}, carga la sala activa del almacén, ejecuta UNA operación del motor y guarda
 * el resultado con control optimista de versión. Solo JS estándar (sin APIs exclusivas de Node).
 *
 * Contrato del almacén (store). Todos los métodos son async. Los tiempos van en milisegundos epoch.
 *
 *   loadActive() -> {code, state, version, presence} | null
 *       La sala activa (como mucho una). presence = {playerId: msVistoPorÚltimaVez}. state es una copia propia
 *       de quien llama (el almacén puede tener una caché, pero nunca entrega su objeto).
 *   createRoom(code, state, {nextDeadlineAt, snapshotReason}?) -> boolean
 *       Crea la sala activa con version = state.version. Si ya existe una fila inactiva con ese código,
 *       la reactiva con el nuevo estado (sus copias anteriores se conservan). Devuelve false si ya hay
 *       una sala activa.
 *   commit({code, expectedVersion, version, state, nextDeadlineAt, snapshotReason}) -> boolean
 *       Guarda solo si la sala sigue activa y su versión es expectedVersion (version = expectedVersion + 1).
 *       Devuelve false si otra petición guardó antes (conflicto): la API recarga y repite la operación.
 *   touch(code, playerIds) -> void
 *       Presencia: marca a esos jugadores como vistos ahora. No cambia la versión del estado.
 *   listSnapshots(code | null, limit) -> [{id, code, version, round, phase, reason, createdAt}]
 *       Copias de seguridad de la sala (o de todas si code es null), de la más nueva a la más antigua, sin estado.
 *   getSnapshot(id) -> {id, code, version, round, phase, reason, createdAt, state} | null
 *   closeActive(code) -> boolean
 *       Guarda una copia 'cerrada' y marca la sala como inactiva. Nunca borra filas. La usan la función de
 *       administración closeRoom y la acción del anfitrión gameAction 'closeRoom' (botón Borrar sala).
 *   replaceRoom(oldCode, code, state, {nextDeadlineAt, snapshotReason}?) -> boolean   (opcional)
 *       closeActive(oldCode) + createRoom(code, ...) de forma atómica (restaurar o importar otra sala).
 *       Devuelve false sin cambiar nada si oldCode ya no es la sala activa. Si el almacén no lo tiene,
 *       la API usa closeActive y luego createRoom.
 *   exportPage(afterId, limit) -> {exportedAt, games: [...], snapshots: [...], nextId}
 *       Una página de la exportación: games solo en la primera (afterId 0) y hasta limit copias con
 *       id > afterId, en orden de id. nextId es el afterId de la página siguiente o null al terminar.
 *
 * Política de copias (responsabilidad del almacén): una copia en cada commit/createRoom con snapshotReason
 * ('r<ronda>' al empezar ronda, 'fin', 'cerrada', 'restaurada', 'importada') y, además, como mucho una por
 * hora mientras haya cambios. Se conservan las 500 más recientes de cada sala.
 *
 * nextDeadlineAt es el próximo plazo de la fase en curso (null en lobby, final o pausa): el programador
 * de la base de datos solo llama a tick cuando ese plazo ya pasó.
 */
import { createEngine } from './engine.js';

export const PUBLIC_FUNCTIONS = ['createRoom', 'joinRoom', 'getAvailableRoles', 'getRoomInfo', 'getGameState', 'gameAction'];
export const CRON_FUNCTIONS = ['tick'];
export const ADMIN_FUNCTIONS = ['listBackups', 'restoreBackup', 'closeRoom', 'exportData', 'importState'];
export const MAX_ATTEMPTS = 5;
export const BUSY_MESSAGE = 'Hay mucho tráfico, inténtalo otra vez.';
// exportData: copias por página (por defecto y máximo).
export const EXPORT_PAGE_SIZE = 20;
export const EXPORT_PAGE_MAX = 50;

// Errores de programación (no de reglas): no se muestran al jugador tal cual.
const INTERNAL_ERRORS = [TypeError, ReferenceError, RangeError, SyntaxError];

// Comparación en tiempo constante (respecto al contenido) para los secretos.
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ (y.length ? y[i % y.length] : 0);
  return diff === 0;
}

function publicError(e) {
  if (e && e.expose) return e.message;
  if (!e || INTERNAL_ERRORS.some(T => e instanceof T) || !e.message) {
    console.error('Error interno:', e && e.message ? e.message : e);
    return 'Error interno del servidor. Inténtalo de nuevo en unos segundos.';
  }
  return String(e.message);
}

function userError(message) {
  const e = new Error(message);
  e.expose = true;
  return e;
}

export function createApi(options) {
  const opts = options || {};
  const store = opts.store;
  if (!store) throw new Error('createApi necesita un almacén (store).');
  const engineDeps = opts.engineDeps || {};
  const engine = opts.engine || createEngine(engineDeps);
  const secrets = opts.secrets || {};
  const random = typeof engineDeps.random === 'function' ? engineDeps.random : Math.random;
  const sleep = typeof opts.sleep === 'function' ? opts.sleep : ms => new Promise(resolve => setTimeout(resolve, ms));

  async function touch(code, ids) {
    if (!code || !ids || !ids.length) return;
    try { await store.touch(code, ids); }
    catch (e) { console.error('No se pudo actualizar la presencia:', e && e.message ? e.message : e); }
  }

  // Guarda lo que pidió el motor. Devuelve false si hubo conflicto de versión (hay que repetir).
  async function persist(room, write) {
    const extra = { nextDeadlineAt: write.nextDeadlineAt, snapshotReason: write.snapshotReason };
    if (write.kind === 'save') {
      if (!room) return false;
      return store.commit({ code: room.code, expectedVersion: room.version, version: write.version, state: write.state, nextDeadlineAt: write.nextDeadlineAt, snapshotReason: write.snapshotReason });
    }
    if (write.kind === 'close') {
      // Borrar sala (anfitrión): misma operación que la función de administración closeRoom. La copia 'cerrada'
      // se toma del estado guardado más reciente, así que no hace falta comprobar la versión. Si la sala ya
      // estaba cerrada, el resultado es el mismo.
      if (!room) return false;
      await store.closeActive(room.code);
      return true;
    }
    if (write.kind === 'replace' && room) {
      // Restaurar o importar otra sala: la activa se cierra con copia y se activa la nueva en una sola operación.
      if (typeof store.replaceRoom === 'function') return store.replaceRoom(room.code, write.code, write.state, extra);
      await store.closeActive(room.code);
    }
    return store.createRoom(write.code, write.state, extra);
  }

  // load -> run -> commit, con reintentos ante conflicto de versión.
  async function execute(fn, args) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const room = await store.loadActive();
      const out = engine.run(room, fn, args);
      if (!out.write) {
        await touch(room && room.code, out.touched);
        return out.result;
      }
      const state = JSON.parse(JSON.stringify(out.write.state));
      const ok = await persist(room, Object.assign({}, out.write, { state }));
      if (ok) {
        await touch(out.write.code, out.touched);
        return out.result;
      }
      if (attempt < MAX_ATTEMPTS) await sleep(Math.floor(15 + random() * 60 * attempt));
    }
    throw userError(BUSY_MESSAGE);
  }

  async function activeCode() {
    const room = await store.loadActive();
    return room ? room.code : null;
  }

  const admin = {
    async listBackups(code, limit) {
      const target = code ? String(code) : await activeCode();
      const n = Math.max(1, Math.min(500, Number(limit) || 50));
      return store.listSnapshots(target, n);
    },
    async restoreBackup(snapshotId) {
      let snap;
      if (snapshotId !== undefined && snapshotId !== null && snapshotId !== '') {
        snap = await store.getSnapshot(snapshotId);
        if (!snap) throw userError('No existe el respaldo ' + snapshotId + '.');
      } else {
        const list = await store.listSnapshots(await activeCode(), 1);
        if (!list.length) throw userError('No hay respaldos guardados.');
        snap = await store.getSnapshot(list[0].id);
        if (!snap) throw userError('No se pudo leer el respaldo más reciente.');
      }
      const r = await execute('restoreState', [snap.state, snap.createdAt, 'restaurada']);
      return Object.assign({ message: 'Respaldo ' + snap.id + ' restaurado (sala ' + r.code + ', ronda ' + r.round + ', fase ' + r.phase + '). La partida queda en pausa hasta que el anfitrión la reanude.' , snapshotId: snap.id }, r);
    },
    async closeRoom() {
      const room = await store.loadActive();
      if (!room) return { closed: false, message: 'No había ninguna sala activa.' };
      await store.closeActive(room.code);
      return { closed: true, code: room.code, message: 'Sala ' + room.code + ' cerrada. Se guardó una copia y ya se puede crear una sala nueva.' };
    },
    async exportData(afterId, limit) {
      // Una página por llamada (scripts/admin.js recorre las páginas): así la respuesta nunca crece con las copias.
      const n = Math.max(1, Math.min(EXPORT_PAGE_MAX, Math.floor(Number(limit)) || EXPORT_PAGE_SIZE));
      return store.exportPage(afterId == null || afterId === '' ? 0 : afterId, n);
    },
    async importState(stateJson) {
      let parsed = stateJson;
      if (typeof stateJson === 'string') {
        try { parsed = JSON.parse(stateJson); }
        catch (e) { throw userError('El archivo no es un JSON válido.'); }
      }
      // También acepta una copia exportada ({state: {...}}).
      if (parsed && parsed.state && !parsed.players) parsed = parsed.state;
      const r = await execute('restoreState', [parsed, null, 'importada']);
      return Object.assign({ message: 'Partida ' + r.code + ' importada (ronda ' + r.round + ', fase ' + r.phase + ').' }, r);
    }
  };

  function authorize(fn, auth) {
    const a = auth || {};
    if (CRON_FUNCTIONS.includes(fn)) {
      if (!secrets.cronSecret) throw userError('El programador no está configurado en el servidor.');
      if (!safeEqual(a.cronSecret, secrets.cronSecret)) throw userError('No autorizado.');
      return;
    }
    if (ADMIN_FUNCTIONS.includes(fn)) {
      if (!secrets.adminSecret) throw userError('La administración no está configurada en el servidor.');
      if (!safeEqual(a.adminSecret, secrets.adminSecret)) throw userError('No autorizado.');
      return;
    }
    if (!PUBLIC_FUNCTIONS.includes(fn)) throw userError('Función no permitida: ' + String(fn).slice(0, 40) + '.');
  }

  // Llamada interna sin comprobar secretos (solo para el propio servidor, por ejemplo el tick local).
  async function call(fn, args) {
    const list = Array.isArray(args) ? args : [];
    if (ADMIN_FUNCTIONS.includes(fn)) return admin[fn].apply(null, list);
    if (PUBLIC_FUNCTIONS.includes(fn) || CRON_FUNCTIONS.includes(fn)) return execute(fn, list);
    throw userError('Función no permitida: ' + String(fn).slice(0, 40) + '.');
  }

  async function handle(request) {
    const req = request || {};
    const fn = typeof req.fn === 'string' ? req.fn : '';
    try {
      authorize(fn, req.auth);
      const result = await call(fn, req.args);
      return { ok: true, result: result === undefined ? null : result };
    } catch (e) {
      return { ok: false, error: publicError(e) };
    }
  }

  return { handle, call, engine };
}
