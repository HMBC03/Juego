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
const closedRooms = [];
const fetchCalls = [];

function ownState() {
  return {
    id: 'p1', name: 'Leonardo', roleId: 'medico', roleName: roleNames.medico,
    population: 10, water: 10, food: 10, shelter: 6, trust: 6, tech: 0,
    actions: 5, maxActions: 5, ready: false, collapsed: false, abandoned: false,
    objective: 'Población ≥ 15, confianza ≥ 7 y agua ≥ 15.',
    resource: 'Pierdes la mitad de población por hambre y epidemias.',
    secret: 'Tu refugio principal es vulnerable a la primera Inundación.',
    ability: { description: 'Triaje evita hasta 2 pérdidas de población.', cooldown: 0 },
    weakness: 'Ambas acciones de producir rinden −1.',
    forecasts: [{ round: 2, type: 'epidemic' }], assets: {}, modifiers: {},
    publicActUsed: false, forced: false, ration: false, trustLocked: 1,
    mission: {
      title: 'Hospital de campaña', briefing: 'Mantén a tu gente con vida y sana.', objective: 'Población ≥ 15, confianza ≥ 7 y agua ≥ 15.',
      conditions: [
        { label: 'Población', current: 10, target: 15, op: '>=', met: false },
        { label: 'Confianza', current: 6, target: 7, op: '>=', met: false },
        { label: 'Agua', current: 15, target: 15, op: '>=', met: true }
      ],
      met: 1, total: 3, points: { max: 20, each: 6.67, current: 6.67, note: 'Se suman al cierre.' }
    },
    populationOutlook: { capacity: 12, free: 2, projectedGrowth: 1, projectedLoss: 0, reasons: ['Agua y alimentos cubiertos: +1 de crecimiento.'] },
    catastropheImpact: null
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
    un: { active: false, agenda: [], endsAt: null, voted: 0, results: [], canVeto: false,
      rules: { what: 'La ONU reúne a todos los países para votar medidas globales.', how: 'Mayoría simple; la Presidenta vota doble.', quorum: 'Hace falta que vote la mitad.' } },
    readyCount: { done: 1, total: 3 },
    market: { scarce: 'water', label: 'agua', week: 1, bonusText: 'Entregar agua en un trato da +1 de confianza.' },
    catastrophe: null,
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
    currentState.totalRounds = config.mode === 'daily' ? 12 : config.totalRounds;
    return result();
  },
  joinRoom(code, name, roleId, pin) {
    if (code !== roomCode) throw new Error('Código incorrecto');
    return result();
  },
  getRoomInfo() {
    return currentState ? { active: true, code: roomCode, phase: currentState.phase, round: currentState.round, totalRounds: currentState.totalRounds, players: currentState.players.length } : { active: false };
  },
  getAvailableRoles(code) {
    if (code !== roomCode) throw new Error('Código incorrecto');
    return Object.keys(roleNames).map((id, index) => ({ id, name: roleNames[id], available: index !== 1 }));
  },
  getGameState(code, playerId, pin, knownVersion) {
    if (!currentState) throw new Error('Esta sala ya no está activa: el anfitrión la cerró o se creó otra sala.');
    if (code !== roomCode || playerId !== 'p1' || pin !== '1234') throw new Error('Sesión inválida');
    if (knownVersion != null && knownVersion === currentState.version) return { unchanged: true, version: currentState.version };
    return currentState;
  },
  gameAction(playerId, pin, type, data) {
    if (playerId !== 'p1' || pin !== '1234') throw new Error('Sesión inválida');
    if (!currentState) throw new Error('No hay una sala activa.');
    if (type === 'closeRoom') {
      if (!currentState.isHost) throw new Error('Solo el anfitrión puede borrar la sala.');
      closedRooms.push(currentState.code);
      currentState = null;
      return { closed: true, code: roomCode, message: 'Sala ' + roomCode + ' borrada. Quedó una copia de seguridad y ya se puede crear una sala nueva.' };
    }
    currentState.version++;
    const own = currentState.own;
    if (type === 'start') {
      currentState.phase = 'action';
      currentState.players.forEach(p => { p.ready = false; });
      if (currentState.mode === 'daily') { currentState.dayEndsAt = Date.now() + 3600000; currentState.roundEndsAt = currentState.dayEndsAt; }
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

function makeDom(preload, storage, setup) {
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
      Object.keys(storage || {}).forEach(k => window.localStorage.setItem(k, storage[k]));
      if (setup) setup(window);
      // Transporte fetch: POST /api {fn,args} -> {ok,result} | {ok:false,error}, servido por el backend falso.
      // Con GAME_CONFIG (modo Supabase) la ruta es GAME_CONFIG.apiUrl; window.restFetch atiende /rest/v1.
      window.fetch = function (url, init) {
        const apiPath = (window.GAME_CONFIG && window.GAME_CONFIG.apiUrl) || '/api';
        if (String(url).includes('/rest/v1/') && window.restFetch) {
          fetchCalls.push({ url: String(url), method: (init && init.method) || 'GET', headers: (init && init.headers) || {} });
          return Promise.resolve(window.restFetch(String(url), init));
        }
        const body = JSON.parse((init && init.body) || '{}');
        fetchCalls.push({ url: String(url), method: init && init.method, headers: (init && init.headers) || {}, fn: body.fn, args: body.args });
        return Promise.resolve().then(() => {
          if (String(url) !== apiPath || !init || init.method !== 'POST') throw new Error('Ruta inesperada ' + url);
          const handler = Object.prototype.hasOwnProperty.call(server, body.fn) ? server[body.fn] : null;
          if (!handler) return { ok: false, error: 'Función no permitida: ' + body.fn };
          return { ok: true, result: JSON.parse(JSON.stringify(handler.apply(null, body.args || []))) };
        }).catch(e => ({ ok: false, error: e.message || String(e) }))
          .then(payload => ({ ok: true, status: 200, json: () => Promise.resolve(payload) }));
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
  assert(!/al menos 3/i.test(d.body.textContent), 'home and help never mention a minimum of 3 countries');
  assert($('createMode').value === 'daily' && Array.from($('createMode').options).map(o => o.value).join(',') === 'daily,live', 'create form offers daily (default) and live modes only');
  assert($('createRoundsField').hidden && !$('createEndDateField').hidden && /^\d{4}-\d{2}-\d{2}$/.test($('createEndDate').value), 'daily mode hides the rounds input and shows a default final date');
  assert(/\d+ rondas?: del .+ La partida termina el .+ a las 24:00 \(hora de Bogotá\) y se muestra el ranking global\./.test($('createModeHint').textContent), 'daily hint explains rounds, date range and the 24:00 close: ' + $('createModeHint').textContent);
  $('createMode').value = 'live';
  $('createMode').dispatchEvent(new w.Event('change', { bubbles: true }));
  assert(!$('createRoundsField').hidden && !$('createMinutesField').hidden && $('createEndDateField').hidden, 'live mode shows the rounds and minutes inputs');
  $('createMode').value = 'daily';
  $('createMode').dispatchEvent(new w.Event('change', { bubbles: true }));
  const chosenEndDate = $('createEndDate').value;

  $('createName').value = 'Leonardo';
  $('createPin').value = '1234';
  $('createRole').value = 'medico';
  $('createForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(100);
  assert(!$('lobby').hidden, 'creating a room enters the functional lobby');
  assert(currentState.config.mode === 'daily' && currentState.config.endDate === chosenEndDate && currentState.config.timeZone === 'America/Bogota', 'create room defaults to the daily mode with a final date');
  assert($('lobbyConfigText').textContent.includes('Partida diaria') && $('lobbyConfigText').textContent.includes('medianoche'), 'lobby shows the daily rounds and date range');
  assert($('lobbyMode').value === 'daily' && $('lobbyRoundsField').hidden && $('lobbyEndDate').value === chosenEndDate, 'lobby host config shows the final date in daily mode');
  assert(!/al menos 3/i.test(d.body.textContent), 'lobby never mentions a minimum of 3 countries');
  assert($('lobbyCode').textContent === roomCode, 'room code is rendered in lobby');
  assert($('lobbyPlayers').children.length === 3, 'lobby lists the three countries');
  assert($('lobbySecret').textContent.includes('Inundación'), 'own secret is visible only in own lobby');
  assert(!$('hostConfig').hidden, 'host configuration is available');
  assert($('closeRoomLobby') && $('hostConfig').contains($('closeRoomLobby')) && $('closeRoomLobby').textContent.includes('Borrar sala'), 'the host lobby config offers Borrar sala');
  assert(!$('startGame').disabled, 'host can start without a minimum number of countries');
  assert(ctx.errors.length === 0, 'no lobby rendering errors: ' + ctx.errors.join(' | '));

  await w.Game2080.run('start');
  await sleep(30);
  assert(!$('game').hidden, 'starting opens the country game screen');
  assert(!$('missionDialog').hidden && $('missionDialogTitle').textContent === 'Hospital de campaña', 'mission briefing dialog opens at the start of round 1');
  $('missionDialog').querySelector('[data-close-dialog]').click();
  w.Game2080.state = w.Game2080.state;
  assert($('missionDialog').hidden, 'mission briefing opens only once');
  assert($('hudTrust').textContent === '6 / 10' && $('hudTrustLabel').textContent.includes('1 bloqueada'), 'trust is shown as a resource in the top strip with locked hint');
  assert($('readyButton').textContent.includes('Terminar ronda') && $('readyCountText').textContent === '1 de 3 países vivos terminaron', 'round bar shows Terminar ronda and the living countries counter');
  assert($('endRoundButton').hidden && !$('pauseButton').hidden, 'daily mode hides Cerrar ronda and keeps the host pause button');
  assert($('roundExplain').textContent.includes('medianoche') && $('roundDeadline').textContent.includes('24:00 (hora de Bogotá)'), 'daily round bar says the round changes at midnight');
  const unDayState = w.Game2080.state;
  unDayState.roundEndsAt = unDayState.dayEndsAt - 6 * 3600000;
  w.Game2080.state = unDayState;
  assert($('roundDeadline').textContent.includes('La ONU vota de 18:00 a 23:00; de 23:00 a 24:00 se ve el cierre (y la Asamblea si aplica)'), 'UN days mention the 18:00 to 23:00 vote and the 23:00 to 24:00 close');
  const liveState = w.Game2080.state;
  liveState.mode = 'live'; liveState.config.mode = 'live';
  w.Game2080.state = liveState;
  assert(!$('endRoundButton').hidden, 'live mode keeps Cerrar ronda for the host');
  liveState.mode = 'daily'; liveState.config.mode = 'daily'; liveState.roundEndsAt = liveState.dayEndsAt;
  w.Game2080.state = liveState;
  $('readyButton').click();
  await sleep(40);
  assert(w.Game2080.state.own.ready && $('readyButton').textContent.includes('Seguir jugando'), 'Terminar ronda calls the ready action and offers undo');
  $('readyButton').click();
  await sleep(40);
  assert(!w.Game2080.state.own.ready, 'Seguir jugando undoes the ready state');
  assert($('populationOutlook').textContent.includes('+1 la próxima semana') && $('populationReasons').textContent.includes('crecimiento'), 'population card shows the projected change and reasons');
  assert($('populationWarning').hidden, 'no overcrowding warning while population fits');
  assert(!$('missionCard').hidden && $('missionCardProgress').textContent.includes('1 de 3'), 'country view shows the compact mission card');
  assert($('opportunityList').textContent.includes('Sofía') && $('opportunityList').textContent.includes('Demanda de la semana'), 'opportunities list low-reserve countries and the market');
  d.querySelector('[data-nav="mission"]').click();
  assert(!$('view-mission').hidden && $('missionList').children.length === 3, 'mission view lists every condition');
  assert($('missionList').textContent.includes('10 / 15') && $('missionPoints').textContent.includes('/ 20 puntos') && $('missionProgress').textContent.includes('1 de 3'), 'mission view shows current vs target, progress and points');
  assert($('missionTips').children.length >= 1, 'mission view derives tips from open conditions');
  w.Game2080.setView('country', false);
  assert($('waterValue').textContent === '10', 'initial private water is rendered');
  assert($('capacityValue').textContent === '12', 'shelter capacity is rendered');
  assert($('forecastTitle').textContent === 'Epidemia', 'individual forecast is rendered');
  assert((w.Game2080.state.players || []).some(p => p.name === 'Malena'), 'community countries are present in the game');
  assert(!$('resourceCountryRows').textContent.includes('10 agua · 10 alimentos'), 'other country private reserves are not exposed');

  await w.Game2080.run('produce', { resource: 'water' });
  assert($('waterValue').textContent === '13', 'production updates real private resources');
  assert($('actionsLeft').textContent.startsWith('4 / 5'), 'production consumes one of the five actions');
  await w.Game2080.run('build');
  assert($('shelterValue').textContent === '8', 'construction adds two shelters');
  assert($('capacityValue').textContent === '16', 'construction updates population capacity');
  assert($('actionsLeft').textContent.startsWith('3 / 5'), 'two actions leave three actions');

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
  assert(!$('marketBadge').hidden && $('marketTitle').textContent === 'Agua', 'market badge shows the scarce resource of the week');
  assert($('give-trust') && $('receive-trust') && $('give-trust').max === '2', 'composer offers trust as a term on both sides (max 2)');
  assert($('kindGrid').children.length === 4, 'kind selector explains the four trade kinds available to the role');
  $('offerRecipient').value = 'p2';
  $('offerType').value = 'deferred';
  $('give-water').value = '2';
  $('receive-food').value = '3';
  $('deliveryRound').value = '2'; $('guarantee').value = '1';
  $('give-water').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert($('offerSummary').textContent.includes('Entregas 2 agua a Malena y recibes 3 alimentos en la ronda 2'), 'composer shows a live summary sentence');
  assert(!$('offerMarketHint').hidden, 'composer highlights delivering the scarce resource');
  $('offerForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(60);
  assert(lastOffer && lastOffer.give.water === 2 && lastOffer.receive.food === 3, 'free trade sends both bundles');
  assert(lastOffer.guarantee === 1 && lastOffer.dueRound === 2, 'deferred trade includes guarantee and due round');
  assert($('offerComposer').hidden, 'valid offer closes the composer');
  assert($('activeOffersCount').textContent === '1' && d.querySelectorAll('#offerSlots .on').length === 1, 'active offers counter shows 1 of 5');
  w.Game2080.openComposer && w.Game2080.openComposer();
  $('offerType').value = 'immediate';
  $('offerType').dispatchEvent(new w.Event('change', { bubbles: true }));
  $('offerRecipient').value = 'p3';
  d.querySelector('[data-step="1"][data-target="give-trust"]').click();
  $('receive-food').value = '2';
  $('offerForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(60);
  assert(lastOffer.give.trust === 1 && lastOffer.receive.food === 2 && lastOffer.kind === 'immediate', 'trust aval is sent in the offer payload');
  $('offerType').value = 'immediate';
  w.Game2080.openComposer();
  $('give-trust').value = '6';
  $('offerForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  assert($('offerValidation').textContent.includes('máximo 2'), 'composer rejects a trust aval above 2');
  $('cancelOffer').click();
  d.querySelector('[data-offer-filter="sent"]').click();
  assert($('offerList').textContent.includes('Enviada a Malena') && $('offerList').textContent.includes('1 de confianza (aval)'), 'outgoing offer cards show direction and the trust term');

  const catState = w.Game2080.state;
  catState.round = 2;
  catState.catastrophe = { id: 'heatDome', week: 2, current: true, name: 'Cúpula de calor', headline: 'El cielo se vuelve un horno.', story: 'Una cúpula de alta presión atrapa el calor.', reality: 'Como en Canadá en 2021.', effect: 'Todos pierden agua.', mitigation: 'Ten 8 agua o más.', scarce: 'water', scarceLabel: 'agua' };
  catState.own.catastropheImpact = { week: 2, delta: { water: -2 }, mitigated: false, overcrowded: false, details: ['−2 agua'] };
  catState.own.population = 14;
  catState.own.shelter = 6;
  catState.own.populationOutlook = { capacity: 12, free: 0, projectedGrowth: 0, projectedLoss: 1, reasons: ['Hacinamiento: 2 sin plaza.'] };
  w.Game2080.state = catState;
  assert(!$('catastropheBanner').hidden && $('catTitle').textContent === 'Cúpula de calor' && $('catWeek').textContent.includes('semana 2'), 'catastrophe banner renders name and week');
  assert($('catImpact').textContent.includes('perdió −2 agua'), 'catastrophe banner shows own impact');
  ['Canadá', 'Todos pierden agua', 'Ten 8 agua', 'atrapa el calor'].forEach(t => assert($('catDetails').textContent.includes(t), 'catastrophe details include ' + t));
  assert(!$('catastropheDialog').hidden && $('catDialogContent').textContent.includes('Basado en hechos reales'), 'catastrophe opens a dialog the first time');
  $('catastropheDialog').querySelector('[data-close-dialog]').click();
  w.Game2080.state = w.Game2080.state;
  assert($('catastropheDialog').hidden, 'catastrophe dialog opens only once per week');
  assert(!$('populationWarning').hidden && $('populationWarning').textContent.includes('Hacinamiento') && !$('popBuildHint').hidden, 'overcrowding shows a text warning and the build suggestion');
  assert($('populationOutlook').textContent.includes('−1 por hacinamiento'), 'population outlook shows the projected overcrowding loss');
  d.querySelector('[data-nav="log"]').click();
  w.Game2080.state.logs.unshift({ time: '12:03', round: 2, kind: 'catastrophe', message: 'Cúpula de calor golpea al mundo.' });
  w.Game2080.state = w.Game2080.state;
  assert($('newsTrack').textContent.includes('Catástrofe'), 'news ticker labels catastrophe entries');
  d.querySelector('#newsDialog [data-close-dialog]').click();

  w.Game2080.setView('country', false);
  const unState = w.Game2080.state;
  unState.phase = 'un';
  unState.un = {
    active: true, endsAt: Date.now() + 180000, results: [], myVotes: {}, rules: currentState.un.rules,
    agenda: [
      { id: 'fund', name: 'Fondo global de agua', type: 'Aporte', cost: '3 agua', effect: 'Reparte agua.',
        question: '¿Creamos un fondo común de agua?', debate: { pro: ['Salva a los países secos.', 'Suma cooperación.'], contra: ['Cuesta 3 agua.', 'Beneficia a quien no aporta.'] },
        ifPassed: 'Cada país en déficit recibe agua.', ifFailed: 'Nadie recibe ayuda.', yourGain: 'Cooperación +2 si pagas.', yourCost: 'Pagas 3 agua.' },
      { id: 'moratorium', name: 'Moratoria climática', type: 'Mixta', cost: 'Producción −1', effect: 'Crisis −10.' },
      { id: 'geo', name: 'Geoingeniería', type: 'Aporte', cost: '2 agua y 2 alimentos', effect: 'Resultado incierto.', risk: true }
    ]
  };
  w.Game2080.state = unState;
  w.Game2080.setView('un', false);
  assert($('motionList').children.length === 3, 'UN agenda renders three motions');
  const fundCard = d.querySelector('[data-motion="fund"]').textContent;
  ['Se vota:', '¿Creamos un fondo común de agua?', 'A favor', 'Salva a los países secos.', 'En contra', 'Si se aprueba', 'Si se rechaza', 'Qué ganas si votas Sí', 'Cooperación +2', 'Qué te cuesta', 'Pagas 3 agua.'].forEach(t => assert(fundCard.includes(t), 'motion card explains: ' + t));
  const geoCard = d.querySelector('[data-motion="geo"]').textContent;
  assert(geoCard.includes('Se vota:') && geoCard.includes('Qué te cuesta') && geoCard.includes('2 agua y 2 alimentos'), 'motion card falls back when explanation fields are missing');
  assert($('unIntroText').textContent.includes('medidas globales') && $('unRulesList').textContent.includes('Presidenta vota doble'), 'UN intro and rules come from state.un.rules');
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
  if (!$('missionDialog').hidden) $('missionDialog').querySelector('[data-close-dialog]').click();
  const eventState = w.Game2080.state;
  eventState.own.currentEvents = [{ round: 1, type: 'Epidemia', details: ['−1 población', '1 evitada por Triaje'] }];
  w.Game2080.state = eventState;
  assert(!$('eventDialog').hidden, 'applied events open their dramatic impact summary');
  assert($('eventContent').textContent.includes('Triaje'), 'event summary includes mitigation details');
  $('eventDialog').querySelector('[data-close-dialog]').click();
  assert($('eventDialog').hidden, 'event dialog can be dismissed');

  const oldState = w.Game2080.state;
  ['readyCount', 'market', 'catastrophe'].forEach(k => delete oldState[k]);
  delete oldState.un.rules;
  ['trustLocked', 'mission', 'populationOutlook', 'catastropheImpact'].forEach(k => delete oldState.own[k]);
  w.Game2080.state = oldState;
  assert(ctx.errors.length === 0, 'older state without new fields renders without errors: ' + ctx.errors.join(' | '));
  assert(/de 3 países vivos terminaron/.test($('readyCountText').textContent), 'ready counter falls back to counting living players');
  assert($('marketBadge').hidden && $('catastropheBanner').hidden && $('missionCard').hidden && $('populationOutlook').hidden, 'new panels hide when their fields are missing');
  assert($('hudTrustLabel').textContent === 'Confianza' && $('unRulesList').children.length > 0, 'trust strip and UN rules fall back');

  $('logoutButton').click();
  await sleep(20);
  assert(!$('home').hidden && !$('resumeCard').hidden && $('resumeText').textContent.includes(roomCode), 'home offers Volver a mi país after leaving');
  assert($('joinRoleField').hidden, 'role select is hidden for returning players');
  assert(!$('roomBanner').hidden && $('roomBannerCode').textContent === roomCode && $('createTab').disabled, 'home shows the active room code and blocks creating a second room');
  $('joinCode').value = '';
  $('roomBannerUse').click();
  assert($('joinCode').value === roomCode, 'Usar este código fills the join form');
  $('resumeButton').click();
  assert($('joinCode').value === roomCode && $('joinName').value === 'Leonardo', 'Volver a mi país fills room code and name');
  $('joinPin').value = '1234';
  let joinArgs = null;
  const origJoin = server.joinRoom;
  server.joinRoom = function (code, name, roleId, p) { joinArgs = [code, name, roleId, p]; return origJoin(code, name, roleId, p); };
  $('joinForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(80);
  server.joinRoom = origJoin;
  assert(joinArgs && joinArgs[2] === '' && !$('game').hidden, 'a registered player re-enters with code, name and PIN only (no role)');

  // Partida diaria: el resumen de cada cierre aparece una vez por navegador, también tras recargar la página.
  const dailySummary = { round: 4, crisis: 36, players: [{ id: 'p1', name: 'Leonardo', populationBefore: 10, population: 11, populationLost: 0, trustBefore: 6, trust: 6, growth: 1, deficit: 0, waterNeed: 5, waterPaid: 5, foodNeed: 5, foodPaid: 5 }] };
  Object.assign(currentState, { mode: 'daily', phase: 'action', round: 5, startDate: '2026-12-03', summary: null, lastSummary: dailySummary, catastrophe: null, paused: false });
  Object.assign(currentState.config, { mode: 'daily', endDate: chosenEndDate, timeZone: 'America/Bogota' });
  currentState.dayEndsAt = Date.now() + 3600000; currentState.roundEndsAt = currentState.dayEndsAt;
  currentState.own.currentEvents = []; currentState.un.active = false; currentState.un.canAssembly = false;
  const session = { room: roomCode, playerId: 'p1', pin: '1234' };
  ctx.dom.window.close();
  ctx = makeDom(session);
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(100);
  assert(!$('summaryDialog').hidden && $('summaryTitle').textContent === 'Resumen de la ronda 4' && $('summaryContent').textContent.includes('10 → 11'), 'daily mode shows the previous round summary after the midnight change');
  assert($('assemblyButton').hidden, 'the Assembly button is hidden outside the summary phase');
  $('summaryDialog').querySelector('[data-close-dialog]').click();
  w.Game2080.state = w.Game2080.state;
  assert($('summaryDialog').hidden, 'the daily summary opens only once per closed round');
  const stored = {};
  for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); stored[k] = w.localStorage.getItem(k); }
  assert(Object.keys(stored).some(k => /^d2080\.summary\..+\.4$/.test(k)), 'the seen daily summary is remembered in localStorage by room and round');
  ctx.dom.window.close();
  ctx = makeDom(session, stored);
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(100);
  assert(!$('game').hidden && $('summaryDialog').hidden, 'reloading the page does not show the same daily summary again');
  const closeState = w.Game2080.state;
  closeState.phase = 'summary'; closeState.round = 6; closeState.summary = Object.assign({}, dailySummary, { round: 6 }); closeState.lastSummary = closeState.summary; closeState.un.canAssembly = true;
  closeState.summaryEndsAt = closeState.dayEndsAt;
  w.Game2080.state = closeState;
  assert(!$('summaryDialog').hidden && $('summaryTitle').textContent === 'Resumen de la ronda 6' && !$('assemblyButton').hidden, 'the 23:00 close of a UN day shows the new summary with the Assembly button');
  assert($('roundExplain').textContent.includes('hasta medianoche') && $('roundExplain').textContent.includes('Asamblea'), 'the daily summary round bar explains the window until midnight');
  assert(ctx.errors.length === 0, 'no daily summary errors: ' + ctx.errors.join(' | '));

  // Sondeo por versión: el cliente manda knownVersion y, si nada cambió, conserva su estado sin re-render completo.
  assert(fetchCalls.length > 0 && fetchCalls.every(c => c.url === '/api' && c.method === 'POST'), 'every backend call is a fetch POST to /api');
  assert(!('google' in w), 'the client has no Apps Script transport left');
  w.Game2080.state = Object.assign(w.Game2080.state, { version: currentState.version });
  const kept = w.Game2080.state;
  fetchCalls.length = 0;
  await w.Game2080.poll();
  const pollCall = fetchCalls.find(c => c.fn === 'getGameState');
  assert(pollCall && pollCall.args[3] === currentState.version, 'poll sends the known state version as the 4th argument');
  assert(w.Game2080.state === kept && w.Game2080.state.own && ctx.errors.length === 0, 'an {unchanged:true} answer keeps the current state');
  currentState.version++;
  currentState.round = 7;
  await w.Game2080.poll();
  assert(w.Game2080.state.round === 7 && w.Game2080.state.version === currentState.version, 'a newer version replaces the state');
  ctx.dom.window.close();
  currentState.round = 6;

  // Modo Supabase: GAME_CONFIG con valores falsos y un window.supabase simulado (canal Realtime falso).
  const SB = { apiUrl: 'https://demo.supabase.test/functions/v1/game', supabaseUrl: 'https://demo.supabase.test', supabaseKey: 'sb_publishable_prueba' };
  const realtime = { clients: [], channels: [], presence: {} };
  let tabHidden = false;
  function fakeSupabase(window) {
    window.GAME_CONFIG = Object.assign({}, SB);
    Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => tabHidden });
    window.restFetch = () => ({ ok: true, status: 200, json: () => Promise.resolve([{ version: currentState.version }]) });
    window.supabase = {
      createClient(url, key, options) {
        const client = {
          url, key, options, removed: [],
          channel(name, opts) {
            const ch = {
              name, opts, handlers: [], tracked: [], unsubscribed: false,
              on(type, filter, cb) { ch.handlers.push({ type, filter, cb }); return ch; },
              subscribe(cb) { setTimeout(() => cb('SUBSCRIBED'), 0); return ch; },
              track(payload) { ch.tracked.push(payload); return Promise.resolve('ok'); },
              presenceState() { return realtime.presence; },
              unsubscribe() { ch.unsubscribed = true; return Promise.resolve('ok'); },
              emit(type, payload) { ch.handlers.filter(h => h.type === type).forEach(h => h.cb(payload)); }
            };
            realtime.channels.push(ch);
            return ch;
          },
          removeChannel(ch) { client.removed.push(ch); return ch.unsubscribe(); }
        };
        realtime.clients.push(client);
        return client;
      }
    };
  }
  currentState = baseState('lobby');
  fetchCalls.length = 0;
  ctx = makeDom(session, null, fakeSupabase);
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(150);
  const sbClient = realtime.clients[0], sbChannel = realtime.channels[0];
  assert(realtime.clients.length === 1 && sbClient.url === SB.supabaseUrl && sbClient.key === SB.supabaseKey, 'Supabase mode creates one Realtime client with the configured URL and publishable key');
  const pgHandler = sbChannel && sbChannel.handlers.find(h => h.type === 'postgres_changes');
  assert(sbChannel && sbChannel.name === 'room-' + roomCode && pgHandler && pgHandler.filter.event === '*' && pgHandler.filter.schema === 'public' && pgHandler.filter.table === 'room_status' && pgHandler.filter.filter === 'code=eq.' + roomCode, 'the client subscribes to room_status changes with filter code=eq.<code>');
  assert(sbChannel && sbChannel.tracked.length === 1 && sbChannel.tracked[0].playerId === 'p1', 'Realtime Presence tracks the own player id');
  const sbApiCalls = fetchCalls.filter(c => c.fn);
  assert(sbApiCalls.length > 0 && sbApiCalls.every(c => c.url === SB.apiUrl && c.method === 'POST' && c.headers.apikey === SB.supabaseKey && c.headers['Content-Type'] === 'application/json'), 'Supabase mode posts {fn,args} to GAME_CONFIG.apiUrl with the apikey header');
  assert(w.Game2080.syncInfo().supabase && !w.Game2080.syncInfo().polling, 'Supabase mode does not start the 3 s state poll');
  assert(!$('lobby').hidden && ctx.errors.length === 0, 'the lobby renders in Supabase mode without errors: ' + ctx.errors.join(' | '));
  const stateFetches = () => fetchCalls.filter(c => c.fn === 'getGameState');
  const fetchesBefore = stateFetches().length;
  const knownVersion = w.Game2080.state.version;
  sbChannel.emit('postgres_changes', { eventType: 'UPDATE', new: { code: roomCode, version: knownVersion } });
  sbChannel.emit('postgres_changes', { eventType: 'UPDATE', new: { code: roomCode, version: knownVersion - 1 } });
  assert(!w.Game2080.syncInfo().scheduled, 'a room_status change with an equal or lower version schedules no fetch');
  currentState.version = knownVersion + 1;
  currentState.players[1].ready = false;
  for (let i = 0; i < 3; i++) sbChannel.emit('postgres_changes', { eventType: 'UPDATE', new: { code: roomCode, version: knownVersion + 1 } });
  assert(w.Game2080.syncInfo().scheduled, 'a newer room_status version schedules a fetch');
  await sleep(150);
  assert(stateFetches().length === fetchesBefore, 'the fetch waits for the 3 s throttle after the previous one');
  await sleep(3200);
  const burstFetches = stateFetches().slice(fetchesBefore);
  assert(burstFetches.length === 1 && burstFetches[0].args[3] === knownVersion, 'a burst of newer versions triggers exactly one getGameState with knownVersion');
  assert(w.Game2080.state.version === knownVersion + 1, 'the fetched newer state replaces the old one');
  tabHidden = true;
  const hiddenBefore = stateFetches().length;
  currentState.version++;
  sbChannel.emit('postgres_changes', { eventType: 'UPDATE', new: { code: roomCode, version: currentState.version } });
  assert(!w.Game2080.syncInfo().scheduled && w.Game2080.syncInfo().dirty, 'while the tab is hidden a change only marks the state as pending');
  tabHidden = false;
  d.dispatchEvent(new w.Event('visibilitychange'));
  assert(w.Game2080.syncInfo().scheduled && !w.Game2080.syncInfo().dirty, 'returning to the tab schedules the pending fetch');
  await sleep(3200);
  assert(stateFetches().length === hiddenBefore + 1 && w.Game2080.state.version === currentState.version, 'returning to the tab fetches the state exactly once');
  const sofiaRow = () => Array.from(d.querySelectorAll('#lobbyPlayers .lobby-player')).find(el => el.textContent.includes('Sofía'));
  assert(sofiaRow() && sofiaRow().querySelector('.dot.offline'), 'a player the server reports offline starts offline');
  realtime.presence = { p1: [{ playerId: 'p1' }], p3: [{ playerId: 'p3' }] };
  sbChannel.emit('presence', {});
  assert(sofiaRow() && sofiaRow().querySelector('.dot.online') && w.Game2080.syncInfo().present.includes('p3'), 'Realtime Presence marks a tracked player online');
  realtime.presence = { p1: [{ playerId: 'p1' }] };
  sbChannel.emit('presence', {});
  assert(sofiaRow() && sofiaRow().querySelector('.dot.offline'), 'a player who leaves Presence falls back to the server flag');
  const totalFetches = stateFetches().length;
  assert(totalFetches === fetchesBefore + 2, 'in Supabase mode full fetches happen only after a version change or a return to the tab');
  sbChannel.emit('postgres_changes', { eventType: 'UPDATE', new: { code: roomCode, version: w.Game2080.state.version, active: false } });
  assert(w.Game2080.syncInfo().scheduled, 'a room_status row marked inactive (room closed) schedules a fetch even with the same version');
  $('logoutButton').click();
  await sleep(80);
  assert(sbClient.removed.indexOf(sbChannel) >= 0 && sbChannel.unsubscribed, 'logging out leaves the Realtime channel');
  assert(ctx.errors.length === 0, 'no Supabase mode errors: ' + ctx.errors.join(' | '));
  ctx.dom.window.close();
  ctx = makeDom(session, null, window => { fakeSupabase(window); delete window.supabase; });
  w = ctx.dom.window; d = w.document;
  await sleep(120);
  const sbScript = d.querySelector('script[src*="@supabase/supabase-js@2.120.0/dist/umd/supabase.js"]');
  assert(sbScript && /^sha256-[A-Za-z0-9+/]+=*$/.test(sbScript.integrity) && sbScript.crossOrigin === 'anonymous', 'supabase-js 2.120.0 is lazy-loaded from jsDelivr with SRI and crossorigin=anonymous');
  ctx.dom.window.close();

  // Errores del servidor llegan como mensajes legibles.
  ctx = makeDom();
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(80);
  $('joinCode').value = '000000'; $('joinName').value = 'Nadie'; $('joinPin').value = '1234';
  $('joinForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(80);
  assert(d.body.textContent.includes('Código incorrecto'), 'a backend {ok:false,error} is shown to the player');
  ctx.dom.window.close();

  // Campos de Investigar e Inteligencia con etiquetas claras; botón Borrar sala solo para el anfitrión.
  currentState = baseState('action');
  ctx = makeDom(session);
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(100);
  if (!$('missionDialog').hidden) $('missionDialog').querySelector('[data-close-dialog]').click();
  assert(!$('game').hidden && $('actionsLeft').textContent.startsWith('5 / 5'), 'a new round shows 5 / 5 actions');
  const bodyText = d.body.textContent;
  assert(!bodyText.includes('Objetivo diplomático') && !bodyText.includes('agua a pagar') && !bodyText.includes('Alimentos a pagar'), 'the old unexplained target and research payment labels are gone');
  assert($('actionTargetLabel').textContent === 'País objetivo (para Inteligencia y tu habilidad)' && $('actionTargetLabel').htmlFor === 'actionTarget' && $('actionTargetHint').textContent.includes('Inteligencia gasta 1 acción'), 'the target select is labelled for Inteligencia and the role ability, with a hint');
  assert($('researchHint').textContent === 'Investigar cuesta 3 recursos. Elige cuánta agua pagas; el resto se paga con alimentos.' && $('researchWater').value === '3' && $('researchFood').textContent === '0', 'the research payment explains the cost and shows the food share');
  $('researchWater').value = '1';
  $('researchWater').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert($('researchFood').textContent === '2', 'paying 1 water leaves 2 food for research');
  fetchCalls.length = 0;
  d.querySelector('[data-action="research"]').click();
  await sleep(40);
  const researchCall = fetchCalls.find(c => c.fn === 'gameAction' && c.args[2] === 'research');
  assert(researchCall && researchCall.args[3].water === 1 && researchCall.args[3].food === 2, 'Investigar sends the chosen water and the rest in food');
  const nonHostCall = w.Game2080.state;
  nonHostCall.own.roleId = 'agricultor';
  w.Game2080.state = nonHostCall;
  assert($('actionTargetLabel').textContent === 'País objetivo (para Inteligencia)', 'roles whose ability has no target see the Inteligencia-only label');
  assert(!$('closeRoomGame').hidden && $('closeRoomGame').textContent.includes('Borrar sala'), 'the host sees Borrar sala in the round bar');
  nonHostCall.isHost = false;
  w.Game2080.state = nonHostCall;
  assert($('closeRoomGame').hidden, 'non-hosts do not see Borrar sala');
  nonHostCall.isHost = true; nonHostCall.own.roleId = 'medico';
  w.Game2080.state = nonHostCall;

  // Otro jugador: su sala se cerró; el sondeo lo devuelve al inicio con un aviso y deja de sondear.
  const savedState = currentState;
  currentState = null;
  await w.Game2080.poll();
  await sleep(40);
  assert(!$('home').hidden && $('status').textContent.includes('El anfitrión cerró la sala') && !w.localStorage.getItem('d2080.session.v2'), 'a player whose room was closed returns home with a clear message');
  assert(!w.Game2080.syncInfo().polling && !w.Game2080.state && !$('createTab').disabled, 'after the room closes the client stops polling and Crear sala is enabled');
  ctx.dom.window.close();

  // Anfitrión: Borrar sala pide confirmación, cierra la sala y vuelve al inicio con Crear sala.
  currentState = savedState;
  ctx = makeDom(session);
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(100);
  if (!$('missionDialog').hidden) $('missionDialog').querySelector('[data-close-dialog]').click();
  $('closeRoomGame').click();
  assert(!$('confirmDialog').hidden && $('confirmTitle').textContent === 'Borrar sala' && $('confirmText').textContent === 'Se cerrará la sala para todos y podrás crear otra. Queda una copia de seguridad.', 'Borrar sala opens a Spanish confirmation dialog');
  assert(closedRooms.length === 0, 'nothing is closed before confirming');
  $('confirmAction').click();
  await sleep(100);
  assert(closedRooms.length === 1 && currentState === null, 'confirming sends gameAction closeRoom');
  assert(!$('home').hidden && !$('createForm').hidden && !$('createTab').disabled && !w.localStorage.getItem('d2080.session.v2'), 'after closing, the host is back home with Crear sala enabled');
  assert($('status').textContent.includes('borrada') && $('roomBannerText').textContent.includes('No hay ninguna sala activa'), 'the home screen confirms the room was deleted and no room is active');
  assert(ctx.errors.length === 0, 'no errors while closing the room: ' + ctx.errors.join(' | '));
  ctx.dom.window.close();

  // Resultado final: el anfitrión puede borrar la sala para crear otra.
  currentState = baseState('finished');
  ctx = makeDom(session);
  w = ctx.dom.window; d = w.document; $ = id => d.getElementById(id);
  await sleep(100);
  assert(!$('closeRoomFinal').hidden && $('closeRoomFinal').textContent.includes('Borrar sala'), 'the final screen offers Borrar sala to the host');
  const finalGuest = w.Game2080.state;
  finalGuest.isHost = false;
  w.Game2080.state = finalGuest;
  assert($('closeRoomFinal').hidden, 'the final Borrar sala button is hidden for non-hosts');
  assert(ctx.errors.length === 0, 'no errors on the final screen: ' + ctx.errors.join(' | '));
  ctx.dom.window.close();

  console.log(fails === 0 ? 'UI TESTS PASSED' : 'UI TESTS FAILED: ' + fails);
  process.exit(fails === 0 ? 0 : 1);
})().catch(error => { console.error('TEST CRASH:', error); process.exit(1); });
