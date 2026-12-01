const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
const roomCode = '654321';

const roleNames = {
  medico: 'Médico de emergencia',
  agricultor: 'Agricultor',
  cientifica: 'Científica climática'
};
const players = [
  { id: 'p1', name: 'Leonardo', roleId: 'medico', roleName: roleNames.medico, population: 10, trust: 6, tech: 0, reserveLevel: 'Estable', online: true, ready: false, collapsed: false, abandoned: false, dealsCompleted: 0, dealsBroken: 0, isHost: true },
  { id: 'p2', name: 'Malena', roleId: 'agricultor', roleName: roleNames.agricultor, population: 12, trust: 7, tech: 1, reserveLevel: 'Alto', online: true, ready: true, collapsed: false, abandoned: false, dealsCompleted: 2, dealsBroken: 0, isHost: false },
  { id: 'p3', name: 'Sofía', roleId: 'cientifica', roleName: roleNames.cientifica, population: 9, trust: 3, tech: 3, reserveLevel: 'Bajo', online: false, ready: false, collapsed: false, abandoned: false, dealsCompleted: 1, dealsBroken: 1, isHost: false }
];
let currentState;
let lastChat;
let lastOffer;

function ownState() {
  return {
    id: 'p1', name: 'Leonardo', roleId: 'medico', roleName: roleNames.medico,
    population: 10, water: 10, food: 10, shelter: 6, trust: 6, tech: 0,
    actions: 2, maxActions: 2, ready: false, collapsed: false, abandoned: false,
    objective: 'Población ≥ 15, confianza ≥ 7 y agua ≥ 15.',
    resource: 'Pierdes la mitad de población por hambre y epidemias.',
    secret: 'Tu refugio principal es vulnerable a la primera Inundación.',
    ability: { description: 'Triaje evita hasta 2 pérdidas de población.', cooldown: 0 },
    weakness: 'Ambas acciones de producir rinden −1.',
    forecasts: [{ round: 2, type: 'epidemic' }], assets: {}, modifiers: {},
    publicActUsed: false, forced: false, ration: false
  };
}
function baseState(phase = 'lobby') {
  return {
    code: roomCode, version: 2, phase, round: 1, totalRounds: 12, mode: 'live',
    roundEndsAt: Date.now() + 360000, paused: false, crisis: null, crisisOfficial: 20,
    isHost: true, config: { mode: 'live', totalRounds: 12, roundMinutes: 6, randomRoles: false },
    own: ownState(), players: JSON.parse(JSON.stringify(players)),
    globalResources: { water: 36, food: 32, shelter: 18, population: 31, capacity: 36, trustAverage: 5.5, techAverage: 1, active: 3, collapsed: 0 },
    offers: [], chats: [],
    un: { active: false, agenda: [], endsAt: null, voted: 0, results: [], canVeto: false },
    logs: [{ time: '12:00', round: 1, kind: 'system', message: 'Sala creada.' }],
    notifications: [], summary: null, result: null
  };
}
function result() { return { code: roomCode, playerId: 'p1', state: currentState }; }
function publicPlayers() { return currentState.players.map(p => Object.assign({}, p)); }

const server = {
  createRoom(name, roleId, pin, config) {
    if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN inválido');
    currentState = baseState('lobby');
    currentState.config = Object.assign(currentState.config, config);
    currentState.mode = config.mode;
    currentState.totalRounds = config.totalRounds;
    return result();
  },
  joinRoom(code, name, roleId, pin) {
    if (code !== roomCode) throw new Error('Código incorrecto');
    return result();
  },
  getAvailableRoles(code) {
    if (code !== roomCode) throw new Error('Código incorrecto');
    return Object.keys(roleNames).map((id, index) => ({ id, name: roleNames[id], available: index !== 1 }));
  },
  getGameState(code, playerId, pin) {
    if (code !== roomCode || playerId !== 'p1' || pin !== '1234') throw new Error('Sesión inválida');
    return currentState;
  },
  gameAction(playerId, pin, type, data) {
    if (playerId !== 'p1' || pin !== '1234') throw new Error('Sesión inválida');
    const own = currentState.own;
    if (type === 'start') {
      currentState.phase = 'action';
      currentState.players.forEach(p => { p.ready = false; });
    } else if (type === 'produce') {
      if (own.actions < 1) throw new Error('Sin acciones');
      own[data.resource] += data.resource === 'water' ? 3 : 3;
      own.actions--;
      currentState.logs.unshift({ time: '12:01', round: 1, kind: 'system', message: 'Producción aplicada.' });
    } else if (type === 'build') {
      own.food -= 2; own.shelter += 2; own.actions--;
    } else if (type === 'research') {
      own.water -= Number(data.water || 0); own.food -= Number(data.food || 0); own.tech++; own.actions--;
    } else if (type === 'publicAct') {
      own.trust++; own.publicActUsed = true; own.actions--;
    } else if (type === 'ready') {
      own.ready = !own.ready;
      currentState.players[0].ready = own.ready;
    } else if (type === 'offerCreate') {
      lastOffer = Object.assign({ id: 'o1', fromId: 'p1', fromName: 'Leonardo', toName: 'Malena', status: 'sent', createdRound: 1 }, data);
      currentState.offers.push(lastOffer);
    } else if (type === 'offerRespond') {
      const offer = currentState.offers.find(o => o.id === data.offerId);
      if (!offer) throw new Error('Oferta no encontrada');
      offer.status = data.response === 'accept' ? 'accepted' : data.response;
    } else if (type === 'chat') {
      lastChat = data;
      currentState.chats.push({ id: 'c1', fromId: 'p1', fromName: 'Leonardo', time: '12:02', text: data.text, channel: data.channel });
    } else if (type === 'vote') {
      currentState.un.myVotes = currentState.un.myVotes || {};
      currentState.un.myVotes[data.motionId] = data.vote;
    } else if (type === 'forced') {
      own.forced = true; own.trust -= 2;
    } else if (type === 'ration') {
      own.ration = true; own.trust--;
    } else if (type === 'ability') {
      own.ability.cooldown = 2;
    } else if (type === 'configure') {
      Object.assign(currentState.config, data);
    } else if (type === 'pause') {
      currentState.paused = !currentState.paused;
    }
    currentState.players[0].population = own.population;
    currentState.players[0].trust = own.trust;
    currentState.players[0].tech = own.tech;
    return currentState;
  }
};

