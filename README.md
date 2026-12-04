# 2080 · Los últimos días

Juego web multijugador de supervivencia climática y negociación para Google Apps Script. De 3 a 10 jugadores gobiernan sus propios países; el sistema aplica las reglas sin manipulador.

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
- Activador `tick()` / `instalarActivador()` (cada minuto) para que las rondas avancen sin nadie conectado.
- Estado de la partida en un archivo JSON de Drive con copia en caché, y respaldos por ronda en Drive.
- Objetivos por rol, colapso, modo observador, resultados y puntaje de legado.
- Vistas segmentadas de País, Misión, Recursos, Red diplomática (mapa mundial Risk + comercio), ONU, Ranking y Noticias.
- Franja superior de recursos, déficit proyectado e indicadores globales agregados sin filtrar reservas privadas.
- Mapa mundial SVG interactivo con países, eventos públicos, crisis y panel de detalle.
- Estilo visual de juego de estrategia (mesa de mando con madera, marcos de latón y pergamino, al estilo Anno / Age of Empires) con ilustraciones SVG propias, alto contraste, navegación móvil, foco visible, objetivos táctiles de 44 px y movimiento reducido.

## Probar el juego en local

No hace falta desplegar ni tener una cuenta de Google. El servidor local ejecuta el `Code.gs` real con los servicios de Apps Script simulados.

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
3. Abre otras dos ventanas de incógnito o navegadores distintos.
4. En cada una, elige **Unirse a una sala** e ingresa con el código, un nombre, un PIN personal y un rol libre.
5. El anfitrión pulsa **Comenzar partida** en la primera ventana. No hay mínimo de países: se puede empezar incluso con uno solo.

El juego admite una sola sala por despliegue. Mientras exista, la pantalla de inicio muestra su código (botón **Usar este código**) y bloquea **Crear sala**, así nadie queda fuera aunque haya perdido el código. La sesión se guarda por navegador; para retomar un país desde cualquier dispositivo basta con el código, el mismo nombre y el mismo PIN (el rol solo se elige la primera vez). El anfitrión también juega y no puede consultar las reservas privadas de otros países.

Si editas `Code.gs`, reinicia el servidor para cargar la nueva versión. Los cambios en `Index.html` se ven al refrescar la página.

### Empezar de cero

El estado local (propiedades y Drive simulado) se guarda en `.dev-state.json`. Para borrarlo y arrancar una sala nueva, detén el servidor (Ctrl+C) y arráncalo así:

```bash
npm run dev:reset
# sin Node, con Deno:
deno run -A --unstable-detect-cjs dev-server.js --reset
```

Este comando también es recomendable al actualizar desde la antigua versión con manipulador, porque su modelo de guardado no es compatible.

Para usar otro puerto:

```bash
node dev-server.js --port 3001
```

## Pruebas automáticas

```bash
npm test        # reglas y backend Code.gs
npm run test:ui # interfaz real con jsdom y backend simulado
npm run test:all
```

Las pruebas de interfaz cubren entrada, creación de sala, lobby, inicio, panel de país, acciones, privacidad, trueque, ONU y restauración de sesión.

## Qué simula el servidor local

- `PropertiesService` en un archivo JSON local.
- `DriveApp` (archivo de estado y carpeta de respaldos) dentro del mismo `.dev-state.json`, bajo la clave `DRIVE`, para que el estado sobreviva a un reinicio del servidor.
- `CacheService` en memoria para presencia, estado en línea y los trozos del estado (`get`, `put`, `getAll`, `putAll`, `remove`, `removeAll`).
- `LockService`, `Utilities` y `Session`.
- `google.script.run` mediante un shim que llama a `/api`.
- Cierres por tiempo o cuando todos los países vivos pulsan Terminar ronda al consultar el estado (los ausentes en piloto automático no bloquean la ronda).
- `tick()` funciona igual en local si se invoca, pero el servidor local no lo llama solo: allí los cierres vencidos se procesan cuando un cliente consulta o actúa.

## Qué no simula

- La URL publicada de Apps Script, el iframe real y sus permisos.
- La persistencia ni las cuotas de Google.
- Triggers reales (`ScriptApp`): `instalarActivador()` solo funciona en Apps Script.

## Publicar en Google Apps Script (estado en Drive)

El estado de la partida ya no cabe en `PropertiesService` (máximo 9 KB por valor; con 20 jugadores ocupa 50 KB al empezar y más de 100 KB en la ronda 3). Ahora se guarda en un archivo JSON de tu Drive y los sondeos de cada 3 segundos lo leen desde `CacheService` sin bloquear ni escribir. Solo se guarda cuando alguien actúa o cuando vence un plazo.

**Antes de empezar:** haz los pasos 1 a 3 seguidos y **sin ninguna partida en curso**. Los activadores ejecutan el código guardado, no la versión publicada: en cuanto subes el código nuevo, `tick()` migra el estado a Drive, y mientras no publiques la versión nueva la URL `/exec` (código viejo) responde "No hay una sala activa". Para probar antes de publicar usa la URL `/dev` (**Implementar > Probar implementaciones**).

