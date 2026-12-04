# 2080 · Los últimos días

Juego web multijugador de supervivencia climática y negociación. Cada jugador gobierna su propio país (se puede empezar con uno solo); el sistema aplica las reglas sin manipulador. El mismo motor corre en el servidor local (Node) y en una Edge Function de Supabase (Deno); ya no depende de Google Apps Script ni de Drive.

## Qué incluye

- Lobby con anfitrión jugador, roles únicos, configuración de rondas y modo de tiempo.
- Panel de país con reservas privadas, población/capacidad, confianza, tecnología y pronóstico individual.
- Producción, construcción, investigación, actos públicos, inteligencia y jugadas de riesgo.
- Eventos climáticos individuales, catástrofe global semanal con titular y base real, índice de crisis y cierre automático de rondas.
- Trueques libres inmediatos, diferidos, regalos y pactos con garantías de confianza; la confianza también se negocia como aval y cada semana hay un recurso en alta demanda que premia a quien lo entrega.
- Chat público, privado y de grupo.
- Sesiones de la ONU explicadas: cada moción muestra qué se vota, el debate a favor y en contra, qué pasa si se aprueba o se rechaza, qué ganas si votas Sí y qué te cuesta, además de las reglas de decisión.
- La confianza es un recurso visible en la franja superior (con la parte bloqueada en garantías) y se puede avalar en los tratos (máximo 2 por lado).
- Compositor de trueque con columnas Tú entregas / Tú recibes, controles + y −, ficha del socio, tipos de trato explicados, frase de resumen, insignia de Demanda de la semana y contador de 5 ofertas activas.
- Partida diaria por defecto: el anfitrión elige la fecha final (por defecto el próximo 15 de diciembre), se juega 1 ronda por día y cada ronda cambia sola a medianoche (hora de Bogotá); la partida termina a las 24:00 del día anterior a la fecha final y muestra el ranking global. Terminar ronda solo avisa a los demás que ya terminaste por hoy. En los días de ONU se vota de 18:00 a 23:00 y de 23:00 a 24:00 se ve el cierre (y la Asamblea si aplica); el resumen de cada cierre aparece una vez por navegador. El modo En vivo (minutos por ronda) queda para pruebas rápidas.
- Banner y aviso de la Catástrofe de la semana con historia, base real, efecto, cómo protegerte, recurso escaso e impacto en tu país.
- Vista Misión (como los Objetivos de Age of Empires): lista de condiciones con progreso actual frente a meta, puntos y consejos; se presenta al empezar la partida.
- Población limitada por refugios (2 plazas por refugio): barra con marca de capacidad, proyección del próximo cierre, aviso de hacinamiento y sugerencia de construir.
- Oportunidades de la semana en el panel de país y reingreso solo con código, nombre y PIN para jugadores ya registrados.
- `tick()` llamado por un programador (cada 30 s en el servidor local) para que las rondas avancen sin nadie conectado.
- Estado guardado con control de versión (si dos acciones chocan, se repite la segunda sin perder datos) y copias de seguridad al empezar cada ronda, al terminar, al cerrar o restaurar, y como mucho una por hora con cambios (se guardan las 500 más recientes).
- Objetivos por rol, colapso, modo observador, resultados y puntaje de legado.
- Vistas segmentadas de País, Misión, Recursos, Red diplomática (mapa mundial Risk + comercio), ONU, Ranking y Noticias.
- Franja superior de recursos, déficit proyectado e indicadores globales agregados sin filtrar reservas privadas.
- Mapa mundial SVG interactivo con países, eventos públicos, crisis y panel de detalle.
- Estilo visual de juego de estrategia (mesa de mando con madera, marcos de latón y pergamino, al estilo Anno / Age of Empires) con ilustraciones SVG propias, alto contraste, navegación móvil, foco visible, objetivos táctiles de 44 px y movimiento reducido.

## Estructura

