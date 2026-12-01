/*
 * 2080 · Los últimos días
 * Motor autoritativo para una única sala. No requiere manipulador.
 * Compatible con Google Apps Script V8 (sin módulos).
 */
const PROP = PropertiesService.getScriptProperties();
const ROOM_KEY = 'ROOM_CODE';
const STATE_KEY = 'STATE';
const RESOURCE_KEYS = ['water', 'food', 'shelter'];
const TRADE_KEYS = ['water', 'food', 'shelter', 'energy', 'seeds'];
const RES_NAME = {water:'agua', food:'alimentos', shelter:'refugios', energy:'créditos de energía', seeds:'semillas'};
const BASE_COUNTRY = {population:10, water:10, food:10, shelter:6, trust:6, tech:0};

const ROLES = [
  {
    id:'agricultor', name:'Agricultor', icon:'🌾',
    objective:'Consigue 25 alimentos, 14 de población y 12 de agua.',
    resource:'Producción agrícola y dos semillas resistentes negociables.',
    secret:'Tus dos semillas dan inmunidad a Plaga y resistencia a Sequía durante 3 rondas a quien las reciba.',
    ability:{id:'recoverFarm', name:'Recuperación agrícola', description:'Tu próxima acción de Cultivar rinde el doble.', cooldown:3, costsAction:false},
    weakness:'Sequía y Plaga causan ×1,5; Captar agua rinde −1.'
  },
  {
    id:'medico', name:'Médico de emergencia', icon:'✚',
    objective:'Consigue 15 de población, 7 de confianza y 15 de agua.',
    resource:'Reduce a la mitad las pérdidas por hambre y epidemias.',
    secret:'Tu refugio principal cae en la primera Inundación: pierdes 2 refugios extra.',
    ability:{id:'triage', name:'Triaje', description:'Evita hasta 2 pérdidas de población en un país.', cooldown:2, costsAction:false},
    weakness:'Ambas acciones de producir rinden −1.'
  },
  {
    id:'cientifica', name:'Científica climática', icon:'⚗',
    objective:'Llega a tecnología 5 y 12 de población; la mitad de los países debe tener tecnología 3.',
    resource:'Investigar cuesta la mitad y tu primera investigación es gratis.',
    secret:'Ves el índice de crisis real, no la cifra oficial reducida.',
    ability:{id:'report', name:'Informe científico', description:'Reduce a la mitad el próximo evento de un país.', cooldown:3, costsAction:false},
    weakness:'Consumes 1 agua extra por ronda.'
  },
  {
    id:'gobierno', name:'Presidenta del gobierno', icon:'🏛',
    objective:'Consigue 9 de confianza, 12 refugios y 12 de población.',
    resource:'Tu voto en la ONU vale 2.',
    secret:'Tus reservas parecen un nivel superiores hasta que sean expuestas.',
    ability:{id:'extraordinary', name:'Sesión extraordinaria', description:'Convoca una sesión de la ONU fuera de calendario.', cooldown:0, costsAction:false, once:true},
    weakness:'Toda pérdida de confianza se duplica.'
  },
  {
    id:'empresario', name:'Empresario energético', icon:'⚡',
    objective:'Alcanza 90 de valor de reservas, tecnología 3 y vende 5 créditos de energía.',
    resource:'Generas un crédito de energía por ronda; un crédito concede una tercera acción.',
    secret:'Comienzas con un depósito oculto de 6 agua y 6 alimentos, excluido de tu nivel público.',
    ability:{id:'energy', name:'Contrato energético', description:'Consume un crédito propio para obtener una acción extra esta ronda.', cooldown:0, costsAction:false},
    weakness:'Tormenta e Incendio causan ×1,5; comienzas con 4 de confianza.'
  },
  {
    id:'comunidad', name:'Líder comunitaria', icon:'🤝',
    objective:'Consigue 7 de confianza, 12 de población y 4 ayudas, sin países colapsados.',
    resource:'Ganas confianza adicional al ayudar sin pedir nada a cambio.',
    secret:'Tu comunidad guarda 8 agua ocultas que puedes negociar.',
    ability:{id:'assembly', name:'Asamblea', description:'Anula y repite la votación de la ONU recién cerrada.', cooldown:0, costsAction:false, once:true},
    weakness:'Cultivar rinde −1.'
  },
  {
    id:'desplazados', name:'Representante de desplazados', icon:'🧭',
    objective:'Consigue 12 de población sin hacinamiento, 5 de confianza y 2 reubicaciones cumplidas.',
    resource:'Construir cuesta 1 alimento menos y puedes introducir Cuotas de acogida en la ONU.',
    secret:'Una acogida de 6 personas de una vez da +2 de confianza a ambos países.',
    ability:{id:'relocate', name:'Reubicación', description:'Propone trasladar hasta 3 personas a un país que debe aceptar.', cooldown:2, costsAction:true},
    weakness:'Comienzas con 12 personas y solo 3 refugios: hay hacinamiento desde la ronda 1.'
  },
  {
    id:'activista', name:'Activista ambiental', icon:'🌿',
    objective:'Termina con crisis real de 45 o menos, 6 de confianza y 10 de población.',
    resource:'Incendio y Sequía causan la mitad de daño; puedes vetar Geoingeniería.',
    secret:'Un santuario entrega 4 agua o alimentos sin gastar tus reservas y baja 2 la crisis.',
    ability:{id:'sanctuary', name:'Santuario natural', description:'Entrega +4 agua o alimentos a un país y reduce 2 la crisis.', cooldown:4, costsAction:false},
    weakness:'Investigar cuesta +50%; construir cuesta +1 alimento.'
  },
  {
    id:'militar', name:'Representante militar', icon:'🛡',
    objective:'Consigue 14 refugios, 20 alimentos y 15 de agua.',
    resource:'Recibes 1 refugio gratis por ronda y puedes confiscar a países con confianza ≤2.',
    secret:'Conoces un laboratorio: una operación única da +2 tecnología o −3 población con igual probabilidad.',
    ability:{id:'recovery', name:'Operación de recuperación', description:'Dado: con 3–6 ganas 6 recursos; con 1–2 pierdes 1 población y 1 confianza.', cooldown:3, costsAction:true},
    weakness:'Captar agua rinde −1; confiscar cuesta confianza.'
  },
  {
    id:'periodista', name:'Periodista', icon:'◉',
    objective:'Consigue 8 de confianza, 2 publicaciones y 10 de población.',
    resource:'Ves el próximo evento de todos los países.',
    secret:'Recibes un aviso privado sobre qué país tiene un acopio clandestino.',
    ability:{id:'publish', name:'Publicar', description:'Revela las reservas exactas de un país.', cooldown:2, costsAction:true},
    weakness:'Tus reservas exactas son siempre públicas; comienzas con 4 refugios.'
  }
];

const EVENTS = {
  heat:{name:'Ola de calor', damage:{water:3}},
  drought:{name:'Sequía', production:{food:2}, duration:2},
  flood:{name:'Inundación', damage:{shelter:2}},
  plague:{name:'Plaga', damage:{food:3}},
  epidemic:{name:'Epidemia', damage:{population:2}},
  fire:{name:'Incendio forestal', damage:{food:2,shelter:1}},
  storm:{name:'Tormenta extrema', damage:{shelter:1,trust:1}},
  social:{name:'Crisis social', damage:{trust:2}},
  migration:{name:'Migración climática', gain:{population:3}},
  rain:{name:'Lluvias favorables', gain:{water:3}}
};
const EVENT_AFFINITY = {
  agricultor:{frequent:['drought','plague'], vulnerable:{drought:1.5,plague:1.5}, resistant:['epidemic']},
  medico:{frequent:['epidemic','heat'], vulnerable:{heat:1.5}, resistant:['epidemic']},
  cientifica:{frequent:['storm','fire'], vulnerable:{fire:1.5}, resistant:['drought']},
  gobierno:{frequent:['social','flood'], vulnerable:{social:2,flood:1.5}, resistant:['heat']},
  empresario:{frequent:['storm','fire'], vulnerable:{storm:1.5,fire:1.5}, resistant:['social']},
  comunidad:{frequent:['migration','epidemic'], vulnerable:{epidemic:1.5}, resistant:['social']},
  desplazados:{frequent:['migration','flood'], vulnerable:{flood:1.5}, resistant:['drought']},
  activista:{frequent:['fire','drought'], vulnerable:{plague:1.5}, resistant:['fire','drought']},
  militar:{frequent:['social','storm'], vulnerable:{epidemic:1.5}, resistant:['flood']},
  periodista:{frequent:['heat','social'], vulnerable:{flood:1.5}, resistant:['plague']}
};

