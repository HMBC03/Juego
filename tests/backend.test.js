const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeDriveApp } = require('../scripts/drive-mock');
const store = {};
const cacheStore = {};
const drive = {};
const counters = { driveWrites: 0 };
let uid = 0;
let randomSeed = 2080;
const deterministicMath = Object.create(Math);
deterministicMath.random = () => {
  randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
  return randomSeed / 4294967296;
};
const properties = {
  getProperty: key => (key in store ? store[key] : null),
  setProperty: (key, value) => { store[key] = String(value); },
  deleteProperty: key => { delete store[key]; }
};
const ctx = {
  console,
  Math: deterministicMath,
  PropertiesService: { getScriptProperties: () => properties },
  CacheService: { getScriptCache: () => ({
    get: key => (key in cacheStore ? cacheStore[key] : null),
    put: (key, value) => { cacheStore[key] = String(value); },
    getAll: keys => { const out = {}; keys.forEach(k => { if (k in cacheStore) out[k] = cacheStore[k]; }); return out; },
    putAll: map => { Object.keys(map).forEach(k => { cacheStore[k] = String(map[k]); }); },
    remove: key => { delete cacheStore[key]; },
    removeAll: keys => keys.forEach(k => { delete cacheStore[k]; })
  }) },
  DriveApp: makeDriveApp(drive, () => { counters.driveWrites++; }),
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) },
  Utilities: {
    formatDate: () => '12:00:00',
    getUuid: () => 'id-' + (++uid)
  },
  Session: { getScriptTimeZone: () => 'UTC', getEffectiveUser: () => ({ getEmail: () => 'dueno@example.com' }), getActiveUser: () => ({ getEmail: () => activeEmail }) }
};
let activeEmail = 'dueno@example.com';
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });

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
assert(state.own.actionsRemaining === 3 && state.own.actions === 0, 'round starts with three available actions');
assert(state.own.forecasts.some(f => f.round === 2), 'each country receives an individual forecast');
assert(state.own.currentEvents.length === 0, 'round one has no climate event');

const waterBeforeProduction = state.own.water;
state = act(A, 'produce', { resource: 'water' });
assert(state.own.water === waterBeforeProduction + 3, 'Medic produces base four minus one water');
assert(state.own.actionsRemaining === 2 && state.own.actions === 1, 'production consumes one action');
state = act(A, 'build');
assert(state.own.shelter === 8 && state.own.food === 8 && state.own.capacity === 16, 'construction spends food and adds two shelters');
assert(state.own.actionsRemaining === 1, 'second action leaves one action');
state = act(A, 'produce', { resource: 'food' });
assert(state.own.actionsRemaining === 0, 'third action exhausts the action bank');
throws(() => act(A, 'produce', { resource: 'food' }), 'no te quedan', 'server rejects actions beyond the round bank');

state = advanceToRound(2);
assert(state.round === 2 && state.phase === 'action', 'ready votes close the summary and open round two');
assert(state.own.currentEvents.length === 1, 'round two applies the forecast individual event');
assert(state.own.actionsRemaining === 3, 'new round restores three actions');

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
const run = src => vm.runInContext(src, ctx);
const clearStateCache = () => Object.keys(cacheStore).filter(k => k.startsWith('st_')).forEach(k => delete cacheStore[k]);
const stateFile = () => drive.files[store.STATE_FILE_ID];
const raw = () => JSON.parse(stateFile().content);
const saveRaw = s => { stateFile().content = JSON.stringify(s); clearStateCache(); };
const resetAll = () => { [store, cacheStore].forEach(o => Object.keys(o).forEach(key => delete o[key])); drive.files = {}; drive.folders = {}; };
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

// Estado en Drive + caché por trozos.
const legacy = raw();
assert(stateFile() && stateFile().name === '2080 · estado.json' && !('STATE' in store), 'state lives in a Drive JSON file and not in PropertiesService');
resetAll();
store.ROOM_CODE = legacy.code; store.STATE = JSON.stringify(legacy);
state = see(P);
assert(state.round === legacy.round && !('STATE' in store) && store.STATE_FILE_ID && raw().code === code2, 'old STATE property migrates to Drive and is deleted');

let v0 = raw().version, w0 = counters.driveWrites;
for (let i = 0; i < 5; i++) state = see(P);
assert(raw().version === v0 && counters.driveWrites === w0 && state.round === legacy.round, 'polls with no deadline passed neither save nor write Drive');
clearStateCache();
state = see(P);
assert(state.round === legacy.round && cacheStore.st_meta && counters.driveWrites === w0, 'a cache miss refills from Drive without writing');
s2 = raw(); s2.pad = 'x'.repeat(200000) + 'é'; saveRaw(s2);
see(P);
assert(JSON.parse(cacheStore.st_meta).n >= 3 && Object.keys(cacheStore).filter(k => k.startsWith('st_' + s2.version + '_')).every(k => cacheStore[k].length <= 90000), 'a large state is split into chunks of at most 90000 chars');
assert(ctx.readState_().pad === s2.pad, 'a multi-chunk state round-trips through the cache');
delete s2.pad; saveRaw(s2);

