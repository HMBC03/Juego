/*
 * 2080 · Los últimos días
 * Motor autoritativo para una única sala. No requiere manipulador.
 * Compatible con Google Apps Script V8 (sin módulos).
 */
const PROP = PropertiesService.getScriptProperties();
const ROOM_KEY = 'ROOM_CODE';
const STATE_KEY = 'STATE';
const STATE_FILE_KEY = 'STATE_FILE_ID';
const STATE_VERSION_KEY = 'STATE_VERSION';
const STATE_FILE_NAME = '2080 · estado.json';
const BACKUP_FOLDER_KEY = 'BACKUP_FOLDER_ID';
const BACKUP_FOLDER_NAME = '2080 · respaldos';
const BACKUP_KEEP = 30;
const CACHE_TTL = 21600;
const CHUNK = 90000;
// Partida diaria: 1 ronda por día natural en la zona horaria de la sala, con cierre a medianoche.
const DEFAULT_TIME_ZONE = 'America/Bogota';
const DAILY_MAX_ROUNDS = 60;
const DAILY_UN_HOURS = 6;
const DAILY_SUMMARY_HOURS = 1;
const DAILY_DEFAULT_DAYS = 14;
const RESOURCE_KEYS = ['water', 'food', 'shelter'];
const TRADE_KEYS = ['water', 'food', 'shelter', 'energy', 'seeds'];
// La confianza también se puede negociar (aval de confianza), pero no es un bien físico:
// por eso vive en TERM_KEYS y no en TRADE_KEYS.
const TERM_KEYS = TRADE_KEYS.concat(['trust']);
const TRUST_TRADE_MAX = 2;
const RES_NAME = {water:'agua', food:'alimentos', shelter:'refugios', energy:'créditos de energía', seeds:'semillas', trust:'confianza'};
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

// Catástrofe semanal: cada ronda es una semana del año 2080. Desde la semana 2 golpea a todos los países.
// Textos basados en fenómenos reales, exagerados para 2080. 'mitigate' reduce cada daño si el país cumple el umbral.
const CATASTROPHES = [
  {id:'heatDome',name:'Cúpula de calor continental',headline:'Una cúpula de calor encierra medio planeta a 54 °C',
    story:'Un anticiclón inmóvil atrapa el aire caliente durante diez días seguidos. Los embalses se evaporan a ojos vista y las ciudades racionan el agua por horas. Los hospitales atienden golpes de calor en los pasillos.',
    reality:'Basada en la cúpula de calor del noroeste del Pacífico de 2021, cuando Lytton (Canadá) llegó a 49,6 °C y el pueblo ardió al día siguiente.',
    effect:'Todos los países pierden 3 de agua (más con crisis alta).',
    mitigation:'Con tecnología 2 o más (refrigeración eficiente) pierdes 1 de agua menos.',
    scarce:'water',damage:{water:3},mitigate:{stat:'tech',min:2,reduce:1}},
  {id:'monsoonCollapse',name:'Colapso del monzón',headline:'El monzón no llega: tres cosechas perdidas en un mes',
    story:'Las lluvias que alimentan a media humanidad no aparecen. Los arrozales se agrietan, el precio del grano se multiplica por diez y los graneros públicos se vacían en días.',
    reality:'Basada en las sequías por fallo del monzón en India (2002 y 2009) y en las hambrunas monzónicas de finales del siglo XIX.',
    effect:'Todos los países pierden 3 alimentos (más con crisis alta).',
    mitigation:'Si guardas 12 o más de agua para riego pierdes 2 alimentos menos.',
    scarce:'food',damage:{food:3},mitigate:{stat:'water',min:12,reduce:2}},
  {id:'hurricane6',name:'Huracán de categoría 6',headline:'Nace la categoría 6: vientos de 340 km/h arrasan las costas',
    story:'Un huracán se intensifica de tormenta tropical a monstruo en una sola noche. Arranca techos, puertos y torres de comunicación. Los gobiernos que no avisaron a tiempo pierden la confianza de su gente.',
    reality:'Basada en el huracán Otis (Acapulco, 2023), que pasó de tormenta tropical a categoría 5 en unas 12 horas, y en la propuesta científica de crear una categoría 6.',
    effect:'Todos los países pierden 2 refugios y 1 de confianza.',
    mitigation:'Con 10 o más refugios (construcción reforzada) pierdes 1 menos de cada daño.',
    scarce:'shelter',damage:{shelter:2,trust:1},mitigate:{stat:'shelter',min:10,reduce:1}},
  {id:'greatMelt',name:'Gran deshielo y marea alta',headline:'Groenlandia se desangra: el mar entra en las ciudades',
    story:'Un verano récord funde el hielo de Groenlandia a un ritmo nunca visto. Coincide con mareas vivas y el agua salada invade calles, acuíferos y barrios enteros.',
    reality:'Basada en la pérdida acelerada de hielo de Groenlandia y en las inundaciones por marea alta que ya ocurren en días soleados en Miami y Yakarta.',
    effect:'Todos los países pierden 2 refugios y 1 de agua (el mar saliniza los pozos).',
    mitigation:'Con tecnología 3 o más (diques y desalinización) pierdes 1 menos de cada daño.',
    scarce:'shelter',damage:{shelter:2,water:1},mitigate:{stat:'tech',min:3,reduce:1}},
  {id:'locusts',name:'Plaga de langostas transcontinental',headline:'Una nube de langostas del tamaño de un país cruza tres continentes',
    story:'Enjambres de miles de millones de insectos devoran en una mañana lo que un pueblo come en un año. Cruzan fronteras y océanos empujados por vientos de tormenta.',
    reality:'Basada en la plaga de langosta del desierto de 2019 y 2020 en África Oriental, la peor en 70 años en Kenia.',
    effect:'Todos los países pierden 3 alimentos (más con crisis alta).',
    mitigation:'Con tecnología 2 o más (alerta temprana y control biológico) pierdes 1 alimento menos.',
    scarce:'food',damage:{food:3},mitigate:{stat:'tech',min:2,reduce:1}},
  {id:'amazonFire',name:'Megaincendio amazónico',headline:'La Amazonía arde de costa a costa y el humo tapa el sol',
    story:'Tras una sequía récord, la selva se convierte en yesca. El humo cubre ciudades a miles de kilómetros, arruina cosechas y obliga a evacuar barrios enteros. La crisis climática sube.',
    reality:'Basada en los incendios amazónicos de 2019 y en la sequía récord del Amazonas de 2023 y 2024.',
    effect:'Todos los países pierden 2 alimentos y 1 refugio. El índice de crisis sube 2.',
    mitigation:'Con confianza 6 o más (brigadas voluntarias organizadas) pierdes 1 menos de cada daño.',
    scarce:'water',damage:{food:2,shelter:1},crisis:2,mitigate:{stat:'trust',min:6,reduce:1}},
  {id:'solarStorm',name:'Tormenta solar y apagón',headline:'Una tormenta solar apaga el planeta durante una semana',
    story:'Una eyección de masa coronal funde transformadores en todos los continentes. Sin electricidad no hay bombas de agua ni redes de pago, y circulan rumores de que los gobiernos lo sabían.',
    reality:'Basada en el evento Carrington de 1859 y en el apagón de Quebec de 1989, causado por una tormenta geomagnética.',
    effect:'Todos los países pierden 2 de agua (bombeo detenido) y 1 de confianza.',
    mitigation:'Con tecnología 3 o más (redes protegidas) pierdes 1 menos de cada daño.',
    scarce:'trust',damage:{water:2,trust:1},mitigate:{stat:'tech',min:3,reduce:1}},
  {id:'dengue',name:'Pandemia de dengue tropical',headline:'El mosquito del dengue conquista las ciudades templadas',
    story:'Con inviernos cada vez más cálidos, el mosquito tigre se instala en capitales que nunca lo habían visto. Los hospitales colapsan y faltan agua limpia y lugares secos donde aislar a los enfermos.',
    reality:'Basada en el récord mundial de dengue de 2024, con más de 10 millones de casos solo en América.',
    effect:'Todos los países pierden 2 de población (el Médico pierde la mitad).',
    mitigation:'Con 10 o más refugios (espacios sellados y mosquiteros) pierdes 1 de población menos.',
    scarce:'water',damage:{population:2},mitigate:{stat:'shelter',min:10,reduce:1}},
  {id:'exodus',name:'Éxodo climático masivo',headline:'Millones de refugiados climáticos cruzan las fronteras',
    story:'Las regiones inhabitables se vacían de golpe. Cada país recibe familias que llegan con lo puesto y necesitan techo y comida. Quien no tenga refugios suficientes sufrirá hacinamiento.',
    reality:'Basada en las inundaciones de Pakistán de 2022, que desplazaron a unos 8 millones de personas, y en la estimación del Banco Mundial de 216 millones de migrantes climáticos para 2050.',
    effect:'Todos los países reciben 2 personas y pierden 1 alimento. Si superas la capacidad de tus refugios habrá hacinamiento al cierre.',
    mitigation:'Con 10 o más refugios la llegada se organiza y no pierdes alimentos.',
    scarce:'shelter',damage:{food:1},gain:{population:2},mitigate:{stat:'shelter',min:10,reduce:1}}
];
const MISSION_TEXT = {
  agricultor:{title:'Granero del mundo',briefing:'Cuando todo se seca, tus campos son la última despensa. Llena los silos, mantén a tu gente y guarda agua para el riego.'},
  medico:{title:'Hospital de campaña',briefing:'Las epidemias y el calor llenan tus salas. Mantén con vida a más personas que nadie y gana la confianza de quienes curas.'},
  cientifica:{title:'La última teoría',briefing:'La ciencia aún puede salvar al mundo si llega a tiempo. Alcanza la tecnología máxima y lleva a medio mundo contigo.'},
  gobierno:{title:'Estado en pie',briefing:'Tu pueblo exige techo y certezas. Construye refugios, crece y conserva la legitimidad de tu gobierno.'},
  empresario:{title:'Imperio energético',briefing:'La energía es el nuevo oro. Acumula reservas, moderniza tu industria y vende créditos a quienes los necesiten.'},
  comunidad:{title:'Nadie se queda atrás',briefing:'Tu fuerza es la gente. Ayuda a los países en apuros y procura que ninguno caiga antes del final.'},
  desplazados:{title:'Tierra prometida',briefing:'Tu pueblo llegó sin nada. Dale techo digno a cada persona y abre rutas de reubicación con otros países.'},
  activista:{title:'Planeta habitable',briefing:'Si la crisis sigue subiendo no habrá nada que salvar. Frena el índice de crisis y conserva una población sana.'},
  militar:{title:'Fortaleza',briefing:'Prepárate para lo peor. Llena los almacenes de agua y comida y levanta refugios para resistir cualquier asedio.'},
  periodista:{title:'La verdad sale a la luz',briefing:'La información salva vidas. Publica lo que otros esconden y conviértete en la voz más creíble del mundo.'}
};
const UN_RULES = {
  what:'Cada sesión de la ONU pone sobre la mesa 3 mociones. Cada moción es una pregunta concreta: ¿aplicamos esta medida global?',
  debate:'Antes de votar se debate en el chat: cada moción trae argumentos a favor y en contra, lo que pagas si votas Sí y lo que gana el mundo.',
  how:'Votas Sí, No o Abstención en secreto. Gana la moción si los votos Sí superan a los No; las abstenciones no cuentan y el empate la rechaza. La Presidenta vota doble.',
  quorum:'Hace falta quórum: al menos la mitad de los países con derecho a voto debe emitir un voto real. Los votos automáticos de países ausentes no cuentan para el quórum.',
  cost:'Solo pagan quienes votaron Sí. Pagar una moción aprobada cuenta como aporte a la ONU: +3 puntos de cooperación por aporte (máximo 2 aportes).',
  after:'Al cerrar la votación todos los votos se hacen públicos y los pactos de voto se cumplen o se rompen.'
};
const UN_RULE_TEXT = 'Mayoría simple de votos Sí sobre No; la Presidenta vota doble; las abstenciones no cuentan y el empate rechaza. Quórum: la mitad de los países con derecho a voto debe votar.';

