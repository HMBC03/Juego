const fs = require('fs');
const path = require('path');
const vm = require('vm');
const store = {};
const cacheStore = {};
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
    put: (key, value) => { cacheStore[key] = value; }
  }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: {
    formatDate: () => '12:00:00',
    getUuid: () => 'id-' + (++uid)
  },
  Session: { getScriptTimeZone: () => 'UTC' }
};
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
assert(state.phase === 'action' && state.round === 1, 'host starts round one with three or more countries');
assert(state.own.actionsRemaining === 2 && state.own.actions === 0, 'round starts with two available actions');
assert(state.own.forecasts.some(f => f.round === 2), 'each country receives an individual forecast');
assert(state.own.currentEvents.length === 0, 'round one has no climate event');

const waterBeforeProduction = state.own.water;
state = act(A, 'produce', { resource: 'water' });
assert(state.own.water === waterBeforeProduction + 3, 'Medic produces base four minus one water');
assert(state.own.actionsRemaining === 1 && state.own.actions === 1, 'production consumes one action');
state = act(A, 'build');
assert(state.own.shelter === 8 && state.own.food === 8 && state.own.capacity === 16, 'construction spends food and adds two shelters');
assert(state.own.actionsRemaining === 0, 'second action exhausts the action bank');
throws(() => act(A, 'produce', { resource: 'food' }), 'no te quedan', 'server rejects actions beyond the round bank');

state = advanceToRound(2);
assert(state.round === 2 && state.phase === 'action', 'ready votes close the summary and open round two');
assert(state.own.currentEvents.length === 1, 'round two applies the forecast individual event');
assert(state.own.actionsRemaining === 2, 'new round restores two actions');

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

console.log(failures === 0 ? 'BACKEND TESTS PASSED' : 'BACKEND TESTS FAILED: ' + failures);
process.exit(failures === 0 ? 0 : 1);
