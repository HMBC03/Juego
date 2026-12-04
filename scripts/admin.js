#!/usr/bin/env node
/*
 * Administración de 2080 · Los últimos días contra la Edge Function 'game' de Supabase.
 *
 * Configuración (variables de entorno o archivo .env en la raíz del proyecto, que no se sube a git):
 *   GAME_API_URL=https://<ref>.supabase.co/functions/v1/game
 *   GAME_ADMIN_SECRET=<el mismo valor que el secreto GAME_ADMIN_SECRET de la función>
 *   GAME_API_KEY=<opcional: clave publicable del proyecto>
 *
 * Uso:
 *   node scripts/admin.js backup [--out archivo.json]   Descarga todas las partidas y copias (backups/backup-<fecha>.json)
 *   node scripts/admin.js list [cantidad]               Lista las copias de la sala activa
 *   node scripts/admin.js restore [idCopia]             Restaura una copia (la más reciente si no se indica)
 *   node scripts/admin.js close                         Cierra la sala activa (guarda copia, no borra nada)
 *   node scripts/admin.js import <archivo.json> [--snapshot id]
 *       Importa un estado (por ejemplo '2080 · estado.json' de Apps Script) o un archivo de respaldo de 'backup'
 *       (de este se toma la copia --snapshot, o si no la partida activa, o si no la última modificada).
 *
 * Archivo de respaldo (JSON):
 *   {"exportedAt": "<fecha ISO>",
 *    "games": [{code, active, state, version, nextDeadlineAt, createdAt, updatedAt}, ...],
 *    "snapshots": [{id, code, version, round, phase, reason, createdAt, state}, ...]}   (en orden de id)
 *   Los tiempos van en milisegundos epoch. Se descarga por páginas de BACKUP_PAGE_SIZE copias
 *   (exportData(afterId, límite) -> {exportedAt, games, snapshots, nextId}) y se escribe por partes,
 *   así no hace falta tener todo en memoria. También funciona con la función anterior, que devolvía todo
 *   en una sola respuesta sin nextId.
 */
const fs = require('fs');
const path = require('path');
const { once } = require('events');

const ROOT = path.join(__dirname, '..');
const BACKUP_PAGE_SIZE = 20;
const MAX_BACKUP_PAGES = 100000;

function parseEnvFile(text) {
  const out = {};
  String(text).split(/\r?\n/).forEach(line => {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || /^\s*#/.test(line)) return;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    out[m[1]] = value;
  });
  return out;
}

// Las variables del entorno tienen prioridad sobre las del archivo .env.
function loadConfig(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const envFile = opts.envFile || path.join(ROOT, '.env');
  let fileEnv = {};
  if (fs.existsSync(envFile)) fileEnv = parseEnvFile(fs.readFileSync(envFile, 'utf8'));
  const get = name => (env[name] !== undefined && env[name] !== '' ? env[name] : fileEnv[name]) || '';
  return { url: get('GAME_API_URL').trim(), adminSecret: get('GAME_ADMIN_SECRET').trim(), apiKey: get('GAME_API_KEY').trim() };
}

async function call(config, fn, args) {
  const headers = { 'Content-Type': 'application/json', 'x-admin-secret': config.adminSecret };
  if (config.apiKey) headers.apikey = config.apiKey;
  let res;
  try {
    res = await fetch(config.url, { method: 'POST', headers, body: JSON.stringify({ fn, args: args || [] }) });
  } catch (e) {
    throw new Error('No se pudo conectar con ' + config.url + ' (' + (e && e.cause && e.cause.code ? e.cause.code : e.message) + ').');
  }
  const text = await res.text();
  let out;
  try { out = JSON.parse(text); }
  catch (e) { throw new Error('Respuesta inesperada del servidor (HTTP ' + res.status + ').'); }
  if (!out || !out.ok) throw new Error((out && out.error) || ('Error HTTP ' + res.status));
  return out.result;
}

function stamp(d) {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

function fmtDate(ms) {
  return ms ? new Date(Number(ms)).toLocaleString('es-CO') : '-';
}

function optionValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

// Escribe el respaldo por páginas (exportData(afterId, BACKUP_PAGE_SIZE)) en <out>.part y lo renombra al
// terminar, así un respaldo cortado nunca reemplaza a uno completo. En memoria solo hay una página a la vez.
// Si la función desplegada es anterior (exportData sin nextId devuelve todo de una vez), se guarda igual.
async function backup(config, out, pageSize) {
  const size = Math.max(1, Math.floor(Number(pageSize)) || BACKUP_PAGE_SIZE);
  const target = path.resolve(out);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let page = await call(config, 'exportData', [0, size]);
  if (!page || typeof page !== 'object' || !Array.isArray(page.games)) throw new Error('La exportación no devolvió partidas.');
  const tmp = target + '.part';
  const stream = fs.createWriteStream(tmp, { encoding: 'utf8' });
  let streamError = null;
  stream.on('error', e => { streamError = e; });
  const write = async text => {
    if (streamError) throw streamError;
    if (!stream.write(text)) await once(stream, 'drain');
  };
  const counts = { games: page.games.length, snapshots: 0 };
  try {
    await write('{"exportedAt":' + JSON.stringify(page.exportedAt || new Date().toISOString()) + ',\n"games":[\n' + page.games.map(g => JSON.stringify(g)).join(',\n') + '\n],\n"snapshots":[\n');
    let after = 0;
    for (let n = 0; n < MAX_BACKUP_PAGES; n++) {
      for (const s of Array.isArray(page.snapshots) ? page.snapshots : []) {
        await write((counts.snapshots ? ',\n' : '') + JSON.stringify(s));
        counts.snapshots++;
      }
      if (page.nextId === undefined || page.nextId === null) break;
      const next = Number(page.nextId);
      if (!Number.isFinite(next) || next <= after) throw new Error('La exportación no avanza (página ' + next + ').');
      after = next;
      page = await call(config, 'exportData', [after, size]);
    }
    await write('\n]}\n');
    stream.end();
    await once(stream, 'close');
    if (streamError) throw streamError;
    fs.renameSync(tmp, target);
  } catch (e) {
    stream.destroy();
    try { fs.rmSync(tmp, { force: true }); } catch (x) { /* nada */ }
    throw e;
  }
  return counts;
}

function isBackupFile(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value.players) && (Array.isArray(value.games) || Array.isArray(value.snapshots));
}