const MOTIONS = [
  {id:'waterFund',name:'Fondo global de agua',kind:'Aporte',cost:'3 agua por cada voto Sí',effect:'Se reparte entre países con déficit proyectado.'},
  {id:'moratorium',name:'Moratoria climática',kind:'Mixta',cost:'Quienes votan Sí producen −1 y no pueden forzar durante 3 rondas',effect:'Crisis −10; los eventos globales pierden 1 de daño durante 3 rondas.'},
  {id:'quotas',name:'Cuotas de acogida',kind:'Mixta',cost:'Quienes votan Sí pueden recibir hasta 2 personas',effect:'Evita pérdidas por hacinamiento y da confianza a quienes acogen.'},
  {id:'geoengineering',name:'Geoingeniería',kind:'Aporte · Riesgo ambiental',cost:'2 agua y 2 alimentos por voto Sí',effect:'50%: daño global a la mitad; 50%: crisis +15 y daño ×1,5 durante 3 rondas.',riskEnvironmental:true},
  {id:'coordinated',name:'Racionamiento coordinado',kind:'Obligatoria',cost:'Ninguno',effect:'Todos consumen 1 agua y 1 alimento menos durante 2 rondas, sin penalización.'},
  {id:'sanction',name:'Sanción a un incumplidor',kind:'Mixta',cost:'Quienes votan Sí no comercian con el objetivo durante 2 rondas',effect:'El país con más tratos incumplidos pierde 1 confianza.'},
  {id:'audit',name:'Auditoría transparente',kind:'Obligatoria',cost:'Ninguno',effect:'Todos los países revelan sus reservas exactas y acopios ocultos.'},
  {id:'knowledge',name:'Pacto de conocimiento',kind:'Aporte',cost:'3 unidades de agua o alimentos por voto Sí',effect:'Con 3 o más votos Sí, sus contribuyentes investigan a mitad de costo durante 3 rondas.'}
];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('2080 · Los últimos días')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function now_() { return Date.now(); }
function clamp_(n,min,max) { return Math.max(min,Math.min(max,n)); }
function int_(n,fallback) { const v=Number(n); return Number.isFinite(v)?Math.floor(v):fallback; }
function copy_(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
function role_(id) { return ROLES.find(function(r){return r.id===id;}); }
function roomCode_() { return PROP.getProperty(ROOM_KEY)||''; }
function readState_() {
  const raw=PROP.getProperty(STATE_KEY);
  if(!raw) return null;
  const s=JSON.parse(raw);
  s.players=s.players||[]; s.offers=s.offers||[]; s.chats=s.chats||[];
  s.logs=s.logs||[]; s.notifs=s.notifs||[]; s.pairs=s.pairs||{};
  s.globalMods=s.globalMods||{}; s.config=s.config||{};
  return s;
}
function saveState_(s) {
  s.version=(int_(s.version,0)||0)+1;
  PROP.setProperty(STATE_KEY,JSON.stringify(s));
}
function stamp_() { return Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'HH:mm:ss'); }
function cache_() { return CacheService.getScriptCache(); }
function touch_(id) { cache_().put('seen_'+id,String(now_()),120); }
function online_(id) { return !!cache_().get('seen_'+id); }
function makeId_(prefix) { return prefix+'_'+Utilities.getUuid(); }
function validPin_(pin) { return /^\d{4,8}$/.test(String(pin||'')); }
function cleanName_(name) {
  const value=String(name||'').trim().replace(/\s+/g,' ').slice(0,30);
  if(!value) throw new Error('Escribe un nombre válido.');
  return value;
}
function assertCode_(code) {
  if(!roomCode_() || String(code||'').trim().toUpperCase()!==roomCode_()) throw new Error('Código de sala incorrecto.');
}
function player_(s,id) { return s.players.find(function(p){return p.id===id && !p.expelled;})||null; }
function session_(s,id,pin) {
  const p=player_(s,String(id||''));
  if(!p || !validPin_(pin) || String(p.pin)!==String(pin)) throw new Error('Sesión inválida. Revisa el jugador y el PIN.');
  return p;
}
function activePlayers_(s) { return s.players.filter(function(p){return !p.collapsed&&!p.abandoned&&!p.expelled;}); }
function votingPlayers_(s) { return s.players.filter(function(p){return !p.collapsed&&!p.expelled;}); }
function publicPlayers_(s) { return s.players.filter(function(p){return !p.expelled;}); }
function addLog_(s,message,kind) {
  s.logs.unshift({id:makeId_('log'),time:stamp_(),round:s.round||0,message:String(message).slice(0,360),kind:kind||'info'});
  if(s.logs.length>240) s.logs=s.logs.slice(0,240);
}
function notify_(s,audience,message,kind) {
  s.notifSeq=(s.notifSeq||0)+1;
  s.notifs.unshift({id:'n'+s.notifSeq+'_'+now_(),time:stamp_(),round:s.round||0,audience:audience||'all',kind:kind||'info',message:String(message).slice(0,400)});
  if(s.notifs.length>240) s.notifs=s.notifs.slice(0,240);
}
function notifyAll_(s,message,kind) { notify_(s,'all',message,kind); }
function reserveValue_(p) { return p.water*3+p.food*2+p.shelter; }
function reserveLevel_(p) {
  let water=p.water,food=p.food;
  if(!p.exposed && p.hiddenReserve) {
    water=Math.max(0,water-(p.hiddenReserve.water||0));
    food=Math.max(0,food-(p.hiddenReserve.food||0));
  }
  const total=water+food+p.shelter;
  let level=total<8?0:total<16?1:total<30?2:3;
  if(p.roleId==='gobierno'&&!p.exposed) level=Math.min(3,level+1);
  return ['Crítico','Bajo','Estable','Alto'][level];
}
function projectedNeed_(p,resource) {
  let need=Math.ceil(p.population/5);
  if(resource==='water'&&p.roleId==='cientifica') need+=1;
  if(p.ration) need-=1;
  return Math.max(0,need);
}
function projectedDeficit_(p,resource) {
  const coordinated=arguments[2]||false;
  let need=projectedNeed_(p,resource);
  if(coordinated) need=Math.max(0,need-1);
  return Math.max(0,need-p[resource]);
}
function changeTrust_(p,delta) {
  delta=int_(delta,0);
  if(delta<0&&p.roleId==='gobierno') delta*=2;
  const before=p.trust;
  p.trust=clamp_(before+delta,0,10);
  return p.trust-before;
}
function losePopulation_(p,amount,cause) {
  let loss=Math.max(0,int_(amount,0));
  const original=loss;
  if(p.roleId==='medico'&&(cause==='hunger'||cause==='epidemic')) loss=Math.ceil(loss/2);
  let prevented=original-loss;
  if(loss>0&&p.modifiers&&p.modifiers.triage>0) {
    const saved=Math.min(loss,p.modifiers.triage);
    p.modifiers.triage-=saved; loss-=saved; prevented+=saved;
  }
  loss=Math.min(loss,p.population);
  p.population=Math.max(0,p.population-loss);
  return {lost:loss,prevented:prevented};
}
function defaultModifiers_() {
  return {droughtUntil:0,droughtPenalty:0,triage:0,reportRound:0,doubleFarm:false,seedsUntil:0,moratoriumUntil:0};
}
function initialCountry_(id,name,roleId,pin,isHost) {
  const p={
    id:id,name:name,roleId:roleId,pin:String(pin),isHost:!!isHost,
    population:10,water:10,food:10,shelter:6,trust:6,tech:0,
    actions:0,maxActions:2,ready:false,collapsed:false,abandoned:false,expelled:false,
    dealsCompleted:0,dealsBroken:0,legacyDeals:0,helps:0,unContributions:0,
    energySold:0,relocations:0,publications:0,
    assets:{energy:0,seeds:0},hiddenReserve:{water:0,food:0},
    modifiers:defaultModifiers_(),cooldowns:{},usedAbilities:{},
    forecasts:{},events:{},currentEvents:[],intel:{},
    publicActUsed:false,forced:false,ration:false,techProductionUsed:false,
    firstResearchUsed:false,energyUsed:false,trustFromDeals:0,helpTrustRound:0,
    communityHelpRound:0,inactiveRounds:0,lastActionRound:0,autopilot:false,
    deficitStreak:0,zeroTrustRounds:0,exposed:false,secretFloodUsed:false,
    result:null
  };
  if(roleId==='agricultor') {p.food=12;p.water=8;p.assets.seeds=2;}
  if(roleId==='cientifica') p.tech=1;
  if(roleId==='gobierno') p.trust=7;
  if(roleId==='empresario') {p.trust=4;p.water+=6;p.food+=6;p.hiddenReserve={water:6,food:6};p.assets.energy=1;}
  if(roleId==='comunidad') {p.water+=8;p.hiddenReserve.water=8;}
  if(roleId==='desplazados') {p.population=12;p.shelter=3;}
  if(roleId==='periodista') p.shelter=4;
  return p;
}
function normalizeConfig_(config,current) {
  config=config||{}; current=current||{};
  const mode=config.mode===undefined?(current.mode||'live'):String(config.mode);
  if(mode!=='live'&&mode!=='continuous') throw new Error('El modo debe ser live o continuous.');
  const totalRounds=config.totalRounds===undefined?(current.totalRounds||12):Number(config.totalRounds);
  if(!Number.isInteger(totalRounds)||totalRounds<8||totalRounds>16) throw new Error('Las rondas deben ser un entero entre 8 y 16.');
  const randomRoles=config.randomRoles===undefined?!!current.randomRoles:!!config.randomRoles;
  const fallback=mode==='continuous'?1440:6;
  const roundMinutes=config.roundMinutes===undefined?(Number(current.roundMinutes)||fallback):Number(config.roundMinutes);
  if(!Number.isFinite(roundMinutes)||roundMinutes<=0||roundMinutes>2880) throw new Error('La duración debe ser un número positivo de minutos (máximo 2880).');
  if(mode==='continuous'&&(roundMinutes<360||roundMinutes>2880)) throw new Error('En modo continuo la ronda debe durar entre 6 y 48 horas.');
  return {mode:mode,totalRounds:totalRounds,randomRoles:randomRoles,roundMinutes:roundMinutes};
}
function randomAvailableRole_(s) {
  const free=ROLES.filter(function(r){return !s.players.some(function(p){return !p.expelled&&p.roleId===r.id;});});
  if(!free.length) throw new Error('No quedan roles disponibles.');
  return free[Math.floor(Math.random()*free.length)].id;
}

function createRoom(name,roleId,pin,config) {
  if(roomCode_()||readState_()) throw new Error('Ya existe una sala activa. Usa su código o reiníciala desde la partida.');
  if(!validPin_(pin)) throw new Error('El PIN debe tener entre 4 y 8 números.');
  name=cleanName_(name);
  const cfg=normalizeConfig_(config||{},{});
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if(roomCode_()||readState_()) throw new Error('Ya existe una sala activa.');
    const code=String(Math.floor(100000+Math.random()*900000));
    const s={
      code:code,version:0,phase:'lobby',round:0,totalRounds:cfg.totalRounds,mode:cfg.mode,
      config:cfg,roundEndsAt:0,summaryEndsAt:0,paused:false,pausedAt:0,
      crisis:20,players:[],offers:[],chats:[],logs:[],notifs:[],notifSeq:0,
      pairs:{},globalMods:{},un:{active:false,agenda:[],endsAt:0,results:[]},
      summary:null,result:null,offerSeq:0,unSeq:0,lastSummary:null
    };
    const chosen=cfg.randomRoles?randomAvailableRole_(s):String(roleId||'');
    if(!role_(chosen)) throw new Error('Selecciona un personaje válido.');
    const host=initialCountry_(makeId_('p'),name,chosen,pin,true);
    s.players.push(host);
    PROP.setProperty(ROOM_KEY,code);
    addLog_(s,'Sala creada. '+name+' es anfitrión y también gobierna un país.','system');
    notify_(s,host.id,'Sala '+code+' creada. Comparte el código; se necesitan entre 3 y 10 países.','system');
    touch_(host.id); saveState_(s);
    return {code:code,playerId:host.id,state:publicState_(s,host.id)};
  } finally {lock.releaseLock();}
}

function joinRoom(code,name,roleId,pin) {
  assertCode_(code);
  if(!validPin_(pin)) throw new Error('El PIN debe tener entre 4 y 8 números.');
  name=cleanName_(name);
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const s=readState_(); if(!s||s.code!==roomCode_()) throw new Error('No hay una sala activa.');
    const existing=s.players.find(function(p){return !p.expelled&&p.name.toLowerCase()===name.toLowerCase();});
    if(existing) {
      if(String(existing.pin)!==String(pin)) throw new Error('Ese nombre ya está en uso o el PIN no coincide.');
      if(!s.config.randomRoles&&roleId&&String(roleId)!==existing.roleId) throw new Error('Para retomar este país debes elegir el mismo rol.');
      touch_(existing.id);saveState_(s);
      return {code:s.code,playerId:existing.id,state:publicState_(s,existing.id)};
    }
    if(s.phase!=='lobby') throw new Error('La partida ya comenzó; reconéctate con tu nombre, rol y PIN.');
    if(s.players.filter(function(p){return !p.expelled;}).length>=10) throw new Error('La sala ya tiene 10 países.');
    const chosen=s.config.randomRoles?randomAvailableRole_(s):String(roleId||'');
    if(!role_(chosen)) throw new Error('Selecciona un personaje válido.');
    if(s.players.some(function(p){return !p.expelled&&p.roleId===chosen;})) throw new Error('Ese personaje ya fue elegido.');
    const p=initialCountry_(makeId_('p'),name,chosen,pin,false);
    s.players.push(p);
    addLog_(s,name+' se unió como '+role_(chosen).name+'.','join');
    notifyAll_(s,name+' se unió a la partida.','join');
    touch_(p.id);saveState_(s);
    return {code:s.code,playerId:p.id,state:publicState_(s,p.id)};
  } finally {lock.releaseLock();}
}

function getAvailableRoles(code) {
  assertCode_(code);
  const s=readState_();
  return ROLES.map(function(r){
    const available=!s||!s.players.some(function(p){return !p.expelled&&p.roleId===r.id;});
    return {id:r.id,name:r.name,available:available,resource:r.resource,ability:copy_(r.ability),weakness:r.weakness,icon:r.icon||''};
  });
}