const MOTIONS = [
  {id:'waterFund',name:'Fondo global de agua',kind:'Aporte',cost:'3 agua por cada voto Sí',effect:'Se reparte entre países con déficit proyectado.',
    question:'¿Debe cada país que vote Sí aportar 3 de agua a un fondo común que se reparte entre los países con déficit de agua?',
    debate:{pro:['Evita que los países sedientos pierdan población este cierre.','Un mundo con menos colapsos da 5 puntos de bono a todos.'],contra:['Pagas 3 de agua que quizás necesites la próxima semana.','Quien vota No también se beneficia sin pagar nada.']},
    ifPassed:'Quienes votaron Sí entregan 3 de agua cada uno; el fondo se reparte de uno en uno entre los países con déficit de agua proyectado.',
    ifFailed:'Nadie paga y los países con déficit de agua deben conseguirla comerciando.',
    yourGain:'Si pagas, cuenta como aporte a la ONU (+3 puntos de cooperación, máximo 2 aportes) y proteges a tus vecinos.'},
  {id:'moratorium',name:'Moratoria climática',kind:'Mixta',cost:'Quienes votan Sí producen −1 y no pueden forzar durante 3 rondas',effect:'Crisis −10; los eventos globales pierden 1 de daño durante 3 rondas.',
    question:'¿Debe el mundo frenar la producción intensiva para bajar 10 puntos el índice de crisis y suavizar los eventos durante 3 rondas?',
    debate:{pro:['La crisis baja 10 y todos los eventos y catástrofes hacen 1 de daño menos.','Aleja el colapso global, que deja a todos sin puntos de objetivo.'],contra:['Quien vota Sí produce 1 menos por acción durante 3 rondas.','No podrás usar Producción forzada aunque la necesites.']},
    ifPassed:'El índice de crisis baja 10 para todos y los eventos y catástrofes causan 1 de daño menos durante 3 rondas. Quienes votaron Sí producen −1 y no pueden forzar en ese plazo.',
    ifFailed:'La crisis sigue su curso: +4 por semana y los daños crecen con ella.',
    yourGain:'Cuenta como aporte a la ONU (+3 puntos de cooperación, máximo 2 aportes) y reduces la crisis que también te golpea a ti.'},
  {id:'quotas',name:'Cuotas de acogida',kind:'Mixta',cost:'Quienes votan Sí pueden recibir hasta 2 personas',effect:'Evita pérdidas por hacinamiento y da confianza a quienes acogen.',
    question:'¿Deben los países que voten Sí acoger hasta 2 personas de países hacinados a cambio de confianza?',
    debate:{pro:['Los países hacinados no pierden población en este cierre.','Quien acoge gana +1 confianza por persona y suma población.'],contra:['Las personas acogidas ocupan tu capacidad de refugios.','Más población significa más consumo de agua y alimentos.']},
    ifPassed:'Los países hacinados quedan protegidos del hacinamiento este cierre. Cada Sí con capacidad libre recibe hasta 2 personas y gana +1 confianza por persona.',
    ifFailed:'Los países hacinados pierden población al cierre si no consiguen refugios.',
    yourGain:'Si acoges a alguien: +1 confianza por persona, +1 reubicación y un aporte a la ONU (+3 puntos de cooperación).'},
  {id:'geoengineering',name:'Geoingeniería',kind:'Aporte · Riesgo ambiental',cost:'2 agua y 2 alimentos por voto Sí',effect:'50%: daño global a la mitad; 50%: crisis +15 y daño ×1,5 durante 3 rondas.',riskEnvironmental:true,
    question:'¿Debe el mundo financiar un experimento de geoingeniería que puede reducir a la mitad el daño climático o empeorarlo?',
    debate:{pro:['Con un 50% de suerte, todos los daños se reducen a la mitad durante 3 rondas.','Es la única medida que puede cambiar el rumbo de golpe.'],contra:['Con otro 50%, la crisis sube 15 y los daños son ×1,5 durante 3 rondas.','Pagas 2 de agua y 2 alimentos sin saber el resultado. El Activista puede vetarla.']},
    ifPassed:'Quienes votaron Sí pagan 2 de agua y 2 alimentos. Se lanza una moneda: daño a la mitad durante 3 rondas, o crisis +15 y daño ×1,5.',
    ifFailed:'No hay experimento: ni ganancia ni riesgo.',
    yourGain:'Si pagas, cuenta como aporte a la ONU (+3 puntos de cooperación, máximo 2 aportes).'},
  {id:'coordinated',name:'Racionamiento coordinado',kind:'Obligatoria',cost:'Ninguno',effect:'Todos consumen 1 agua y 1 alimento menos durante 2 rondas, sin penalización.',
    question:'¿Deben todos los países consumir 1 agua y 1 alimento menos durante 2 rondas, sin perder confianza?',
    debate:{pro:['Todos ahorran recursos sin pagar nada.','Reduce los déficits y las muertes por hambre.'],contra:['Es obligatoria también para quien votó No.','No suma aportes a la ONU.']},
    ifPassed:'Durante 2 rondas todos los países consumen 1 agua y 1 alimento menos al cierre.',
    ifFailed:'Cada país consume lo normal: población ÷ 5 de agua y de alimentos.',
    yourGain:'Ahorras 1 agua y 1 alimento por cierre durante 2 rondas. No cuenta como aporte a la ONU.'},
  {id:'sanction',name:'Sanción a un incumplidor',kind:'Mixta',cost:'Quienes votan Sí no comercian con el objetivo durante 2 rondas',effect:'El país con más tratos incumplidos pierde 1 confianza.',
    question:'¿Debe la ONU sancionar al país con más tratos incumplidos?',
    debate:{pro:['Castiga a quien rompe su palabra y protege el comercio honesto.','El sancionado pierde 1 de confianza.'],contra:['Quien vota Sí no podrá comerciar con el sancionado durante 2 rondas.','Si nadie incumplió, la sanción no tiene efecto.']},
    ifPassed:'El país con más tratos incumplidos (si hay alguno) pierde 1 confianza; quienes votaron Sí no pueden comerciar con él durante 2 rondas.',
    ifFailed:'No hay sanción y el comercio sigue abierto con todos.',
    yourGain:'Si hay sancionado, cuenta como aporte a la ONU (+3 puntos de cooperación, máximo 2 aportes).'},
  {id:'audit',name:'Auditoría transparente',kind:'Obligatoria',cost:'Ninguno',effect:'Todos los países revelan sus reservas exactas y acopios ocultos.',
    question:'¿Deben todos los países revelar sus reservas exactas y sus acopios ocultos?',
    debate:{pro:['Se acaban los engaños: todos negocian con datos reales.','Desenmascara acopios clandestinos.'],contra:['Pierdes la ventaja de tus reservas ocultas.','Es obligatoria también para quien votó No.']},
    ifPassed:'Las reservas exactas de todos los países pasan a ser públicas, incluidos los acopios ocultos.',
    ifFailed:'Las reservas siguen privadas: los demás solo ven tu nivel.',
    yourGain:'Información: verás las reservas exactas de todos. No cuenta como aporte a la ONU.'},
  {id:'knowledge',name:'Pacto de conocimiento',kind:'Aporte',cost:'3 unidades de agua o alimentos por voto Sí',effect:'Con 3 o más votos Sí, sus contribuyentes investigan a mitad de costo durante 3 rondas.',
    question:'¿Deben los países que voten Sí compartir su investigación y pagar 3 de agua o alimentos para investigar a mitad de costo?',
    debate:{pro:['Investigar a mitad de costo durante 3 rondas acelera la tecnología.','La tecnología reduce el daño de eventos y catástrofes.'],contra:['Solo funciona con 3 o más votos Sí.','Pagas 3 unidades de agua o alimentos.']},
    ifPassed:'Si hay 3 o más votos Sí, cada uno paga 3 de agua o alimentos e investiga a mitad de costo durante 3 rondas.',
    ifFailed:'La investigación cuesta lo normal para todos.',
    yourGain:'Si pagas, investigas a mitad de costo y cuenta como aporte a la ONU (+3 puntos de cooperación, máximo 2 aportes).'}
];
const MOTION_TEXT_KEYS = ['question','debate','ifPassed','ifFailed','yourGain'];
// En el estado solo se guardan los campos base de cada moción; los textos explicativos se rehidratan al publicar.
function motionRecord_(m) {const out={id:m.id,name:m.name,kind:m.kind,cost:m.cost,effect:m.effect};if(m.riskEnvironmental)out.riskEnvironmental=true;return out;}
function explainMotion_(m) {
  const def=MOTIONS.find(function(x){return x.id===m.id;})||{};
  MOTION_TEXT_KEYS.forEach(function(k){if(def[k]!==undefined)m[k]=copy_(def[k]);});
  m.yourCost=def.cost||m.cost||'';m.rule=UN_RULE_TEXT;
  return m;
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('2080 · Los últimos días')
    .addMetaTag('viewport','width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function now_() { return Date.now(); }
// Fechas locales con Intl (funciona igual en Apps Script V8, Node y Deno). Las fechas se manejan como 'YYYY-MM-DD'.
function tzParts_(ms,tz) {
  const out={};
  new Intl.DateTimeFormat('en-CA',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})
    .formatToParts(new Date(ms)).forEach(function(x){if(x.type!=='literal')out[x.type]=Number(x.value);});
  if(out.hour===24)out.hour=0;
  return out;
}
function pad2_(n) { return (n<10?'0':'')+n; }
function localDate_(ms,tz) { const p=tzParts_(ms,tz); return p.year+'-'+pad2_(p.month)+'-'+pad2_(p.day); }
function localTime_(ms,tz) { const p=tzParts_(ms,tz); return {hour:p.hour,minute:p.minute}; }
function validDate_(ymd) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd||'')))return false;
  const d=String(ymd).split('-').map(Number);
  return new Date(Date.UTC(d[0],d[1]-1,d[2])).toISOString().slice(0,10)===ymd;
}
function addDays_(ymd,n) { const d=ymd.split('-').map(Number); return new Date(Date.UTC(d[0],d[1]-1,d[2]+n)).toISOString().slice(0,10); }
function daysBetween_(a,b) {
  const x=a.split('-').map(Number),y=b.split('-').map(Number);
  return Math.round((Date.UTC(y[0],y[1]-1,y[2])-Date.UTC(x[0],x[1]-1,x[2]))/86400000);
}
// Diferencia entre la hora local y UTC en ese instante, en ms.
function tzOffset_(ms,tz) { const p=tzParts_(ms,tz); return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-Math.floor(ms/1000)*1000; }
function zonedMidnight_(ymd,tz) {
  const d=ymd.split('-').map(Number),utc=Date.UTC(d[0],d[1]-1,d[2]);
  const first=utc-tzOffset_(utc,tz);
  // Segunda corrección por si el cambio de horario cae entre las dos horas.
  return utc-tzOffset_(first,tz);
}
function nextLocalMidnight_(ms,tz) { return zonedMidnight_(addDays_(localDate_(ms,tz),1),tz); }
function validTimeZone_(tz) { try{new Intl.DateTimeFormat('en-US',{timeZone:tz}).format(new Date(0));return true;}catch(e){return false;} }
function dateLabel_(ymd) { const d=ymd.split('-'); return d[2]+'/'+d[1]+'/'+d[0]; }
// Próximo 15 de diciembre posterior a hoy; si queda a más de DAILY_MAX_ROUNDS días, dos semanas desde hoy.
function defaultEndDate_(tz) {
  const today=localDate_(now_(),tz),year=Number(today.slice(0,4));
  let end=year+'-12-15';if(end<=today)end=(year+1)+'-12-15';
  return daysBetween_(today,end)<=DAILY_MAX_ROUNDS?end:addDays_(today,DAILY_DEFAULT_DAYS);
}
function isDaily_(s) { return !!s&&s.mode==='daily'; }
function roomTimeZone_(s) { return (s.config&&s.config.timeZone)||DEFAULT_TIME_ZONE; }
function unRound_(s) { return s.totalRounds<=4?(s.round===1):(s.round%3===0); }
// Plazos del día: la ronda cierra a medianoche local; en días de ONU la acción acaba DAILY_UN_HOURS horas antes.
function setDailyDeadlines_(s) {
  const t=now_();
  let dayEnd=nextLocalMidnight_(t,roomTimeZone_(s));
  if(s.gameEndsAt)dayEnd=Math.min(dayEnd,s.gameEndsAt);
  s.dayEndsAt=dayEnd;
  s.roundEndsAt=unRound_(s)?Math.max(t,dayEnd-DAILY_UN_HOURS*3600000):dayEnd;
}
// Cierre de la ONU en la partida diaria: DAILY_SUMMARY_HOURS antes de medianoche (23:00) para dejar ver el cierre
// y usar la Asamblea; si la sesión abre más tarde, vota hasta medianoche. Nunca antes de ahora.
function dailyUnEndsAt_(s) {
  const t=now_(),dayEnd=s.dayEndsAt||t,close=dayEnd-DAILY_SUMMARY_HOURS*3600000;
  return Math.max(t,t<close?close:dayEnd);
}
// Una ONU recién cerrada en la ronda actual (sus resultados se pueden repetir con la Asamblea).
function unClosedThisRound_(s) { return !!s.unBackup&&!!s.un&&!s.un.active&&s.un.openedRound===s.round; }
// Número de ronda del día de hoy (día 1 = día de inicio), nunca menor que la ronda siguiente.
function nextDailyRound_(s) {
  const day=s.startDate?daysBetween_(s.startDate,localDate_(now_(),roomTimeZone_(s)))+1:0;
  return Math.max(s.round+1,day);
}
function clamp_(n,min,max) { return Math.max(min,Math.min(max,n)); }
function int_(n,fallback) { const v=Number(n); return Number.isFinite(v)?Math.floor(v):fallback; }
function copy_(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
function role_(id) { return ROLES.find(function(r){return r.id===id;}); }
// Almacenamiento: el estado completo vive en un archivo JSON de Drive (fuente de verdad, sin el tope de 9 KB
// de PropertiesService) y se copia en CacheService en trozos de CHUNK caracteres para que los sondeos de
// cada 3 s lean sin bloqueo. La clave 'st_meta' se escribe al final para no mezclar versiones.
function roomCode_() {
  try{const c=cache_().get('room_code');if(c!==null)return c==='-'?'':c;}catch(e){}
  const code=PROP.getProperty(ROOM_KEY)||'';
  try{cache_().put('room_code',code||'-',CACHE_TTL);}catch(e){}
  return code;
}
function setRoomCode_(code) {
  if(code)PROP.setProperty(ROOM_KEY,code);else PROP.deleteProperty(ROOM_KEY);
  try{cache_().put('room_code',code||'-',CACHE_TTL);}catch(e){}
}
function stateFileId_() {
  try{const c=cache_().get('st_file');if(c)return c;}catch(e){}
  const id=PROP.getProperty(STATE_FILE_KEY)||'';
  if(id)try{cache_().put('st_file',id,CACHE_TTL);}catch(e){}
  return id;
}
function cacheMeta_() { try{return JSON.parse(cache_().get('st_meta')||'null');}catch(e){return null;} }
// Escapa lo no ASCII para que cada trozo pese en bytes lo mismo que en caracteres (límite de 100 KB por valor).
function cacheState_(version,json,fromSave) {
  try {
    const c=cache_(),prev=cacheMeta_();
    if(!fromSave&&prev&&int_(prev.v,0)>version)return;
    const ascii=json.replace(/[\u007f-\uffff]/g,function(ch){return '\\u'+('000'+ch.charCodeAt(0).toString(16)).slice(-4);});
    const n=Math.max(1,Math.ceil(ascii.length/CHUNK)),map={};
    for(let i=0;i<n;i++)map['st_'+version+'_'+i]=ascii.slice(i*CHUNK,(i+1)*CHUNK);
    c.putAll(map,CACHE_TTL);c.put('st_meta',JSON.stringify({v:version,n:n}),CACHE_TTL);
    if(prev&&prev.v!==version){const old=[];for(let i=0;i<prev.n;i++)old.push('st_'+prev.v+'_'+i);c.removeAll(old);}
  } catch(e) {
    console.error('No se pudo escribir el estado en caché: '+e);
    try{cache_().remove('st_meta');}catch(e2){}
  }
}
// Con locked=true (rutas que van a guardar) la caché solo vale si su versión coincide con STATE_VERSION;
// así una caché desfasada nunca sobrescribe Drive. Los sondeos (locked=false) no leen propiedades.
function readCachedJson_(locked) {
  try {
    const meta=cacheMeta_();if(!meta||!meta.n)return null;
    if(locked&&String(meta.v)!==PROP.getProperty(STATE_VERSION_KEY))return null;
    const keys=[];for(let i=0;i<meta.n;i++)keys.push('st_'+meta.v+'_'+i);
    const got=cache_().getAll(keys);
    if(!keys.every(function(k){return got[k]!=null;}))return null;
    return keys.map(function(k){return got[k];}).join('');
  } catch(e) {return null;}
}
function readState_(locked) {
  const cached=readCachedJson_(locked);
  if(cached)return normalize_(JSON.parse(cached));
  const id=stateFileId_();
  if(id) {
    const json=DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8');
    const s=JSON.parse(json);cacheState_(int_(s.version,0),json,false);
    return normalize_(s);
  }
  // Migración: estado antiguo guardado en PropertiesService.
  const old=PROP.getProperty(STATE_KEY);
  if(!old)return null;
  const s=JSON.parse(old);saveState_(s);PROP.deleteProperty(STATE_KEY);
  return normalize_(s);
}
function normalize_(s) {
  s.players=s.players||[]; s.offers=s.offers||[]; s.chats=s.chats||[];
  s.logs=s.logs||[]; s.notifs=s.notifs||[]; s.pairs=s.pairs||{};
  s.globalMods=s.globalMods||{}; s.config=s.config||{};
  if(s.catastrophe===undefined) s.catastrophe=null;
  s.players.forEach(function(p){
    if(p.scarceDeliveries===undefined) p.scarceDeliveries=0;
    if(p.marketBonusRound===undefined) p.marketBonusRound=0;
  });
  return s;
}
function saveState_(s) {
  s.version=(int_(s.version,0)||0)+1;
  const key=backupKey_(s),backup=!!key&&key!==s.lastBackup;if(backup)s.lastBackup=key;
  const json=JSON.stringify(s);
  let id=stateFileId_(),file=null;
  if(id)try{file=DriveApp.getFileById(id);}catch(e){console.error('No se encontró el archivo de estado '+id+'; se crea uno nuevo.');}
  if(file)file.setContent(json);
  else {id=DriveApp.createFile(STATE_FILE_NAME,json,'application/json').getId();PROP.setProperty(STATE_FILE_KEY,id);}
  PROP.setProperty(STATE_VERSION_KEY,String(s.version));
  try{cache_().put('st_file',id,CACHE_TTL);}catch(e){}
  cacheState_(s.version,json,true);
  if(backup)backup_(s,json);
}
// Respaldos: uno al empezar cada ronda y otro al terminar la partida, en la carpeta BACKUP_FOLDER_NAME.
function backupKey_(s) {
  if(s.phase==='finished')return 'fin';
  if(['action','un','summary'].indexOf(s.phase)>=0&&s.round>=1)return 'r'+s.round;
  return null;
}
function backupFolder_() {
  const id=PROP.getProperty(BACKUP_FOLDER_KEY);
  if(id)try{return DriveApp.getFolderById(id);}catch(e){}
  const it=DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
  const folder=it.hasNext()?it.next():DriveApp.createFolder(BACKUP_FOLDER_NAME);
  PROP.setProperty(BACKUP_FOLDER_KEY,folder.getId());
  return folder;
}
function backupFiles_(folder) {
  const out=[],it=folder.getFiles();
  while(it.hasNext()){const f=it.next();if(!f.isTrashed())out.push(f);}
  return out.sort(function(a,b){return b.getDateCreated().getTime()-a.getDateCreated().getTime()||(b.getName()<a.getName()?-1:1);});
}
function backup_(s,json) {
  try {
    const folder=backupFolder_();
    const name='respaldo-'+s.code+'-r'+(s.round||0)+(s.phase==='finished'?'-fin':'')+'-'+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')+'.json';
    folder.createFile(name,json,'application/json');
    backupFiles_(folder).slice(BACKUP_KEEP).forEach(function(f){f.setTrashed(true);});
  } catch(e) {console.error('No se pudo crear el respaldo: '+e);}
}
// Ejecutar desde el editor: lista los respaldos, del más reciente al más antiguo.
function listarRespaldos() {
  const list=backupFiles_(backupFolder_()).map(function(f){return {id:f.getId(),name:f.getName(),date:Utilities.formatDate(f.getDateCreated(),Session.getScriptTimeZone(),'yyyy-MM-dd HH:mm:ss')};});
  console.log(list.length?list.map(function(r){return r.date+'  '+r.name+'  '+r.id;}).join('\n'):'No hay respaldos.');
  return list;
}
// Ejecutar desde el editor: restaurarRespaldo() recupera el más reciente; restaurarRespaldo('id') uno concreto.
// La partida restaurada queda en pausa con el tiempo que le quedaba; el anfitrión la reanuda.
function restaurarRespaldo(fileId) {
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const file=fileId?DriveApp.getFileById(String(fileId)):(backupFiles_(backupFolder_())[0]||null);
    if(!file)throw new Error('No hay respaldos en la carpeta '+BACKUP_FOLDER_NAME+'.');
    const s=normalize_(JSON.parse(file.getBlob().getDataAsString('UTF-8')));
    const cur=readState_(true);s.version=Math.max(int_(s.version,0),cur?int_(cur.version,0):0);
    if(['action','un','summary'].indexOf(s.phase)>=0) {
      if(!s.paused) {
        const shift=Math.max(0,now_()-file.getDateCreated().getTime());
        if(s.roundEndsAt)s.roundEndsAt+=shift;if(s.summaryEndsAt)s.summaryEndsAt+=shift;if(s.un&&s.un.endsAt)s.un.endsAt+=shift;
        s.paused=true;s.pausedAt=now_();
      }
      notifyAll_(s,'Se restauró un respaldo de la ronda '+s.round+'. El anfitrión debe reanudar el reloj.','system');
    }
    saveState_(s);setRoomCode_(s.code);
    const msg='Respaldo restaurado: '+file.getName()+' (sala '+s.code+', ronda '+(s.round||0)+', fase '+s.phase+').';
    console.log(msg);return msg;
  } finally {lock.releaseLock();}
}
// Ejecutar desde el editor cuando nadie puede entrar a la sala activa (por ejemplo, una sala de prueba olvidada).
// Guarda una copia en la carpeta de respaldos, manda el archivo de estado a la papelera y libera el código,
// así Crear sala vuelve a funcionar. Para deshacerlo, restaurarRespaldo() recupera esa copia.
function cerrarSala() {
  // google.script.run puede llamar a cualquier función global: solo el dueño del proyecto (editor) puede cerrar la sala.
  const owner=Session.getEffectiveUser().getEmail();
  if(!owner||Session.getActiveUser().getEmail()!==owner) throw new Error('cerrarSala solo se puede ejecutar desde el editor de Apps Script.');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const code=roomCode_();let s=null;
    try{s=readState_(true);}catch(e){console.error('No se pudo leer el estado: '+e);}
    let saved='';
    if(s) {
      const name='respaldo-'+s.code+'-r'+(s.round||0)+'-cerrada-'+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')+'.json';
      backupFolder_().createFile(name,JSON.stringify(s),'application/json');saved=name;
    }
    const id=PROP.getProperty(STATE_FILE_KEY);
    if(id)try{DriveApp.getFileById(id).setTrashed(true);}catch(e){console.error('No se pudo mandar a la papelera el archivo '+id+': '+e);}
    [STATE_FILE_KEY,STATE_VERSION_KEY,STATE_KEY].forEach(function(k){PROP.deleteProperty(k);});
    setRoomCode_('');
    try {
      const c=cache_(),meta=cacheMeta_(),keys=['st_meta','st_file'];
      if(meta)for(let i=0;i<meta.n;i++)keys.push('st_'+meta.v+'_'+i);
      c.removeAll(keys);
    } catch(e) {}
    const msg=(code||s)?'Sala '+(code||(s&&s.code)||'')+' cerrada. Ya se puede crear una sala nueva.'+(saved?' Copia guardada en '+BACKUP_FOLDER_NAME+': '+saved+'.':''):'No había ninguna sala activa.';
    console.log(msg);return msg;
  } finally {lock.releaseLock();}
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
  if(s.logs.length>150) s.logs=s.logs.slice(0,150);
}
function notify_(s,audience,message,kind) {
  s.notifSeq=(s.notifSeq||0)+1;
  s.notifs.unshift({id:'n'+s.notifSeq+'_'+now_(),time:stamp_(),round:s.round||0,audience:audience||'all',kind:kind||'info',message:String(message).slice(0,400)});
  if(s.notifs.length>150) s.notifs=s.notifs.slice(0,150);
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
    actions:0,maxActions:3,ready:false,collapsed:false,abandoned:false,expelled:false,
    dealsCompleted:0,dealsBroken:0,legacyDeals:0,helps:0,unContributions:0,
    energySold:0,relocations:0,publications:0,
    assets:{energy:0,seeds:0},hiddenReserve:{water:0,food:0},
    modifiers:defaultModifiers_(),cooldowns:{},usedAbilities:{},
    forecasts:{},events:{},currentEvents:[],intel:{},
    publicActUsed:false,forced:false,ration:false,techProductionUsed:false,
    firstResearchUsed:false,energyUsed:false,trustFromDeals:0,helpTrustRound:0,
    communityHelpRound:0,inactiveRounds:0,lastActionRound:0,autopilot:false,
    deficitStreak:0,zeroTrustRounds:0,exposed:false,secretFloodUsed:false,
    scarceDeliveries:0,marketBonusRound:0,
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
  const mode=config.mode===undefined?(current.mode||'daily'):String(config.mode);
  if(mode!=='daily'&&mode!=='live'&&mode!=='continuous') throw new Error('El modo debe ser daily (diaria) o live (en vivo).');
  const randomRoles=config.randomRoles===undefined?!!current.randomRoles:!!config.randomRoles;
  if(mode==='daily') {
    const timeZone=config.timeZone===undefined?(current.timeZone||DEFAULT_TIME_ZONE):String(config.timeZone);
    if(!validTimeZone_(timeZone)) throw new Error('La zona horaria "'+timeZone+'" no es válida.');
    const endDate=config.endDate===undefined||config.endDate===''?((current.mode==='daily'&&current.endDate)||defaultEndDate_(timeZone)):String(config.endDate);
    if(!validDate_(endDate)) throw new Error('La fecha final debe tener el formato AAAA-MM-DD.');
    const totalRounds=daysBetween_(localDate_(now_(),timeZone),endDate);
    if(totalRounds<1||totalRounds>DAILY_MAX_ROUNDS) throw new Error('La fecha final debe ser posterior a hoy y como máximo dentro de '+DAILY_MAX_ROUNDS+' días.');
    return {mode:mode,totalRounds:totalRounds,randomRoles:randomRoles,roundMinutes:1440,endDate:endDate,timeZone:timeZone};
  }
  const totalRounds=config.totalRounds===undefined?((current.mode!=='daily'&&current.totalRounds)||3):Number(config.totalRounds);
  if(!Number.isInteger(totalRounds)||totalRounds<2||totalRounds>16) throw new Error('Las rondas deben ser un entero entre 2 y 16.');
  const fallback=mode==='continuous'?1440:25;
  const roundMinutes=config.roundMinutes===undefined?((mode===current.mode&&Number(current.roundMinutes))||fallback):Number(config.roundMinutes);
  if(!Number.isFinite(roundMinutes)||roundMinutes<=0||roundMinutes>2880) throw new Error('La duración debe ser un número positivo de minutos (máximo 2880).');
  if(mode==='continuous'&&(roundMinutes<360||roundMinutes>2880)) throw new Error('En modo continuo la ronda debe durar entre 6 y 48 horas.');
  return {mode:mode,totalRounds:totalRounds,randomRoles:randomRoles,roundMinutes:roundMinutes};
}
function randomAvailableRole_(s) {
  const free=ROLES.filter(function(r){return !s.players.some(function(p){return !p.expelled&&p.roleId===r.id;});});
  const pool=free.length?free:ROLES;
  return pool[Math.floor(Math.random()*pool.length)].id;
}