s2 = raw(); s2.roundEndsAt = Date.now() - 1; saveRaw(s2);
v0 = raw().version; w0 = counters.driveWrites;
state = see(P);
assert(state.phase === 'summary' && raw().version === v0 + 1 && counters.driveWrites === w0 + 1, 'the first poll after the deadline advances and saves once');
see(P); see(E);
assert(raw().version === v0 + 1, 'later polls do not save again');

s2 = raw(); s2.unBackup = { stale: true }; saveRaw(s2);
play(P, 'ready'); play(E, 'ready'); state = play(F, 'ready');
const backups = ctx.listarRespaldos();
assert(state.round === legacy.round + 1 && backups.length === 1 && backups[0].name.includes('-r' + state.round + '-'), 'a new round writes one backup to the backup folder');
assert(raw().unBackup === null, 'unBackup is cleared when a new round starts');
s2 = raw(); s2.crisis = 77; saveRaw(s2);
const restoredMsg = ctx.restaurarRespaldo();
assert(restoredMsg.includes('Respaldo restaurado') && raw().crisis !== 77 && raw().round === state.round && raw().paused && ctx.roomCode_() === code2, 'restaurarRespaldo() restores the newest backup paused');

// Review v1: un trozo expulsado se repone en el siguiente sondeo; una caché desfasada no pisa Drive bajo bloqueo.
see(P); v0 = JSON.parse(cacheStore.st_meta).v; delete cacheStore['st_' + v0 + '_0'];
see(P);
assert(cacheStore['st_' + v0 + '_0'] && JSON.parse(cacheStore.st_meta).v === v0, 'a poll refills an evicted chunk of the same version');
const staleCache = Object.fromEntries(Object.entries(cacheStore).filter(([k]) => k.startsWith('st_')));
play(P, 'chat', { channel: 'public', text: 'Mensaje que no debe perderse' });
clearStateCache(); Object.assign(cacheStore, staleCache);
play(E, 'chat', { channel: 'public', text: 'Segundo mensaje' });
assert(raw().chats.some(c => c.text === 'Mensaje que no debe perderse') && raw().chats.some(c => c.text === 'Segundo mensaje'), 'a locked action ignores a stale cache and starts from Drive');

// cerrarSala(): libera la sala única desde el editor, con copia en respaldos.
throws(() => ctx.createRoom('Otra', 'medico', '9999', {}), 'cerrarSala', 'createRoom with an active room names cerrarSala');
const oldFileId = store.STATE_FILE_ID;
activeEmail = '';
throws(() => ctx.cerrarSala(), 'editor', 'cerrarSala() refuses web visitors who are not the project owner');
assert(ctx.roomCode_() && store.STATE_FILE_ID === oldFileId, 'a refused cerrarSala() leaves the room intact');
activeEmail = 'dueno@example.com';
const closeMsg = ctx.cerrarSala();
assert(closeMsg.includes('cerrada') && !ctx.roomCode_() && !store.STATE_FILE_ID && !store.STATE_VERSION && drive.files[oldFileId].trashed && !cacheStore.st_meta && ctx.readState_() === null && !ctx.getRoomInfo().active, 'cerrarSala() trashes the state file and clears the room code, properties and cache');
assert(ctx.listarRespaldos()[0].name.includes('-cerrada-'), 'cerrarSala() keeps a copy in the backup folder');
const fresh = ctx.createRoom('Otra', 'medico', '9999', {});
assert(fresh.code && ctx.roomCode_() === fresh.code && raw().players.length === 1, 'a new room can be created after cerrarSala()');
assert(ctx.cerrarSala().includes('cerrada') && ctx.cerrarSala() === 'No había ninguna sala activa.', 'cerrarSala() is safe to run twice');

// ---------------------------------------------------------------------------
// v1.3: partida diaria (1 ronda por día en America/Bogota hasta la fecha final) y sin mínimo de países.
// ---------------------------------------------------------------------------
const realNow = ctx.now_;
let clock = Date.parse('2026-12-03T22:00:00-05:00');
ctx.now_ = () => clock;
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
ctx.now_ = realNow;

console.log(failures === 0 ? 'BACKEND TESTS PASSED' : 'BACKEND TESTS FAILED: ' + failures);
process.exit(failures === 0 ? 0 : 1);