function roleAbilityFor_(s,p) {
  const r=role_(p.roleId); const a=copy_(r.ability);
  a.availableAt=p.cooldowns[a.id]||0;
  a.used=!!p.usedAbilities[a.id];
  a.available=!p.collapsed&&!p.abandoned&&!a.used&&(s.round||0)>=a.availableAt;
  return a;
}
function ownForecasts_(s,p) {
  const ahead=p.tech>=3?2:1; const list=[];
  for(let r=s.round+1;r<=Math.min(s.totalRounds,s.round+ahead);r++) {
    (p.events[r]||[]).forEach(function(e,index){
      if(e.secondary&&s.crisis<70) return;
      list.push({round:r,type:EVENTS[e.type].name,typeId:e.type,secondary:!!e.secondary,index:index});
    });
  }
  return list;
}
function publicPlayer_(s,p) {
  const out={
    id:p.id,name:p.name,roleId:p.roleId,roleName:role_(p.roleId).name,
    population:p.population,trust:p.trust,tech:p.tech,reserveLevel:reserveLevel_(p),
    online:online_(p.id),ready:!!p.ready,collapsed:!!p.collapsed,abandoned:!!p.abandoned,
    dealsCompleted:p.dealsCompleted,dealsBroken:p.dealsBroken,isHost:!!p.isHost,
    autopilot:!!p.autopilot,currentEvents:copy_(p.currentEvents||[])
  };
  if(p.roleId==='periodista'||p.exposed) out.reserves={water:p.water,food:p.food,shelter:p.shelter};
  if(s.phase==='finished'&&p.result) {out.result={level:p.result.level,levelName:p.result.levelName,legacy:p.result.legacy,objectiveMet:p.result.objectiveMet};}
  return out;
}
function globalResources_(s) {
  const totals={water:0,food:0,shelter:0,population:0,capacity:0,trustAverage:0,techAverage:0,active:0,collapsed:0};
  const players=publicPlayers_(s);
  players.forEach(function(p){
    totals.water+=p.water;totals.food+=p.food;totals.shelter+=p.shelter;
    totals.population+=p.population;totals.capacity+=p.shelter*2;
    totals.trustAverage+=p.trust;totals.techAverage+=p.tech;
    if(p.collapsed)totals.collapsed++;else totals.active++;
  });
  if(players.length){totals.trustAverage=Math.round(totals.trustAverage/players.length*10)/10;totals.techAverage=Math.round(totals.techAverage/players.length*10)/10;}
  return totals;
}
function publicState_(s,viewerId) {
  const me=player_(s,viewerId); if(!me) throw new Error('Sesión de jugador no válida.');
  const canReal=me.roleId==='cientifica';
  const own={
    id:me.id,name:me.name,roleId:me.roleId,roleName:role_(me.roleId).name,
    population:me.population,water:me.water,food:me.food,shelter:me.shelter,
    capacity:me.shelter*2,trust:me.trust,tech:me.tech,actions:me.actions,maxActions:me.maxActions,
    actionsRemaining:Math.max(0,me.maxActions-me.actions),researchCost:researchCost_(s,me),buildCost:me.roleId==='desplazados'?1:me.roleId==='activista'?3:2,
    ready:!!me.ready,collapsed:!!me.collapsed,abandoned:!!me.abandoned,
    objective:role_(me.roleId).objective,resource:role_(me.roleId).resource,secret:role_(me.roleId).secret,
    ability:roleAbilityFor_(s,me),weakness:role_(me.roleId).weakness,
    forecasts:ownForecasts_(s,me),assets:copy_(me.assets),hiddenReserve:copy_(me.hiddenReserve),modifiers:copy_(me.modifiers),
    publicActUsed:!!me.publicActUsed,forced:!!me.forced,ration:!!me.ration,result:me.result?copy_(me.result):null,
    cooldowns:copy_(me.cooldowns),usedAbilities:copy_(me.usedAbilities),energyUsed:!!me.energyUsed,
    autopilot:!!me.autopilot,inactiveRounds:me.inactiveRounds,dealsCompleted:me.dealsCompleted,dealsBroken:me.dealsBroken,
    helps:me.helps,relocations:me.relocations,publications:me.publications,energySold:me.energySold,
    intel:copy_(me.intel),currentEvents:copy_(me.currentEvents||[])
  };
  if(me.roleId==='periodista') {
    own.foreignForecasts=publicPlayers_(s).filter(function(p){return p.id!==me.id&&!p.collapsed;}).map(function(p){
      const next=(p.events[s.round+1]||[]).filter(function(e){return !e.secondary||s.crisis>=70;})[0];
      return next?{playerId:p.id,name:p.name,round:s.round+1,type:EVENTS[next.type].name,typeId:next.type}:null;
    }).filter(function(x){return !!x;});
  }
  const offers=s.offers.filter(function(o){return o.fromId===me.id||o.toId===me.id;}).map(function(o){
    const out=copy_(o); delete out.internal;return out;
  }).slice(0,100);
  const chats=s.chats.filter(function(c){
    return c.channel==='public'||c.fromId===me.id||(c.channel==='private'&&c.targetId===me.id)||(c.channel==='group'&&(c.recipients||[]).indexOf(me.id)>=0);
  }).slice(0,120).map(function(c){return copy_(c);});
  const un=s.un||{active:false,agenda:[],endsAt:0,results:[]};
  const votes=un.votes&&un.votes[me.id]?copy_(un.votes[me.id]):{};
  const agenda=(un.agenda||[]).map(function(m){
    const out=copy_(m);delete out.votes;return out;
  });
  const canVeto=me.roleId==='activista'&&!me.usedAbilities.veto&&un.active&&agenda.some(function(m){return m.riskEnvironmental&&!m.vetoed;});
  const result=s.result?copy_(s.result):null;
  return {
    code:s.code,version:s.version,phase:s.phase,round:s.round,totalRounds:s.totalRounds,mode:s.mode,
    roundEndsAt:s.roundEndsAt||0,paused:!!s.paused,crisis:canReal?s.crisis:null,
    crisisOfficial:s.round>=4&&!canReal?Math.max(0,s.crisis-15):s.crisis,
    isHost:!!me.isHost,config:copy_(s.config),own:own,players:publicPlayers_(s).map(function(p){return publicPlayer_(s,p);}),globalResources:globalResources_(s),
    offers:offers,chats:chats,
    un:{active:!!un.active,extraordinary:!!un.extraordinary,agenda:agenda,endsAt:un.endsAt||0,voted:agenda.filter(function(m){return !m.vetoed;}).every(function(m){return !!votes[m.id];}),votesOwn:votes,results:copy_(un.results||[]),canVeto:canVeto,canAssembly:me.roleId==='comunidad'&&!me.usedAbilities.assembly&&s.phase==='summary'&&!!s.unBackup&&s.un.openedRound===s.round},
    logs:s.logs.slice(0,100).map(function(l){return copy_(l);}),
    notifications:s.notifs.filter(function(n){return n.audience==='all'||n.audience===me.id;}).slice(0,60).map(function(n){return {id:n.id,time:n.time,round:n.round,kind:n.kind,message:n.message};}),
    summary:s.summary?copy_(s.summary):null,result:result
  };
}

function getGameState(code,playerId,pin) {
  assertCode_(code);
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const s=readState_();if(!s)throw new Error('No hay una sala activa.');
    const me=session_(s,playerId,pin);touch_(me.id);
    advance_(s);saveState_(s);
    return publicState_(s,me.id);
  } finally {lock.releaseLock();}
}

function eventTypeFor_(p) {
  const affinity=EVENT_AFFINITY[p.roleId]||{frequent:[]};const bag=[];
  Object.keys(EVENTS).forEach(function(id){const weight=affinity.frequent.indexOf(id)>=0?2:1;for(let i=0;i<weight;i++)bag.push(id);});
  return bag[Math.floor(Math.random()*bag.length)];
}
function ensureEvents_(s,p) {
  for(let r=2;r<=s.totalRounds;r++) {
    if(!p.events[r]||!p.events[r].length) p.events[r]=[{type:eventTypeFor_(p),secondary:false},{type:eventTypeFor_(p),secondary:true}];
  }
}
function crisisMultiplier_(s) { return s.crisis>=70?2:s.crisis>=40?1.5:1; }
function damageAmount_(base,s,p,type,secondary,key) {
  if(!base)return 0;
  let amount=base*crisisMultiplier_(s)*(secondary?0.5:1);
  const affinity=EVENT_AFFINITY[p.roleId]||{vulnerable:{},resistant:[]};
  if(affinity.vulnerable&&affinity.vulnerable[type])amount*=affinity.vulnerable[type];
  if(affinity.resistant&&affinity.resistant.indexOf(type)>=0)amount*=0.5;
  if(type==='plague'&&p.modifiers.seedsUntil>=s.round)amount=0;
  if(type==='drought'&&p.modifiers.seedsUntil>=s.round)amount*=0.5;
  if(s.globalMods.geoUntil>=s.round) amount*=s.globalMods.geoMode==='half'?0.5:1.5;
  amount=Math.ceil(amount);
  if(p.tech>=2)amount=Math.max(1,amount-1);
  if(p.tech>=5)amount=Math.max(1,Math.ceil(amount/2));
  if(s.globalMods.eventShieldUntil>=s.round)amount=Math.max(1,amount-1);
  if(p.modifiers.reportRound===s.round)amount=Math.max(1,Math.ceil(amount/2));
  return Math.max(1,amount);
}
function applyEvent_(s,p,event) {
  const def=EVENTS[event.type],type=event.type;const details=[];let totalPopulationLost=0;
  if(def.damage) {
    let techReductionAvailable=p.tech>=2?1:0;
    Object.keys(def.damage).forEach(function(key){
      let amount=damageAmount_(def.damage[key],s,p,type,event.secondary,key);
      // La reducción de tecnología de nivel 2 es una unidad por carta, no por recurso.
      if(p.tech>=2&&Object.keys(def.damage).length>1) {
        const baseAgain=def.damage[key]*crisisMultiplier_(s)*(event.secondary?0.5:1);
        const aff=EVENT_AFFINITY[p.roleId]||{vulnerable:{},resistant:[]};
        let raw=baseAgain*(aff.vulnerable&&aff.vulnerable[type]?aff.vulnerable[type]:1)*(aff.resistant&&aff.resistant.indexOf(type)>=0?0.5:1);
        if(s.globalMods.geoUntil>=s.round)raw*=s.globalMods.geoMode==='half'?0.5:1.5;
        amount=Math.max(1,Math.ceil(raw));
        if(p.tech>=5)amount=Math.max(1,Math.ceil(amount/2));
        if(s.globalMods.eventShieldUntil>=s.round)amount=Math.max(1,amount-1);
        if(techReductionAvailable&&key===Object.keys(def.damage)[0]){amount=Math.max(1,amount-1);techReductionAvailable=0;}
        if(p.modifiers.reportRound===s.round)amount=Math.max(1,Math.ceil(amount/2));
      }
      if(key==='population') {
        const loss=losePopulation_(p,amount,'epidemic');totalPopulationLost+=loss.lost;
        details.push('−'+loss.lost+' población'+(loss.prevented?' ('+loss.prevented+' evitadas)':''));
      } else if(key==='trust') {
        const applied=changeTrust_(p,-amount);details.push(applied+' confianza');
      } else {
        const before=p[key];p[key]=Math.max(0,p[key]-amount);details.push('−'+(before-p[key])+' '+RES_NAME[key]);
      }
    });
  }
  if(def.production) {
    const penalty=damageAmount_(def.production.food,s,p,type,event.secondary,'food');
    p.modifiers.droughtPenalty=Math.max(p.modifiers.droughtPenalty,penalty);
    p.modifiers.droughtUntil=Math.max(p.modifiers.droughtUntil,Math.min(s.totalRounds,s.round+(def.duration||2)-1));
    details.push('producción de alimentos −'+penalty+' hasta ronda '+p.modifiers.droughtUntil);
  }
  if(def.gain) {
    Object.keys(def.gain).forEach(function(key){p[key]=Math.max(0,p[key]+def.gain[key]);details.push('+'+def.gain[key]+' '+(key==='population'?'población':RES_NAME[key]));});
  }
  if(type==='flood'&&p.roleId==='medico'&&!p.secretFloodUsed) {
    const extra=Math.min(2,p.shelter);p.shelter-=extra;p.secretFloodUsed=true;details.push('secreto: −'+extra+' refugios adicionales');
  }
  if(p.modifiers.reportRound===s.round) p.modifiers.reportRound=0;
  const entry={round:s.round,type:def.name,typeId:type,secondary:!!event.secondary,details:details};
  p.currentEvents.push(entry);
  addLog_(s,p.name+': '+def.name+(event.secondary?' (secundario)':'')+' — '+details.join(', ')+'.','event');
  notify_(s,p.id,'Evento: '+def.name+'. '+details.join(', ')+'.','event');
  return totalPopulationLost;
}
function applyRoundEvents_(s) {
  s.players.forEach(function(p){
    if(p.expelled)return;p.currentEvents=[];ensureEvents_(s,p);
    if(s.round===1||p.collapsed)return;
    (p.events[s.round]||[]).forEach(function(e){if(!e.secondary||s.crisis>=70)applyEvent_(s,p,e);});
    if(p.population<=0)collapse_(s,p,'Su población llegó a cero.');
  });
}
function applyPassives_(s) {
  s.players.forEach(function(p){
    if(p.collapsed||p.expelled)return;
    if(p.roleId==='agricultor')p.food+=2;
    if(p.roleId==='militar')p.shelter+=1;
    if(p.roleId==='gobierno')changeTrust_(p,1);
    if(p.roleId==='empresario')p.assets.energy+=1;
  });
}
function startRound_(s,round) {
  s.round=round;s.phase='action';s.summary=null;s.summaryEndsAt=0;s.paused=false;s.pausedAt=0;
  s.un={active:false,agenda:[],endsAt:0,results:[],votes:{}};
  s.players.forEach(function(p){
    if(p.expelled)return;
    p.actions=0;p.maxActions=2;p.ready=false;p.publicActUsed=false;p.forced=false;p.ration=false;
    p.techProductionUsed=false;p.energyUsed=false;p.trustFromDeals=0;p.helpTrustRound=0;p.communityHelpRound=0;
    p.autopilot=false;p.currentEvents=[];
    ensureEvents_(s,p);
  });
  applyPassives_(s);applyRoundEvents_(s);
  s.roundEndsAt=now_()+Math.round(s.config.roundMinutes*60000);
  notifyAll_(s,'Comienza la ronda '+s.round+' de '+s.totalRounds+'.','round');
  addLog_(s,'Comienza la ronda '+s.round+'.','round');
  if(checkGlobalCollapse_(s))finishGame_(s,'Colapso global');
}