function createRoom(name,roleId,pin,config) {
  if(roomCode_()||readState_()) throw new Error('Ya existe una sala activa'+(roomCode_()?' (código '+roomCode_()+')':'')+'. Entra con ese código, tu nombre y tu PIN. Si nadie la usa, quien administra el proyecto puede cerrarla ejecutando cerrarSala en el editor de Apps Script.');
  if(!validPin_(pin)) throw new Error('El PIN debe tener entre 4 y 8 números.');
  name=cleanName_(name);
  const cfg=normalizeConfig_(config||{},{});
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if(roomCode_()||readState_(true)) throw new Error('Ya existe una sala activa.');
    const code=String(Math.floor(100000+Math.random()*900000));
    const s={
      code:code,version:0,phase:'lobby',round:0,totalRounds:cfg.totalRounds,mode:cfg.mode,
      config:cfg,roundEndsAt:0,summaryEndsAt:0,paused:false,pausedAt:0,
      crisis:20,players:[],offers:[],chats:[],logs:[],notifs:[],notifSeq:0,
      pairs:{},globalMods:{},un:{active:false,agenda:[],endsAt:0,results:[]},
      summary:null,result:null,offerSeq:0,unSeq:0,lastSummary:null,catastrophe:null
    };
    const chosen=cfg.randomRoles?randomAvailableRole_(s):String(roleId||'');
    if(!role_(chosen)) throw new Error('Selecciona un personaje válido.');
    const host=initialCountry_(makeId_('p'),name,chosen,pin,true);
    s.players.push(host);
    setRoomCode_(code);
    addLog_(s,'Sala creada. '+name+' es anfitrión y también gobierna un país.','system');
    notify_(s,host.id,'Sala '+code+' creada. Comparte el código con los demás países.','system');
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
    const s=readState_(true); if(!s||s.code!==roomCode_()) throw new Error('No hay una sala activa.');
    const existing=s.players.find(function(p){return !p.expelled&&p.name.toLowerCase()===name.toLowerCase();});
    if(existing) {
      if(String(existing.pin)!==String(pin)) throw new Error('Ese nombre ya está en uso o el PIN no coincide.');
      if(!s.config.randomRoles&&roleId&&String(roleId)!==existing.roleId) throw new Error('Para retomar este país debes elegir el mismo rol.');
      touch_(existing.id);saveState_(s);
      return {code:s.code,playerId:existing.id,state:publicState_(s,existing.id)};
    }
    if(s.phase!=='lobby') throw new Error('La partida ya comenzó; reconéctate con tu nombre y PIN.');
    const chosen=s.config.randomRoles?randomAvailableRole_(s):String(roleId||'');
    if(!role_(chosen)) throw new Error('Selecciona un personaje válido.');
    const freeRole=ROLES.some(function(r){return !s.players.some(function(p){return !p.expelled&&p.roleId===r.id;});});
    if(freeRole&&s.players.some(function(p){return !p.expelled&&p.roleId===chosen;})) throw new Error('Ese personaje ya fue elegido.');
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

// Public, session-free summary so the home screen can show the single active room's code.
function getRoomInfo() {
  const code=roomCode_();
  if(!code) return {active:false};
  const s=readState_();
  return {
    active:true,code:code,
    phase:s?s.phase:'',round:s?(s.round||0):0,totalRounds:s?(s.totalRounds||0):0,
    players:s?publicPlayers_(s).length:0,mode:s?(s.mode||''):'',
    endDate:s&&s.config&&s.config.endDate||'',timeZone:s&&s.config&&s.config.timeZone||'',
    startDate:s&&s.startDate||'',dayEndsAt:s&&s.dayEndsAt||0,gameEndsAt:s&&s.gameEndsAt||0
  };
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
function trustLocked_(s,p) {
  return s.offers.reduce(function(sum,o){return sum+(o.fromId===p.id&&o.guaranteeHeld?Number(o.guarantee)||0:0);},0);
}
function readyCount_(s) {
  // Todos los países vivos cuentan; los abandonados (piloto automático) terminan solos.
  const living=s.players.filter(function(p){return !p.collapsed&&!p.expelled;});
  return {done:living.filter(function(p){return p.ready||p.abandoned;}).length,total:living.length};
}
function catastropheDef_(id) {return CATASTROPHES.find(function(c){return c.id===id;})||null;}
function marketScarce_(s) {
  if(!s||s.phase==='lobby'||!s.round)return null;
  const c=s.catastrophe&&s.catastrophe.week===s.round?catastropheDef_(s.catastrophe.id):null;
  return c?c.scarce:'water';
}
function marketFor_(s) {
  const scarce=marketScarce_(s);if(!scarce)return null;
  const label=RES_NAME[scarce];
  return {scarce:scarce,label:label,week:s.round,
    bonusText:'Demanda de la semana: '+label+'. Si entregas '+label+' a otro país en un trato o regalo (más de lo que recibes de ese recurso) ganas +1 confianza una vez por semana y +2 puntos de cooperación por cada semana abastecida (máximo 2 semanas).'};
}
function publicCatastrophe_(s) {
  const c=s.catastrophe;if(!c)return null;const def=catastropheDef_(c.id);if(!def)return null;
  return {id:def.id,week:c.week,current:c.week===s.round,name:def.name,headline:def.headline,story:def.story,reality:def.reality,effect:def.effect,mitigation:def.mitigation,scarce:def.scarce,scarceLabel:RES_NAME[def.scarce]};
}
function deltaText_(delta) {
  return Object.keys(delta||{}).filter(function(k){return delta[k];}).map(function(k){
    return (delta[k]>0?'+':'−')+Math.abs(delta[k])+' '+(k==='population'?'población':RES_NAME[k]);
  });
}
function catastropheImpactFor_(s,p) {
  const c=s.catastrophe;if(!c||!c.impacts||!c.impacts[p.id])return null;
  const imp=c.impacts[p.id];
  return {week:c.week,delta:copy_(imp.delta||{}),mitigated:!!imp.mitigated,overcrowded:!!imp.overcrowded,details:deltaText_(imp.delta)};
}
function objectiveSpec_(s,p) {
  const all=publicPlayers_(s),n=all.length;
  function c(label,current,target,op) {op=op||'>=';return {label:label,current:current,target:target,op:op,met:op==='<='?current<=target:current>=target};}
  switch(p.roleId) {
    case 'agricultor':return [c('Alimentos',p.food,25),c('Población',p.population,14),c('Agua',p.water,12)];
    case 'medico':return [c('Población',p.population,15),c('Confianza',p.trust,7),c('Agua',p.water,15)];
    case 'cientifica':return [c('Tecnología',p.tech,5),c('Población',p.population,12),c('Países con tecnología 3 o más',all.filter(function(x){return x.tech>=3;}).length,Math.ceil(n/2))];
    case 'gobierno':return [c('Confianza',p.trust,9),c('Refugios',p.shelter,12),c('Población',p.population,12)];
    case 'empresario':return [c('Valor de reservas (agua×3 + alimentos×2 + refugios)',reserveValue_(p),90),c('Tecnología',p.tech,3),c('Créditos de energía vendidos',p.energySold,5)];
    case 'comunidad':return [c('Confianza',p.trust,7),c('Población',p.population,12),c('Ayudas a países en apuros',p.helps,4),c('Países colapsados',all.filter(function(x){return x.collapsed;}).length,0,'<=')];
    case 'desplazados':return [c('Población',p.population,12),c('Población dentro de la capacidad (refugios × 2)',p.population,p.shelter*2,'<='),c('Confianza',p.trust,5),c('Reubicaciones cumplidas',p.relocations,2)];
    case 'activista': {
      // Se muestra el índice que ve el jugador, pero cuenta el real (como en la puntuación).
      const shown=s.round>=4?Math.max(0,s.crisis-15):s.crisis;
      return [{label:'Índice de crisis (cuenta el real)',current:shown,target:45,op:'<=',met:s.crisis<=45,note:'Desde la ronda 4 la cifra oficial puede ocultar hasta 15 puntos.'},c('Confianza',p.trust,6),c('Población',p.population,10)];
    }
    case 'militar':return [c('Refugios',p.shelter,14),c('Alimentos',p.food,20),c('Agua',p.water,15)];
    case 'periodista':return [c('Confianza',p.trust,8),c('Publicaciones',p.publications,2),c('Población',p.population,10)];
    default:return [];
  }
}
function missionFor_(s,p) {
  const conditions=objectiveSpec_(s,p),total=conditions.length;
  const met=conditions.filter(function(x){return x.met;}).length;
  const text=MISSION_TEXT[p.roleId]||{title:role_(p.roleId).name,briefing:''};
  return {title:text.title,briefing:text.briefing,objective:role_(p.roleId).objective,conditions:conditions,met:met,total:total,
    points:{max:20,each:total?Math.round(20/total*10)/10:0,current:total?Math.round(20*met/total):0,
      note:'Cada condición cumplida al final suma su parte de los 20 puntos de objetivo. Cumplirlas todas da además 30 de legado. Si el mundo colapsa, el objetivo no puntúa.'}};
}
// Cierre de población de un país. Muta p; populationOutlook_ la ejecuta sobre una copia para proyectar.
function settlePopulation_(s,p) {
  const reasons=[];const before={population:p.population,trust:p.trust};
  let waterNeed=projectedNeed_(p,'water'),foodNeed=projectedNeed_(p,'food');
  if(s.globalMods.coordinatedUntil>=s.round){waterNeed=Math.max(0,waterNeed-1);foodNeed=Math.max(0,foodNeed-1);}
  const waterPaid=Math.min(p.water,waterNeed),foodPaid=Math.min(p.food,foodNeed);
  p.water-=waterPaid;p.food-=foodPaid;
  consumeHidden_(p,'water',waterPaid);consumeHidden_(p,'food',foodPaid);
  reasons.push('Consumo: '+waterNeed+' de agua y '+foodNeed+' alimentos.');
  const deficit=(waterNeed-waterPaid)+(foodNeed-foodPaid);let lost=0,prevented=0;
  if(deficit>0){const loss=losePopulation_(p,deficit,'hunger');lost+=loss.lost;prevented+=loss.prevented;changeTrust_(p,p.deficitStreak>0?-2:-1);p.deficitStreak++;reasons.push('Faltan '+deficit+' unidades: −'+loss.lost+' población por hambre y baja la confianza.');}
  else p.deficitStreak=0;
  const capacity=p.shelter*2;let overcrowded=false;
  if(p.population>capacity) {
    overcrowded=true;const excess=p.population-capacity;
    if(s.globalMods.quotaProtected&&s.globalMods.quotaProtected[p.id]>=s.round)reasons.push('Hacinamiento: '+excess+' personas sin refugio, protegidas por las Cuotas de acogida.');
    else {const loss=losePopulation_(p,Math.max(1,Math.ceil(excess/2)),'overcrowding');lost+=loss.lost;prevented+=loss.prevented;changeTrust_(p,-1);reasons.push('Hacinamiento: '+excess+' personas sin refugio, −'+loss.lost+' población y −1 confianza.');}
  }
  let growth=0;
  if(deficit===0&&p.population<capacity&&p.trust>=4) {
    const surplus=p.water>=p.population/2&&p.food>=p.population/2;
    const wanted=(p.trust>=8?2:1)+(surplus?1:0);
    growth=Math.min(wanted,capacity-p.population);p.population+=growth;if(growth)changeTrust_(p,1);
    reasons.push('Crecimiento +'+growth+' (confianza '+before.trust+(surplus?', excedente de agua y alimentos':'')+(growth<wanted?', limitado por tus refugios':'')+').');
  } else if(deficit>0)reasons.push('Sin crecimiento: hay déficit.');
  else if(p.population>=capacity)reasons.push('Sin crecimiento: tus refugios están llenos (capacidad '+capacity+'). Construye refugios.');
  else reasons.push('Sin crecimiento: necesitas confianza 4 o más.');
  if(p.trust<=2){const loss=losePopulation_(p,1,'unrest');lost+=loss.lost;prevented+=loss.prevented;reasons.push('Disturbios por confianza 2 o menos: −'+loss.lost+' población.');}
  if(p.trust===0)p.zeroTrustRounds=(p.zeroTrustRounds||0)+1;else p.zeroTrustRounds=0;
  return {before:before,waterNeed:waterNeed,waterPaid:waterPaid,foodNeed:foodNeed,foodPaid:foodPaid,deficit:deficit,lost:lost,prevented:prevented,overcrowded:overcrowded,growth:growth,capacity:capacity,reasons:reasons};
}
function populationOutlook_(s,p) {
  const capacity=p.shelter*2;
  const out={capacity:capacity,free:Math.max(0,capacity-p.population),projectedGrowth:0,projectedLoss:0,reasons:[]};
  if(p.collapsed||s.phase==='lobby'||s.phase==='finished')return out;
  const sim=settlePopulation_(s,copy_(p));
  out.projectedGrowth=sim.growth;out.projectedLoss=sim.lost;out.reasons=sim.reasons;
  return out;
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
    intel:copy_(me.intel),currentEvents:copy_(me.currentEvents||[]),
    trustLocked:trustLocked_(s,me),mission:missionFor_(s,me),populationOutlook:populationOutlook_(s,me),
    catastropheImpact:catastropheImpactFor_(s,me)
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
    const out=copy_(m);delete out.votes;return explainMotion_(out);
  });
  const canVeto=me.roleId==='activista'&&!me.usedAbilities.veto&&un.active&&agenda.some(function(m){return m.riskEnvironmental&&!m.vetoed;});
  const result=s.result?copy_(s.result):null;
  return {
    code:s.code,version:s.version,phase:s.phase,round:s.round,totalRounds:s.totalRounds,mode:s.mode,
    roundEndsAt:s.roundEndsAt||0,summaryEndsAt:s.summaryEndsAt||0,dayEndsAt:s.dayEndsAt||0,gameEndsAt:s.gameEndsAt||0,startDate:s.startDate||'',
    paused:!!s.paused,crisis:canReal?s.crisis:null,
    crisisOfficial:s.round>=4&&!canReal?Math.max(0,s.crisis-15):s.crisis,
    isHost:!!me.isHost,config:copy_(s.config),own:own,players:publicPlayers_(s).map(function(p){return publicPlayer_(s,p);}),globalResources:globalResources_(s),
    offers:offers,chats:chats,
    un:{active:!!un.active,extraordinary:!!un.extraordinary,agenda:agenda,endsAt:un.endsAt||0,voted:agenda.filter(function(m){return !m.vetoed;}).every(function(m){return !!votes[m.id];}),votesOwn:votes,results:copy_(un.results||[]),canVeto:canVeto,canAssembly:me.roleId==='comunidad'&&!me.usedAbilities.assembly&&s.phase==='summary'&&!!s.unBackup&&s.un.openedRound===s.round,rules:copy_(UN_RULES)},
    catastrophe:publicCatastrophe_(s),market:marketFor_(s),readyCount:readyCount_(s),
    logs:s.logs.slice(0,100).map(function(l){return copy_(l);}),
    notifications:s.notifs.filter(function(n){return n.audience==='all'||n.audience===me.id;}).slice(0,60).map(function(n){return {id:n.id,time:n.time,round:n.round,kind:n.kind,message:n.message};}),
    summary:s.summary?copy_(s.summary):null,lastSummary:s.lastSummary?copy_(s.lastSummary):null,result:result
  };
}

