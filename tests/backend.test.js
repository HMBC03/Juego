const path = require('path');
const { pathToFileURL } = require('url');
const { createMemoryStore } = require('../scripts/file-store');

(async () => {
const shared = path.join(__dirname, '..', 'supabase', 'functions', '_shared');
const { createEngine } = await import(pathToFileURL(path.join(shared, 'engine.js')).href);
const apiModule = await import(pathToFileURL(path.join(shared, 'api.js')).href);
const { createApi } = apiModule;

let uid = 0;
let randomSeed = 2080;
const deterministicMath = Object.create(Math);
deterministicMath.random = () => {
  randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
  return randomSeed / 4294967296;
};
// Reloj controlable: por defecto el real; el bloque diario lo sustituye por un reloj fijo.
let nowFn = () => Date.now();
const engineDeps = { now: () => nowFn(), random: () => deterministicMath.random(), uuid: () => 'id-' + (++uid), defaultTimeZone: 'America/Bogota' };
const engine = createEngine(engineDeps);
const internals = engine.internals;

// Base de datos síncrona mínima para las pruebas de reglas: aplica lo que el motor pide guardar
// con la misma semántica que el almacén (versión = anterior + 1, una sala activa).
const db = { room: null, saves: 0, snapshots: [] };
const counters = { saves: 0 };
function callEngine(fn, args) {
  const out = engine.run(db.room, fn, args);
  if (out.write) {
    const w = out.write;
    if (w.kind === 'close') {
      // Borrar sala: el almacén guarda una copia 'cerrada' del estado guardado y deja de haber sala activa.
      if (db.room) db.snapshots.push({ reason: 'cerrada', round: db.room.state.round, phase: db.room.state.phase });
      db.room = null;
      return JSON.parse(JSON.stringify(out.result === undefined ? null : out.result));
    }
    if (w.kind === 'save' && (!db.room || db.room.version !== w.version - 1)) throw new Error('conflicto de versión en el arnés');
    const presence = w.kind === 'save' && db.room ? db.room.presence : {};
    db.room = { code: w.code, state: JSON.parse(JSON.stringify(w.state)), version: w.version, presence, nextDeadlineAt: w.nextDeadlineAt };
    counters.saves++;
    if (w.snapshotReason) db.snapshots.push({ reason: w.snapshotReason, round: w.state.round, phase: w.state.phase });
  }
  if (db.room) out.touched.forEach(id => { db.room.presence[id] = nowFn(); });
  return JSON.parse(JSON.stringify(out.result === undefined ? null : out.result));
}
const ctx = {};
engine.operations.forEach(fn => { ctx[fn] = function () { return callEngine(fn, Array.from(arguments)); }; });
Object.assign(ctx, internals);

let failures = 0;
function assert(condition, message) {
  if (!condition) { failures++; console.error('FAIL:', message); }
  else console.log('ok:', message);
}
function throws(fn, needle, message) {
  let error = null;
  try { fn(); } catch (caught) { error = caught; }
  assert(Boolean(error) && (!needle || String(error.message).includes(needle)), message + (error ? ' [' + error.message + ']' : ' [no error]'));
}

const created = ctx.createRoom('Leonardo', 'medico', '1111', { mode: 'live', totalRounds: 8, roundMinutes: 60, randomRoles: false });
const code = created.code;
const A = { id: created.playerId, pin: '1111', name: 'Leonardo', role: 'medico' };
const B = { id: null, pin: '2222', name: 'Malena', role: 'agricultor' };
const C = { id: null, pin: '3333', name: 'Sofía', role: 'cientifica' };
const D = { id: null, pin: '4444', name: 'Laura', role: 'comunidad' };
const players = [A, B, C, D];

assert(/^\d{6}$/.test(code), 'createRoom returns a six-digit room code');
const info = ctx.getRoomInfo();
assert(info.active && info.code === code && info.phase === 'lobby' && info.players === 1 && !JSON.stringify(info).includes('1111'), 'getRoomInfo shows the active room code without private data');
throws(() => ctx.createRoom('Otro', 'agricultor', '9999', {}), code, 'a second room is refused and the error names the active code');
assert(created.state.phase === 'lobby' && created.state.round === 0, 'host enters the lobby before round one');
assert(created.state.isHost && created.state.own.roleId === 'medico', 'host is also a country player');
assert(created.state.own.water === 10 && created.state.own.food === 10 && created.state.own.shelter === 6, 'base country starts with 10 water, 10 food and 6 shelters');
assert(created.state.players.length === 1, 'lobby begins with the host country');
assert(created.state.own.secret.includes('Inundación'), 'own role secret is available in the private state');

B.id = ctx.joinRoom(code, B.name, B.role, B.pin).playerId;
C.id = ctx.joinRoom(code, C.name, C.role, C.pin).playerId;
D.id = ctx.joinRoom(code, D.name, D.role, D.pin).playerId;

function view(player) { return ctx.getGameState(code, player.id, player.pin); }
function act(player, type, data) { return ctx.gameAction(player.id, player.pin, type, data || {}); }
function ready(player) { return act(player, 'ready', { ready: true }); }
function closeActionRound() {
  let state = view(A);
  players.forEach(player => {
    const own = state.players.find(p => p.id === player.id);
    if (state.phase === 'action' && own && !own.collapsed && !own.abandoned) state = ready(player);
  });
  return state;
}
function voteAll(choice) {
  let state = view(A);
  if (state.phase !== 'un') return state;
  const motionIds = state.un.agenda.filter(m => !m.vetoed).map(m => m.id);
  players.forEach(player => {
    const publicPlayer = state.players.find(p => p.id === player.id);
    if (!publicPlayer || publicPlayer.collapsed || publicPlayer.abandoned) return;
    motionIds.forEach(motionId => {
      if (state.phase === 'un') state = act(player, 'vote', { motionId, vote: choice || 'abstain' });
    });
  });
  return state;
}
function leaveSummary() {
  let state = view(A);
  players.forEach(player => {
    const own = state.players.find(p => p.id === player.id);
    if (state.phase === 'summary' && own && !own.collapsed && !own.abandoned) state = ready(player);
  });
  return state;
}
function advanceToRound(round) {
  let state = view(A);
  let guard = 0;
  while (state.phase !== 'finished' && state.round < round && guard++ < 20) {
    if (state.phase === 'action') state = closeActionRound();
    if (state.phase === 'un') state = voteAll('abstain');
    if (state.phase === 'summary') state = leaveSummary();
  }
  return state;
}

let state = view(A);
assert(state.players.length === 4, 'four unique players can join the lobby');
assert(state.globalResources.water === 46 && state.globalResources.food === 42 && state.globalResources.shelter === 24, 'global resource indicators aggregate all countries');
assert(state.globalResources.population === 40 && state.globalResources.capacity === 48, 'global population and shelter capacity are available for the resource center');
assert(ctx.getAvailableRoles(code).every(role => role.secret === undefined && role.objective === undefined), 'public role listings never leak role secrets or objectives');
assert(state.players.find(p => p.id === B.id).water === undefined, 'exact reserves of another country stay private');
assert(state.players.find(p => p.id === B.id).reserveLevel, 'other countries expose only a reserve level');
assert(view(B).own.food === 12 && view(B).own.water === 8, 'Farmer role starts with its modified economy');
assert(view(C).own.tech === 1, 'Scientist starts with technology one');
assert(view(D).own.water === 18, 'Community leader has eight hidden negotiable water');
assert(view(A).crisisOfficial === view(C).crisisOfficial, 'official crisis is visible before round four');
assert(view(C).crisis === 20 && view(A).crisis === null, 'only Scientist receives the real crisis value');
throws(() => ctx.getGameState(code, A.id, '9999'), 'Sesión inválida', 'wrong PIN cannot read a country');
throws(() => ctx.joinRoom(code, 'Otro', 'medico', '5555'), 'ya fue elegido', 'roles cannot be duplicated');

const reconnected = ctx.joinRoom(code, A.name, A.role, A.pin);
assert(reconnected.playerId === A.id && reconnected.state.players.length === 4, 'same name, role and PIN reconnects without duplicating a player');

throws(() => act(B, 'start'), 'Solo el anfitrión', 'non-host cannot start the match');
state = act(A, 'start');
assert(state.phase === 'action' && state.round === 1, 'host starts round one (no minimum number of countries)');
assert(state.own.actionsRemaining === 5 && state.own.actions === 0 && state.own.maxActions === 5, 'round starts with five available actions');
assert(state.own.forecasts.some(f => f.round === 2), 'each country receives an individual forecast');
assert(state.own.currentEvents.length === 0, 'round one has no climate event');

const waterBeforeProduction = state.own.water;
state = act(A, 'produce', { resource: 'water' });
assert(state.own.water === waterBeforeProduction + 3, 'Medic produces base four minus one water');
assert(state.own.actionsRemaining === 4 && state.own.actions === 1, 'production consumes one action');
state = act(A, 'build');
assert(state.own.shelter === 8 && state.own.food === 8 && state.own.capacity === 16, 'construction spends food and adds two shelters');
assert(state.own.actionsRemaining === 3, 'second action leaves three actions');
state = act(A, 'produce', { resource: 'food' });
assert(state.own.actionsRemaining === 2, 'third action leaves two actions');
const tradesBeforeBank = view(A).own;
state = act(A, 'chat', { channel: 'public', text: 'Negociar no gasta acciones' });
state = act(A, 'offerCreate', { toId: B.id, type: 'gift', give: { water: 1 }, note: 'Regalo de prueba' });
assert(state.own.actionsRemaining === 2 && state.own.actions === tradesBeforeBank.actions, 'chatting and creating offers do not spend actions');
state = act(B, 'offerRespond', { offerId: state.offers[0].id, response: 'reject' });
assert(view(B).own.actionsRemaining === 5, 'answering an offer does not spend actions');
state = act(A, 'intelligence', { targetId: B.id });
assert(state.own.actionsRemaining === 1, 'fourth action leaves one action');
state = act(A, 'intelligence', { targetId: C.id });
assert(state.own.actionsRemaining === 0 && state.own.actions === 5, 'the fifth action exhausts the action bank');
throws(() => act(A, 'produce', { resource: 'food' }), 'no te quedan', 'server rejects a sixth action in the round');

state = advanceToRound(2);
assert(state.round === 2 && state.phase === 'action', 'ready votes close the summary and open round two');
assert(state.own.currentEvents.length === 1, 'round two applies the forecast individual event');
assert(state.own.actionsRemaining === 5 && state.own.maxActions === 5, 'new round restores five actions');

const tradeBeforeA = view(A).own;
const tradeBeforeB = view(B).own;
let offerResult = act(A, 'offerCreate', {
  toId: B.id, type: 'immediate', give: { water: 2 }, receive: { food: 7 }, note: 'Precio negociado libremente'
});
const immediateId = offerResult.offers[0].id;
state = act(B, 'offerRespond', { offerId: immediateId, response: 'accept' });
const completedImmediate = state.offers.find(o => o.id === immediateId);
assert(completedImmediate && completedImmediate.status === 'completed', 'recipient can accept an immediate offer');
assert(view(A).own.water === tradeBeforeA.water - 2 && view(A).own.food === tradeBeforeA.food + 7, 'sender exchanges exactly the agreed bundle');
assert(view(B).own.food === tradeBeforeB.food - 7 && view(B).own.water === tradeBeforeB.water + 2, 'recipient exchanges the opposite bundle without fixed prices');
assert(view(A).own.dealsCompleted === 1 && view(B).own.dealsCompleted === 1, 'completed trades update public reputation');
assert(!view(C).offers.some(o => o.id === immediateId), 'trade terms are not exposed to third countries');

const deferred = act(A, 'offerCreate', {
  toId: B.id, type: 'deferred', give: { water: 1 }, receive: { food: 1 }, dueRound: 3, guarantee: 1
}).offers[0];
state = act(B, 'offerRespond', { offerId: deferred.id, response: 'accept' });
assert(state.offers.find(o => o.id === deferred.id).status === 'accepted', 'deferred offer is accepted for a future round');
assert(state.offers.find(o => o.id === deferred.id).guaranteeHeld, 'accepting a deferred offer retains its trust guarantee');

state = act(A, 'chat', { channel: 'private', targetId: B.id, text: 'Mensaje bilateral' });
const privateChat = state.chats[state.chats.length - 1];
assert(view(B).chats.some(c => c.id === privateChat.id), 'private chat is visible to its recipient');
assert(!view(C).chats.some(c => c.id === privateChat.id), 'private chat is hidden from other countries');
state = act(A, 'chat', { channel: 'group', recipients: [B.id, C.id], text: 'Coordinemos la ONU' });
const groupChat = state.chats[state.chats.length - 1];
assert(view(D).chats.every(c => c.id !== groupChat.id), 'group chat excludes countries outside the group');

const crisisBeforeRisk = view(A).crisisOfficial;
const trustBeforeRisk = view(A).own.trust;
state = act(A, 'forced');
assert(state.crisisOfficial === crisisBeforeRisk + 2 && state.own.trust === trustBeforeRisk - 2, 'forced production costs trust and raises crisis');
const waterBeforeForced = state.own.water;
state = act(A, 'produce', { resource: 'water' });
const expectedForcedGain = 5 - (state.own.trust <= 3 ? 1 : 0);
assert(state.own.water === waterBeforeForced + expectedForcedGain, 'forced production yields six before role and social penalties');
state = act(A, 'intelligence', { targetId: B.id });
assert(state.own.intel[B.id] && state.own.intel[B.id].round === 3, 'intelligence reveals the target forecast for next round');

state = advanceToRound(3);
assert(state.round === 3 && state.phase === 'action', 'round two closes before the scheduled UN round');
state = closeActionRound();
assert(state.phase === 'un' && state.un.active && state.un.agenda.length === 3, 'round three opens a UN session before economic closing');
assert(state.un.results.length === 0, 'votes and results remain hidden while the UN is open');
state = voteAll('abstain');
assert(state.phase === 'summary' && state.un.results.length === 3, 'completed voting resolves the UN and the round summary');
assert(state.un.results.every(result => !result.passed), 'ties and abstentions reject motions');
assert(state.un.results[0].votes[A.id] === 'abstain', 'votes become public after the UN closes');
const deferredAfterDue = view(A).offers.find(o => o.id === deferred.id);
assert(deferredAfterDue.status === 'completed' && !deferredAfterDue.guaranteeHeld, 'due deferred trade executes and releases its guarantee');

const firstSummaryPopulations = {};
state.players.forEach(p => { firstSummaryPopulations[p.id] = p.population; });
state = act(D, 'ability', { ability: 'assembly' });
assert(state.phase === 'un' && state.un.active, 'Community leader can repeat a recently closed UN vote');
assert(state.summary === null, 'Assembly removes the old summary before repeating the UN');
state = voteAll('abstain');
assert(state.phase === 'summary', 'repeated UN returns to a new summary');
state.players.forEach(p => {
  assert(p.population === firstSummaryPopulations[p.id], 'Assembly does not duplicate consumption for ' + p.name);
});
throws(() => act(D, 'ability', { ability: 'assembly' }), 'Asamblea', 'Assembly cannot be used twice');

state = leaveSummary();
assert(state.round === 4 && state.phase === 'action', 'summary ready votes advance to round four');
assert(view(A).crisis === null && view(C).crisis !== null, 'Scientist keeps exclusive access to real crisis in round four');
assert(view(A).crisisOfficial === view(C).crisis - 15, 'other players see the reduced official crisis from round four');

state = act(C, 'research', { water: 0, food: 0 });
assert(state.own.tech === 2, 'Scientist first research is free');
state = act(A, 'ability', { ability: 'triage', targetId: B.id });
assert(view(B).own.modifiers.triage === 2, 'Triage protects two population losses for its target');
assert(view(A).own.ability.availableAt === 6, 'Triage cooldown lasts two rounds');
throws(() => act(A, 'ability', { ability: 'triage', targetId: B.id }), 'recarga', 'ability cooldown is enforced by the server');

state = advanceToRound(8);
if (state.phase === 'action') state = closeActionRound();
if (state.phase === 'un') state = voteAll('abstain');
assert(state.phase === 'finished', 'match ends after the configured final round');
assert(state.result && state.result.players.length === 4, 'final state includes results for every country');
assert(state.result.players.every(result => Number.isFinite(result.legacy) && result.breakdown), 'legacy scores include a numeric breakdown');
assert(state.own.result && state.own.result.levelName, 'each player receives a survival outcome');

state = act(A, 'restart');
assert(state.phase === 'lobby' && state.round === 0 && state.players.length === 4, 'restart returns the same countries to the lobby');
assert(state.own.water === 10 && state.own.tech === 0, 'restart resets country economy and technology');

// ---------------------------------------------------------------------------
// v1.2: sesión continua, confianza negociable, catástrofe semanal, mercado, ONU explicada, misiones y población
// ---------------------------------------------------------------------------
const run = name => internals[name];
const raw = () => JSON.parse(JSON.stringify(db.room.state));
const saveRaw = s => { db.room.state = JSON.parse(JSON.stringify(s)); };
const resetAll = () => { db.room = null; db.snapshots = []; };
const rawPlayer = (s, who) => s.players.find(p => p.id === who.id);
const realRandom = deterministicMath.random;
resetAll();

const v2 = ctx.createRoom('Ana', 'gobierno', '5001', { mode: 'continuous', totalRounds: 6, randomRoles: false });
assert(v2.state.config.mode === 'continuous' && v2.state.config.roundMinutes === 1440, 'legacy continuous mode is still accepted with 24 hours per round');
assert(v2.state.mode === 'continuous', 'room mode follows the legacy continuous configuration');
const code2 = v2.code;
const P = { id: v2.playerId, pin: '5001', name: 'Ana' };
const E = { id: ctx.joinRoom(code2, 'Eva', 'empresario', '5002').playerId, pin: '5002' };
const F = { id: ctx.joinRoom(code2, 'Fito', 'militar', '5003').playerId, pin: '5003' };
const G = { id: ctx.joinRoom(code2, 'Gala', 'comunidad', '5004').playerId, pin: '5004' };
const see = who => ctx.getGameState(code2, who.id, who.pin);
const play = (who, type, data) => ctx.gameAction(who.id, who.pin, type, data || {});
state = play(P, 'start');
assert(state.round === 1 && state.catastrophe === null, 'week one is a calm week without catastrophe');
assert(state.readyCount && state.readyCount.done === 0 && state.readyCount.total === 4, 'readyCount reports X of Y living countries');
assert(state.market && state.market.scarce && state.market.label && state.market.bonusText, 'market of the week is public');
assert(Array.isArray(state.un.rules ? Object.keys(state.un.rules) : null) && state.un.rules.quorum && state.un.rules.how, 'un.rules explains what is voted and how');

let s2 = raw();
rawPlayer(s2, G).abandoned = true;
saveRaw(s2);
play(P, 'ready'); state = play(E, 'ready');
assert(state.readyCount.done === 3 && state.readyCount.total === 4, 'abandoned country counts as finished automatically');
assert(state.phase === 'action', 'round stays open while a living player has not finished');
state = play(F, 'ready');
assert(state.phase === 'summary', 'round closes as soon as every living non-abandoned player presses Terminar ronda');
play(P, 'ready'); play(E, 'ready'); state = play(F, 'ready');
assert(state.phase === 'action' && state.round === 2, 'continuous summary advances immediately when all living players are ready');

assert(state.catastrophe && state.catastrophe.week === 2, 'a weekly catastrophe appears from week two');
['id', 'name', 'headline', 'story', 'reality', 'effect', 'mitigation', 'scarce'].forEach(k => {
  assert(typeof state.catastrophe[k] === 'string' && state.catastrophe[k].length > 3, 'catastrophe exposes text field ' + k);
});
assert(state.catastrophe.impacts === undefined, 'catastrophe impacts of other countries are not public');
assert(state.own.catastropheImpact && state.own.catastropheImpact.week === 2 && Array.isArray(state.own.catastropheImpact.details), 'viewer sees their own catastrophe impact');
assert(state.players.every(p => p.catastropheImpact === undefined), 'public player cards never include catastrophe impacts');
assert(state.market.scarce === state.catastrophe.scarce, 'market demand follows the catastrophe scarce resource');
s2 = raw();
assert(Object.keys(s2.catastrophe).sort().join(',') === 'id,impacts,week', 'stored catastrophe keeps only id, week and impacts');

// Catástrofe aislada con azar controlado.
const catastrophes = run('CATASTROPHES');
assert(catastrophes.length >= 8 && catastrophes.every(c => c.reality && c.story && c.headline && c.damage && c.mitigate && ['water', 'food', 'shelter', 'trust'].includes(c.scarce)), 'at least 8 catastrophes with texts, damage spec and scarce resource');
const mkWorld = () => ({ round: 3, totalRounds: 6, crisis: 20, globalMods: {}, logs: [], notifs: [], offers: [], players: [ctx.initialCountry_('x1', 'X', 'medico', '1234', false), ctx.initialCountry_('x2', 'Y', 'militar', '1234', false)], catastrophe: { id: 'heatDome', week: 2, impacts: {} } });
deterministicMath.random = () => 0;
let world = mkWorld();
world.players[1].water = 12;
ctx.applyCatastrophe_(world);
assert(world.catastrophe.id === 'monsoonCollapse' && world.catastrophe.week === 3, 'catastrophe draw skips the previous catastrophe');
assert(world.players[0].food === 7 && world.catastrophe.impacts.x1.delta.food === -3, 'catastrophe damage is applied and recorded per country');
assert(world.players[1].food === 9 && world.catastrophe.impacts.x2.mitigated, 'mitigation rule reduces catastrophe damage');
world = mkWorld(); world.catastrophe = { id: 'locusts', week: 2, impacts: {} }; world.globalMods.eventShieldUntil = 5;
ctx.applyCatastrophe_(world);
assert(world.catastrophe.id === 'heatDome' && world.players[0].water === 8, 'moratorium shield reduces catastrophe damage by one');
world = mkWorld(); world.crisis = 45; world.catastrophe = { id: 'locusts', week: 2, impacts: {} };
ctx.applyCatastrophe_(world);
assert(world.players[0].water === 5, 'catastrophe damage scales with the crisis multiplier');
deterministicMath.random = realRandom;
world = mkWorld();
let repeats = 0;
for (let i = 0; i < 40; i++) { const prev = world.catastrophe && world.catastrophe.id; world.round++; world.players.forEach(p => { p.water = 30; p.food = 30; p.shelter = 30; p.population = 10; p.trust = 6; }); ctx.applyCatastrophe_(world); if (world.catastrophe.id === prev) repeats++; }
assert(repeats === 0, 'catastrophes never repeat in consecutive weeks');

// Tope de ofertas guardadas: las vigentes nunca se descartan; de las resueltas quedan las 150 más recientes.
const beforeTrim = raw();
s2 = raw();
const SETTLED = ['completed', 'rejected', 'expired', 'cancelled', 'broken', 'countered'];
const settledOffers = Array.from({ length: 400 }, (_, i) => ({ id: 'offer-resuelta-' + i, fromId: P.id, fromName: 'P', toId: F.id, toName: 'F', kind: 'immediate', give: { water: 1 }, receive: {}, dueRound: 1, guarantee: 0, guaranteeHeld: false, status: SETTLED[i % SETTLED.length], createdRound: 1 }));
const oldPending = { id: 'offer-vieja-pendiente', fromId: F.id, fromName: 'F', toId: P.id, toName: 'P', kind: 'deferred', give: { water: 1 }, receive: {}, dueRound: s2.round + 1, guarantee: 0, guaranteeHeld: false, status: 'pending', createdRound: s2.round };
const oldPact = { id: 'offer-vieja-pacto', fromId: P.id, fromName: 'P', toId: F.id, toName: 'F', kind: 'pact', give: {}, receive: {}, dueRound: s2.round, guarantee: 1, guaranteeHeld: true, status: 'accepted', promise: { motionId: 'audit', vote: 'yes' }, createdRound: s2.round };
s2.offers = settledOffers.concat([oldPending, oldPact]);
saveRaw(s2);
const trimmedOffer = play(P, 'offerCreate', { toId: F.id, type: 'immediate', give: { water: 1 }, receive: { food: 1 } }).offers[0];
s2 = raw();
const keptSettled = s2.offers.filter(o => SETTLED.includes(o.status));
assert(s2.offers[0].id === trimmedOffer.id && keptSettled.length === 150 && keptSettled.every((o, i) => o.id === 'offer-resuelta-' + i), 'creating an offer keeps only the 150 newest settled offers');
assert(s2.offers.some(o => o.id === 'offer-vieja-pendiente') && s2.offers.some(o => o.id === 'offer-vieja-pacto' && o.guaranteeHeld) && s2.offers.length === 153, 'pending and accepted offers (and held guarantees) are never dropped');
saveRaw(beforeTrim);

// Confianza negociable.
s2 = raw();
[P, F].forEach(who => { const p = rawPlayer(s2, who); p.trustFromDeals = 2; p.marketBonusRound = s2.round; p.trust = 6; });
saveRaw(s2);
throws(() => play(P, 'offerCreate', { toId: F.id, type: 'immediate', give: { trust: 3 } }), 'máximo 2', 'trust offers allow at most 2 points per side');
let offer = play(P, 'offerCreate', { toId: F.id, type: 'immediate', give: { trust: 1 }, receive: { food: 1 } }).offers[0];
assert(offer.give.trust === 1, 'trust can be offered as an aval de confianza');
play(F, 'offerRespond', { offerId: offer.id, response: 'accept' });
s2 = raw();
assert(rawPlayer(s2, P).trust === 5, 'Gobierno giving trust loses exactly the transferred amount (no double loss)');
assert(rawPlayer(s2, F).trust === 7, 'receiver gains the transferred trust');
rawPlayer(s2, P).trust = 2; saveRaw(s2);
throws(() => play(P, 'offerCreate', { toId: F.id, type: 'gift', give: { trust: 2 } }), 'al menos 1', 'giver must keep at least 1 trust');
s2 = raw();
rawPlayer(s2, P).trust = 6; rawPlayer(s2, P).helpTrustRound = 0;
Object.assign(rawPlayer(s2, F), { trust: 3, water: 30, food: 30 });
saveRaw(s2);
const helpsBefore = rawPlayer(s2, P).helps;
offer = play(P, 'offerCreate', { toId: F.id, type: 'gift', give: { trust: 1 } }).offers[0];
play(F, 'offerRespond', { offerId: offer.id, response: 'accept' });
assert(rawPlayer(raw(), P).helps === helpsBefore + 1, 'a trust gift to a country with trust 3 or less counts as help');
offer = play(P, 'offerCreate', { toId: F.id, type: 'deferred', give: { water: 1 }, receive: {}, dueRound: 5, guarantee: 1 }).offers[0];
state = play(F, 'offerRespond', { offerId: offer.id, response: 'accept' });
assert(see(P).own.trustLocked === 1, 'own.trustLocked shows trust held as guarantee');

// Mercado de la semana.
s2 = raw();
s2.catastrophe = { id: 'heatDome', week: s2.round, impacts: {} };
Object.assign(rawPlayer(s2, E), { marketBonusRound: 0, scarceDeliveries: 0, trustFromDeals: 2, trust: 5 });
saveRaw(s2);
assert(see(E).market.scarce === 'water', 'market scarce resource comes from the current catastrophe');
offer = play(E, 'offerCreate', { toId: F.id, type: 'immediate', give: { water: 2 }, receive: { food: 1 } }).offers[0];
play(F, 'offerRespond', { offerId: offer.id, response: 'accept' });
s2 = raw();
assert(rawPlayer(s2, E).scarceDeliveries === 1 && rawPlayer(s2, E).marketBonusRound === s2.round, 'delivering the scarce resource records a market delivery');
assert(rawPlayer(s2, E).trust === 6, 'market delivery gives +1 trust');
offer = play(E, 'offerCreate', { toId: F.id, type: 'gift', give: { water: 1 } }).offers[0];
play(F, 'offerRespond', { offerId: offer.id, response: 'accept' });
assert(rawPlayer(raw(), E).scarceDeliveries === 1, 'market bonus is granted once per week');
assert(ctx.sessionPointsFor_(raw(), rawPlayer(raw(), E), false, 3, false).market === 2, 'scarce deliveries add cooperation points');

// Nueva ruta comercial.
s2 = raw();
Object.assign(rawPlayer(s2, E), { trustFromDeals: 0, trust: 5, marketBonusRound: s2.round });
Object.assign(rawPlayer(s2, P), { trustFromDeals: 0, trust: 5, marketBonusRound: s2.round });
saveRaw(s2);
offer = play(E, 'offerCreate', { toId: P.id, type: 'immediate', give: { food: 1 }, receive: { food: 1 } }).offers[0];
play(P, 'offerRespond', { offerId: offer.id, response: 'accept' });
assert(rawPlayer(raw(), E).trust === 7 && rawPlayer(raw(), E).trustFromDeals === 2, 'first deal of a pair gives +1 extra trust within the cap of 2 per round');

// Misiones.
state = see(P);
assert(state.own.mission && state.own.mission.title === 'Estado en pie' && state.own.mission.briefing, 'mission view has an AoE-style title and briefing');
const missionBools = ctx.objectiveConditions_(raw(), rawPlayer(raw(), P));
assert(state.own.mission.conditions.length === missionBools.length && state.own.mission.conditions.every((c, i) => c.met === missionBools[i] && c.label && c.target !== undefined), 'mission conditions match objectiveConditions_ booleans');
assert(state.own.mission.points.max === 20 && state.own.mission.points.each > 0, 'mission explains the objective points');

// Población dinámica.
const settle = (props, roleId) => { const p = Object.assign(ctx.initialCountry_('pp', 'P', roleId || 'militar', '1234', false), props); const r = ctx.settlePopulation_({ round: 2, globalMods: {} }, p); return { p, r }; };
let pop = settle({ population: 16, shelter: 4, water: 20, food: 20, trust: 6 });
assert(pop.r.lost === 4 && pop.p.population === 12, 'overcrowding loss scales with the excess over capacity');
pop = settle({ population: 9, shelter: 4, water: 20, food: 20, trust: 6 });
assert(pop.r.lost === 1, 'small overcrowding still loses at least 1');
pop = settle({ population: 9, shelter: 5, water: 20, food: 20, trust: 8 });
assert(pop.r.growth === 1 && pop.p.population === 10, 'growth is capped by shelter capacity');
pop = settle({ population: 10, shelter: 10, water: 20, food: 20, trust: 5 });
assert(pop.r.growth === 2, 'surplus of water and food adds one extra growth');
pop = settle({ population: 10, shelter: 10, water: 3, food: 3, trust: 5 });
assert(pop.r.growth === 1, 'without surplus growth follows trust only');

s2 = raw();
Object.assign(rawPlayer(s2, F), { water: 20, food: 20, shelter: 9, population: 10, trust: 6 });
saveRaw(s2);
const outlook = see(F).own.populationOutlook;
assert(outlook.capacity === 18 && outlook.free === 8 && outlook.reasons.length > 0, 'populationOutlook explains capacity and reasons');
play(P, 'ready'); play(E, 'ready'); state = play(F, 'ready');
assert(state.phase === 'summary', 'round two closes with all living countries ready');
const fRow = state.summary.players.find(r => r.id === F.id);
assert(fRow.growth === outlook.projectedGrowth && fRow.populationLost === outlook.projectedLoss, 'populationOutlook matches the actual close of round');
play(P, 'ready'); play(E, 'ready'); state = play(F, 'ready');
assert(state.round === 3 && state.phase === 'action', 'week three opens');

// tick() sin clientes.
s2 = raw(); s2.roundEndsAt = Date.now() - 1; saveRaw(s2);
const versionBeforeTick = raw().version;
let ticked = ctx.tick();
assert(ticked.changed && ticked.phase === 'un' && raw().version === versionBeforeTick + 1, 'tick() advances an expired round without any client');
state = see(P);
assert(state.un.agenda.every(m => m.question && m.debate && m.debate.pro.length === 2 && m.debate.contra.length === 2 && m.ifPassed && m.ifFailed && m.yourGain && m.yourCost && m.rule), 'public agenda carries the full motion explanation');
assert(raw().un.agenda.every(m => m.question === undefined), 'stored agenda keeps only base motion fields');
assert(run('MOTIONS').every(m => m.question && m.debate.pro.length === 2 && m.debate.contra.length === 2 && m.ifPassed && m.ifFailed && m.yourGain), 'every motion has question, debate, ifPassed, ifFailed and yourGain');

// Quórum con papeletas reales.
state.un.agenda.forEach(m => play(P, 'vote', { motionId: m.id, vote: 'yes' }));
s2 = raw(); s2.un.endsAt = Date.now() - 1; saveRaw(s2);
ticked = ctx.tick();
state = see(P);
assert(state.un.results.length === 3 && state.un.results.every(r => r.ballots === 1 && !r.quorum && !r.passed), 'quorum counts only real ballots, not automatic abstentions');
const versionIdle = raw().version;
ticked = ctx.tick();
assert(!ticked.changed && raw().version === versionIdle, 'tick() does not save when nothing changed');

// Estado antiguo sin los campos nuevos.
s2 = raw();
delete s2.catastrophe; delete s2.un.auto;
s2.players.forEach(p => { delete p.scarceDeliveries; delete p.marketBonusRound; });
saveRaw(s2);
state = see(P);
assert(state.own.mission && state.own.populationOutlook && state.readyCount.total === 4, 'a state saved before v1.2 still loads');
play(P, 'ready'); play(E, 'ready'); state = play(F, 'ready');
assert(state.round === 4 && state.phase === 'action', 'a state saved before v1.2 keeps playing');
const resumed = ctx.joinRoom(code2, 'Ana', '', '5001');
assert(resumed.playerId === P.id, 'a registered player can reconnect with code, name and PIN without choosing a role');

// Guardado por versión: los sondeos sin plazo vencido no escriben; el primero tras el plazo guarda una vez.
const legacy = raw();
let v0 = raw().version, w0 = counters.saves;
for (let i = 0; i < 5; i++) state = see(P);
assert(raw().version === v0 && counters.saves === w0 && state.round === legacy.round, 'polls with no deadline passed do not save');
assert(state.version === v0 && db.room.version === v0, 'the public state reports the stored version');
const unchanged = ctx.getGameState(code2, P.id, P.pin, v0);
assert(unchanged.unchanged === true && unchanged.version === v0 && unchanged.own === undefined, 'getGameState with the current knownVersion answers {unchanged:true}');
assert(ctx.getGameState(code2, P.id, P.pin, v0 - 1).own, 'an older knownVersion receives the full state');
assert(db.room.presence[P.id] > 0 && see(E).players.find(p => p.id === P.id).online, 'polls update presence and other players see the country online');
assert(raw().version === v0, 'presence updates do not bump the state version');

s2 = raw(); s2.roundEndsAt = Date.now() - 1; saveRaw(s2);
v0 = raw().version; w0 = counters.saves;
state = ctx.getGameState(code2, P.id, P.pin, v0);
assert(state.phase === 'summary' && !state.unchanged && raw().version === v0 + 1 && counters.saves === w0 + 1, 'the first poll after the deadline advances and saves once, even with knownVersion');
see(P); see(E);
assert(raw().version === v0 + 1, 'later polls do not save again');
assert(db.room.nextDeadlineAt === raw().summaryEndsAt, 'the save reports the next deadline of the current phase');

s2 = raw(); s2.unBackup = { stale: true }; saveRaw(s2);
db.snapshots = [];
play(P, 'ready'); play(E, 'ready'); state = play(F, 'ready');
assert(state.round === legacy.round + 1 && db.snapshots.length === 1 && db.snapshots[0].reason === 'r' + state.round, 'a new round asks the store for one snapshot (r<round>)');
assert(raw().unBackup === null, 'unBackup is cleared when a new round starts');
play(P, 'chat', { channel: 'public', text: 'Sin copia extra' });
assert(db.snapshots.length === 1, 'ordinary actions inside a round do not ask for a reason snapshot');
throws(() => ctx.createRoom('Otra', 'medico', '9999', {}), 'closeRoom', 'createRoom with an active room names the closeRoom admin function');
const failedVersion = raw().version;
throws(() => play(P, 'produce', { resource: 'nada' }), '', 'an invalid action is rejected');
assert(raw().version === failedVersion, 'a rejected action does not save a half-applied state');
throws(() => engine.run(db.room, 'saveState_', []), 'desconocida', 'the engine only runs its public operations');

// ---------------------------------------------------------------------------
// v1.3: partida diaria (1 ronda por día en America/Bogota hasta la fecha final) y sin mínimo de países.
// ---------------------------------------------------------------------------
let clock = Date.parse('2026-12-03T22:00:00-05:00');
nowFn = () => clock;
const at = isoText => Date.parse(isoText);
resetAll();
const dflt = ctx.createRoom('Rosa', 'medico', '7001', {});
assert(dflt.state.config.mode === 'daily' && dflt.state.mode === 'daily' && dflt.state.config.endDate === '2026-12-15' && dflt.state.config.timeZone === 'America/Bogota' && dflt.state.totalRounds === 12, 'default room is daily until the next 15 December (12 rounds on 2026-12-03)');
assert(ctx.getRoomInfo().endDate === '2026-12-15' && ctx.getRoomInfo().mode === 'daily', 'getRoomInfo exposes the daily final date');
assert(!dflt.state.notifications.some(n => /al menos 3/i.test(n.message)), 'room creation no longer mentions a minimum of 3 countries');
resetAll();
throws(() => ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2026-12-03' }), 'posterior a hoy', 'a final date equal to today is rejected');
throws(() => ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2026-11-30' }), 'posterior a hoy', 'a final date in the past is rejected');
throws(() => ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2027-02-02' }), '60 días', 'a final date more than 60 days ahead is rejected');
throws(() => ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '15/12/2026' }), 'AAAA-MM-DD', 'a malformed final date is rejected');
throws(() => ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2026-12-15', timeZone: 'Marte/Olympus' }), 'zona horaria', 'an unknown time zone is rejected');
assert(ctx.normalizeConfig_({ mode: 'daily', endDate: '2027-02-01' }, {}).totalRounds === 60, 'a final date exactly 60 days ahead is accepted');
assert(!ctx.getRoomInfo().active, 'rejected configurations do not create a room');

const daily = ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2026-12-15' });
assert(daily.state.totalRounds === 12 && daily.state.config.timeZone === 'America/Bogota', 'daily room until 2026-12-15 created on 2026-12-03 has 12 rounds');
const R = { id: daily.playerId, pin: '7001' };
const dsee = () => ctx.getGameState(daily.code, R.id, R.pin);
const dplay = (type, data) => ctx.gameAction(R.id, R.pin, type, data || {});
const boost = () => { const s = raw(); Object.assign(rawPlayer(s, R), { water: 60, food: 60, shelter: 30, trust: 7 }); saveRaw(s); };
state = dplay('start');
assert(state.phase === 'action' && state.round === 1 && state.players.length === 1, 'the host can start a daily game alone (no minimum of countries)');
assert(state.roundEndsAt === at('2026-12-04T05:00:00Z') && state.dayEndsAt === at('2026-12-04T05:00:00Z'), 'round one ends at local midnight in Bogotá');
assert(state.gameEndsAt === at('2026-12-15T05:00:00Z') && state.startDate === '2026-12-03', 'the game ends on 2026-12-14 at 24:00 Bogotá time');
assert(state.notifications.some(n => n.message.includes('Comienza la ronda 1 de 12 (día 03/12/2026)')), 'round notification names the local day');
boost();
state = dplay('ready');
assert(state.phase === 'action' && state.round === 1 && state.own.ready && state.readyCount.done === 1 && state.readyCount.total === 1, 'Terminar ronda by every country does not change the round in daily mode');
assert(!ctx.tick().changed && dsee().round === 1, 'tick() before midnight does not advance a daily round');
throws(() => dplay('endRound'), 'medianoche', 'endRound is rejected in daily mode');

clock = at('2026-12-04T05:01:00Z');
let dtick = ctx.tick();
state = dsee();
assert(dtick.changed && state.phase === 'action' && state.round === 2, 'after midnight tick() starts round 2');
assert(state.lastSummary && state.lastSummary.round === 1 && state.summary === null && state.summaryEndsAt === 0, 'a day without UN goes straight to the next round at midnight and keeps the last summary');
assert(state.roundEndsAt === at('2026-12-05T05:00:00Z') && state.dayEndsAt === at('2026-12-05T05:00:00Z'), 'round 2 ends at the next local midnight');

clock = at('2026-12-05T05:00:30Z'); boost();
ctx.tick(); state = dsee();
assert(state.round === 3 && state.phase === 'action', 'round 3 starts at the next midnight');
assert(state.roundEndsAt === at('2026-12-05T23:00:00Z') && state.dayEndsAt === at('2026-12-06T05:00:00Z'), 'on a UN day the action phase ends at 18:00 local time');
clock = at('2026-12-05T23:00:30Z');
ctx.tick(); state = dsee();
assert(state.phase === 'un' && state.un.active && state.un.endsAt === at('2026-12-06T04:00:00Z'), 'the UN votes from 18:00 until 23:00');
state.un.agenda.filter(m => !m.vetoed).forEach(m => { state = dplay('vote', { motionId: m.id, vote: 'yes' }); });
assert(state.phase === 'un' && state.round === 3, 'complete votes do not close the UN early in daily mode');
clock = at('2026-12-06T04:00:30Z');
ctx.tick(); state = dsee();
assert(state.phase === 'summary' && state.round === 3 && state.summaryEndsAt === at('2026-12-06T05:00:00Z') && state.summary.round === 3 && state.lastSummary.round === 3, 'at 23:00 the UN closes and the summary stays until midnight');
state = dplay('ready');
assert(!ctx.tick().changed && dsee().phase === 'summary', 'Continuar does not end the daily summary early');

clock = at('2026-12-08T15:00:00Z'); boost();
dtick = ctx.tick(); state = dsee();
assert(dtick.changed && state.round === 6 && state.phase === 'action', 'after two missed days the round jumps to the calendar day index');
assert(state.logs.some(l => l.message === 'Se saltaron 2 rondas por falta de cierre.'), 'skipped rounds are logged');

clock = at('2026-12-08T20:00:00Z');
state = dplay('pause', { paused: true });
assert(state.paused, 'host can pause a daily game');
throws(() => dplay('produce', { resource: 'water' }), 'pausada', 'pause blocks actions in daily mode');
clock = at('2026-12-09T20:00:00Z');
assert(!ctx.tick().changed && dsee().round === 6, 'a paused daily game does not advance at midnight');
state = dplay('pause', { paused: false });
assert(!state.paused && state.round === 6 && state.dayEndsAt === at('2026-12-10T05:00:00Z') && state.roundEndsAt === at('2026-12-09T23:00:00Z'), 'resume recomputes the deadline to the next midnight instead of shifting it');
clock = at('2026-12-09T23:30:00Z');
ctx.tick(); state = dsee();
assert(state.phase === 'un' && state.un.endsAt === at('2026-12-10T04:00:00Z'), 'the UN of the resumed day closes at 23:00');

clock = at('2026-12-14T15:00:00Z'); boost();
ctx.tick(); state = dsee();
assert(state.round === 12 && state.phase === 'action' && state.logs.some(l => l.message === 'Se saltaron 5 rondas por falta de cierre.'), 'the last calendar day is round 12');
clock = at('2026-12-14T23:30:00Z');
ctx.tick(); state = dsee();
assert(state.phase === 'un' && state.round === 12 && state.un.endsAt === at('2026-12-15T04:00:00Z'), 'the UN of the last day votes until 23:00');
clock = at('2026-12-15T04:59:00Z');
ctx.tick(); state = dsee();
assert(state.phase === 'summary' && state.round === 12 && state.summaryEndsAt === at('2026-12-15T05:00:00Z'), 'the game is still running (summary) at 23:59 of the last day');
clock = at('2026-12-15T05:00:00Z');
dtick = ctx.tick(); state = dsee();
assert(dtick.changed && state.phase === 'finished' && state.result && state.result.reason === 'Final de la fecha prevista', 'the game finishes at 00:00 of the final date');
assert(state.result.players.length === 1 && state.result.championId === R.id && Number.isFinite(state.result.players[0].leaguePoints), 'the finished daily game shows the global ranking');

// Días de ONU: se vota de 18:00 a 23:00 y el cierre queda visible hasta medianoche para la Asamblea.
resetAll();
clock = at('2026-12-03T15:00:00Z');
const asm = ctx.createRoom('Lía', 'comunidad', '7101', { mode: 'daily', endDate: '2026-12-06' });
const L = { id: asm.playerId, pin: '7101' };
const M = { id: ctx.joinRoom(asm.code, 'Mateo', 'medico', '7102').playerId, pin: '7102' };
const lsee = who => ctx.getGameState(asm.code, who.id, who.pin);
const lplay = (who, type, data) => ctx.gameAction(who.id, who.pin, type, data || {});
state = lplay(L, 'start');
assert(state.totalRounds === 3 && state.round === 1 && state.roundEndsAt === at('2026-12-03T23:00:00Z') && state.dayEndsAt === at('2026-12-04T05:00:00Z'), 'a 3-round daily game holds the UN on day 1 and its action phase ends at 18:00');
clock = at('2026-12-03T23:00:30Z');
ctx.tick(); state = lsee(L);
assert(state.phase === 'un' && state.un.endsAt === at('2026-12-04T04:00:00Z'), 'on UN days the UN votes until 23:00 local time');
[L, M].forEach(who => lsee(who).un.agenda.filter(m => !m.vetoed).forEach(m => lplay(who, 'vote', { motionId: m.id, vote: 'yes' })));
clock = at('2026-12-04T03:59:00Z');
assert(!ctx.tick().changed && lsee(L).phase === 'un', 'the UN is still open at 22:59');
clock = at('2026-12-04T04:00:30Z');
assert(ctx.tick().changed, 'tick() closes the UN at 23:00');
state = lsee(L);
assert(state.phase === 'summary' && state.round === 1 && state.summaryEndsAt === at('2026-12-04T05:00:00Z') && state.summary.round === 1 && state.lastSummary.round === 1 && state.un.results.length === 3, 'at 23:00 the UN closes and the round summary stays visible until midnight');
assert(state.un.canAssembly && !lsee(M).un.canAssembly, 'only the Community leader can call the Assembly between 23:00 and midnight');
lplay(L, 'ready'); lplay(M, 'ready');
assert(!ctx.tick().changed && lsee(L).phase === 'summary', 'Continuar by every country does not end the daily summary early');
clock = at('2026-12-04T04:20:00Z');
state = lplay(L, 'ability', { ability: 'assembly' });
assert(state.phase === 'un' && state.un.active && state.summary === null && state.un.endsAt === at('2026-12-04T05:00:00Z'), 'the daily Assembly repeats the UN vote and closes it at midnight at the latest');
clock = at('2026-12-04T04:59:00Z');
assert(!ctx.tick().changed && lsee(L).phase === 'un', 'the repeated vote stays open until midnight');
clock = at('2026-12-04T05:00:30Z');
ctx.tick(); state = lsee(L);
assert(state.phase === 'action' && state.round === 2 && state.summary === null && state.lastSummary.round === 1 && state.logs.some(l => l.message.includes('convocó una Asamblea')), 'at midnight the repeated close is applied and round 2 starts');
assert(state.roundEndsAt === at('2026-12-05T05:00:00Z') && state.dayEndsAt === state.roundEndsAt, 'days without UN have no 23:00 cut');
clock = at('2026-12-05T05:00:30Z');
ctx.tick(); state = lsee(L);
assert(state.phase === 'action' && state.round === 3 && state.summaryEndsAt === 0 && state.lastSummary.round === 2, 'without UN the next round starts right at midnight');
clock = at('2026-12-05T20:00:00Z');
let rawDaily = raw(); ctx.openUN_(rawDaily, true);
assert(rawDaily.phase === 'un' && rawDaily.un.extraordinary && rawDaily.un.endsAt === at('2026-12-06T04:00:00Z'), 'an extraordinary UN session in daily mode also closes at 23:00');
clock = at('2026-12-06T04:30:00Z');
rawDaily = raw(); ctx.openUN_(rawDaily, true);
assert(rawDaily.un.endsAt === at('2026-12-06T05:00:00Z'), 'a UN session opened after 23:00 votes until midnight');
clock = at('2026-12-06T05:00:30Z');
ctx.tick(); state = lsee(L);
assert(state.phase === 'finished' && state.result.reason === 'Final de la fecha prevista', 'the 3-round daily game finishes at midnight of the last day');

// Una sala diaria creada antes cuenta las rondas desde el día en que empieza.
resetAll();
clock = at('2026-12-03T12:00:00Z');
const later = ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2026-12-15' });
clock = at('2026-12-05T15:00:00Z');
state = ctx.gameAction(later.playerId, '7001', 'start', {});
assert(state.round === 1 && state.totalRounds === 10 && state.startDate === '2026-12-05' && state.config.totalRounds === 10, 'starting later recomputes the rounds from the start day');
resetAll();
clock = at('2026-12-03T12:00:00Z');
const stale = ctx.createRoom('Rosa', 'medico', '7001', { mode: 'daily', endDate: '2026-12-04' });
clock = at('2026-12-04T15:00:00Z');
throws(() => ctx.gameAction(stale.playerId, '7001', 'start', {}), 'fecha final', 'a daily game cannot start once the final date has arrived');
const liveCfg = ctx.gameAction(stale.playerId, '7001', 'configure', { config: { mode: 'live', totalRounds: 4, roundMinutes: 10 } });
assert(liveCfg.config.mode === 'live' && liveCfg.totalRounds === 4 && liveCfg.config.endDate === undefined, 'the host can switch a daily lobby to live mode');
resetAll();
nowFn = () => Date.now();

// ---------------------------------------------------------------------------
// Capa api.js + almacén en memoria: versión optimista, reintentos, copias, administración y secretos.
// ---------------------------------------------------------------------------
async function rejects(promise, needle, message) {
  const out = await promise;
  assert(out && out.ok === false && (!needle || String(out.error).includes(needle)), message + ' [' + (out && (out.error || 'ok')) + ']');
  return out;
}
let apiClock = Date.parse('2026-12-03T15:00:00Z');
nowFn = () => apiClock;
const memStore = createMemoryStore({ now: () => apiClock });
const secrets = { adminSecret: 'admin-secreto-largo', cronSecret: 'cron-secreto-largo' };
const api = createApi({ store: memStore, engineDeps, secrets, sleep: async () => {} });
const ADMIN = { adminSecret: secrets.adminSecret };
const CRON = { cronSecret: secrets.cronSecret };
const ok = async (fn, args, auth) => {
  const out = await api.handle({ fn, args, auth });
  if (!out.ok) throw new Error(fn + ': ' + out.error);
  return out.result;
};
assert(Object.keys(apiModule).includes('createApi'), 'api.js exports createApi');
assert((await ok('getRoomInfo', [])).active === false, 'getRoomInfo without a room reports no active room');
const made = await ok('createRoom', ['Nora', 'medico', '8001', { mode: 'live', totalRounds: 4, roundMinutes: 10 }]);
const N = { id: made.playerId, pin: '8001' };
let row = await memStore.loadActive();
assert(row && row.code === made.code && row.version === 1 && row.state.version === 1, 'createRoom stores the room with version 1');
assert(memStore.snapshots.length === 1, 'the first save of a room keeps one hourly snapshot');
const O = { id: (await ok('joinRoom', [made.code, 'Omar', 'agricultor', '8002'])).playerId, pin: '8002' };
row = await memStore.loadActive();
assert(row.version === 2 && row.presence[O.id] === apiClock && row.presence[N.id] === apiClock, 'joinRoom bumps the version and records presence');

// Lecturas sin escritura.
let commits = memStore.stats.commits;
await ok('getRoomInfo', []);
await ok('getAvailableRoles', [made.code]);
let polled = await ok('getGameState', [made.code, N.id, N.pin]);
await ok('joinRoom', [made.code, 'Omar', '', '8002']);
assert(memStore.stats.commits === commits && (await memStore.loadActive()).version === 2, 'read-only calls and reconnections never commit the state');
let same = await ok('getGameState', [made.code, N.id, N.pin, polled.version]);
assert(same.unchanged === true && same.version === 2, 'getGameState(knownVersion) answers {unchanged:true} through the API');
assert(memStore.stats.touches >= 3, 'presence-only writes use store.touch');
await rejects(api.handle({ fn: 'getGameState', args: [made.code, N.id, '0000'] }), 'Sesión inválida', 'a wrong PIN is rejected by the API');

// Conflicto de versión: otra petición guarda entre la carga y el commit; se recarga y se repite sin perder nada.
const realCommit = memStore.commit;
let injected = false;
memStore.commit = async function (args) {
  if (!injected) {
    injected = true;
    await api.handle({ fn: 'gameAction', args: [O.id, O.pin, 'chat', { channel: 'public', text: 'Mensaje de Omar' }] });
  }
  return realCommit.call(this, args);
};
const conflictsBefore = memStore.stats.conflicts;
const raced = await api.handle({ fn: 'gameAction', args: [N.id, N.pin, 'chat', { channel: 'public', text: 'Mensaje de Nora' }] });
memStore.commit = realCommit;
row = await memStore.loadActive();
assert(raced.ok && memStore.stats.conflicts === conflictsBefore + 1, 'a stale-version commit is detected and the action is retried');
assert(row.state.chats.some(c => c.text === 'Mensaje de Omar') && row.state.chats.some(c => c.text === 'Mensaje de Nora') && row.version === 4, 'no chat message is lost when two actions race');
memStore.commit = async () => false;
await rejects(api.handle({ fn: 'gameAction', args: [N.id, N.pin, 'chat', { channel: 'public', text: 'Nunca entra' }] }), 'Hay mucho tráfico', 'after 5 conflicts the API answers a Spanish busy error');
memStore.commit = realCommit;
assert(!(await memStore.loadActive()).state.chats.some(c => c.text === 'Nunca entra'), 'a failed action leaves the stored state unchanged');

// tick() del programador.
await rejects(api.handle({ fn: 'tick', args: [] }), 'No autorizado', 'tick without the cron secret is refused');
await rejects(api.handle({ fn: 'tick', args: [], auth: { cronSecret: 'otro' } }), 'No autorizado', 'tick with a wrong cron secret is refused');
await ok('gameAction', [N.id, N.pin, 'start', {}]);
row = await memStore.loadActive();
assert(row.state.phase === 'action' && memStore.snapshots.some(x => x.reason === 'r1'), 'starting the game stores an r1 snapshot');
assert(memStore.data.games[made.code].nextDeadlineAt === row.state.roundEndsAt, 'the store receives the next deadline for the scheduler');
commits = memStore.stats.commits;
let t = await ok('tick', [], CRON);
assert(!t.changed && memStore.stats.commits === commits, 'tick() does not commit when nothing is due');
polled = await ok('getGameState', [made.code, N.id, N.pin, row.version]);
assert(polled.unchanged && memStore.stats.commits === commits, 'polls with no deadline passed do not commit');
apiClock = row.state.roundEndsAt + 1000;
t = await ok('tick', [], CRON);
row = await memStore.loadActive();
assert(t.changed && row.state.phase !== 'action' && memStore.stats.commits === commits + 1, 'tick() advances an expired round without clients and commits once');
t = await ok('tick', [], CRON);
assert(!t.changed && memStore.stats.commits === commits + 1, 'a second tick right after is idle');
const deadlineSnaps = memStore.snapshots.length;
apiClock += 2 * 3600000;
const viaPoll = await ok('getGameState', [made.code, N.id, N.pin, row.version]);
assert(!viaPoll.unchanged && viaPoll.version > row.version, 'the first poll after a deadline commits and returns the new state');
assert(memStore.snapshots.length > deadlineSnaps, 'a commit more than one hour after the last snapshot keeps another copy');
const hourly = memStore.snapshots.length;
await ok('gameAction', [N.id, N.pin, 'chat', { channel: 'public', text: 'Hola' }]);
assert(memStore.snapshots.length === hourly, 'changes within the hour do not add more snapshots');

// Hasta el final: copia 'fin'.
for (let i = 0; i < 40 && (await memStore.loadActive()).state.phase !== 'finished'; i++) {
  const st = (await memStore.loadActive()).state;
  apiClock = Math.max(apiClock, (st.phase === 'un' ? st.un.endsAt : st.phase === 'summary' ? st.summaryEndsAt : st.roundEndsAt) + 1000);
  await ok('tick', [], CRON);
}
row = await memStore.loadActive();
assert(row.state.phase === 'finished' && memStore.snapshots.some(x => x.reason === 'fin') && memStore.data.games[made.code].nextDeadlineAt === null, 'finishing the game stores a fin snapshot and clears the deadline');

// Administración con secreto.
for (const fn of ['listBackups', 'restoreBackup', 'closeRoom', 'exportData', 'importState']) {
  await rejects(api.handle({ fn, args: [] }), 'No autorizado', fn + ' without the admin secret is refused');
  await rejects(api.handle({ fn, args: [], auth: { adminSecret: 'admin-secreto-larga' } }), 'No autorizado', fn + ' with a wrong admin secret is refused');
}
const noSecretApi = createApi({ store: memStore, engineDeps, secrets: {} });
await rejects(noSecretApi.handle({ fn: 'exportData', args: [], auth: { adminSecret: '' } }), 'no está configurada', 'admin functions are disabled when no admin secret is configured');
await rejects(noSecretApi.handle({ fn: 'tick', args: [], auth: { cronSecret: undefined } }), 'no está configurado', 'tick is disabled when no cron secret is configured');
await rejects(api.handle({ fn: 'restoreState', args: [{}] }), 'no permitida', 'internal engine operations are not callable from outside');
await rejects(api.handle({ fn: 'constructor', args: [] }), 'no permitida', 'unknown functions are refused');
assert(apiModule.safeEqual('abc', 'abc') && !apiModule.safeEqual('abc', 'abd') && !apiModule.safeEqual('', '') && !apiModule.safeEqual('abc', 'abcd'), 'safeEqual compares secrets exactly');

const list = await ok('listBackups', [], ADMIN);
assert(list.length >= 3 && list.every(x => x.id && x.reason !== undefined && x.state === undefined) && list[0].createdAt >= list[list.length - 1].createdAt, 'listBackups returns snapshot metadata, newest first, without state');
const r1 = list.find(x => x.reason === 'r1');
const restored = await ok('restoreBackup', [r1.id], ADMIN);
row = await memStore.loadActive();
assert(restored.round === 1 && row.state.round === 1 && row.state.phase === 'action' && row.state.paused && row.code === made.code, 'restoreBackup(id) restores that snapshot paused');
assert(row.version === restored.version && memStore.snapshots[memStore.snapshots.length - 1].reason === 'restaurada', 'a restore bumps the version and keeps a restaurada snapshot');
await ok('gameAction', [N.id, N.pin, 'pause', { paused: false }]);
await ok('gameAction', [N.id, N.pin, 'chat', { channel: 'public', text: 'Después de restaurar' }]);
const newestBefore = (await memStore.listSnapshots(made.code, 1))[0];
const newest = await ok('restoreBackup', [], ADMIN);
row = await memStore.loadActive();
assert(newest.snapshotId === newestBefore.id && newestBefore.reason === 'restaurada', 'restoreBackup() without id restores the newest snapshot');
assert(row.state.paused && !row.state.chats.some(c => c.text === 'Después de restaurar'), 'the restored newest snapshot is paused until the host resumes');

const exported = await ok('exportData', [], ADMIN);
assert(exported.games.length === 1 && exported.snapshots.length === Math.min(20, memStore.snapshots.length) && exported.games[0].state.players.length === 2 && 'nextId' in exported, 'exportData() returns the games and the first page of snapshots with nextId');
const pages = [await ok('exportData', [0, 3], ADMIN)];
while (pages[pages.length - 1].nextId != null && pages.length < 1000) pages.push(await ok('exportData', [pages[pages.length - 1].nextId, 3], ADMIN));
const pagedIds = pages.flatMap(p => p.snapshots.map(x => x.id));
assert(pages.length > 1 && pages.slice(0, -1).every(p => p.snapshots.length === 3 && p.nextId === p.snapshots[2].id) && pages[pages.length - 1].nextId === null, 'exportData(afterId, 3) returns pages of 3 snapshots linked by nextId');
assert(pagedIds.length === memStore.snapshots.length && new Set(pagedIds).size === pagedIds.length && pages[0].games.length === 1 && pages.slice(1).every(p => p.games.length === 0), 'exportData pages cover every snapshot once and only the first page carries the games');
assert((await ok('exportData', [0, 500], ADMIN)).snapshots.length === Math.min(50, memStore.snapshots.length), 'exportData caps a page at 50 snapshots');

const closed = await ok('closeRoom', [], ADMIN);
assert(closed.closed && !(await ok('getRoomInfo', [])).active && memStore.data.games[made.code] && memStore.data.games[made.code].active === false, 'closeRoom marks the room inactive and keeps its row');
assert(memStore.snapshots[memStore.snapshots.length - 1].reason === 'cerrada', 'closeRoom keeps a cerrada snapshot');
assert((await ok('closeRoom', [], ADMIN)).closed === false, 'closeRoom is safe to run twice');
const second = await ok('createRoom', ['Otra', 'gobierno', '8101', { mode: 'live', totalRounds: 3, roundMinutes: 5 }]);
assert(second.code && (await memStore.loadActive()).code === second.code, 'a new room can be created after closeRoom');

// Importar un estado tipo Apps Script ('2080 · estado.json').
const appsScriptState = JSON.parse(JSON.stringify(exported.games[0].state));
appsScriptState.code = '135790'; appsScriptState.version = 37; appsScriptState.phase = 'action'; appsScriptState.paused = false; appsScriptState.roundEndsAt = apiClock + 3600000;
delete appsScriptState.catastrophe;
await rejects(api.handle({ fn: 'importState', args: ['{"no":"es una partida"}'], auth: ADMIN }), 'estado de partida', 'importState rejects JSON that is not a game state');
await rejects(api.handle({ fn: 'importState', args: ['no es json'], auth: ADMIN }), 'JSON', 'importState rejects invalid JSON');
const replacesBefore = memStore.stats.replaces;
const realClose = memStore.closeActive;
let separateCloses = 0;
memStore.closeActive = async function (code) { separateCloses++; return realClose.call(this, code); };
const imported = await ok('importState', [JSON.stringify(appsScriptState)], ADMIN);
memStore.closeActive = realClose;
assert(memStore.stats.replaces === replacesBefore + 1 && separateCloses === 0, 'importState replaces the active room with a single replaceRoom call');
row = await memStore.loadActive();
assert(imported.code === '135790' && row.code === '135790' && row.version === 38 && row.state.paused, 'importState activates the imported game paused with a higher version');
assert(memStore.data.games[second.code].active === false && memStore.snapshots.some(x => x.code === second.code && x.reason === 'cerrada'), 'importState closes the previous active room with a snapshot first');
assert(memStore.snapshots[memStore.snapshots.length - 1].reason === 'importada' && row.state.catastrophe === null, 'the import is normalized and stored with an importada snapshot');
const importedHost = row.state.players.find(p => p.isHost);
assert((await ok('getGameState', ['135790', importedHost.id, String(importedHost.pin)])).paused, 'imported players keep their PINs');

// Restaurar la copia de otra sala también usa un solo replaceRoom.
const otherRoomSnap = (await memStore.listSnapshots(made.code, 1))[0];
const replacesBeforeRestore = memStore.stats.replaces;
await ok('restoreBackup', [otherRoomSnap.id], ADMIN);
row = await memStore.loadActive();
assert(row.code === made.code && memStore.stats.replaces === replacesBeforeRestore + 1 && memStore.data.games['135790'].active === false && memStore.snapshots.some(x => x.code === '135790' && x.reason === 'cerrada'), 'restoring a snapshot of another room replaces the active room in one step');
assert(!(await memStore.replaceRoom('135790', '135791', { code: '135791', version: 1, players: [] }, {})) && !memStore.data.games['135791'] && (await memStore.loadActive()).code === made.code, 'replaceRoom returns false and changes nothing when the old room is not active');
// Un almacén sin replaceRoom sigue funcionando: la API cierra y luego crea.
const legacyStore = Object.assign({}, memStore);
delete legacyStore.replaceRoom;
const legacyApi = createApi({ store: legacyStore, engineDeps, secrets, sleep: async () => {} });
const viaLegacy = await legacyApi.handle({ fn: 'importState', args: [JSON.stringify(appsScriptState)], auth: ADMIN });
assert(viaLegacy.ok && (await memStore.loadActive()).code === '135790' && memStore.stats.replaces === replacesBeforeRestore + 1 && memStore.data.games[made.code].active === false, 'a store without replaceRoom falls back to closeActive + createRoom');

// Borrar sala desde el juego (botón del anfitrión): misma operación que closeRoom de administración.
const closeStore = createMemoryStore({ now: () => apiClock });
const closeApi = createApi({ store: closeStore, engineDeps, secrets, sleep: async () => {} });
const closeOk = async (fn, args, auth) => {
  const out = await closeApi.handle({ fn, args, auth });
  if (!out.ok) throw new Error(fn + ': ' + out.error);
  return out.result;
};
const hostRoom = await closeOk('createRoom', ['Hugo', 'medico', '9101', { mode: 'live', totalRounds: 3, roundMinutes: 10 }]);
const HOST = { id: hostRoom.playerId, pin: '9101' };
const GUEST = { id: (await closeOk('joinRoom', [hostRoom.code, 'Gala', 'agricultor', '9102'])).playerId, pin: '9102' };
await closeOk('gameAction', [HOST.id, HOST.pin, 'start', {}]);
let hostView = await closeOk('getGameState', [hostRoom.code, HOST.id, HOST.pin]);
assert(hostView.own.maxActions === 5 && hostView.own.actionsRemaining === 5, 'API players start the round with five actions');
await rejects(closeApi.handle({ fn: 'gameAction', args: [GUEST.id, GUEST.pin, 'closeRoom', {}] }), 'Solo el anfitrión puede borrar la sala', 'a non-host cannot close the room');
await rejects(closeApi.handle({ fn: 'gameAction', args: [HOST.id, '0000', 'closeRoom', {}] }), 'Sesión inválida', 'closeRoom needs the host PIN');
assert((await closeStore.loadActive()).code === hostRoom.code && closeStore.snapshots.every(x => x.reason !== 'cerrada'), 'rejected closeRoom calls leave the room active');
const versionBeforeClose = (await closeStore.loadActive()).version;
const commitsBeforeClose = closeStore.stats.commits;
const hostClosed = await closeOk('gameAction', [HOST.id, HOST.pin, 'closeRoom', {}]);
assert(hostClosed.closed === true && hostClosed.code === hostRoom.code && hostClosed.message.includes('copia de seguridad'), 'the host closes the room in the middle of a round');
assert(!(await closeOk('getRoomInfo', [])).active && closeStore.data.games[hostRoom.code] && closeStore.data.games[hostRoom.code].active === false, 'the closed room is inactive and its row is kept');
const closedSnap = closeStore.snapshots[closeStore.snapshots.length - 1];
assert(closedSnap.reason === 'cerrada' && closedSnap.code === hostRoom.code && closedSnap.version === versionBeforeClose && closeStore.stats.commits === commitsBeforeClose, 'closing keeps a cerrada snapshot of the latest stored state without another commit');
await rejects(closeApi.handle({ fn: 'getGameState', args: [hostRoom.code, GUEST.id, GUEST.pin, 3] }), 'ya no está activa', 'other players polling the closed room get a clear message');
await rejects(closeApi.handle({ fn: 'gameAction', args: [GUEST.id, GUEST.pin, 'ready', {}] }), 'No hay una sala activa', 'actions after the close are refused');
const nextRoom = await closeOk('createRoom', ['Hugo', 'gobierno', '9101', { mode: 'live', totalRounds: 3, roundMinutes: 10 }]);
assert(nextRoom.code && nextRoom.code !== hostRoom.code && (await closeStore.loadActive()).code === nextRoom.code, 'a new room can be created right after the host closes the old one');
await rejects(closeApi.handle({ fn: 'getGameState', args: [hostRoom.code, GUEST.id, GUEST.pin] }), 'ya no está activa', 'a session of the old room is told it is no longer active when another room exists');
await closeOk('restoreBackup', [closedSnap.id], ADMIN);
hostView = await closeOk('getGameState', [hostRoom.code, HOST.id, HOST.pin]);
assert(hostView.code === hostRoom.code && hostView.phase === 'action' && hostView.paused && closeStore.data.games[nextRoom.code].active === false, 'the cerrada snapshot can be restored with restoreBackup');
await closeOk('gameAction', [HOST.id, HOST.pin, 'closeRoom', {}]);
assert(!(await closeStore.loadActive()), 'the host can also close a paused room');

// Estado guardado con 3 acciones por ronda (antes de v1.4): al cargarlo cada país recibe las 2 acciones nuevas.
const oldActionsState = JSON.parse(JSON.stringify(closedSnap.state));
delete oldActionsState.actionsPerRound;
oldActionsState.code = '246810';
oldActionsState.players.forEach(p => { p.maxActions = 3; p.actions = 1; });
oldActionsState.players[0].maxActions = 4;
await closeOk('importState', [JSON.stringify(oldActionsState)], ADMIN);
const upgradedHost = await closeOk('getGameState', ['246810', HOST.id, HOST.pin]);
const upgradedGuest = await closeOk('getGameState', ['246810', GUEST.id, GUEST.pin]);
assert(upgradedHost.own.maxActions === 6 && upgradedGuest.own.maxActions === 5 && upgradedGuest.own.actionsRemaining === 4, 'a state saved with 3 actions per round gets 5 per round (energy credits kept) as soon as it loads');
assert((await closeStore.loadActive()).state.actionsPerRound === 5, 'the upgraded state records actionsPerRound so the bonus is applied only once');

// Copias: como máximo 500 por sala.
const pruneStore = createMemoryStore({ now: () => apiClock });
await pruneStore.createRoom('111111', { code: '111111', version: 1, players: [], round: 0, phase: 'lobby' }, {});
for (let v = 1; v <= 505; v++) await pruneStore.commit({ code: '111111', expectedVersion: v, version: v + 1, state: { code: '111111', version: v + 1, players: [] }, nextDeadlineAt: null, snapshotReason: 'r' + v });
assert(pruneStore.snapshots.length === 500 && pruneStore.snapshots.every(x => x.reason !== 'r1'), 'the store keeps only the newest 500 snapshots per room');
assert(!(await pruneStore.commit({ code: '111111', expectedVersion: 3, version: 4, state: {}, nextDeadlineAt: null })), 'commit with a stale expectedVersion returns false');
assert(!(await pruneStore.createRoom('222222', { code: '222222', version: 1, players: [] }, {})), 'createRoom fails while another room is active');
nowFn = () => Date.now();

console.log(failures === 0 ? 'BACKEND TESTS PASSED' : 'BACKEND TESTS FAILED: ' + failures);
process.exit(failures === 0 ? 0 : 1);
})().catch(error => { console.error('TEST CRASH:', error); process.exit(1); });
