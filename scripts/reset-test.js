const fs = require('fs');
const path = require('path');
const { stateJsonFromStore } = require('./drive-mock');

const ROOT = path.join(__dirname, '..');
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, '.dev-state.json');
const OUT_FILE = path.join(ROOT, '.dev-test-users.json');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:' + (process.env.PORT || 3000);
const TARGET = Number(process.env.TARGET || 20);

function readRaw() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch (e) { return {}; }
}
function localState() {
  const raw = readRaw();
  const json = stateJsonFromStore(raw);
  if (!json) return null;
  try { return JSON.parse(json); } catch (e) { return null; }
}
async function api(fn, args) {
  let res;
  try {
    res = await fetch(BASE_URL + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fn: fn, args: args })
    });
  } catch (e) {
    throw new Error('No se pudo conectar al servidor en ' + BASE_URL + '. Ejecuta "npm run dev" primero.');
  }
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Error del servidor local');
  return data.result;
}
function activePlayers(state) {
  return (state.players || []).filter(function (p) { return !p.expelled; });
}

async function main() {
  let state = localState();
  if (!state) {
    const created = await api('createRoom', ['Mariangel', 'agricultor', '1234', { mode: 'live', totalRounds: 12, roundMinutes: 6, randomRoles: false }]);
    console.log('Sala creada:', created.code);
    state = localState();
  } else {
    console.log('Sala actual:', state.code, '· fase', state.phase, '· ronda', state.round);
  }

  const host = activePlayers(state).find(function (p) { return p.isHost; });
  if (!host) throw new Error('No se encontró un anfitrión en la sala.');
  if (state.phase !== 'lobby') {
    await api('gameAction', [host.id, String(host.pin), 'restart', {}]);
    console.log('Partida reiniciada al lobby conservando sala y jugadores.');
    state = localState();
  }

  try {
    await api('gameAction', [host.id, String(host.pin), 'configure', { config: { mode: 'live', totalRounds: 3, roundMinutes: 25, randomRoles: false } }]);
    state = localState();
    console.log('Configurada: sesión en vivo · 3 rondas · cierre al marcar Listo.');
  } catch (e) {
    console.log('Aviso de configuración:', e.message);
  }

  const roles = await api('getAvailableRoles', [state.code]);
  const roleName = {};
  roles.forEach(function (r) { roleName[r.id] = r.name; });
  const roleIds = roles.map(function (r) { return r.id; });

  let guard = 0;
  while (activePlayers(state).length < TARGET && guard++ < 100) {
    const active = activePlayers(state);
    const counts = {};
    active.forEach(function (p) { counts[p.roleId] = (counts[p.roleId] || 0) + 1; });
    let chosen = roleIds.find(function (id) { return !counts[id]; });
    if (!chosen) chosen = roleIds.slice().sort(function (a, b) { return (counts[a] || 0) - (counts[b] || 0); })[0];
    const usedNames = new Set(active.map(function (p) { return p.name.toLowerCase(); }));
    const usedPins = new Set(active.map(function (p) { return String(p.pin); }));
    let n = 11;
    while (usedNames.has(('Test ' + n).toLowerCase()) || usedPins.has(String(1000 + n))) n++;
    const name = 'Test ' + n, pin = String(1000 + n);
    try {
      await api('joinRoom', [state.code, name, chosen, pin]);
      state = localState();
    } catch (e) {
      console.log('  ! ' + name + ': ' + e.message);
      break;
    }
  }

  state = localState();
  const players = activePlayers(state);
  const creds = players.map(function (p) {
    return { name: p.name, roleId: p.roleId, roleName: roleName[p.roleId] || p.roleId, pin: String(p.pin), playerId: p.id, isHost: !!p.isHost };
  });
  const out = { roomCode: state.code, phase: state.phase, baseUrl: BASE_URL, players: creds };
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2), 'utf8');

  console.log('\nSala de prueba lista — código ' + out.roomCode + ' — ' + creds.length + ' jugadores (' + out.phase + ')');
  console.log('  ' + ['NOMBRE', 'ROL', 'PIN', 'ANFITRION'].join('\t'));
  creds.forEach(function (c) {
    console.log('  ' + [c.name, c.roleId, c.pin, c.isHost ? 'si' : 'no'].join('\t'));
  });
  console.log('\nGuardado en: ' + OUT_FILE);
  console.log('Abre ' + BASE_URL + ' y entra con el código, un nombre y su PIN.');
}

main().catch(function (e) {
  console.error('\nError:', e.message);
  process.exit(1);
});