function startGame_(s) {
  s.phase='action';s.round=0;s.crisis=20;s.result=null;s.summary=null;s.globalMods={};s.pairs={};s.offers=[];s.chats=[];
  s.players.forEach(function(p){
    if(p.expelled)return;
    const fresh=initialCountry_(p.id,p.name,p.roleId,p.pin,p.isHost);
    s.players[s.players.indexOf(p)]=fresh;ensureEvents_(s,fresh);
  });
  const journalist=s.players.find(function(p){return p.roleId==='periodista';});
  if(journalist) {
    const hoarder=s.players.find(function(p){return p.id!==journalist.id&&(p.hiddenReserve.water||0)+(p.hiddenReserve.food||0)>0;});
    if(hoarder)notify_(s,journalist.id,'Fuente confidencial: '+hoarder.name+' podría tener un acopio clandestino. No sabes cuánto.','secret');
  }
  addLog_(s,'La partida comienza con '+publicPlayers_(s).length+' países.','system');
  startRound_(s,1);
}
function allReady_(s) {const active=activePlayers_(s);return active.length>0&&active.every(function(p){return p.ready;});}
function unDuration_(s) {return (s.mode==='continuous'?360:3)*60000;}
function summaryDuration_(s) {return (s.mode==='continuous'?5:0.2)*60000;}
function openUN_(s,extraordinary,chosenMotion) {
  if(s.phase!=='action')return;
  const pool=MOTIONS.slice();const agenda=[];
  while(agenda.length<3&&pool.length){const i=Math.floor(Math.random()*pool.length);agenda.push(copy_(pool.splice(i,1)[0]));}
  if(s.players.some(function(p){return !p.expelled&&!p.collapsed&&p.roleId==='desplazados';})&&!agenda.some(function(m){return m.id==='quotas';})) agenda[2]=copy_(MOTIONS.find(function(m){return m.id==='quotas';}));
  if(chosenMotion){const chosen=MOTIONS.find(function(m){return m.id===chosenMotion;});if(chosen&&!agenda.some(function(m){return m.id===chosen.id;}))agenda[0]=copy_(chosen);}
  agenda.forEach(function(m){m.vetoed=false;});
  s.unSeq=(s.unSeq||0)+1;
  s.phase='un';
  s.un={id:'un'+s.unSeq,active:true,extraordinary:!!extraordinary,agenda:agenda,endsAt:now_()+unDuration_(s),votes:{},results:[],openedRound:s.round};
  s.players.forEach(function(p){if(p.abandoned&&!p.collapsed){s.un.votes[p.id]={};agenda.forEach(function(m){s.un.votes[p.id][m.id]='abstain';});}});
  notifyAll_(s,'Se abre una sesión '+(extraordinary?'extraordinaria ':'')+'de la ONU con 3 mociones. Vota antes del cierre.','un');
  addLog_(s,'Se abre la ONU: '+agenda.map(function(m){return m.name;}).join(', ')+'.','un');
}
function allVotes_(s) {
  if(!s.un||!s.un.active)return false;
  const eligible=votingPlayers_(s);if(!eligible.length)return true;
  return eligible.every(function(p){return s.un.votes[p.id]&&s.un.agenda.filter(function(m){return !m.vetoed;}).every(function(m){return !!s.un.votes[p.id][m.id];});});
}
function advance_(s) {
  if(!s||s.paused||s.phase==='lobby'||s.phase==='finished')return;
  let guard=0;
  while(guard++<4&&!s.paused&&s.phase!=='finished') {
    const time=now_();
    if(s.phase==='action') {
      if(!allReady_(s)&&time<(s.roundEndsAt||0))break;
      if(s.round%3===0){openUN_(s,false);continue;}
      closeRound_(s);continue;
    }
    if(s.phase==='un') {
      if(!allVotes_(s)&&time<(s.un.endsAt||0))break;
      closeUN_(s);if(s.phase==='un')closeRound_(s);continue;
    }
    if(s.phase==='summary') {
      if(!allReady_(s)&&time<(s.summaryEndsAt||0))break;
      if(s.round>=s.totalRounds)finishGame_(s,'Final de las rondas previstas');
      else startRound_(s,s.round+1);
      continue;
    }
    break;
  }
}
function collapse_(s,p,reason) {
  if(p.collapsed)return;p.collapsed=true;p.ready=false;p.result=null;
  addLog_(s,p.name+' ha colapsado: '+reason,'collapse');notifyAll_(s,p.name+' ha colapsado.','danger');
  s.offers.forEach(function(o){if((o.fromId===p.id||o.toId===p.id)&&(o.status==='pending'||o.status==='accepted'))o.status='cancelled';});
}
function checkGlobalCollapse_(s) {
  const countries=publicPlayers_(s);if(!countries.length)return false;
  const collapsed=countries.filter(function(p){return p.collapsed;}).length;
  return s.crisis>=100||collapsed>=Math.ceil(countries.length/2);
}
function finishGame_(s,reason) {
  if(s.phase==='finished')return;
  const globalCollapse=checkGlobalCollapse_(s)||reason==='Colapso global';
  s.phase='finished';s.roundEndsAt=0;s.summaryEndsAt=0;s.paused=false;s.un.active=false;
  s.offers.forEach(function(o){if(o.status==='pending'||o.status==='accepted')o.status='cancelled';});
  const results=publicPlayers_(s).map(function(p){return buildResult_(s,p,globalCollapse);});
  const prosperous=results.filter(function(r){return r.level==='prosperous';});
  let leader=null;
  if(prosperous.length)leader=prosperous.slice().sort(compareResults_)[0];
  if(leader){leader.level='leader';leader.levelName='Líder';const lp=player_(s,leader.id);lp.result=copy_(leader);}
  let distinguished=null;
  if(!leader&&!globalCollapse){const survivors=results.filter(function(r){return r.level==='survivor';});if(survivors.length)distinguished=survivors.slice().sort(compareResults_)[0].id;}
  results.forEach(function(r){r.distinguished=r.id===distinguished;const p=player_(s,r.id);if(p)p.result=copy_(r);});
  s.result={reason:reason,globalCollapse:globalCollapse,leaderId:leader?leader.id:null,distinguishedId:distinguished,players:results};
  addLog_(s,'Fin de la partida: '+reason+'.','system');notifyAll_(s,'Partida terminada: '+reason+'. Consulta tu legado.','finished');
}
function compareResults_(a,b) {
  return b.legacy-a.legacy||b.trust-a.trust||b.population-a.population||b.dealsCompleted-a.dealsCompleted||a.name.localeCompare(b.name);
}
function objectiveMet_(s,p) {
  const n=publicPlayers_(s).length;
  switch(p.roleId) {
    case 'agricultor':return p.food>=25&&p.population>=14&&p.water>=12;
    case 'medico':return p.population>=15&&p.trust>=7&&p.water>=15;
    case 'cientifica':return p.tech>=5&&p.population>=12&&publicPlayers_(s).filter(function(x){return x.tech>=3;}).length>=Math.ceil(n/2);
    case 'gobierno':return p.trust>=9&&p.shelter>=12&&p.population>=12;
    case 'empresario':return reserveValue_(p)>=90&&p.tech>=3&&p.energySold>=5;
    case 'comunidad':return p.trust>=7&&p.population>=12&&p.helps>=4&&!publicPlayers_(s).some(function(x){return x.collapsed;});
    case 'desplazados':return p.population>=12&&p.population<=p.shelter*2&&p.trust>=5&&p.relocations>=2;
    case 'activista':return s.crisis<=45&&p.trust>=6&&p.population>=10;
    case 'militar':return p.shelter>=14&&p.food>=20&&p.water>=15;
    case 'periodista':return p.trust>=8&&p.publications>=2&&p.population>=10;
    default:return false;
  }
}
function buildResult_(s,p,globalCollapse) {
  const met=!globalCollapse&&objectiveMet_(s,p);const collapsed=p.collapsed||p.population<=0;
  const breakdown={population:p.population*5,trust:p.trust*3,technology:p.tech*4,reserves:(p.water*3+p.food*2+p.shelter)/10,objective:met?30:0,deals:2*Math.min(p.legacyDeals,10),help:3*Math.min(p.helps,5),un:3*Math.min(p.unContributions,3),broken:-5*p.dealsBroken};
  const legacy=Math.round(Object.keys(breakdown).reduce(function(sum,k){return sum+breakdown[k];},0)*100)/100;
  const level=collapsed?'collapsed':met&&p.trust>=4?'prosperous':'survivor';
  const r={id:p.id,name:p.name,roleId:p.roleId,roleName:role_(p.roleId).name,level:level,levelName:level==='collapsed'?'Colapso':level==='prosperous'?'Próspero':'Superviviente',objective:role_(p.roleId).objective,objectiveMet:met,legacy:legacy,breakdown:breakdown,population:p.population,trust:p.trust,tech:p.tech,dealsCompleted:p.dealsCompleted,dealsBroken:p.dealsBroken};
  p.result=copy_(r);return r;
}
function autoProduce_(s,p) {
  p.autopilot=true;
  const count=Math.max(0,p.maxActions-p.actions);
  for(let i=0;i<count;i++) {
    const waterNeed=projectedDeficit_(p,'water',s.globalMods.coordinatedUntil>=s.round);
    const foodNeed=projectedDeficit_(p,'food',s.globalMods.coordinatedUntil>=s.round);
    if(!waterNeed&&!foodNeed)break;
    produce_(s,p,waterNeed>=foodNeed?'water':'food',true);
  }
  notify_(s,p.id,'El piloto automático produjo para cubrir tu consumo. No aceptó ofertas.','autopilot');
}
function closeRound_(s) {
  const closedRound=s.round;
  s.players.forEach(function(p){
    if(p.collapsed||p.expelled)return;
    if(p.lastActionRound!==closedRound){p.inactiveRounds=(p.inactiveRounds||0)+1;autoProduce_(s,p);if(p.inactiveRounds>=3)p.abandoned=true;}
    else {p.inactiveRounds=0;p.abandoned=false;p.autopilot=false;}
  });
  resolveDeferredOffers_(s,closedRound);
  const rows=[];
  s.players.forEach(function(p){
    if(p.collapsed||p.expelled)return;
    const before={population:p.population,trust:p.trust};
    let waterNeed=projectedNeed_(p,'water'),foodNeed=projectedNeed_(p,'food');
    if(s.globalMods.coordinatedUntil>=s.round){waterNeed=Math.max(0,waterNeed-1);foodNeed=Math.max(0,foodNeed-1);}
    const waterPaid=Math.min(p.water,waterNeed),foodPaid=Math.min(p.food,foodNeed);
    p.water-=waterPaid;p.food-=foodPaid;
    consumeHidden_(p,'water',waterPaid);consumeHidden_(p,'food',foodPaid);
    const deficit=(waterNeed-waterPaid)+(foodNeed-foodPaid);let lost=0,prevented=0;
    if(deficit>0){const loss=losePopulation_(p,deficit,'hunger');lost+=loss.lost;prevented+=loss.prevented;changeTrust_(p,p.deficitStreak>0?-2:-1);p.deficitStreak++;}
    else p.deficitStreak=0;
    let overcrowded=false;
    if(p.population>p.shelter*2) {
      overcrowded=true;
      if(!(s.globalMods.quotaProtected&&s.globalMods.quotaProtected[p.id]>=s.round)) {const loss=losePopulation_(p,1,'overcrowding');lost+=loss.lost;prevented+=loss.prevented;changeTrust_(p,-1);}
    }
    let growth=0;
    if(deficit===0&&p.population<p.shelter*2&&p.trust>=4){growth=Math.min(p.trust>=8?2:1,p.shelter*2-p.population);p.population+=growth;if(growth)changeTrust_(p,1);}
    if(p.trust<=2){const loss=losePopulation_(p,1,'unrest');lost+=loss.lost;prevented+=loss.prevented;}
    if(p.trust===0)p.zeroTrustRounds=(p.zeroTrustRounds||0)+1;else p.zeroTrustRounds=0;
    if(p.population<=0)collapse_(s,p,'Su población llegó a cero.');
    else if(p.zeroTrustRounds>=2)collapse_(s,p,'Permaneció dos rondas con confianza cero.');
    rows.push({id:p.id,name:p.name,populationBefore:before.population,population:p.population,populationLost:lost,populationPrevented:prevented,trustBefore:before.trust,trust:p.trust,growth:growth,deficit:deficit,waterNeed:waterNeed,waterPaid:waterPaid,foodNeed:foodNeed,foodPaid:foodPaid,overcrowded:overcrowded,collapsed:p.collapsed});
    notify_(s,p.id,'Cierre de ronda '+closedRound+': consumo '+waterPaid+'/'+waterNeed+' agua y '+foodPaid+'/'+foodNeed+' alimentos; población '+before.population+' → '+p.population+'.','round');
  });
  s.offers.forEach(function(o){if(o.status==='pending'&&((o.kind==='immediate'||o.kind==='gift')||o.dueRound<=closedRound))o.status='expired';});
  s.crisis=clamp_(s.crisis+4,0,100);
  s.summary={round:closedRound,crisis:s.round>=4?Math.max(0,s.crisis-15):s.crisis,players:rows};
  s.lastSummary=copy_(s.summary);
  addLog_(s,'Cierre de la ronda '+closedRound+': consumo, población, confianza y tratos resueltos. Crisis +4.','round');
  notifyAll_(s,'Cierre de la ronda '+closedRound+'. El resumen ya está disponible.','round');
  const global=checkGlobalCollapse_(s);
  if(global||closedRound>=s.totalRounds){finishGame_(s,global?'Colapso global':'Final de las rondas previstas');return;}
  s.phase='summary';s.summaryEndsAt=now_()+summaryDuration_(s);
  s.players.forEach(function(p){p.ready=false;});
  s.globalMods.quotaProtected={};
}
function consumeHidden_(p,resource,amount) {
  if(!p.hiddenReserve)return;
  const consumed=Math.min(p.hiddenReserve[resource]||0,amount);
  p.hiddenReserve[resource]=Math.max(0,(p.hiddenReserve[resource]||0)-consumed);
}

