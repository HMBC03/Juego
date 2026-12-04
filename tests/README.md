# Pruebas locales

`tests/backend.test.js` importa el motor (`supabase/functions/_shared/engine.js`) y la API (`api.js`) con `import()` de Node 24, con azar determinista (LCG, semilla 2080), identificadores por contador y un reloj controlable. Las reglas se prueban con un arnés síncrono sobre `engine.run`; la API se prueba con el almacén en memoria de `scripts/file-store.js`.

## Motor y reglas

```bash
npm test
```

El arnés ejecuta una partida real del nuevo modelo y comprueba:

- Creación de sala, anfitrión jugador, lobby, roles únicos y reconexión con PIN.
- Privacidad de reservas, objetivos, secretos, ofertas y chats.
- Inicio de rondas, pronósticos, eventos, acciones y límites del servidor.
- Producción con modificadores de rol, construcción e investigación.
- Trueques libres inmediatos y diferidos con garantía.
- Producción forzada, inteligencia y habilidades con recarga.
- Apertura de la ONU en la ronda 3, votos secretos y resultados públicos al cerrar.
- Repetición por Asamblea sin duplicar el consumo de la ronda.
- Crisis oficial frente a real, final de partida, legado y reinicio.
- Partida diaria con reloj simulado: sala por defecto hasta el 15 de diciembre (12 rondas el 3 de diciembre), inicio con un solo país, cierre a medianoche de Bogotá, ONU de 18:00 a 23:00 y resumen con Asamblea de 23:00 a 24:00 (los días sin ONU la ronda siguiente empieza a medianoche), Terminar ronda y votos completos sin adelantar la ronda, `endRound` rechazado, rondas saltadas registradas, pausa y reanudación hasta la próxima medianoche, fin a las 00:00 de la fecha final con ranking y fechas finales no válidas.
- El modo continuo antiguo sigue cargando y avanzando.
- Guardado por versión: los sondeos sin plazo vencido no guardan; el primero tras el plazo guarda una vez; `getGameState` con `knownVersion` actual responde `{unchanged:true}`; la presencia no sube la versión.
- API y almacén: conflicto de versión reintentado sin perder mensajes de chat, error "Hay mucho tráfico" tras 5 conflictos, `tick()` sin clientes y sin escribir cuando no vence nada, copias `r<ronda>`, `fin`, `restaurada`, `cerrada`, `importada` y horarias (máximo 500), `restoreBackup` (la más reciente o una concreta, en pausa), `closeRoom` sin borrar datos, `exportData` por páginas (`exportData(afterId, límite)` con `nextId`, 20 copias por defecto y 50 como máximo, partidas solo en la primera página), `importState` de un estado tipo Apps Script, restaurar o importar otra sala con un solo `replaceRoom` (y cierre más creación si el almacén no lo tiene), y rechazo de las funciones protegidas sin secreto, con secreto erróneo o sin secreto configurado.
- Tope de ofertas guardadas: al crear una oferta se conservan todas las vigentes (pendientes, aceptadas o con garantía retenida) y solo las 150 resueltas más recientes.

## Almacén de Supabase, SQL, HTTP y administración

```bash
npm run test:store
```

`tests/store.test.js` no necesita red ni Supabase:

- Revisa el texto de las migraciones SQL (RLS en las 4 tablas, permisos revocados, `search_path`, una sola sala activa, programador que lee los secretos de Vault y ningún secreto escrito). De `*_game_hardening.sql` comprueba que es aditiva (sin `DROP`, `TRUNCATE`, `DELETE` ni reescritura de datos, sin redefinir funciones de `game_schema.sql`), que las funciones nuevas (`game_rev_`, `game_load_since`, `game_replace`) quedan solo para `service_role`, el disparador del sello `rev` y la retirada de permisos de `rls_auto_enable()`.
- Ejecuta `api.js` completo sobre `supabase-store.js` con un cliente `rpc` falso que imita las funciones `game_*` del SQL (crear, unirse, conflictos, `tick`, copias, cierre, importación con `game_replace` y exportación por páginas).
- Caché de estado: con `game_load_since` la sala sin cambios no se reenvía y cada carga devuelve una copia independiente; tras una escritura, o tras una restauración que reutiliza un número de versión antiguo, el sello nuevo obliga a recargar; sin la migración (`PGRST202` o `42883`) se usan `game_load` y `game_close` + `game_create`.
- Prueba la capa HTTP de la función (CORS, límite de 64 KB, gzip, secretos por cabecera, cabecera `X-Game-Build`) y el lector de secretos de Vault.
- Prueba `scripts/admin.js` contra un servidor local que usa la misma capa HTTP: `backup` por páginas escrito por partes (y con la respuesta antigua de una sola vez, sin `nextId`), sin dejar archivo si falla una página, e `import` de un archivo de respaldo (la partida activa o `--snapshot <id>`).
- Imprime la huella del código (`info: huella del código (X-Game-Build) = ...`) para compararla con la función desplegada.
- Si `@electric-sql/pglite` estuviera instalado se probaría el SQL real; si no, lo indica con `skip: PGlite no instalado`. El SQL ya se verificó en el proyecto real con bloques que se deshacen al terminar.

