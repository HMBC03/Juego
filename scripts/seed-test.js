const fs = require('fs');
const path = require('path');
const { stateJsonFromStore } = require('./drive-mock');

const ROOT = path.join(__dirname, '..');
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, '.dev-state.json');
const OUT_FILE = path.join(ROOT, '.dev-test-users.json');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:' + (process.env.PORT || 3000);
const START = process.argv.includes('--start');

const TESTERS = [
  { roleId: 'agricultor', name: 'Test Agricultor', pin: '1001' },
  { roleId: 'medico', name: 'Test Medico', pin: '1002' },
  { roleId: 'cientifica', name: 'Test Cientifica', pin: '1003' },
  { roleId: 'gobierno', name: 'Test Gobierno', pin: '1004' },
  { roleId: 'empresario', name: 'Test Empresario', pin: '1005' },
  { roleId: 'comunidad', name: 'Test Comunidad', pin: '1006' },
  { roleId: 'desplazados', name: 'Test Desplazados', pin: '1007' },
  { roleId: 'activista', name: 'Test Activista', pin: '1008' },
  { roleId: 'militar', name: 'Test Militar', pin: '1009' },
  { roleId: 'periodista', name: 'Test Periodista', pin: '1010' }
];

function readLocalState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch (e) { return {}; }
}

function localRoom() {
  const raw = readLocalState();
  const json = stateJsonFromStore(raw);
  if (!json) return { code: '', players: [] };
  try {
    const s = JSON.parse(json);
    return { code: raw.ROOM_CODE || s.code || '', players: s.players || [] };
  } catch (e) {
    return { code: '', players: [] };
  }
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
    throw new Error('No se pudo conectar al servidor local en ' + BASE_URL + '. Ejecuta "npm run dev" primero.');
  }
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Error del servidor local');
  return data.result;
}

async function main() {
  let room = localRoom();
  const present = new Set(room.players.filter(p => !p.expelled).map(p => p.roleId));

  if (!room.code) {
    const host = TESTERS[0];
    const created = await api('createRoom', [host.name, host.roleId, host.pin, { mode: 'live', totalRounds: 12, roundMinutes: 6, randomRoles: false }]);
    room.code = created.code;
    console.log('Sala creada:', room.code);
    for (const t of TESTERS.slice(1)) {
      await api('joinRoom', [room.code, t.name, t.roleId, t.pin]);
      console.log('  + ' + t.name + ' (' + t.roleId + ')');
    }
  } else {
    console.log('Sala existente:', room.code);
    for (const t of TESTERS) {
      if (present.has(t.roleId)) {
        console.log('  = ' + t.roleId + ' ya ocupado, se conserva');
        continue;
      }
      try {
        await api('joinRoom', [room.code, t.name, t.roleId, t.pin]);
        present.add(t.roleId);
        console.log('  + ' + t.name + ' (' + t.roleId + ')');
      } catch (e) {
        console.log('  ! ' + t.roleId + ': ' + e.message);
      }
    }
  }

  const finalState = JSON.parse(stateJsonFromStore(readLocalState()));
  const players = finalState.players.filter(p => !p.expelled);
  const creds = players.map(p => ({
    name: p.name,
    roleId: p.roleId,
    pin: String(p.pin),
    playerId: p.id,
    isHost: !!p.isHost
  }));

  if (START && finalState.phase === 'lobby') {
    const host = players.find(p => p.isHost);
    if (host) {
      await api('gameAction', [host.id, String(host.pin), 'start', {}]);
      console.log('\nPartida iniciada por el anfitrion.');
    }
  }

  const out = {
    roomCode: finalState.code,
    phase: (JSON.parse(stateJsonFromStore(readLocalState())) || {}).phase,
    baseUrl: BASE_URL,
    players: creds
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2), 'utf8');

  console.log('\nCredenciales de prueba (codigo ' + out.roomCode + '):');
  console.log('  ' + ['NOMBRE', 'ROL', 'PIN', 'ANFITRION'].join('\t'));
  creds.forEach(c => {
    console.log('  ' + [c.name, c.roleId, c.pin, c.isHost ? 'si' : 'no'].join('\t'));
  });
  console.log('\nGuardado en: ' + OUT_FILE);
  console.log('Entra en ' + BASE_URL + ' con "Unirse a una sala", el codigo, un nombre y su PIN.');
}

main().catch(e => {
  console.error('\nError:', e.message);
  process.exit(1);
});
