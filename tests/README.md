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
- API y almacén: conflicto de versión reintentado sin perder mensajes de chat, error "Hay mucho tráfico" tras 5 conflictos, `tick()` sin clientes y sin escribir cuando no vence nada, copias `r<ronda>`, `fin`, `restaurada`, `cerrada`, `importada` y horarias (máximo 500), `restoreBackup` (la más reciente o una concreta, en pausa), `closeRoom` sin borrar datos, `exportData`, `importState` de un estado tipo Apps Script, y rechazo de las funciones protegidas sin secreto, con secreto erróneo o sin secreto configurado.

## Interfaz

```bash
npm install
npm run test:ui
```

El test carga `Index.html` en jsdom, sustituye `window.fetch` por un backend simulado que atiende `POST /api {fn, args}` y comprueba entrada, creación de sala, lobby, inicio, país, acciones, privacidad, centro de recursos, indicadores globales, mapa mundial, eventos del mapa, trueque, ONU y restauración de sesión. También cubre: sala nueva en partida diaria con fecha final (rondas ocultas en diaria y visibles en vivo), ningún texto de "al menos 3 países", barra de ronda que anuncia el cambio a medianoche y oculta Cerrar ronda en la partida diaria, confianza en la franja superior con la parte bloqueada, Terminar ronda y Seguir jugando con el contador de países vivos, compositor con aval de confianza (máximo 2) y frase de resumen, insignia de Demanda de la semana, contador de ofertas, mociones de la ONU con pregunta, debate, resultados, ganancia y costo, banner y aviso único de la catástrofe con el impacto propio, vista Misión con condiciones, progreso y puntos, proyección de población y aviso de hacinamiento, Oportunidades, reingreso sin rol con Volver a mi país y estados antiguos sin los campos nuevos. Además: todas las llamadas son `fetch` POST a `/api`, el sondeo envía `knownVersion` y conserva el estado ante `{unchanged:true}`, y los errores del servidor se muestran al jugador.

Para ejecutar todo:

```bash
npm run test:all
```

## Smoke visual opcional

Con el servidor local y una sala de prueba activos, se puede validar Chrome/Edge en escritorio y móvil:

```bash
node tests/browser-smoke.js [url] [codigo] [nombre] [rol] [pin]
```

El script abre una sesión real y genera capturas de portada, País, Recursos y Mapa mundial en `tests/artifacts/`, tanto en escritorio como en móvil. Falla si detecta desbordamiento horizontal, botones táctiles menores de 44 px o navegación móvil ausente. Se puede definir `CHROME_BIN` si el navegador está en otra ubicación.

## Qué no se prueba en local

- Supabase real: base de datos, Edge Function desplegada, Realtime y el programador `pg_cron`.
- Concurrencia real entre varias instancias del servidor (el conflicto de versión se simula en `backend.test.js`).
