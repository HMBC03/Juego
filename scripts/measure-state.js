/*
 * Mide el tamaño de lo que viaja por la red y de lo que se guarda, para estimar el consumo
 * del plan gratuito de Supabase. No toca ningún servidor: usa el motor en memoria.
 *
 * Uso: node scripts/measure-state.js [jugadores]   (por defecto 20)
 *
 * Simula una partida diaria de 21 rondas (del 3 al 23 de diciembre) con N países, unas acciones,
 * mensajes de chat y ofertas por ronda, y mide para un jugador en las rondas 1 y 3 y al final de la simulación:
 * - JSON de getGameState (lo que recibe cada cliente al cambiar la versión), en bruto y con gzip;
 * - estado completo guardado en la base (games.state y cada copia en game_snapshots).
 */
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { createMemoryStore } = require('./file-store');

const PLAYERS = Math.max(1, Number(process.argv[2]) || 20);
const ROLES = ['agricultor', 'medico', 'cientifica', 'gobierno', 'empresario', 'comunidad', 'desplazados', 'activista', 'militar', 'periodista'];

function sizes(value) {
  const json = JSON.stringify(value);
  const raw = Buffer.byteLength(json);
  return { raw, gzip: zlib.gzipSync(json).length };
}
function kb(n) { return (n / 1024).toFixed(1) + ' KB'; }

(async () => {
  const shared = path.join(__dirname, '..', 'supabase', 'functions', '_shared');
  const { createApi } = await import(pathToFileURL(path.join(shared, 'api.js')).href);
  let seed = 2080;
  let clock = Date.parse('2026-12-03T15:00:00Z'); // 10:00 en Bogotá
  let uid = 0;
  const store = createMemoryStore({ now: () => clock });
  const api = createApi({
    store,
    engineDeps: {
      now: () => clock,
      random: () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; },
      uuid: () => 'id-' + (++uid),
      defaultTimeZone: 'America/Bogota'
    },
    secrets: { cronSecret: 'medir', adminSecret: 'medir' },
    sleep: async () => {}
  });
  async function call(fn, args, auth) {
    const out = await api.handle({ fn, args, auth: auth || {} });
    if (!out.ok) throw new Error(fn + ': ' + out.error);
    return out.result;
  }
  const quiet = async (fn, args) => { try { return await call(fn, args); } catch (e) { return null; } };

  const created = await call('createRoom', ['Pais 1', ROLES[0], '1234', { mode: 'daily', endDate: '2026-12-24', timeZone: 'America/Bogota' }]);
  const code = created.code;
  const ids = [created.playerId];
  for (let i = 1; i < PLAYERS; i++) {
    const joined = await call('joinRoom', [code, 'Pais ' + (i + 1), ROLES[i % ROLES.length], '1234']);
    ids.push(joined.playerId);
  }
  await call('gameAction', [ids[0], '1234', 'start', {}]);

  async function playRound(round) {
    for (let i = 0; i < ids.length; i++) {
      await quiet('gameAction', [ids[i], '1234', 'produce', { resource: i % 2 ? 'food' : 'water' }]);
      await quiet('gameAction', [ids[i], '1234', 'chat', { channel: 'public', text: 'Ronda ' + round + ': propuesta de cooperación del país ' + (i + 1) + ' para compartir agua y alimentos.' }]);
      if (i % 4 === 0) await quiet('gameAction', [ids[i], '1234', 'chat', { channel: 'private', targetId: ids[(i + 1) % ids.length], text: 'Te ofrezco un trato de agua por refugios.' }]);
      if (i % 5 === 0) await quiet('gameAction', [ids[i], '1234', 'offerCreate', { toId: ids[(i + 2) % ids.length], kind: 'immediate', give: { water: 1 }, receive: { food: 1 } }]);
    }
  }
  async function measure(label) {
    const viewer = await call('getGameState', [code, ids[1], '1234']);
    const room = await store.loadActive();
    const view = sizes(viewer), full = sizes(room.state);
    console.log(label + ' (ronda ' + viewer.round + ', fase ' + viewer.phase + ', versión ' + viewer.version + ')');
    console.log('  getGameState de un jugador: ' + kb(view.raw) + ' en bruto, ' + kb(view.gzip) + ' con gzip');
    console.log('  estado completo guardado:   ' + kb(full.raw) + ' en bruto (games.state y cada copia)');
    return { round: viewer.round, view, full };
  }

  console.log('Partida diaria simulada con ' + PLAYERS + ' países.');
  await playRound(1);
  const r1 = await measure('Ronda 1');
  for (let day = 1; day <= 2; day++) {
    clock += 24 * 3600 * 1000;
    await call('tick', [], { cronSecret: 'medir' });
    await playRound(day + 1);
  }
  const r3 = await measure('Ronda 3');
  const versions = (await store.loadActive()).version;
  console.log('Versiones guardadas hasta la ronda 3: ' + versions + ' (unas ' + Math.round((versions - PLAYERS) / 3) + ' por ronda)');
  // Chat (300), registro (150), avisos (150) y ofertas resueltas (150) tienen tope: a partir de unas rondas el tamaño se estabiliza.
  for (let day = 3; day <= 9; day++) {
    const room = await store.loadActive();
    if (!room || room.state.phase === 'finished') break;
    clock += 24 * 3600 * 1000;
    await call('tick', [], { cronSecret: 'medir' });
    await playRound(day + 1);
  }
  const r10 = await measure('Última medida (chat, registro y avisos cerca de su tope; si la partida colapsa, con resultados)');
  console.log(JSON.stringify({ players: PLAYERS, round1: r1, round3: r3, last: r10 }));
})().catch(e => { console.error('No se pudo medir:', e && e.message ? e.message : e); process.exitCode = 1; });