// Sondeo de cada 3 s: lee la caché sin bloqueo y no escribe. Solo toma el bloqueo y guarda si venció un plazo.
function getGameState(code,playerId,pin) {
  assertCode_(code);
  let s=readState_();if(!s)throw new Error('No hay una sala activa.');
  let me=session_(s,playerId,pin);touch_(me.id);
  if(needsAdvance_(s)) {
    // Otro sondeo ya está avanzando: se devuelve lo leído y el cambio llega en el siguiente sondeo.
    const lock=LockService.getScriptLock();if(!lock.tryLock(500))return publicState_(s,me.id);
    try {
      s=readState_(true);if(!s)throw new Error('No hay una sala activa.');
      me=session_(s,playerId,pin);advanceSave_(s);
    } finally {lock.releaseLock();}
  }
  return publicState_(s,me.id);
}
// Refleja las condiciones de advance_: true solo si hay algo que avanzar (plazo vencido, todos listos o votos completos).
function needsAdvance_(s) {
  if(!s||s.phase==='lobby'||s.phase==='finished')return false;
  if(s.crisis>=100)return true;
  if(s.paused)return false;
  const t=now_();
  // En la partida diaria solo el reloj avanza las fases; Terminar ronda y los votos completos no adelantan nada.
  const daily=isDaily_(s);
  if(s.phase==='action')return (!daily&&allReady_(s))||t>=(s.roundEndsAt||0);
  if(s.phase==='un')return (!daily&&allVotes_(s))||t>=((s.un&&s.un.endsAt)||0);
  if(s.phase==='summary')return (!daily&&allReady_(s))||t>=(s.summaryEndsAt||0);
  return false;
}
// Avanza y guarda solo si el estado cambió. Llamar con el bloqueo tomado.
function advanceSave_(s) {
  const before=JSON.stringify(s);
  advance_(s);
  if(s.crisis>=100&&s.phase!=='finished'&&s.phase!=='lobby')finishGame_(s,'Colapso global');
  const changed=JSON.stringify(s)!==before;
  if(changed)saveState_(s);
  return changed;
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
    if(def.gain.population&&p.population>p.shelter*2)details.push('aviso: '+(p.population-p.shelter*2)+' personas sin refugio, habrá hacinamiento al cierre');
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
function catastropheAmount_(s,base) {
  let amount=Math.ceil(base*crisisMultiplier_(s));
  if(s.globalMods.geoUntil>=s.round)amount=Math.ceil(amount*(s.globalMods.geoMode==='half'?0.5:1.5));
  if(s.globalMods.eventShieldUntil>=s.round)amount-=1;
  return Math.max(0,amount);
}
function catastropheMitigated_(p,def) {const m=def.mitigate;return !!(m&&Number(p[m.stat]||0)>=m.min);}
function applyCatastrophe_(s) {
  if(s.round<2){s.catastrophe=null;return;}
  // La semana 1 es de calma; desde la 2 hay una catástrofe global distinta de la anterior.
  const previous=s.catastrophe&&s.catastrophe.id;
  const pool=CATASTROPHES.filter(function(c){return c.id!==previous;});
  const def=pool[Math.floor(Math.random()*pool.length)];
  s.catastrophe={id:def.id,week:s.round,impacts:{}};
  if(def.crisis)s.crisis=clamp_(s.crisis+def.crisis,0,100);
  s.players.forEach(function(p){
    if(p.collapsed||p.expelled)return;
    const mitigated=catastropheMitigated_(p,def);const delta={};
    Object.keys(def.damage||{}).forEach(function(key){
      let amount=catastropheAmount_(s,def.damage[key]);
      if(mitigated)amount=Math.max(0,amount-def.mitigate.reduce);
      if(!amount)return;
      if(key==='population'){const loss=losePopulation_(p,amount,'epidemic');if(loss.lost)delta.population=-loss.lost;}
      else if(key==='trust'){const applied=changeTrust_(p,-amount);if(applied)delta.trust=applied;}
      else {const before=p[key];p[key]=Math.max(0,p[key]-amount);const lost=before-p[key];if(key==='water'||key==='food')consumeHidden_(p,key,lost);if(lost)delta[key]=-lost;}
    });
    Object.keys(def.gain||{}).forEach(function(key){p[key]=Math.max(0,p[key]+def.gain[key]);delta[key]=(delta[key]||0)+def.gain[key];});
    const impact={delta:delta,mitigated:mitigated};
    if(p.population>p.shelter*2)impact.overcrowded=true;
    s.catastrophe.impacts[p.id]=impact;
    if(p.population<=0)collapse_(s,p,'La catástrofe '+def.name+' acabó con su población.');
  });
  notifyAll_(s,'Catástrofe de la semana '+s.round+': '+def.headline+'. '+def.effect,'catastrophe');
  addLog_(s,'Catástrofe semanal: '+def.name+'. '+def.effect,'catastrophe');
}
function startRound_(s,round) {
  s.round=round;s.phase='action';s.summary=null;s.summaryEndsAt=0;s.paused=false;s.pausedAt=0;s.unBackup=null;
  s.un={active:false,agenda:[],endsAt:0,results:[],votes:{}};
  s.players.forEach(function(p){
    if(p.expelled)return;
    p.actions=0;p.maxActions=3;p.ready=false;p.publicActUsed=false;p.forced=false;p.ration=false;
    p.techProductionUsed=false;p.energyUsed=false;p.trustFromDeals=0;p.helpTrustRound=0;p.communityHelpRound=0;
    p.autopilot=false;p.currentEvents=[];
    ensureEvents_(s,p);
  });
  applyPassives_(s);applyRoundEvents_(s);applyCatastrophe_(s);
  if(isDaily_(s)) {
    setDailyDeadlines_(s);
    notifyAll_(s,'Comienza la ronda '+s.round+' de '+s.totalRounds+' (día '+dateLabel_(localDate_(now_(),roomTimeZone_(s)))+').','round');
  } else {
    s.roundEndsAt=now_()+Math.round(s.config.roundMinutes*60000);
    notifyAll_(s,'Comienza la ronda '+s.round+' de '+s.totalRounds+'.','round');
  }
  addLog_(s,'Comienza la ronda '+s.round+'.','round');
  if(checkGlobalCollapse_(s))finishGame_(s,'Colapso global');
}

function startGame_(s) {
  if(isDaily_(s)) {
    // Las rondas se cuentan desde el día de inicio: 1 ronda por día hasta la medianoche anterior a la fecha final.
    const tz=roomTimeZone_(s),today=localDate_(now_(),tz),endDate=s.config.endDate;
    const total=validDate_(endDate)?daysBetween_(today,endDate):0;
    if(total<1)throw new Error('La fecha final ya llegó: elige en la configuración una fecha posterior a hoy.');
    if(total>DAILY_MAX_ROUNDS)throw new Error('La fecha final debe estar como máximo dentro de '+DAILY_MAX_ROUNDS+' días.');
    s.config.totalRounds=total;s.totalRounds=total;s.startDate=today;s.gameEndsAt=zonedMidnight_(endDate,tz);s.dayEndsAt=0;
  }
  s.phase='action';s.round=0;s.crisis=20;s.result=null;s.summary=null;s.globalMods={};s.pairs={};s.offers=[];s.chats=[];s.catastrophe=null;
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
// "Terminar ronda": la fase cierra en cuanto todos los países vivos (no colapsados ni expulsados) terminan.
// Los países abandonados (piloto automático) cuentan como terminados para no bloquear al resto.
function allReady_(s) {
  const present=s.players.filter(function(p){return !p.collapsed&&!p.expelled&&!p.abandoned;});
  const count=readyCount_(s);
  return present.length>0&&count.done===count.total;
}
function unDuration_(s) {return (s.mode==='continuous'?360:3)*60000;}
function summaryDuration_(s) {return isDaily_(s)?0:(s.mode==='continuous'?5:0.2)*60000;}
function openUN_(s,extraordinary,chosenMotion) {
  if(s.phase!=='action')return;
  const pool=MOTIONS.slice();const agenda=[];
  while(agenda.length<3&&pool.length){const i=Math.floor(Math.random()*pool.length);agenda.push(motionRecord_(pool.splice(i,1)[0]));}
  if(s.players.some(function(p){return !p.expelled&&!p.collapsed&&p.roleId==='desplazados';})&&!agenda.some(function(m){return m.id==='quotas';})) agenda[2]=motionRecord_(MOTIONS.find(function(m){return m.id==='quotas';}));
  if(chosenMotion){const chosen=MOTIONS.find(function(m){return m.id===chosenMotion;});if(chosen&&!agenda.some(function(m){return m.id===chosen.id;}))agenda[0]=motionRecord_(chosen);}
  agenda.forEach(function(m){m.vetoed=false;});
  s.unSeq=(s.unSeq||0)+1;
  s.phase='un';
  s.un={id:'un'+s.unSeq,active:true,extraordinary:!!extraordinary,agenda:agenda,endsAt:isDaily_(s)?dailyUnEndsAt_(s):now_()+unDuration_(s),votes:{},results:[],openedRound:s.round};
  prefillAbsentVotes_(s);
  notifyAll_(s,'Se abre una sesión '+(extraordinary?'extraordinaria ':'')+'de la ONU con 3 mociones. Vota antes del cierre.','un');
  addLog_(s,'Se abre la ONU: '+agenda.map(function(m){return m.name;}).join(', ')+'.','un');
}
function prefillAbsentVotes_(s) {
  // Los países abandonados se abstienen automáticamente; esas papeletas no cuentan para el quórum.
  s.un.auto={};
  s.players.forEach(function(p){if(p.abandoned&&!p.collapsed&&!p.expelled){s.un.votes[p.id]={};s.un.agenda.forEach(function(m){s.un.votes[p.id][m.id]='abstain';});s.un.auto[p.id]=true;}});
}
function allVotes_(s) {
  if(!s.un||!s.un.active)return false;
  const eligible=votingPlayers_(s);if(!eligible.length)return true;
  return eligible.every(function(p){return s.un.votes[p.id]&&s.un.agenda.filter(function(m){return !m.vetoed;}).every(function(m){return !!s.un.votes[p.id][m.id];});});
}
function advance_(s) {
  if(!s||s.paused||s.phase==='lobby'||s.phase==='finished')return;
  let guard=0;
  const daily=isDaily_(s);
  while(guard++<4&&!s.paused&&s.phase!=='finished') {
    const time=now_();
    if(s.phase==='action') {
      if((daily||!allReady_(s))&&time<(s.roundEndsAt||0))break;
      if(unRound_(s)){openUN_(s,false);continue;}
      closeRound_(s);continue;
    }
    if(s.phase==='un') {
      if((daily||!allVotes_(s))&&time<(s.un.endsAt||0))break;
      closeUN_(s);if(s.phase==='un')closeRound_(s);continue;
    }
    if(s.phase==='summary') {
      if((daily||!allReady_(s))&&time<(s.summaryEndsAt||0))break;
      if(daily) {
        const next=nextDailyRound_(s);
        if(next>s.totalRounds||(s.gameEndsAt&&time>=s.gameEndsAt)){finishGame_(s,'Final de la fecha prevista');continue;}
        const skipped=next-s.round-1;
        if(skipped>0)addLog_(s,skipped===1?'Se saltó 1 ronda por falta de cierre.':'Se saltaron '+skipped+' rondas por falta de cierre.','system');
        startRound_(s,next);
      }
      else if(s.round>=s.totalRounds)finishGame_(s,'Final de las rondas previstas');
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
  s.phase='finished';s.roundEndsAt=0;s.summaryEndsAt=0;s.paused=false;s.un.active=false;s.unBackup=null;
  s.offers.forEach(function(o){if(o.status==='pending'||o.status==='accepted')o.status='cancelled';});
  const ps=publicPlayers_(s);
  const results=ps.map(function(p){return buildResult_(s,p,globalCollapse);});
  const cleanWorld=!results.some(function(r){return r.level==='collapsed';});
  const order=ps.slice().sort(function(a,b){return legacyOf_(b)-legacyOf_(a)||a.name.localeCompare(b.name);});
  const positionOf={};order.forEach(function(p,i){positionOf[p.id]=i+1;});
  results.forEach(function(r){
    const p=player_(s,r.id);
    const points=sessionPointsFor_(s,p,globalCollapse,positionOf[r.id],cleanWorld);
    r.legacyOf=Math.round(legacyOf_(p)*100)/100;
    r.position=positionOf[r.id];
    r.sessionPoints=points.points;
    r.leaguePoints=points.points;
    r.sessionBreakdown=points;
  });
  const ranking=results.slice().sort(compareLeague_);
  const champion=ranking[0]||null;
  results.forEach(function(r){r.champion=!!(champion&&r.id===champion.id);});
  const prosperous=results.filter(function(r){return r.level==='prosperous';});
  let leader=null;
  if(prosperous.length)leader=prosperous.slice().sort(compareResults_)[0];
  if(leader){leader.level='leader';leader.levelName='Líder';}
  let distinguished=null;
  if(!leader&&!globalCollapse){const survivors=results.filter(function(r){return r.level==='survivor';});if(survivors.length)distinguished=survivors.slice().sort(compareResults_)[0].id;}
  results.forEach(function(r){r.distinguished=r.id===distinguished;const p=player_(s,r.id);if(p)p.result=copy_(r);});
  s.result={reason:reason,globalCollapse:globalCollapse,leaderId:leader?leader.id:null,distinguishedId:distinguished,championId:champion?champion.id:null,championName:champion?champion.name:null,championPoints:champion?champion.leaguePoints:0,players:results,scoring:{sessionWeight:1,formula:'Reglamento liga v1.2 seccion 4'}};
  addLog_(s,'Fin de la partida: '+reason+'. Campeón: '+(champion?champion.name:'sin campeón')+'.','system');
  notifyAll_(s,'Partida terminada: '+reason+'. Campeón: '+(champion?champion.name:'sin campeón')+'.','finished');
}
function compareResults_(a,b) {
  return b.legacy-a.legacy||b.trust-a.trust||b.population-a.population||b.dealsCompleted-a.dealsCompleted||a.name.localeCompare(b.name);
}
function objectiveConditions_(s,p) {
  // Fuente única de los umbrales: objectiveSpec_ (también alimenta la vista de misión).
  return objectiveSpec_(s,p).map(function(c){return c.met;});
}
function objectiveMet_(s,p) {
  const conditions=objectiveConditions_(s,p);
  return conditions.length>0&&conditions.every(function(ok){return ok;});
}
function objectiveProgress_(s,p) {
  const conditions=objectiveConditions_(s,p);
  const met=conditions.filter(function(ok){return ok;}).length;
  return {met:met,total:conditions.length,ratio:conditions.length?met/conditions.length:0};
}
function legacyOf_(p) {
  return 5*p.population+3*p.trust+4*p.tech+(3*p.water+2*p.food+p.shelter)/10;
}
function sessionPointsFor_(s,p,globalCollapse,position,cleanWorld) {
  const collapsed=!!(p.collapsed||p.population<=0);
  const survival=collapsed?0:10;
  const progress=objectiveProgress_(s,p);
  const objective=globalCollapse?0:Math.round(20*progress.ratio);
  const market=2*Math.min(Number(p.scarceDeliveries)||0,2);
  const rawCooperation=2*Math.min(Number(p.dealsCompleted)||0,4)+3*Math.min(Number(p.helps)||0,2)+3*Math.min(Number(p.unContributions)||0,2)+market;
  const brokenPenalty=3*(Number(p.dealsBroken)||0);
  const cooperation=Math.max(0,rawCooperation-brokenPenalty);
  const worldBonus=cleanWorld?5:0;
  const positionBonus=position===1?10:position===2?5:0;
  const weight=1;
  const subtotal=survival+objective+cooperation+worldBonus+positionBonus;
  return {survival:survival,objective:objective,objectiveMet:progress.met,objectiveTotal:progress.total,cooperation:cooperation,cooperationRaw:rawCooperation,market:market,brokenPenalty:brokenPenalty,worldBonus:worldBonus,position:positionBonus,weight:weight,points:Math.round(subtotal*weight*100)/100};
}
function compareLeague_(a,b) {
  return (b.leaguePoints-a.leaguePoints)||(b.sessionBreakdown.cooperation-a.sessionBreakdown.cooperation)||(a.dealsBroken-b.dealsBroken)||(b.legacy-a.legacy)||a.name.localeCompare(b.name);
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
    const r=settlePopulation_(s,p);
    const before=r.before,waterNeed=r.waterNeed,waterPaid=r.waterPaid,foodNeed=r.foodNeed,foodPaid=r.foodPaid;
    if(p.population<=0)collapse_(s,p,'Su población llegó a cero.');
    else if(p.zeroTrustRounds>=2)collapse_(s,p,'Permaneció dos rondas con confianza cero.');
    rows.push({id:p.id,name:p.name,populationBefore:before.population,population:p.population,populationLost:r.lost,populationPrevented:r.prevented,trustBefore:before.trust,trust:p.trust,growth:r.growth,deficit:r.deficit,waterNeed:waterNeed,waterPaid:waterPaid,foodNeed:foodNeed,foodPaid:foodPaid,overcrowded:r.overcrowded,capacity:p.shelter*2,collapsed:p.collapsed});
    notify_(s,p.id,'Cierre de ronda '+closedRound+': consumo '+waterPaid+'/'+waterNeed+' agua y '+foodPaid+'/'+foodNeed+' alimentos; población '+before.population+' → '+p.population+'.','round');
  });
  s.offers.forEach(function(o){if(o.status==='pending'&&((o.kind==='immediate'||o.kind==='gift')||o.dueRound<=closedRound))o.status='expired';});
  s.crisis=clamp_(s.crisis+4,0,100);
  s.summary={round:closedRound,crisis:s.round>=4?Math.max(0,s.crisis-15):s.crisis,players:rows};
  s.lastSummary=copy_(s.summary);
  addLog_(s,'Cierre de la ronda '+closedRound+': consumo, población, confianza y tratos resueltos. Crisis +4.','round');
  notifyAll_(s,'Cierre de la ronda '+closedRound+'. El resumen ya está disponible.','round');
  const global=checkGlobalCollapse_(s);
  if(global){finishGame_(s,'Colapso global');return;}
  // Partida diaria: tras una ONU el cierre queda visible hasta medianoche (ventana de la Asamblea); si no, la ronda
  // siguiente empieza al momento y la partida termina al llegar la fecha final.
  const dailyWindow=isDaily_(s)&&unClosedThisRound_(s)&&now_()<(s.dayEndsAt||0);
  if(isDaily_(s)) {
    if(!dailyWindow&&((s.gameEndsAt&&now_()>=s.gameEndsAt)||nextDailyRound_(s)>s.totalRounds)){finishGame_(s,'Final de la fecha prevista');return;}
  } else if(closedRound>=s.totalRounds){finishGame_(s,'Final de las rondas previstas');return;}
  s.phase='summary';s.summaryEndsAt=dailyWindow?s.dayEndsAt:now_()+summaryDuration_(s);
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
  if(p.assets.energy<1)throw new Error('No tienes créditos de energía.');p.assets.energy-=1;p.energyUsed=true;p.maxActions+=1;
  notify_(s,p.id,'Crédito de energía utilizado: tienes '+(p.maxActions-p.actions)+' acciones esta ronda.','ability');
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
  raw=raw||{};const out={water:0,food:0,shelter:0,energy:0,seeds:0,trust:0,population:0};
  TERM_KEYS.concat(['population']).forEach(function(k){if(raw[k]===undefined)return;const n=Number(raw[k]);if(!Number.isInteger(n)||n<0||n>100000)throw new Error('Cantidad inválida en la oferta.');out[k]=n;});
  if(out.trust>TRUST_TRADE_MAX)throw new Error('Un aval de confianza admite como máximo '+TRUST_TRADE_MAX+' puntos por lado.');
  if(raw.service!==undefined)out.service=String(raw.service||'');
  if(raw.serviceResource!==undefined)out.serviceResource=String(raw.serviceResource||'');
  return out;
}
function termsTotal_(t) {return TERM_KEYS.concat(['population']).reduce(function(n,k){return n+(t[k]||0);},0);}
function availableTerm_(p,k) {return k==='energy'||k==='seeds'?(p.assets[k]||0):Number(p[k]||0);}
function validateTerms_(p,t,allowPopulation) {
  TRADE_KEYS.forEach(function(k){if(t[k]>availableTerm_(p,k))throw new Error('No tienes suficiente '+RES_NAME[k]+' para esta oferta.');});
  // La confianza retenida como garantía ya está descontada de p.trust, así que cuenta como gastada.
  if(t.trust){if(t.trust>TRUST_TRADE_MAX)throw new Error('Un aval de confianza admite como máximo '+TRUST_TRADE_MAX+' puntos por lado.');if(p.trust-t.trust<1)throw new Error('Debes conservar al menos 1 de confianza después de dar un aval.');}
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
  if(kind==='gift')TERM_KEYS.concat(['population']).forEach(function(k){receive[k]=0;});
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
function moveTerms_(from,to,t) {TERM_KEYS.concat(['population']).forEach(function(k){const n=t[k]||0;if(!n)return;if(k==='energy'||k==='seeds'){from.assets[k]-=n;to.assets[k]=(to.assets[k]||0)+n;}else if(k==='trust'){/* Transferencia voluntaria: no es una pérdida, sin el doble del Gobierno. */from.trust=clamp_(from.trust-n,0,10);to.trust=clamp_(to.trust+n,0,10);}else{from[k]-=n;to[k]+=n;if(k==='water'||k==='food')consumeHidden_(from,k,n);}});}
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
  // Nueva ruta comercial: el primer trato de una pareja en la partida da +1 confianza extra (dentro del tope de 2 por ronda).
  if(s.pairs[key]===1){[from,to].forEach(function(p){if(p.trustFromDeals<2){changeTrust_(p,1);p.trustFromDeals++;}});}
}
function rewardMarket_(s,o,from,to) {
  if(['immediate','deferred','gift'].indexOf(o.kind)<0)return;
  const scarce=marketScarce_(s);if(!scarce)return;
  const net=(o.give[scarce]||0)-(o.receive[scarce]||0);
  const deliverer=net>0?from:net<0?to:null;
  if(!deliverer||deliverer.marketBonusRound===s.round)return;
  deliverer.marketBonusRound=s.round;deliverer.scarceDeliveries=(deliverer.scarceDeliveries||0)+1;
  changeTrust_(deliverer,1);
  notify_(s,deliverer.id,'Mercado de la semana: entregaste '+RES_NAME[scarce]+', el recurso más buscado. +1 confianza y una entrega escasa para tu puntaje de cooperación.','trade');
}
function rewardGift_(s,from,to,terms,lowTrust) {
  if(!termsTotal_(terms))return;
  if(to.helpTrustRound>=s.round){} // Marcador obsoleto de estados antiguos; no afecta la validación.
  const needy=projectedLow_(s,to)||(terms.trust>0&&!!lowTrust);
  if(needy&&from.helpTrustRound<1){changeTrust_(from,1);from.helpTrustRound++;from.helps++;}
  if(from.roleId==='comunidad'&&from.communityHelpRound<1){changeTrust_(from,1);from.communityHelpRound++;if(!needy)from.helps++;}
}
function completeOffer_(s,o) {
  const from=player_(s,o.fromId),to=player_(s,o.toId);if(!from||!to||from.collapsed||to.collapsed)throw new Error('Uno de los países no puede completar el trato.');
  if(sanctionBlocks_(s,from.id,to.id))throw new Error('Una sanción vigente bloquea este trato.');
  validateTerms_(from,o.give,o.kind==='relocation');validateTerms_(to,o.receive,false);
  validateService_(s,from,to,o.give);validateService_(s,to,from,o.receive);
  const lowTrust=to.trust<=3;
  moveTerms_(from,to,o.give);moveTerms_(to,from,o.receive);
  performService_(s,from,to,o.give);performService_(s,to,from,o.receive);
  if(o.give.energy)from.energySold+=o.give.energy;
  if(o.receive.energy)to.energySold+=o.receive.energy;
  if(o.give.seeds)to.modifiers.seedsUntil=Math.max(to.modifiers.seedsUntil,s.round+2);
  if(o.receive.seeds)from.modifiers.seedsUntil=Math.max(from.modifiers.seedsUntil,s.round+2);
  if(o.kind==='relocation'){from.relocations++;to.relocations++;if(o.give.population>=6){changeTrust_(from,2);changeTrust_(to,2);}if(to.population>to.shelter*2)notify_(s,to.id,'Aviso: tras la reubicación tienes '+(to.population-to.shelter*2)+' personas sin refugio; habrá hacinamiento al cierre si no construyes.','danger');}
  if(o.guaranteeHeld){changeTrust_(from,o.guarantee);o.guaranteeHeld=false;}
  o.status='completed';o.completedRound=s.round;rewardDeal_(s,from,to);
  if(o.kind==='gift')rewardGift_(s,from,to,o.give,lowTrust);
  rewardMarket_(s,o,from,to);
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
  // Quórum: solo papeletas reales emitidas por jugadores, contadas antes de rellenar abstenciones automáticas.
  const auto=s.un.auto||{};
  const realBallots={};
  agenda.forEach(function(m){realBallots[m.id]=eligible.filter(function(p){return !auto[p.id]&&s.un.votes[p.id]&&!!s.un.votes[p.id][m.id];}).length;});
  eligible.forEach(function(p){s.un.votes[p.id]=s.un.votes[p.id]||{};agenda.forEach(function(m){if(!s.un.votes[p.id][m.id])s.un.votes[p.id][m.id]='abstain';});});
  const results=[];
  agenda.forEach(function(m){
    const votes={};eligible.forEach(function(p){votes[p.id]=s.un.votes[p.id][m.id]||'abstain';});
    let yes=0,no=0,abstain=0;const ballots=realBallots[m.id];
    eligible.forEach(function(p){const v=votes[p.id],weight=p.roleId==='gobierno'?2:1;if(v==='yes')yes+=weight;else if(v==='no')no+=weight;else abstain+=weight;});
    const quorum=ballots>=Math.ceil(eligible.length/2),passed=!m.vetoed&&quorum&&yes>no;
    const result={motionId:m.id,name:m.name,yes:yes,no:no,abstain:abstain,ballots:ballots,quorum:quorum,passed:passed,vetoed:!!m.vetoed,votes:votes};results.push(result);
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
  // En la partida diaria la votación repetida cierra a medianoche, junto con la ronda.
  s.un={id:s.un.id,active:true,extraordinary:!!s.un.extraordinary,agenda:backup.agenda,endsAt:isDaily_(s)?Math.max(now_(),s.dayEndsAt||0):now_()+unDuration_(s),votes:{},results:[],openedRound:backup.openedRound};
  s.unBackup=null;
  s.players.forEach(function(x){x.ready=false;});
  prefillAbsentVotes_(s);
  addLog_(s,actorName+' convocó una Asamblea: se repite la votación de la ONU y su cierre.','un');notifyAll_(s,'Asamblea: la votación de la ONU se repite desde el instante anterior a sus efectos.','un');
}

function gameAction(playerId,pin,type,data) {
  data=data||{};type=String(type||'');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const s=readState_(true);if(!s)throw new Error('No hay una sala activa.');
    const p=session_(s,playerId,pin);advance_(s);markActivity_(s,p);
    if(type==='configure') {
      if(!p.isHost||s.phase!=='lobby')throw new Error('Solo el anfitrión puede configurar antes de empezar.');
      s.config=normalizeConfig_(data.config||data,s.config);s.mode=s.config.mode;s.totalRounds=s.config.totalRounds;
      addLog_(s,p.name+' actualizó la configuración.','system');
    } else if(type==='start') {
      if(!p.isHost||s.phase!=='lobby')throw new Error('Solo el anfitrión puede iniciar desde el lobby.');
      startGame_(s);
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
      s.chats.push({id:makeId_('chat'),fromId:p.id,fromName:p.name,channel:channel,targetId:targetId,recipients:recipients,text:text,time:stamp_(),round:s.round});if(s.chats.length>300)s.chats=s.chats.slice(-300);
    } else if(type==='vote') {
      if(s.phase!=='un'||!s.un.active||s.paused)throw new Error('No hay una votación activa.');if(p.collapsed)throw new Error('Un país colapsado no vota.');
      const motion=s.un.agenda.find(function(m){return m.id===String(data.motionId||'');});if(!motion||motion.vetoed)throw new Error('Moción no disponible.');const vote=String(data.vote||'');if(['yes','no','abstain'].indexOf(vote)<0)throw new Error('Voto inválido.');
      const pact=s.offers.find(function(o){return o.kind==='pact'&&o.status==='accepted'&&o.fromId===p.id&&o.promise.motionId===motion.id&&o.guarantee&&o.promise.vote!==vote;});if(pact)throw new Error('Un pacto con garantía te obliga a votar '+pact.promise.vote+'.');
      if(s.un.auto&&s.un.auto[p.id]){delete s.un.auto[p.id];s.un.votes[p.id]={};}
      s.un.votes[p.id]=s.un.votes[p.id]||{};s.un.votes[p.id][motion.id]=vote;
    } else if(type==='veto') {
      if(s.phase!=='un'||!s.un.active||p.roleId!=='activista'||p.usedAbilities.veto)throw new Error('El veto ambiental no está disponible.');const motion=s.un.agenda.find(function(m){return m.id===String(data.motionId||'');});if(!motion||!motion.riskEnvironmental||motion.vetoed)throw new Error('Solo puedes vetar una moción activa de riesgo ambiental.');motion.vetoed=true;p.usedAbilities.veto=true;addLog_(s,p.name+' vetó '+motion.name+'.','un');notifyAll_(s,'Veto ambiental: '+motion.name+' queda bloqueada.','un');
    } else if(type==='endRound') {
      if(isDaily_(s))throw new Error('En la partida diaria la ronda cambia sola a medianoche.');
      if(!p.isHost)throw new Error('Solo el anfitrión puede cerrar la fase.');
      if(s.paused)throw new Error('La partida está pausada.');
      if(s.phase==='action')s.roundEndsAt=now_()-1;
      else if(s.phase==='un')s.un.endsAt=now_()-1;
      else if(s.phase==='summary')s.summaryEndsAt=now_()-1;
      else throw new Error('No hay una fase abierta que cerrar.');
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
  else if(isDaily_(s)) {
    // La partida diaria sigue el calendario: al reanudar, la ronda vuelve a cerrar en la próxima medianoche.
    setDailyDeadlines_(s);if(s.phase==='un'&&s.un)s.un.endsAt=dailyUnEndsAt_(s);
    s.paused=false;s.pausedAt=0;notifyAll_(s,'El reloj se reanudó. La ronda cierra a medianoche.','system');
  }
  else {const elapsed=Math.max(0,now_()-(s.pausedAt||now_()));if(s.roundEndsAt)s.roundEndsAt+=elapsed;if(s.un&&s.un.endsAt)s.un.endsAt+=elapsed;if(s.summaryEndsAt)s.summaryEndsAt+=elapsed;s.paused=false;s.pausedAt=0;notifyAll_(s,'El reloj se reanudó.','system');}
}
function restart_(s) {
  const survivors=s.players.filter(function(p){return !p.expelled;});
  s.players=survivors.map(function(p){const fresh=initialCountry_(p.id,p.name,p.roleId,p.pin,p.isHost);ensureEvents_(s,fresh);return fresh;});
  s.phase='lobby';s.round=0;s.crisis=20;s.roundEndsAt=0;s.summaryEndsAt=0;s.dayEndsAt=0;s.gameEndsAt=0;s.startDate='';s.paused=false;s.pausedAt=0;s.offers=[];s.chats=[];s.logs=[];s.notifs=[];s.pairs={};s.globalMods={};s.un={active:false,agenda:[],endsAt:0,results:[],votes:{}};s.summary=null;s.result=null;s.unBackup=null;s.catastrophe=null;s.lastBackup=null;
  addLog_(s,'El anfitrión reinició la partida. Los jugadores y roles vuelven al lobby.','system');notifyAll_(s,'Partida reiniciada: mismo código, jugadores y roles.','system');
}

// Sin clientes: un activador de tiempo llama a tick() cada minuto y avanza la fase cuando vence el reloj,
// aunque nadie tenga la pestaña abierta. Si no vence nada, sale sin bloqueo y sin escribir.
function tick() {
  const peek=readState_();if(!peek)return {changed:false,phase:null,round:0};
  if(!needsAdvance_(peek))return {changed:false,phase:peek.phase,round:peek.round};
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const s=readState_(true);if(!s)return {changed:false,phase:null,round:0};
    const changed=advanceSave_(s);
    return {changed:changed,phase:s.phase,round:s.round};
  } finally {lock.releaseLock();}
}
// Ejecutar una vez desde el editor de Apps Script (necesita el permiso de activadores).
// Medición antes de la sesión: medirGuardado() guarda 10 veces el estado actual y registra los milisegundos.
// Con la sala de prueba de 20 jugadores, si la media pasa de ~1000 ms conviene espaciar los guardados del chat.
function medirGuardado() {
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const s=readState_(true);if(!s)throw new Error('No hay una sala activa.');
    const times=[];
    for(let i=0;i<10;i++){const t=Date.now();saveState_(s);times.push(Date.now()-t);}
    const avg=Math.round(times.reduce(function(a,b){return a+b;},0)/times.length);
    const msg='Guardado de '+JSON.stringify(s).length+' caracteres: media '+avg+' ms, máximo '+Math.max.apply(null,times)+' ms ('+times.join(', ')+').';
    console.log(msg);return msg;
  } finally {lock.releaseLock();}
}
// Ejecutar una vez desde el editor de Apps Script (necesita el permiso de activadores).
function installTicker() {
  if(typeof ScriptApp==='undefined')throw new Error('installTicker solo funciona en Google Apps Script.');
  ScriptApp.getProjectTriggers().forEach(function(t){if(t.getHandlerFunction()==='tick')ScriptApp.deleteTrigger(t);});
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(1).create();
  return 'Activador instalado: tick() cada minuto.';
}
function instalarActivador() { return installTicker(); }