function requireTurn_(s,p) {
  if(s.phase!=='action')throw new Error('Esta acción solo está disponible durante la ventana de acción.');
  if(s.paused)throw new Error('La partida está pausada.');
  if(p.collapsed)throw new Error('Un país colapsado es observador y no puede actuar.');
}
function markActivity_(s,p) {p.lastActionRound=s.round;p.inactiveRounds=0;if(p.abandoned){p.abandoned=false;notifyAll_(s,p.name+' ha vuelto a gobernar su país.','return');}touch_(p.id);}
function spendAction_(s,p) {requireTurn_(s,p);if(p.actions>=p.maxActions)throw new Error('Ya no te quedan acciones en esta ronda.');p.actions+=1;}
function productionAmount_(s,p,resource,autopilot) {
  let amount=p.forced?6:4;
  if(resource==='water'&&(p.roleId==='agricultor'||p.roleId==='militar'))amount-=1;
  if(resource==='food'&&p.roleId==='comunidad')amount-=1;
  if(p.roleId==='medico')amount-=1;
  if(p.modifiers.doubleFarm&&resource==='food'&&p.roleId==='agricultor')amount*=2;
  if(!p.techProductionUsed){if(p.tech>=4)amount+=2;else if(p.tech>=1)amount+=1;p.techProductionUsed=true;}
  if(resource==='food'&&p.modifiers.droughtUntil>=s.round)amount-=p.modifiers.droughtPenalty||2;
  if(p.modifiers.moratoriumUntil>=s.round)amount-=1;
  if(p.trust<=3)amount-=1;
  return Math.max(1,amount);
}
function produce_(s,p,resource,autopilot) {
  if(resource!=='water'&&resource!=='food')throw new Error('Elige water o food para producir.');
  if(!autopilot)spendAction_(s,p);
  else {p.actions+=1;}
  const amount=productionAmount_(s,p,resource,autopilot);p[resource]+=amount;
  if(p.modifiers.doubleFarm&&resource==='food'&&p.roleId==='agricultor')p.modifiers.doubleFarm=false;
  p.forced=false;
  addLog_(s,p.name+(autopilot?' (piloto automático)':'')+' produjo '+amount+' '+RES_NAME[resource]+'.','production');
  notify_(s,p.id,'Producción: +'+amount+' '+RES_NAME[resource]+'.','production');
  return amount;
}
function researchCost_(s,p) {
  let cost=3+p.tech;
  if(p.roleId==='cientifica')cost=Math.ceil(cost/2);
  if(p.roleId==='activista')cost=Math.ceil(cost*1.5);
  if(p.knowledgeUntil>=s.round)cost=Math.ceil(cost/2);
  if(p.roleId==='cientifica'&&!p.firstResearchUsed)cost=0;
  return cost;
}
function abilityCooldown_(s,p,id,rounds) {if((p.cooldowns[id]||0)>s.round)throw new Error('Esa habilidad se recarga en la ronda '+p.cooldowns[id]+'.');p.cooldowns[id]=s.round+rounds;}
function validateTarget_(s,p,targetId,allowSelf) {
  const target=player_(s,String(targetId||''));if(!target)throw new Error('Selecciona un país válido.');
  if(!allowSelf&&target.id===p.id)throw new Error('Selecciona otro país.');
  if(target.collapsed)throw new Error('Ese país ya colapsó.');return target;
}
function useEnergy_(s,p) {
  requireTurn_(s,p);if(p.energyUsed)throw new Error('Ya usaste un crédito de energía esta ronda.');
  if(p.assets.energy<1)throw new Error('No tienes créditos de energía.');p.assets.energy-=1;p.energyUsed=true;p.maxActions=3;
  notify_(s,p.id,'Crédito de energía utilizado: tienes 3 acciones esta ronda.','ability');
}
function useAbility_(s,p,data) {
  requireTurn_(s,p);data=data||{};const id=String(data.ability||'');
  if(id==='energy'){useEnergy_(s,p);return;}
  const target=data.targetId?validateTarget_(s,p,data.targetId,true):p;
  if(id==='triage') {
    if(p.roleId!=='medico')throw new Error('Solo el Médico puede usar Triaje.');
    abilityCooldown_(s,p,id,2);target.modifiers.triage=Math.max(target.modifiers.triage,2);if(target.id!==p.id)changeTrust_(p,1);
  } else if(id==='report') {
    if(p.roleId!=='cientifica')throw new Error('Solo la Científica puede emitir ese informe.');
    abilityCooldown_(s,p,id,3);target.modifiers.reportRound=Math.min(s.totalRounds,s.round+1);
  } else if(id==='recoverFarm') {
    if(p.roleId!=='agricultor')throw new Error('Solo el Agricultor puede recuperar cultivos.');
    abilityCooldown_(s,p,id,3);p.modifiers.doubleFarm=true;
  } else if(id==='extraordinary') {
    if(p.roleId!=='gobierno'||p.usedAbilities[id])throw new Error('La sesión extraordinaria no está disponible.');
    p.usedAbilities[id]=true;openUN_(s,true,data.motionId);
  } else if(id==='relocate') {
    if(p.roleId!=='desplazados')throw new Error('Solo Representante de desplazados puede reubicar población.');
    const amount=Number(data.amount);if(!Number.isInteger(amount)||amount<1||amount>3)throw new Error('Reubicación permite entre 1 y 3 personas.');
    if(target.id===p.id)throw new Error('Selecciona otro país para la reubicación.');if(p.population-amount<1)throw new Error('Debes conservar al menos 1 de población.');
    spendAction_(s,p);abilityCooldown_(s,p,id,2);
    createOfferInternal_(s,p,{targetId:target.id,kind:'relocation',give:{population:amount},receive:{},note:'Solicitud de reubicación'},true);
    return;
  } else if(id==='sanctuary') {
    if(p.roleId!=='activista')throw new Error('Solo el Activista conoce el santuario.');
    if(data.resource!=='water'&&data.resource!=='food')throw new Error('El santuario entrega water o food.');
    abilityCooldown_(s,p,id,4);target[data.resource]+=4;s.crisis=clamp_(s.crisis-2,0,100);
    addLog_(s,p.name+' activó un santuario natural para '+target.name+'. Crisis −2.','ability');
  } else if(id==='impact') {
    if(p.roleId!=='activista')throw new Error('Solo el Activista puede evaluar el impacto.');
    abilityCooldown_(s,p,id,3);const motion=MOTIONS.find(function(m){return m.id===data.motionId;});if(!motion)throw new Error('Selecciona una moción válida.');
    const impact=motion.id==='geoengineering'?'Geoingeniería: 50% crisis +15; 50% sin subida, daño global a la mitad.':motion.id==='moratorium'?'Moratoria: crisis −10.':motion.id==='sanctuary'?'Santuario: crisis −2.':'Esa moción no cambia directamente el índice de crisis.';
    notify_(s,p.id,'Evaluación de impacto: '+impact,'secret');
  } else if(id==='recovery') {
    if(p.roleId!=='militar')throw new Error('Solo el Militar puede realizar esta operación.');
    if(['water','food','shelter'].indexOf(data.resource)<0)throw new Error('Elige water, food o shelter para la recuperación.');
    spendAction_(s,p);abilityCooldown_(s,p,id,3);const die=1+Math.floor(Math.random()*6);
    if(die>=3){p[data.resource]+=6;notify_(s,p.id,'Operación: dado '+die+'; +6 '+RES_NAME[data.resource]+'.','ability');}
    else {losePopulation_(p,1,'operation');changeTrust_(p,-1);notify_(s,p.id,'Operación fallida: dado '+die+'; −1 población y −1 confianza.','danger');}
    addLog_(s,p.name+' realizó una Operación de recuperación (dado '+die+').','ability');
  } else if(id==='confiscate') {
    if(p.roleId!=='militar')throw new Error('Solo el Militar puede confiscar.');
    if(target.id===p.id)throw new Error('No puedes confiscarte a ti mismo.');if(target.trust>2)throw new Error('Solo puedes confiscar a un país con confianza de 2 o menos.');
    if(['water','food','shelter'].indexOf(data.resource)<0)throw new Error('Recurso de confiscación inválido.');const amount=Number(data.amount||3);
    if(!Number.isInteger(amount)||amount<1||amount>3||target[data.resource]<amount)throw new Error('El objetivo no tiene esa cantidad confiscable.');
    abilityCooldown_(s,p,id,3);target[data.resource]-=amount;p[data.resource]+=amount;changeTrust_(p,-1);addLog_(s,p.name+' confiscó recursos a '+target.name+'.','ability');
  } else if(id==='laboratory') {
    if(p.roleId!=='militar'||p.usedAbilities[id])throw new Error('El laboratorio ya no está disponible.');
    spendAction_(s,p);p.usedAbilities[id]=true;
    if(Math.random()<0.5){p.tech=clamp_(p.tech+2,0,5);notify_(s,p.id,'Laboratorio: investigación recuperada, +2 tecnología.','ability');}
    else {losePopulation_(p,3,'laboratory');notify_(s,p.id,'Laboratorio: accidente, −3 población.','danger');}
    addLog_(s,p.name+' exploró el laboratorio abandonado.','ability');
  } else if(id==='publish') {
    if(p.roleId!=='periodista')throw new Error('Solo el Periodista puede publicar reservas.');
    if(target.id===p.id)throw new Error('Elige otro país para publicar.');spendAction_(s,p);abilityCooldown_(s,p,id,2);
    const hidden=(target.hiddenReserve.water||0)+(target.hiddenReserve.food||0)>0||target.roleId==='gobierno'&&!target.exposed;
    target.exposed=true;p.publications++;
    if(hidden){changeTrust_(target,-2);changeTrust_(p,1);target.hiddenExposed=true;}
    addLog_(s,p.name+' publicó las reservas exactas de '+target.name+'.','transparency');notifyAll_(s,'Publicación: las reservas de '+target.name+' ahora son públicas.','transparency');
  } else if(id==='assembly') {
    throw new Error('La Asamblea se convoca desde el resumen inmediatamente posterior a una ONU.');
  } else throw new Error('Habilidad desconocida o no disponible.');
  notify_(s,p.id,'Habilidad utilizada: '+id+'.','ability');
  addLog_(s,p.name+' utilizó '+id+'.','ability');
}