- `Index.html`: toda la interfaz. Lee `config.js` (opcional) y habla con el servidor por `fetch` (POST `{fn, args}` a `GAME_CONFIG.apiUrl`, o a `/api` si no hay configuración).
- `supabase/functions/_shared/engine.js`: el motor y las reglas (módulo ES sin dependencias). El reloj, el azar y los identificadores se inyectan.
- `supabase/functions/_shared/api.js`: carga la sala, ejecuta una operación del motor y la guarda con control de versión; también las funciones protegidas (`tick` con el secreto del programador y `listBackups`, `restoreBackup`, `closeRoom`, `exportData`, `importState` con el secreto de administración).
- `scripts/file-store.js`: almacén local en archivo para el servidor de desarrollo y en memoria para las pruebas.
- `dev-server.js`: servidor local.

## Probar el juego en local

No hace falta desplegar ni tener cuentas. El servidor local ejecuta el mismo motor y la misma API que se usarán en Supabase.

```bash
npm install
npm run dev
```

Abre:

```text
http://127.0.0.1:3000
```

### Crear una partida de prueba

1. En una ventana normal, elige **Crear sala**, completa tu nombre, PIN y rol, y ajusta el modo de tiempo.
2. Comparte el código de 6 dígitos que aparece en el lobby.
3. Si quieres más países, abre ventanas de incógnito o navegadores distintos.
4. En cada una, elige **Unirse a una sala** e ingresa con el código, un nombre, un PIN personal y un rol libre.
5. El anfitrión pulsa **Comenzar partida** en la primera ventana. No hay mínimo de países: se puede empezar incluso con uno solo.

El juego admite una sola sala activa. Mientras exista, la pantalla de inicio muestra su código (botón **Usar este código**) y bloquea **Crear sala**, así nadie queda fuera aunque haya perdido el código. La sesión se guarda por navegador; para retomar un país desde cualquier dispositivo basta con el código, el mismo nombre y el mismo PIN (el rol solo se elige la primera vez). El anfitrión también juega y no puede consultar las reservas privadas de otros países.

Si editas el motor, reinicia el servidor para cargar la nueva versión. Los cambios en `Index.html` se ven al refrescar la página.

### Estado local y empezar de cero

El estado local se guarda en `.dev-state.json` y sus copias en `.dev-state.snapshots.json` (ambos fuera de git). Si tenías un `.dev-state.json` del servidor anterior, se convierte solo al arrancar y el original queda en `.dev-state.json.v1.bak`. Para borrarlo todo y arrancar una sala nueva, detén el servidor (Ctrl+C) y arráncalo así:

```bash
npm run dev:reset
```

Otras opciones: `node dev-server.js --port 3001` (otro puerto), `STATE_FILE=<ruta>` (otro archivo de estado), `GAME_ADMIN_SECRET=<secreto>` para usar las funciones de administración en local con la cabecera `x-admin-secret`.

## Pruebas automáticas

```bash
npm test        # reglas, motor, API y almacén
npm run test:ui # interfaz real con jsdom y backend simulado
npm run test:all
```

Las pruebas de interfaz cubren entrada, creación de sala, lobby, inicio, panel de país, acciones, privacidad, trueque, ONU y restauración de sesión.

## Qué hace el servidor local

- Sirve `Index.html` y un `config.js` vacío (modo local).
- Atiende `POST /api` con la misma API que la Edge Function.
- Llama a `tick()` cada 30 segundos, así las rondas cierran por tiempo aunque no haya nadie conectado. Los clientes también cierran un plazo vencido al consultar o actuar.
- La presencia (quién está en línea) solo vive en memoria.

## Qué no simula

- Supabase (base de datos, Realtime y el programador `pg_cron`). Su despliegue se documenta aparte.

Las salas nuevas usan por defecto la partida diaria (1 ronda por día hasta la fecha final, cierre a medianoche en America/Bogota, como máximo 60 días); para rondas de 20 a 30 minutos, el anfitrión elige el modo en vivo, las rondas y los minutos por ronda en el lobby.