function makeDom(preload) {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => errors.push(e.message));
  vc.on('error', e => errors.push(String(e)));
  const dom = new JSDOM(html, {
    url: 'https://example.test/', runScripts: 'dangerously', virtualConsole: vc,
    beforeParse(window) {
      window.scrollTo = function () {};
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.matchMedia = function () { return { matches: false, addListener() {}, removeListener() {} }; };
      if (preload) window.localStorage.setItem('d2080.session.v2', JSON.stringify(preload));
      window.google = {
        script: {
          run: {
            withSuccessHandler(success) {
              return {
                withFailureHandler(failure) {
                  const runner = {};
                  Object.keys(server).forEach(name => {
                    runner[name] = function () {
                      const args = Array.from(arguments);
                      Promise.resolve().then(() => server[name].apply(null, args))
                        .then(r => success && success(JSON.parse(JSON.stringify(r))))
                        .catch(e => failure && failure(new Error(e.message || String(e))));
                    };
                  });
                  return runner;
                }
              };
            }
          }
        }
      };
    }
  });
  return { dom, errors };
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let fails = 0;
function assert(condition, message) {
  if (!condition) { fails++; console.error('FAIL:', message); }
  else console.log('ok:', message);
}

(async () => {
  currentState = baseState();
  let ctx = makeDom();
  let w = ctx.dom.window, d = w.document, $ = id => d.getElementById(id);
  await sleep(80);
  assert(!$('home').hidden, 'home opens without a saved session');
  assert(!$('gameHud').hidden === false, 'game HUD is hidden on home');
  assert($('createRole').options.length === 11, 'all ten roles are available when creating');
  assert(ctx.errors.length === 0, 'no boot errors: ' + ctx.errors.join(' | '));

  $('createName').value = 'Leonardo';
  $('createPin').value = '1234';
  $('createRole').value = 'medico';
  $('createForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(100);
  assert(!$('lobby').hidden, 'creating a room enters the functional lobby');
  assert($('lobbyCode').textContent === roomCode, 'room code is rendered in lobby');
  assert($('lobbyPlayers').children.length === 3, 'lobby lists the three countries');
  assert($('lobbySecret').textContent.includes('Inundación'), 'own secret is visible only in own lobby');
  assert(!$('hostConfig').hidden, 'host configuration is available');
  assert(!$('startGame').disabled, 'host can start with three players');
  assert(ctx.errors.length === 0, 'no lobby rendering errors: ' + ctx.errors.join(' | '));

  await w.Game2080.run('start');
  await sleep(30);
  assert(!$('game').hidden, 'starting opens the country game screen');
  assert($('waterValue').textContent === '10', 'initial private water is rendered');
  assert($('capacityValue').textContent === '12', 'shelter capacity is rendered');
  assert($('forecastTitle').textContent === 'Epidemia', 'individual forecast is rendered');
  assert($('countryList').textContent.includes('Malena'), 'community countries are rendered');
  assert(!$('countryList').textContent.includes('10 agua · 10 alimentos'), 'other country private reserves are not exposed');

  await w.Game2080.run('produce', { resource: 'water' });
  assert($('waterValue').textContent === '13', 'production updates real private resources');
  assert($('actionsLeft').textContent.startsWith('1 / 2'), 'production consumes one action');
  await w.Game2080.run('build');
  assert($('shelterValue').textContent === '8', 'construction adds two shelters');
  assert($('capacityValue').textContent === '16', 'construction updates population capacity');
  assert($('actionsLeft').textContent.startsWith('0 / 2'), 'two actions exhaust the round bank');

  w.Game2080.setView('resources', false);
  assert(!$('view-resources').hidden && $('detailWater').textContent === '13', 'resource center shows real private reserves');
  assert($('globalWater').textContent === '36' && $('resourceCountryRows').children.length === 3, 'resource center shows global indicators and public country levels');
  w.Game2080.setView('map', false);
  assert(!$('view-map').hidden && $('mapMarkers').children.length === 3, 'world map renders a marker for each country');
  d.querySelector('[data-map-player="p2"]').click();
  assert($('mapDetail').textContent.includes('Malena'), 'map marker opens the selected country detail');
  const mappedState = w.Game2080.state;
  mappedState.players[1].currentEvents = [{ type: 'Sequía', typeId: 'drought', details: ['producción de alimentos −2'] }];
  w.Game2080.state = mappedState;
  d.querySelector('[data-map-filter="events"]').click();
  assert($('worldMap').dataset.mode === 'events' && $('mapMarkers').children.length === 4, 'event layer adds public climate events to the world map');
  assert($('mapDetail').textContent.includes('Sequía'), 'map detail includes public event impact');

  w.Game2080.setView('trade', false);
  assert(!$('view-trade').hidden && $('view-country').hidden, 'trade navigation changes the active view');
  $('offerRecipient').value = 'p2';
  $('offerType').value = 'deferred';
  $('giveResource').value = 'water'; $('giveAmount').value = '2';
  $('receiveResource').value = 'food'; $('receiveAmount').value = '3';
  $('deliveryRound').value = '2'; $('guarantee').value = '1';
  $('offerForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(60);
  assert(lastOffer && lastOffer.give.water === 2 && lastOffer.receive.food === 3, 'free trade sends both bundles');
  assert(lastOffer.guarantee === 1 && lastOffer.dueRound === 2, 'deferred trade includes guarantee and due round');
  assert($('offerComposer').hidden, 'valid offer closes the composer');

  w.Game2080.setView('country', false);
  const unState = w.Game2080.state;
  unState.phase = 'un';
  unState.un = {
    active: true, endsAt: Date.now() + 180000, results: [], myVotes: {},
    agenda: [
      { id: 'fund', name: 'Fondo global de agua', type: 'Aporte', cost: '3 agua', effect: 'Reparte agua.' },
      { id: 'moratorium', name: 'Moratoria climática', type: 'Mixta', cost: 'Producción −1', effect: 'Crisis −10.' },
      { id: 'geo', name: 'Geoingeniería', type: 'Aporte', cost: '2 agua y 2 alimentos', effect: 'Resultado incierto.', risk: true }
    ]
  };
  w.Game2080.state = unState;
  w.Game2080.setView('un', false);
  assert($('motionList').children.length === 3, 'UN agenda renders three motions');
  assert($('submitVotes').disabled, 'votes cannot be submitted before all motions are decided');
  ['fund', 'moratorium', 'geo'].forEach((id, index) => {
    const input = d.querySelector('input[name="vote-' + id + '"][value="' + (index === 1 ? 'no' : 'yes') + '"]');
    input.checked = true;
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
  assert(!$('submitVotes').disabled, 'vote submission enables after three decisions');
  await w.Game2080.submitVotes();
  assert(w.Game2080.state.un.myVotes.fund === 'yes' && w.Game2080.state.un.myVotes.geo === 'yes', 'votes are registered in the backend');
  assert(ctx.errors.length === 0, 'no action, trade or UN errors: ' + ctx.errors.join(' | '));
  ctx.dom.window.close();

  currentState.phase = 'action';
  currentState.un.active = false;
  ctx = makeDom({ room: roomCode, playerId: 'p1', pin: '1234' });
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(100);
  assert(!$('game').hidden, 'saved session restores the current game');
  assert($('waterValue').textContent === String(currentState.own.water), 'restored state keeps resource changes');
  assert((w.localStorage.getItem('d2080.session.v2') || '').includes(roomCode), 'session persists room and player credentials');
  assert(ctx.errors.length === 0, 'no session restore errors: ' + ctx.errors.join(' | '));
  const eventState = w.Game2080.state;
  eventState.own.currentEvents = [{ round: 1, type: 'Epidemia', details: ['−1 población', '1 evitada por Triaje'] }];
  w.Game2080.state = eventState;
  assert(!$('eventDialog').hidden, 'applied events open their dramatic impact summary');
  assert($('eventContent').textContent.includes('Triaje'), 'event summary includes mitigation details');
  $('eventDialog').querySelector('[data-close-dialog]').click();
  assert($('eventDialog').hidden, 'event dialog can be dismissed');
  ctx.dom.window.close();

  console.log(fails === 0 ? 'UI TESTS PASSED' : 'UI TESTS FAILED: ' + fails);
  process.exit(fails === 0 ? 0 : 1);
})().catch(error => { console.error('TEST CRASH:', error); process.exit(1); });