function cleanTerms_(raw) {
  raw=raw||{};const out={water:0,food:0,shelter:0,energy:0,seeds:0,population:0};
  TRADE_KEYS.concat(['population']).forEach(function(k){if(raw[k]===undefined)return;const n=Number(raw[k]);if(!Number.isInteger(n)||n<0||n>100000)throw new Error('Cantidad inválida en la oferta.');out[k]=n;});
  if(raw.service!==undefined)out.service=String(raw.service||'');
  if(raw.serviceResource!==undefined)out.serviceResource=String(raw.serviceResource||'');
  return out;
}
function termsTotal_(t) {return TRADE_KEYS.concat(['population']).reduce(function(n,k){return n+(t[k]||0);},0);}
function availableTerm_(p,k) {return k==='energy'||k==='seeds'?(p.assets[k]||0):Number(p[k]||0);}
function validateTerms_(p,t,allowPopulation) {
  TRADE_KEYS.forEach(function(k){if(t[k]>availableTerm_(p,k))throw new Error('No tienes suficiente '+RES_NAME[k]+' para esta oferta.');});
  if(t.population){if(!allowPopulation)throw new Error('La población solo se transfiere mediante Reubicación.');if(t.population<1||p.population-t.population<1)throw new Error('No puedes transferir esa población.');}
}
function activeOfferCount_(s,id) {return s.offers.filter(function(o){return(o.fromId===id||o.toId===id)&&(o.status==='pending'||o.status==='accepted');}).length;}
function createOfferInternal_(s,p,input,skipCost) {
  input=input||{};const to=validateTarget_(s,p,input.targetId||input.toId||input.to||input.recipientId,false);
  if(to.abandoned)throw new Error('Ese país está en piloto automático y no acepta tratos.');
  let kind=String(input.kind||input.type||'immediate');if(kind==='deferred'||kind==='diferido')kind='deferred';if(kind==='gift'||kind==='regalo')kind='gift';if(kind==='pact'||kind==='pacto')kind='pact';if(kind==='immediate'||kind==='inmediato')kind='immediate';
  if(['immediate','deferred','gift','pact','relocation'].indexOf(kind)<0)throw new Error('Tipo de trato inválido.');
  if(kind==='relocation'&&p.roleId!=='desplazados')throw new Error('Solo Desplazados puede ofrecer reubicación.');
  const give=cleanTerms_(input.give||input.offer||{}),receive=cleanTerms_(input.receive||input.request||input.get||{});
  if(kind==='gift')TRADE_KEYS.concat(['population']).forEach(function(k){receive[k]=0;});
  if(!termsTotal_(give)&&!termsTotal_(receive)&&!give.service&&!receive.service&&kind!=='pact')throw new Error('La oferta debe incluir recursos, población o un servicio.');
  if(termsTotal_(receive)&&kind==='gift')throw new Error('Un regalo no puede pedir nada a cambio.');
  validateTerms_(p,give,kind==='relocation');
  if(receive.population)throw new Error('Solo puedes enviar población con Reubicación.');
  if(kind!=='relocation'&&give.population)throw new Error('La población requiere Reubicación.');
  if(kind==='relocation'&&(give.population<1||give.population>3||termsTotal_(receive)>0))throw new Error('Reubicación envía de 1 a 3 personas sin contraprestación.');
  const guarantee=Number(input.guarantee||0);if(!Number.isInteger(guarantee)||guarantee<0||guarantee>3)throw new Error('La garantía debe ser un entero entre 0 y 3.');
  if(kind!=='deferred'&&kind!=='pact'&&guarantee)throw new Error('La garantía solo se usa en tratos diferidos o pactos.');
  const dueRound=kind==='deferred'?Number(input.dueRound||input.deadline||s.round+1):s.round;
  if(kind==='deferred'&&(!Number.isInteger(dueRound)||dueRound<=s.round||dueRound>s.totalRounds))throw new Error('La entrega diferida debe ser en una ronda futura válida.');
  if((kind==='deferred'||kind==='pact')&&guarantee>p.trust)throw new Error('No tienes suficiente confianza para esa garantía.');
  if(activeOfferCount_(s,p.id)>=5||activeOfferCount_(s,to.id)>=5)throw new Error('Uno de los países ya tiene 5 ofertas activas.');
  if(sanctionBlocks_(s,p.id,to.id))throw new Error('Una sanción de la ONU prohíbe comerciar con ese país.');
  const promise=input.promise||input.votePromise||null;
  if(kind==='pact'&&(!promise||!promise.motionId||['yes','no','abstain'].indexOf(promise.vote)<0))throw new Error('El pacto necesita motionId y vote.');
  s.offerSeq=(s.offerSeq||0)+1;
  const offer={id:'offer'+s.offerSeq+'_'+Utilities.getUuid(),fromId:p.id,fromName:p.name,toId:to.id,toName:to.name,kind:kind,give:give,receive:receive,dueRound:dueRound,guarantee:guarantee,guaranteeHeld:false,promise:promise?{motionId:String(promise.motionId),vote:promise.vote}:null,note:String(input.note||'').trim().slice(0,180),status:'pending',createdRound:s.round,createdAt:now_()};
  s.offers.unshift(offer);notify_(s,to.id,p.name+' te envió una oferta ('+kind+').','offer');
  return offer;
}
function sanctionBlocks_(s,a,b) {
  const pa=player_(s,a),pb=player_(s,b);
  return !!((pa&&pa.sanctions&&pa.sanctions[b]>=s.round)||(pb&&pb.sanctions&&pb.sanctions[a]>=s.round));
}
function moveTerms_(from,to,t) {TRADE_KEYS.concat(['population']).forEach(function(k){const n=t[k]||0;if(!n)return;if(k==='energy'||k==='seeds'){from.assets[k]-=n;to.assets[k]=(to.assets[k]||0)+n;}else{from[k]-=n;to[k]+=n;if(k==='water'||k==='food')consumeHidden_(from,k,n);}});}
function validateService_(s,from,to,terms) {
  if(!terms.service)return;
  const allowed={triage:'medico',report:'cientifica',sanctuary:'activista'};
  if(!allowed[terms.service]||from.roleId!==allowed[terms.service])throw new Error('Ese servicio no pertenece al rol emisor.');
  if((from.cooldowns[terms.service]||0)>s.round)throw new Error('El servicio todavía está en recarga.');
  if(terms.service==='sanctuary'&&['water','food'].indexOf(terms.serviceResource)<0)throw new Error('Santuario necesita serviceResource water o food.');
}
function performService_(s,from,to,terms) {
  if(!terms.service)return;
  if(terms.service==='triage'){abilityCooldown_(s,from,'triage',2);to.modifiers.triage=Math.max(to.modifiers.triage,2);changeTrust_(from,1);}
  if(terms.service==='report'){abilityCooldown_(s,from,'report',3);to.modifiers.reportRound=Math.min(s.totalRounds,s.round+1);}
  if(terms.service==='sanctuary'){abilityCooldown_(s,from,'sanctuary',4);to[terms.serviceResource]+=4;s.crisis=clamp_(s.crisis-2,0,100);}
}
function projectedLow_(s,p) {return reserveLevel_(p)==='Bajo'||reserveLevel_(p)==='Crítico'||projectedDeficit_(p,'water',s.globalMods.coordinatedUntil>=s.round)>0||projectedDeficit_(p,'food',s.globalMods.coordinatedUntil>=s.round)>0;}
function rewardDeal_(s,from,to) {
  from.dealsCompleted++;to.dealsCompleted++;const key=[from.id,to.id].sort().join('|');s.pairs[key]=(s.pairs[key]||0)+1;
  if(s.pairs[key]<=3){from.legacyDeals++;to.legacyDeals++;if(from.trustFromDeals<2){changeTrust_(from,1);from.trustFromDeals++;}if(to.trustFromDeals<2){changeTrust_(to,1);to.trustFromDeals++;}}
}
function rewardGift_(s,from,to,terms) {
  if(!termsTotal_(terms))return;
  if(to.helpTrustRound>=s.round){} // Marcador obsoleto de estados antiguos; no afecta la validación.
  if(projectedLow_(s,to)&&from.helpTrustRound<1){changeTrust_(from,1);from.helpTrustRound++;from.helps++;}
  if(from.roleId==='comunidad'&&from.communityHelpRound<1){changeTrust_(from,1);from.communityHelpRound++;if(!projectedLow_(s,to))from.helps++;}
}
function completeOffer_(s,o) {
  const from=player_(s,o.fromId),to=player_(s,o.toId);if(!from||!to||from.collapsed||to.collapsed)throw new Error('Uno de los países no puede completar el trato.');
  if(sanctionBlocks_(s,from.id,to.id))throw new Error('Una sanción vigente bloquea este trato.');
  validateTerms_(from,o.give,o.kind==='relocation');validateTerms_(to,o.receive,false);
  validateService_(s,from,to,o.give);validateService_(s,to,from,o.receive);
  moveTerms_(from,to,o.give);moveTerms_(to,from,o.receive);
  performService_(s,from,to,o.give);performService_(s,to,from,o.receive);
  if(o.give.energy)from.energySold+=o.give.energy;
  if(o.receive.energy)to.energySold+=o.receive.energy;
  if(o.give.seeds)to.modifiers.seedsUntil=Math.max(to.modifiers.seedsUntil,s.round+2);
  if(o.receive.seeds)from.modifiers.seedsUntil=Math.max(from.modifiers.seedsUntil,s.round+2);
  if(o.kind==='relocation'){from.relocations++;to.relocations++;if(o.give.population>=6){changeTrust_(from,2);changeTrust_(to,2);}}
  if(o.guaranteeHeld){changeTrust_(from,o.guarantee);o.guaranteeHeld=false;}
  o.status='completed';o.completedRound=s.round;rewardDeal_(s,from,to);
  if(o.kind==='gift')rewardGift_(s,from,to,o.give);
  addLog_(s,from.name+' y '+to.name+' cerraron un trato ('+o.kind+').','trade');
  notify_(s,from.id,'Trato cumplido con '+to.name+'.','trade');notify_(s,to.id,'Trato cumplido con '+from.name+'.','trade');
}
function breakOffer_(s,o) {
  const from=player_(s,o.fromId),to=player_(s,o.toId);if(!from||!to)return;
  o.status='broken';from.dealsBroken++;const penalty=Math.max(2,o.guarantee);const extra=Math.max(0,penalty-(o.guaranteeHeld?o.guarantee:0));
  if(extra)changeTrust_(from,-extra);o.guaranteeHeld=false;changeTrust_(to,1);
  addLog_(s,from.name+' incumplió un trato con '+to.name+'.','broken');notify_(s,from.id,'Incumpliste un trato: perdiste la garantía o 2 de confianza.','danger');notify_(s,to.id,from.name+' incumplió el trato diferido.','danger');
}
function respondOffer_(s,p,data) {
  requireTurn_(s,p);const o=s.offers.find(function(x){return x.id===String(data.offerId||'');});if(!o||o.toId!==p.id)throw new Error('Oferta no encontrada o sin permiso.');
  if(o.status!=='pending')throw new Error('La oferta ya no está pendiente.');if(o.dueRound<s.round){o.status='expired';throw new Error('La oferta ya venció.');}
  const from=player_(s,o.fromId);if(!from||from.collapsed)throw new Error('El emisor ya no está disponible.');
  const response=String(data.response||'');
  if(response==='reject'){o.status='rejected';notify_(s,from.id,p.name+' rechazó tu oferta.','offer');return;}
  if(response==='counter'){o.status='countered';const counter=copy_(data.offer||{});counter.targetId=from.id;createOfferInternal_(s,p,counter,false);return;}
  if(response!=='accept')throw new Error('Respuesta debe ser accept, reject o counter.');
  if(p.abandoned)throw new Error('El piloto automático no acepta tratos.');
  if(o.kind==='pact'){o.status='accepted';if(o.guarantee){changeTrust_(from,-o.guarantee);o.guaranteeHeld=true;}notify_(s,from.id,p.name+' aceptó tu pacto.','offer');return;}
  if(o.kind==='deferred'){validateTerms_(from,o.give,false);validateTerms_(p,o.receive,false);validateService_(s,from,p,o.give);validateService_(s,p,from,o.receive);o.status='accepted';if(o.guarantee){changeTrust_(from,-o.guarantee);o.guaranteeHeld=true;}notify_(s,from.id,p.name+' aceptó el trato diferido para la ronda '+o.dueRound+'.','offer');return;}
  completeOffer_(s,o);
}
function resolveDeferredOffers_(s,round) {
  s.offers.slice().forEach(function(o){
    if(o.kind!=='deferred'||o.dueRound>round)return;
    if(o.status==='pending'){o.status='expired';return;}
    if(o.status!=='accepted')return;
    try{completeOffer_(s,o);}catch(e){breakOffer_(s,o);}
  });
}