## Interfaz

```bash
npm install
npm run test:ui
```

El test carga `Index.html` en jsdom, sustituye `window.fetch` por un backend simulado que atiende `POST /api {fn, args}` y comprueba entrada, creación de sala, lobby, inicio, país, acciones, privacidad, centro de recursos, indicadores globales, mapa mundial, eventos del mapa, trueque, ONU y restauración de sesión. También cubre: sala nueva en partida diaria con fecha final (rondas ocultas en diaria y visibles en vivo), ningún texto de "al menos 3 países", barra de ronda que anuncia el cambio a medianoche y oculta Cerrar ronda en la partida diaria, confianza en la franja superior con la parte bloqueada, Terminar ronda y Seguir jugando con el contador de países vivos, compositor con aval de confianza (máximo 2) y frase de resumen, insignia de Demanda de la semana, contador de ofertas, mociones de la ONU con pregunta, debate, resultados, ganancia y costo, banner y aviso único de la catástrofe con el impacto propio, vista Misión con condiciones, progreso y puntos, proyección de población y aviso de hacinamiento, Oportunidades, reingreso sin rol con Volver a mi país y estados antiguos sin los campos nuevos. Además: en modo local todas las llamadas son `fetch` POST a `/api`, el sondeo envía `knownVersion` y conserva el estado ante `{unchanged:true}`, y los errores del servidor se muestran al jugador.

Modo Supabase simulado: con `window.GAME_CONFIG` relleno con valores falsos y un `window.supabase` de prueba (un canal Realtime falso que registra suscripciones y deja emitir cambios de `room_status` y de Presence), el test comprueba que:

- las llamadas van a `GAME_CONFIG.apiUrl` con la cabecera `apikey` y no arranca el sondeo de 3 s;
- el cliente se suscribe al canal `room-<código>` con `postgres_changes` sobre `public.room_status` y el filtro `code=eq.<código>`, y registra su `playerId` en Presence;
- un cambio con versión igual o menor no pide nada; varios cambios seguidos con versión mayor producen exactamente un `getGameState` con `knownVersion`, después de la espera de 3 s;
- con la pestaña oculta un cambio solo queda pendiente y al volver se descarga una vez;
- Presence marca en línea a un jugador conectado y, cuando sale, vuelve a mandar el dato del servidor;
- al salir se abandona el canal, y `supabase-js` 2.120.0 se carga desde jsDelivr con SRI y `crossorigin=anonymous`.

Para ejecutar todo:

```bash
npm run test:all
```

## Medir el tamaño del estado

```bash
node scripts/measure-state.js [jugadores]
```

Simula una partida diaria (20 países por defecto) y muestra el tamaño de `getGameState` para un jugador, en bruto y con gzip, y el del estado completo guardado. El README usa estas cifras para el cálculo del plan gratuito.

## Smoke visual opcional

Con el servidor local y una sala de prueba activos, se puede validar Chrome/Edge en escritorio y móvil:

```bash
node tests/browser-smoke.js [url] [codigo] [nombre] [rol] [pin]
```

El script abre una sesión real y genera capturas de portada, País, Recursos y Mapa mundial en `tests/artifacts/`, tanto en escritorio como en móvil. Falla si detecta desbordamiento horizontal, botones táctiles menores de 44 px o navegación móvil ausente. Se puede definir `CHROME_BIN` si el navegador está en otra ubicación.

## Qué no se prueba en local

- El despliegue real en Supabase: la Edge Function subida, la base de datos real, Realtime real (WebSocket, Presence) y el programador `pg_cron`. Para la función, compara la cabecera `X-Game-Build` con la huella que imprime `tests/store.test.js` (ver el README principal).
- Las acciones de GitHub (`.github/workflows/*.yml`): se revisan a mano y se prueban al ejecutarlas en GitHub.
- La carga real de `supabase-js` desde jsDelivr (el test solo comprueba la etiqueta con SRI).
- Concurrencia real entre varias instancias del servidor (el conflicto de versión se simula en `backend.test.js` y `store.test.js`).