// Estado a importar desde un archivo de respaldo: la copia indicada, o la partida activa, o la última modificada.
function pickFromBackup(data, snapshotId) {
  if (snapshotId !== undefined) {
    const snap = (data.snapshots || []).find(x => x && String(x.id) === String(snapshotId));
    return snap && snap.state ? { state: snap.state, label: 'la copia #' + snap.id + ' (sala ' + snap.code + ', ronda ' + snap.round + ')' } : null;
  }
  const games = (data.games || []).filter(g => g && g.state);
  const game = games.find(g => g.active) || games.slice().sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))[0];
  return game ? { state: game.state, label: 'la partida ' + game.code + (game.active ? ' (la que estaba activa)' : ' (la última modificada)') } : null;
}

const HELP = [
  'Uso: node scripts/admin.js <comando>',
  '  backup [--out archivo.json]  Descarga todas las partidas y copias a backups/',
  '  list [cantidad]              Lista las copias de la sala activa',
  '  restore [idCopia]            Restaura una copia (la más reciente si no se indica)',
  '  close                        Cierra la sala activa (guarda copia, no borra nada)',
  '  import <archivo.json> [--snapshot id]  Importa un estado de partida (por ejemplo el de Apps Script) o un respaldo de backup',
  '',
  'Configura GAME_API_URL y GAME_ADMIN_SECRET en el entorno o en el archivo .env (ver .env.example).'
].join('\n');

// options (para las pruebas): env, envFile, log, error, backupPageSize. Devuelve el código de salida.
async function main(argv, options) {
  const opts = options || {};
  const log = opts.log || console.log;
  const error = opts.error || console.error;
  try {
    return await run(argv, opts, log, error);
  } catch (e) {
    error('Error: ' + (e && e.message ? e.message : e));
    return 1;
  }
}

async function run(argv, opts, log, error) {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    log(HELP);
    return 0;
  }
  const config = loadConfig(opts);
  if (!config.url || !config.adminSecret) {
    error('Faltan GAME_API_URL o GAME_ADMIN_SECRET (en el entorno o en .env). Mira .env.example.');
    return 1;
  }

  if (command === 'backup') {
    const out = optionValue(rest, '--out') || path.join(ROOT, 'backups', 'backup-' + stamp(new Date()) + '.json');
    const counts = await backup(config, out, opts.backupPageSize);
    const kb = Math.round(fs.statSync(out).size / 1024);
    log('Respaldo guardado en ' + out + ' (' + counts.games + ' partidas, ' + counts.snapshots + ' copias, ' + kb + ' KB).');
    return 0;
  }
  if (command === 'list') {
    const list = await call(config, 'listBackups', [null, Number(rest[0]) || 50]);
    if (!list.length) { log('No hay copias guardadas de la sala activa.'); return 0; }
    log('Copias (de la más nueva a la más antigua):');
    list.forEach(x => log('  #' + x.id + '  sala ' + x.code + '  ronda ' + x.round + '  fase ' + x.phase + '  versión ' + x.version + '  motivo ' + (x.reason || 'cada hora') + '  ' + fmtDate(x.createdAt)));
    return 0;
  }
  if (command === 'restore') {
    const result = await call(config, 'restoreBackup', rest[0] ? [rest[0]] : []);
    log(result.message || 'Respaldo restaurado.');
    return 0;
  }
  if (command === 'close') {
    const result = await call(config, 'closeRoom', []);
    log(result.message || 'Sala cerrada.');
    return 0;
  }
  if (command === 'import') {
    const file = rest[0];
    if (!file) { error('Indica el archivo: node scripts/admin.js import "2080 · estado.json"'); return 1; }
    let text;
    try { text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); }
    catch (e) { error('No se pudo leer ' + file + '.'); return 1; }
    let parsed;
    try { parsed = JSON.parse(text); }
    catch (e) { error('El archivo ' + file + ' no es un JSON válido.'); return 1; }
    if (isBackupFile(parsed)) {
      const picked = pickFromBackup(parsed, optionValue(rest, '--snapshot'));
      if (!picked) { error('El respaldo no tiene ' + (optionValue(rest, '--snapshot') ? 'la copia #' + optionValue(rest, '--snapshot') : 'ninguna partida') + '.'); return 1; }
      log('Del respaldo se importa ' + picked.label + '.');
      text = JSON.stringify(picked.state);
    }
    const result = await call(config, 'importState', [text]);
    log(result.message || 'Partida importada.');
    log('La partida queda en pausa: el anfitrión debe reanudarla desde el juego.');
    return 0;
  }
  error('Comando desconocido: ' + command + '\n\n' + HELP);
  return 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; });
}

module.exports = { parseEnvFile, loadConfig, main };