1. **Sube el código.** Con clasp: `clasp push`. Sin clasp: en el editor de Apps Script reemplaza el contenido de `Code.gs`, `Index.html` y `appsscript.json` (para ver `appsscript.json` activa *Configuración del proyecto > Mostrar el archivo de manifiesto "appsscript.json" en el editor*). Guarda.
2. **Concede los permisos.** En el editor elige la función `instalarActivador` y pulsa **Ejecutar**. Google pide permiso para ver y gestionar archivos de Drive y para gestionar activadores. Si aparece la pantalla **"Google no ha verificado esta aplicación"**, pulsa **Configuración avanzada** y luego **Ir a (nombre del proyecto) (no seguro)**; la app es tuya, por eso no está verificada. Al terminar crea un activador que llama a `tick()` cada minuto. Volver a ejecutarlo reemplaza el activador anterior.
3. **Publica una versión nueva sin cambiar la URL.** **Implementar > Gestionar implementaciones**, selecciona la implementación de aplicación web que ya usas, pulsa el lápiz (**Editar**), en **Versión** elige **Nueva versión** y pulsa **Implementar**. La URL `/exec` sigue siendo la misma. No uses *Nueva implementación*, porque crea otra URL. Con clasp: `clasp deployments` para ver el id y `clasp deploy -i <deploymentId>` para actualizar esa misma implementación.
4. **Comprueba.** Abre la URL `/exec`, crea o retoma la sala y verifica que en tu Drive aparece el archivo `2080 · estado.json`.

Dónde vive cada cosa:

- `2080 · estado.json` en la raíz de tu Drive: el estado completo (su id queda en la propiedad del script `STATE_FILE_ID`). No lo borres ni lo edites con la partida en curso.
- Carpeta `2080 · respaldos`: una copia al empezar cada ronda y otra al terminar la partida, con nombres `respaldo-<código>-r<ronda>-<fecha>.json`. Se conservan las 30 más recientes; las antiguas van a la papelera.
- Si existía una partida guardada con la versión anterior (propiedad `STATE`), se migra sola a Drive en la primera lectura y la propiedad antigua se borra.

Restaurar un respaldo:

1. En el editor ejecuta `listarRespaldos`; el registro de ejecución muestra fecha, nombre e id de cada respaldo, del más reciente al más antiguo.
2. Ejecuta `restaurarRespaldo` para recuperar el más reciente. Para uno concreto, crea temporalmente una función como `function r(){ restaurarRespaldo('ID_DEL_ARCHIVO'); }` y ejecútala.
3. La partida restaurada queda **en pausa** con el tiempo que le quedaba a la ronda; el anfitrión la reanuda desde el juego. El respaldo es del inicio de la ronda, así que se pierden los trueques, votos y mensajes hechos desde entonces.

El archivo de estado y los respaldos contienen los PIN de los jugadores. No compartas `2080 · estado.json` ni la carpeta `2080 · respaldos`.

Cerrar la sala activa (si **Crear sala** dice "Ya existe una sala activa" y nadie conoce el nombre y el PIN del anfitrión):

1. En el editor elige la función `cerrarSala` y pulsa **Ejecutar**. La primera vez Google pide permiso para ver tu correo; sirve para comprobar que la ejecuta el dueño del proyecto y no un visitante de la web.
2. Guarda una copia en `2080 · respaldos` (nombre `respaldo-<código>-r<ronda>-cerrada-<fecha>.json`), manda `2080 · estado.json` a la papelera y borra el código de la sala. El registro de ejecución muestra "Sala … cerrada".
3. Recarga la página: el aviso de sala activa desaparece y **Crear sala** vuelve a funcionar. Si la cerraste por error, ejecuta `restaurarRespaldo` antes de crear otra sala.

Medir antes del 10 de diciembre (no se puede medir en local, el Drive simulado es instantáneo):

1. Crea una sala de prueba con 20 jugadores (en local, `scripts/reset-test.js` con `TARGET=20` da el tamaño esperado del estado) y empieza la ronda.
2. En el editor ejecuta `medirGuardado`: guarda el estado 10 veces y registra la media y el máximo en milisegundos.
3. Si la media pasa de ~1000 ms, las acciones de 20 jugadores en un pico de negociación pueden superar la espera de 10 s del bloqueo y fallar (el jugador ve el error y no se guarda nada). En ese caso hay que espaciar los guardados del chat o subir la espera del bloqueo de `gameAction`. Si queda por debajo, no hace falta cambiar nada.

Las salas nuevas usan por defecto la partida diaria (1 ronda por día hasta la fecha final, cierre a medianoche en America/Bogota, como máximo 60 días); para rondas de 20 a 30 minutos, el anfitrión elige el modo en vivo, las rondas y los minutos por ronda en el lobby.