function payCost_(p,cost) {
  const keys=Object.keys(cost);for(let i=0;i<keys.length;i++)if(p[keys[i]]<cost[keys[i]])return false;
  keys.forEach(function(k){p[k]-=cost[k];consumeHidden_(p,k,cost[k]);});return true;
}
function recordUNContribution_(p,paid) {if(paid)p.unContributions++;}
function applyMotion_(s,motion,result) {
  const yesIds=Object.keys(result.votes).filter(function(id){return result.votes[id]==='yes';});
  const yes=yesIds.map(function(id){return player_(s,id);}).filter(function(p){return p&&!p.collapsed;});
  if(motion.id==='waterFund') {
    let pool=0;yes.forEach(function(p){const paid=payCost_(p,{water:3});if(paid){pool+=3;recordUNContribution_(p,true);}else{const n=Math.min(3,p.water);p.water-=n;consumeHidden_(p,'water',n);pool+=n;}});
    const needy=votingPlayers_(s).filter(function(p){return projectedDeficit_(p,'water',s.globalMods.coordinatedUntil>=s.round)>0;});
    while(pool>0&&needy.length){for(let i=0;i<needy.length&&pool>0;i++){needy[i].water++;pool--;}}
  } else if(motion.id==='moratorium') {
    s.crisis=clamp_(s.crisis-10,0,100);s.globalMods.eventShieldUntil=s.round+2;yes.forEach(function(p){p.modifiers.moratoriumUntil=s.round+2;recordUNContribution_(p,true);});
  } else if(motion.id==='quotas') {
    s.globalMods.quotaProtected=s.globalMods.quotaProtected||{};
    const sources=votingPlayers_(s).filter(function(p){return p.population>p.shelter*2;});sources.forEach(function(p){s.globalMods.quotaProtected[p.id]=s.round;});
    yes.forEach(function(receiver){let room=Math.max(0,receiver.shelter*2-receiver.population),accepted=0;while(room>0&&accepted<2){const source=sources.find(function(p){return p.id!==receiver.id&&p.population>p.shelter*2&&p.population>1;});if(!source)break;source.population--;receiver.population++;room--;accepted++;}if(accepted){changeTrust_(receiver,accepted);receiver.relocations++;recordUNContribution_(receiver,true);sources.forEach(function(source){if(source.relocations!==undefined&&accepted)source.relocations++;});}});
  } else if(motion.id==='geoengineering') {
    yes.forEach(function(p){recordUNContribution_(p,payCost_(p,{water:2,food:2}));});
    s.globalMods.geoUntil=s.round+2;
    if(Math.random()<0.5){s.globalMods.geoMode='half';notifyAll_(s,'Geoingeniería exitosa: daño global a la mitad durante 3 rondas.','un');}
    else{s.globalMods.geoMode='harm';s.crisis=clamp_(s.crisis+15,0,100);notifyAll_(s,'Geoingeniería fallida: crisis +15 y daño ×1,5 durante 3 rondas.','danger');}
  } else if(motion.id==='coordinated')s.globalMods.coordinatedUntil=s.round+1;
  else if(motion.id==='sanction') {
    const targets=votingPlayers_(s).slice().sort(function(a,b){return b.dealsBroken-a.dealsBroken||a.name.localeCompare(b.name);});const target=targets[0];
    if(target&&target.dealsBroken>0){changeTrust_(target,-1);yes.forEach(function(p){p.sanctions=p.sanctions||{};p.sanctions[target.id]=s.round+1;recordUNContribution_(p,true);});addLog_(s,'La ONU sancionó a '+target.name+'.','un');}
  } else if(motion.id==='audit') {
    publicPlayers_(s).forEach(function(p){p.exposed=true;p.hiddenExposed=(p.hiddenReserve.water||0)+(p.hiddenReserve.food||0)>0;});notifyAll_(s,'Auditoría: todas las reservas exactas son públicas.','transparency');
  } else if(motion.id==='knowledge'&&result.yes>=3) {
    yes.forEach(function(p){let paid=false;if(p.water+p.food>=3){const w=Math.min(3,p.water);p.water-=w;consumeHidden_(p,'water',w);const f=3-w;p.food-=f;consumeHidden_(p,'food',f);paid=true;}if(paid){p.knowledgeUntil=s.round+2;recordUNContribution_(p,true);}});
  }
}
function settleVotePacts_(s,results) {
  s.offers.forEach(function(o){if(o.kind!=='pact'||o.status!=='accepted')return;const result=results.find(function(r){return r.motionId===o.promise.motionId;});if(!result)return;const promised=o.promise.vote,actual=result.votes[o.fromId];if(actual===promised||!o.guarantee){if(o.guaranteeHeld){changeTrust_(player_(s,o.fromId),o.guarantee);o.guaranteeHeld=false;}o.status='completed';rewardDeal_(s,player_(s,o.fromId),player_(s,o.toId));}else breakOffer_(s,o);});
}
function closeUN_(s) {
  if(!s.un||!s.un.active)return;
  const eligible=votingPlayers_(s),agenda=s.un.agenda;
  const backup={players:copy_(s.players),offers:copy_(s.offers),pairs:copy_(s.pairs),crisis:s.crisis,globalMods:copy_(s.globalMods),agenda:copy_(agenda),openedRound:s.un.openedRound};
  eligible.forEach(function(p){s.un.votes[p.id]=s.un.votes[p.id]||{};agenda.forEach(function(m){if(!s.un.votes[p.id][m.id])s.un.votes[p.id][m.id]='abstain';});});
  const results=[];
  agenda.forEach(function(m){
    const votes={};eligible.forEach(function(p){votes[p.id]=s.un.votes[p.id][m.id]||'abstain';});
    let yes=0,no=0,abstain=0,ballots=0;
    eligible.forEach(function(p){const v=votes[p.id],weight=p.roleId==='gobierno'?2:1;if(v==='yes')yes+=weight;else if(v==='no')no+=weight;else abstain+=weight;ballots++;});
    const quorum=ballots>=Math.ceil(eligible.length/2),passed=!m.vetoed&&quorum&&yes>no;
    const result={motionId:m.id,name:m.name,yes:yes,no:no,abstain:abstain,quorum:quorum,passed:passed,vetoed:!!m.vetoed,votes:votes};results.push(result);
    if(passed)applyMotion_(s,m,result);
    addLog_(s,'ONU — '+m.name+': '+(m.vetoed?'vetada':passed?'aprobada ('+yes+' sí/'+no+' no)':'rechazada ('+yes+' sí/'+no+' no)')+'.','un');
  });
  s.un.results=results;s.un.active=false;s.unBackup=backup;
  settleVotePacts_(s,results);
  notifyAll_(s,'La ONU cerró. Los votos son ahora públicos.','un');
}
function repeatAssembly_(s,p) {
  if(p.roleId!=='comunidad'||p.usedAbilities.assembly)throw new Error('La Asamblea no está disponible.');
  if(s.phase!=='summary'||!s.un||s.un.openedRound!==s.round||!s.unBackup)throw new Error('No hay una votación recién cerrada para repetir.');
  const backup=copy_(s.unBackup),actorName=p.name;
  // Restaura el instante anterior a la ONU y al cierre económico para no aplicar ninguno dos veces.
  s.players=backup.players;s.offers=backup.offers;s.pairs=backup.pairs;s.crisis=backup.crisis;s.globalMods=backup.globalMods;
  const actor=player_(s,p.id);if(!actor)throw new Error('El país que convoca la Asamblea ya no está disponible.');
  actor.usedAbilities.assembly=true;
  s.phase='un';s.summary=null;s.summaryEndsAt=0;
  s.un={id:s.un.id,active:true,extraordinary:!!s.un.extraordinary,agenda:backup.agenda,endsAt:now_()+unDuration_(s),votes:{},results:[],openedRound:backup.openedRound};
  s.unBackup=null;
  s.players.forEach(function(x){x.ready=false;if(x.abandoned&&!x.collapsed){s.un.votes[x.id]={};s.un.agenda.forEach(function(m){s.un.votes[x.id][m.id]='abstain';});}});
  addLog_(s,actorName+' convocó una Asamblea: se repite la votación de la ONU y su cierre.','un');notifyAll_(s,'Asamblea: la votación de la ONU se repite desde el instante anterior a sus efectos.','un');
}

function gameAction(playerId,pin,type,data) {
  data=data||{};type=String(type||'');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const s=readState_();if(!s)throw new Error('No hay una sala activa.');
    const p=session_(s,playerId,pin);advance_(s);markActivity_(s,p);
    if(type==='configure') {
      if(!p.isHost||s.phase!=='lobby')throw new Error('Solo el anfitrión puede configurar antes de empezar.');
      s.config=normalizeConfig_(data.config||data,s.config);s.mode=s.config.mode;s.totalRounds=s.config.totalRounds;
      addLog_(s,p.name+' actualizó la configuración.','system');
    } else if(type==='start') {
      if(!p.isHost||s.phase!=='lobby')throw new Error('Solo el anfitrión puede iniciar desde el lobby.');
      if(publicPlayers_(s).length<3||publicPlayers_(s).length>10)throw new Error('Se necesitan entre 3 y 10 jugadores para empezar.');startGame_(s);
    } else if(type==='ready') {
      if(s.paused)throw new Error('La partida está pausada.');if(p.collapsed)throw new Error('Un país colapsado no marca Listo.');
      if(['lobby','action','summary'].indexOf(s.phase)<0)throw new Error('No hay una fase que admita Listo en este momento.');p.ready=data.ready===undefined?true:!!data.ready;
    } else if(type==='produce') {
      markActivity_(s,p);produce_(s,p,String(data.resource||''),false);
    } else if(type==='build') {
      spendAction_(s,p);const cost=p.roleId==='desplazados'?1:p.roleId==='activista'?3:2;if(p.food<cost){p.actions--;throw new Error('Necesitas '+cost+' alimentos para construir.');}p.food-=cost;consumeHidden_(p,'food',cost);p.shelter+=2;addLog_(s,p.name+' construyó 2 refugios.','build');
    } else if(type==='research') {
      spendAction_(s,p);if(p.tech>=5){p.actions--;throw new Error('Ya alcanzaste tecnología 5.');}const cost=researchCost_(s,p),water=Number(data.water||0),food=Number(data.food||0);
      if(!Number.isInteger(water)||!Number.isInteger(food)||water<0||food<0||water+food!==cost){p.actions--;throw new Error('La investigación cuesta exactamente '+cost+' unidades entre agua y alimentos.');}
      if(p.water<water||p.food<food){p.actions--;throw new Error('No tienes suficientes reservas para investigar.');}p.water-=water;p.food-=food;consumeHidden_(p,'water',water);consumeHidden_(p,'food',food);p.tech++;p.firstResearchUsed=true;addLog_(s,p.name+' investigó y alcanzó tecnología '+p.tech+'.','research');
    } else if(type==='publicAct') {
      spendAction_(s,p);if(p.publicActUsed){p.actions--;throw new Error('Solo puedes hacer un Acto público por ronda.');}p.publicActUsed=true;changeTrust_(p,1);addLog_(s,p.name+' realizó un Acto público.','trust');
    } else if(type==='intelligence') {
      spendAction_(s,p);let target;try{target=validateTarget_(s,p,data.targetId,false);}catch(e){p.actions--;throw e;}
      const next=(target.events[s.round+1]||[]).filter(function(e){return !e.secondary;})[0];p.intel[target.id]={round:s.round+1,type:next?EVENTS[next.type].name:null,typeId:next?next.type:null,reserveLevel:reserveLevel_(target),observedRound:s.round};notify_(s,p.id,'Inteligencia sobre '+target.name+': '+(next?EVENTS[next.type].name:'sin pronóstico')+'; reservas '+reserveLevel_(target)+'.','secret');
    } else if(type==='forced') {
      requireTurn_(s,p);if(p.modifiers.moratoriumUntil>=s.round)throw new Error('La Moratoria prohíbe Producción forzada.');if(p.forced)throw new Error('Ya preparaste Producción forzada para la próxima producción.');changeTrust_(p,-2);s.crisis=clamp_(s.crisis+2,0,100);p.forced=true;addLog_(s,p.name+' activó Producción forzada. Crisis +2.','risk');
    } else if(type==='ration') {
      requireTurn_(s,p);if(p.ration)throw new Error('Ya activaste Racionamiento esta ronda.');changeTrust_(p,-1);p.ration=true;addLog_(s,p.name+' activó Racionamiento de emergencia.','risk');
    } else if(type==='ability') {
      if(data.ability==='assembly')repeatAssembly_(s,p);else useAbility_(s,p,data);
    } else if(type==='offerCreate') {
      requireTurn_(s,p);createOfferInternal_(s,p,data.offer||data,false);
    } else if(type==='offerRespond') {
      respondOffer_(s,p,data);
    } else if(type==='chat') {
      if(s.phase==='finished')throw new Error('La partida terminó.');const channel=String(data.channel||'public'),text=String(data.text||'').trim().slice(0,500);if(!text)throw new Error('El mensaje está vacío.');
      if(p.collapsed&&channel!=='public')throw new Error('Un país colapsado solo puede usar el chat público.');if(['public','private','group'].indexOf(channel)<0)throw new Error('Canal inválido.');
      let targetId=null,recipients=[];
      if(channel==='private'){const target=validateTarget_(s,p,data.targetId,true);if(target.id===p.id)throw new Error('El chat privado necesita otro destinatario.');targetId=target.id;}
      if(channel==='group'){recipients=Array.isArray(data.recipients)?data.recipients.map(String):[];recipients.push(p.id);recipients=recipients.filter(function(id,i,a){return a.indexOf(id)===i&&player_(s,id);});if(recipients.length<2||recipients.length>4)throw new Error('Un grupo debe tener entre 2 y 4 países.');}
      s.chats.push({id:makeId_('chat'),fromId:p.id,fromName:p.name,channel:channel,targetId:targetId,recipients:recipients,text:text,time:stamp_(),round:s.round});if(s.chats.length>500)s.chats=s.chats.slice(-500);
    } else if(type==='vote') {
      if(s.phase!=='un'||!s.un.active||s.paused)throw new Error('No hay una votación activa.');if(p.collapsed)throw new Error('Un país colapsado no vota.');
      const motion=s.un.agenda.find(function(m){return m.id===String(data.motionId||'');});if(!motion||motion.vetoed)throw new Error('Moción no disponible.');const vote=String(data.vote||'');if(['yes','no','abstain'].indexOf(vote)<0)throw new Error('Voto inválido.');
      const pact=s.offers.find(function(o){return o.kind==='pact'&&o.status==='accepted'&&o.fromId===p.id&&o.promise.motionId===motion.id&&o.guarantee&&o.promise.vote!==vote;});if(pact)throw new Error('Un pacto con garantía te obliga a votar '+pact.promise.vote+'.');
      s.un.votes[p.id]=s.un.votes[p.id]||{};s.un.votes[p.id][motion.id]=vote;
    } else if(type==='veto') {
      if(s.phase!=='un'||!s.un.active||p.roleId!=='activista'||p.usedAbilities.veto)throw new Error('El veto ambiental no está disponible.');const motion=s.un.agenda.find(function(m){return m.id===String(data.motionId||'');});if(!motion||!motion.riskEnvironmental||motion.vetoed)throw new Error('Solo puedes vetar una moción activa de riesgo ambiental.');motion.vetoed=true;p.usedAbilities.veto=true;addLog_(s,p.name+' vetó '+motion.name+'.','un');notifyAll_(s,'Veto ambiental: '+motion.name+' queda bloqueada.','un');
    } else if(type==='pause') {
      if(!p.isHost||['lobby','finished'].indexOf(s.phase)>=0)throw new Error('Solo el anfitrión puede pausar una partida activa.');togglePause_(s,data.paused);
    } else if(type==='expel') {
      if(!p.isHost||s.phase==='lobby'||s.phase==='finished')throw new Error('Solo el anfitrión puede expulsar durante la partida.');const target=validateTarget_(s,p,data.targetId,false);if(target.isHost)throw new Error('No puedes expulsar al anfitrión.');if(!target.abandoned&&(target.inactiveRounds||0)<1)throw new Error('Solo puedes expulsar a un jugador inactivo.');target.expelled=true;target.ready=false;s.offers.forEach(function(o){if((o.fromId===target.id||o.toId===target.id)&&(o.status==='pending'||o.status==='accepted'))o.status='cancelled';});addLog_(s,target.name+' fue expulsado por inactividad.','system');
    } else if(type==='restart') {
      if(!p.isHost)throw new Error('Solo el anfitrión puede reiniciar.');restart_(s);
    } else throw new Error('Acción desconocida: '+type+'.');
    advance_(s);if(s.crisis>=100&&s.phase!=='finished')finishGame_(s,'Colapso global');saveState_(s);return publicState_(s,p.id);
  } finally {lock.releaseLock();}
}
function togglePause_(s,wanted) {
  const pause=wanted===undefined?!s.paused:!!wanted;if(pause===s.paused)return;
  if(pause){s.paused=true;s.pausedAt=now_();notifyAll_(s,'El anfitrión pausó el reloj.','system');}
  else {const elapsed=Math.max(0,now_()-(s.pausedAt||now_()));if(s.roundEndsAt)s.roundEndsAt+=elapsed;if(s.un&&s.un.endsAt)s.un.endsAt+=elapsed;if(s.summaryEndsAt)s.summaryEndsAt+=elapsed;s.paused=false;s.pausedAt=0;notifyAll_(s,'El reloj se reanudó.','system');}
}
function restart_(s) {
  const survivors=s.players.filter(function(p){return !p.expelled;});
  s.players=survivors.map(function(p){const fresh=initialCountry_(p.id,p.name,p.roleId,p.pin,p.isHost);ensureEvents_(s,fresh);return fresh;});
  s.phase='lobby';s.round=0;s.crisis=20;s.roundEndsAt=0;s.summaryEndsAt=0;s.paused=false;s.pausedAt=0;s.offers=[];s.chats=[];s.logs=[];s.notifs=[];s.pairs={};s.globalMods={};s.un={active:false,agenda:[],endsAt:0,results:[],votes:{}};s.summary=null;s.result=null;s.unBackup=null;
  addLog_(s,'El anfitrión reinició la partida. Los jugadores y roles vuelven al lobby.','system');notifyAll_(s,'Partida reiniciada: mismo código, jugadores y roles.','system');
}
