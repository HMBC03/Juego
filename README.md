# 2080 · Los últimos días

Juego web multijugador de supervivencia climática y negociación. Cada jugador gobierna su propio país (se puede empezar con uno solo); el sistema aplica las reglas sin manipulador. La partida se guarda en una base de datos Postgres de Supabase y la página se publica gratis en GitHub Pages. Ya no depende de Google Apps Script ni de Drive.

> **Estado actual:** la base de datos, los secretos y el programador ya están instalados en el proyecto Supabase `theiqspavkqozlmuftxc`. Falta **un paso a mano**: subir la función `game` (ver [Pasos que faltan a mano](#pasos-que-faltan-a-mano)). Hasta que lo hagas, el juego no se puede jugar en línea; en local funciona igual.

## Qué incluye

- Lobby con anfitrión jugador, roles únicos, configuración de la partida y modo de tiempo. No hay mínimo de países: el anfitrión puede pulsar **Comenzar partida** incluso solo.
- Partida diaria por defecto: el anfitrión elige la fecha final (por defecto el próximo 15 de diciembre), se juega 1 ronda por día y cada ronda cambia sola a medianoche (hora de Bogotá). El número de rondas sale de las fechas. La partida termina a las 24:00 del día anterior a la fecha final y muestra el ranking global. El modo En vivo (minutos por ronda) queda para pruebas rápidas.
- Terminar ronda solo avisa a los demás que ya terminaste por hoy; no adelanta la ronda en la partida diaria.
- En los días de ONU se vota de 18:00 a 23:00 y de 23:00 a 24:00 se ve el cierre (y la Asamblea si aplica). El resumen de cada cierre aparece una vez por navegador.
- Panel de país con reservas privadas, población/capacidad, confianza, tecnología y pronóstico individual.
- 5 acciones por ronda: producción, construcción, investigación, actos públicos e inteligencia, además de las jugadas de riesgo. Comerciar, chatear y votar no gastan acciones. Al investigar eliges cuánta agua pagas y el resto se paga con alimentos; Inteligencia usa el país elegido en **País objetivo**.
- Botón **Borrar sala** para el anfitrión (en el lobby, en la barra de la ronda y en el resultado final): cierra la sala para todos tras confirmar, deja una copia de seguridad y permite crear otra. Los demás jugadores vuelven al inicio con el aviso «El anfitrión cerró la sala».
- Eventos climáticos individuales, catástrofe global semanal con titular y base real, índice de crisis y cierre automático de rondas.
- Trueques libres inmediatos, diferidos, regalos y pactos con garantías de confianza; la confianza también se negocia como aval y cada semana hay un recurso en alta demanda que premia a quien lo entrega.
- Chat público, privado y de grupo.
- Sesiones de la ONU explicadas: cada moción muestra qué se vota, el debate a favor y en contra, qué pasa si se aprueba o se rechaza, qué ganas si votas Sí y qué te cuesta, además de las reglas de decisión.
- La confianza es un recurso visible en la franja superior (con la parte bloqueada en garantías) y se puede avalar en los tratos (máximo 2 por lado).
- Compositor de trueque con columnas Tú entregas / Tú recibes, controles + y −, ficha del socio, tipos de trato explicados, frase de resumen, insignia de Demanda de la semana y contador de 5 ofertas activas.
- Banner y aviso de la Catástrofe de la semana con historia, base real, efecto, cómo protegerte, recurso escaso e impacto en tu país.
- Vista Misión (como los Objetivos de Age of Empires): lista de condiciones con progreso actual frente a meta, puntos y consejos; se presenta al empezar la partida.
- Población limitada por refugios (2 plazas por refugio): barra con marca de capacidad, proyección del próximo cierre, aviso de hacinamiento y sugerencia de construir.
- Oportunidades de la semana en el panel de país y reingreso solo con código, nombre y PIN para jugadores ya registrados.
- Cierre de rondas en el servidor aunque no haya nadie conectado (programador `pg_cron` en Supabase, `tick()` cada 30 s en el servidor local).
- Sincronización en tiempo real: el navegador recibe un aviso de Supabase Realtime cuando cambia la partida y solo entonces descarga el estado. La lista de países conectados usa Realtime Presence.
- Estado guardado con control de versión (si dos acciones chocan, se repite la segunda sin perder datos) y copias de seguridad al empezar cada ronda, al terminar, al cerrar o restaurar, y como mucho una por hora con cambios (se guardan las 500 más recientes). Además, un respaldo diario cifrado fuera de Supabase.
- Objetivos por rol, colapso, modo observador, resultados y puntaje de legado.
- Vistas segmentadas de País, Misión, Recursos, Red diplomática (mapa mundial Risk + comercio), ONU, Ranking y Noticias.
- Franja superior de recursos, déficit proyectado e indicadores globales agregados sin filtrar reservas privadas.
- Mapa mundial SVG interactivo con países, eventos públicos, crisis y panel de detalle.
- Estilo visual de juego de estrategia (mesa de mando con madera, marcos de latón y pergamino, al estilo Anno / Age of Empires) con ilustraciones SVG propias, alto contraste, navegación móvil, foco visible, objetivos táctiles de 44 px y movimiento reducido.

## 1. Qué cambió

- **Supabase en lugar de Apps Script y Drive.** La partida vive en una base de datos Postgres con control de versión y copias automáticas. Ya no se guarda un archivo JSON en Drive, así que no hay riesgo de que un archivo a medio escribir rompa la partida.
- **Modo diario.** Cada día es una ronda. La ronda cambia a medianoche (hora de Bogotá) y no al pulsar Terminar ronda. Con fecha final el 15 de diciembre, la última ronda termina el 14 de diciembre a las 24:00.
- **Sin mínimo de países.** El anfitrión puede empezar con 1 país o con los que haya.

## 2. ¿Alcanza el plan gratuito para 3 semanas?

**Sí.** Con 20 países durante 21 días, el uso estimado queda por debajo del 45 % del límite más ajustado (salida de datos en el peor caso). El plan gratuito cuesta 0 USD.

Límites del plan Free ([precios de Supabase](https://supabase.com/pricing), [copias de seguridad](https://supabase.com/docs/guides/platform/backups)) y uso estimado:

| Recurso (plan Free) | Límite | Uso estimado en 21 días, 20 países | Peor caso |
| --- | --- | --- | --- |
| Base de datos | 500 MB | menos de 100 MB | 90 MB de copias + menos de 10 MB del resto |
| Salida de datos (egress) | 5 GB al mes (+5 GB en caché) | 0,6 GB | 2,1 GB |
| Invocaciones de Edge Functions | 500.000 al mes | 57.000 | 179.000 |
| Mensajes de Realtime | 2 millones al mes | 170.000 | 250.000 |
| Conexiones simultáneas de Realtime | 200 | 20 | 40 (2 pestañas por jugador) |
| Tamaño máximo de un mensaje Realtime | 256 KB | menos de 1 KB (solo `room_status`) | menos de 1 KB |
| Usuarios activos (MAU) | 50.000 | 0 (no se usa Supabase Auth; se entra con PIN) | 0 |
| Proyectos activos | 2 | 1 | 1 |
| Pausa por inactividad | tras 1 semana sin actividad | no aplica: hay partidas y un respaldo diario | |
| Copias diarias descargables | no incluidas en Free | se hacen por nuestra cuenta (sección 6) | |
| Retención de registros (logs) | 1 día | suficiente para revisar errores del día | |

**Medidas reales** (con `node scripts/measure-state.js`, que simula una partida diaria de 20 países con acciones, chats y ofertas):

| Momento | Estado que recibe un jugador | Con gzip | Estado completo guardado |
| --- | --- | --- | --- |
| Ronda 1 | 21,6 KB | 3,6 KB | 68,7 KB |
| Ronda 3 | 45,2 KB | 5,9 KB | 117,2 KB |
| Con chat, registro y avisos llenos (y resultados) | 83,6 KB | 9,9 KB | 175,1 KB |

El chat guarda como mucho 300 mensajes, el registro 150 entradas y los avisos 150, así que el estado no crece sin límite. La función comprime con gzip todas las respuestas de más de 1 KB.

**Supuestos del cálculo:**

- 400 cambios de la partida por día (acciones, mensajes, ofertas, votos). Cada cambio sube la versión.
- Cada descarga completa pesa como mucho 10 KB con gzip.
- Caso normal: 5 pestañas visibles a la vez de media y cada jugador vuelve a la pestaña 10 veces al día. Peor caso: los 20 jugadores con la pestaña visible todo el día.
- Un navegador descarga el estado como mucho una vez cada 3 s (los avisos seguidos se agrupan). Con la pestaña oculta no descarga nada; al volver descarga una vez.
- Cada pestaña visible hace una comprobación ligera de versión por minuto (unos 0,5 KB).
- Las copias: al empezar cada ronda, al terminar y como mucho una por hora con cambios; se guardan las 500 más recientes (500 × 180 KB = 90 MB en el peor caso, antes de la compresión de Postgres).
- Programador: `pg_cron` revisa cada minuto dentro de la base de datos y solo llama a la función cuando vence un plazo (unas 3 veces al día).

Cuentas: caso normal (400 × 5 + 20 × 10) × 10 KB ≈ 22 MB al día de descargas, más comprobaciones y respuestas a acciones ≈ 30 MB al día, unos 0,6 GB en 21 días. Peor caso 400 × 20 × 10 KB = 80 MB al día más 20 MB de comprobaciones y acciones ≈ 100 MB al día, unos 2,1 GB.

**Cómo vigilarlo:** en el Dashboard de Supabase entra en **Organization > Usage** (o **Project > Usage**). Ahí ves base de datos, egress, invocaciones y mensajes de Realtime del mes. Si algo pasa del 80 %:

- Egress o invocaciones: pide a los jugadores que cierren las pestañas que no usan (las ocultas no descargan, pero sí mantienen la conexión).
- Base de datos: descarga un respaldo (`npm.cmd run backup`) y borra copias antiguas de `game_snapshots` desde el SQL Editor, por ejemplo `delete from public.game_snapshots where created_at < now() - interval '7 days';`.
- Como último recurso se puede pasar al plan Pro (de pago, ver [precios](https://supabase.com/pricing)) sin perder datos.

## 3. Arquitectura

```text
Navegador (GitHub Pages: index.html + config.js)
   │  POST {fn, args} con la cabecera apikey (clave publicable)
   ▼
Edge Function "game" (Deno: motor del juego, mismas reglas que en local)
   │  RPC con la clave secreta (solo en el servidor)
   ▼
Postgres de Supabase
   ├─ games            partida activa (estado JSON, versión, próximo plazo)
   ├─ game_snapshots   copias de seguridad (se guardan 500 por sala)
   ├─ room_status      datos públicos: código, versión, fase, ronda (sin PIN ni reservas)
   └─ player_presence  última vez que se vio a cada jugador
   ├─ pg_cron + pg_net cada minuto: si game_due() es verdadero, llama a la función con tick
   └─ Realtime         avisa a los navegadores cuando cambia room_status; Presence muestra quién está conectado
```

Archivos principales:

- `Index.html`: toda la interfaz. Lee `config.js`. Sin configuración habla con `/api` del servidor local; con configuración usa la función de Supabase y Realtime.
- `config.js`: valores públicos del proyecto (URL y clave publicable). `config.example.js` explica cada campo.
- `supabase/functions/_shared/engine.js`: motor y reglas (módulo ES sin dependencias).
- `supabase/functions/_shared/api.js`: carga la sala, ejecuta una operación y la guarda con control de versión; funciones protegidas `tick` (secreto del programador) y `listBackups`, `restoreBackup`, `closeRoom`, `exportData`, `importState` (secreto de administración).
- `supabase/functions/_shared/supabase-store.js`, `http.js`, `fingerprint.js` y `supabase/functions/game/index.ts`: almacén sobre RPC, capa HTTP (CORS, gzip, límites), huella del código y punto de entrada de la función.
- `supabase/migrations/*.sql`: esquema, secretos en Vault y programador.
- `scripts/admin.js`: respaldo, lista, restauración, cierre e importación desde tu equipo.
- `scripts/file-store.js` y `dev-server.js`: almacén en archivo y servidor local.
- `.github/workflows/`: publicación en Pages, respaldo diario y despliegue de la función.

## 4. Estado del proyecto Supabase y pasos que faltan a mano

Ya está instalado en el proyecto `theiqspavkqozlmuftxc` ([https://theiqspavkqozlmuftxc.supabase.co](https://theiqspavkqozlmuftxc.supabase.co)), a través del MCP de Supabase:

- Las 3 migraciones de `supabase/migrations`: `game_schema` (tablas, RLS, funciones), `game_vault_secrets` (lectura de secretos desde Vault) y `game_scheduler` (`pg_cron` y `pg_net`).
- Los secretos de Vault `game_project_url`, `game_cron_secret` y `game_admin_secret`.
- Los trabajos de `pg_cron` `game-tick` (cada minuto, solo llama a la función si vence un plazo) y `game-cron-cleanup` (limpia el historial del programador cada semana).
- `room_status` publicado en Realtime y legible con la clave publicable.

**Dónde están los secretos.** El secreto de administración está en tu archivo `.env` local (fuera de git, junto con `GAME_API_URL`) y en Vault como `game_admin_secret`. El secreto del programador está en Vault como `game_cron_secret`. La función los lee de Vault; los secretos de la función (`GAME_ADMIN_SECRET`, `GAME_CRON_SECRET`, `GAME_ALLOWED_ORIGIN`, `GAME_TIMEZONE`) son opcionales y, si existen, mandan sobre Vault y los valores por defecto (`*` y `America/Bogota`).

**Falta:** la función `game` del proyecto todavía es una prueba vacía. Hay que subir el código real (unos 150 KB) desde tu equipo o desde GitHub.

### Pasos que faltan a mano

1. **Subir la función `game` (obligatorio; sin esto no se puede jugar en línea).** Elige una opción:

   - **Desde tu equipo**, en la carpeta del proyecto (`C:\Users\Usuario\Downloads\jeugo`):

     ```powershell
     npx supabase@latest login
     npx supabase@latest functions deploy game --project-ref theiqspavkqozlmuftxc --no-verify-jwt --use-api
     ```

     `login` abre el navegador una vez. `--use-api` empaqueta la función en los servidores de Supabase, así que no necesitas Docker ni Deno.

   - **Con GitHub Actions:** crea un token personal en [Supabase > Account > Access Tokens](https://supabase.com/dashboard/account/tokens). En GitHub, **Settings > Secrets and variables > Actions**, guarda el secreto `SUPABASE_ACCESS_TOKEN` con ese token y la variable `SUPABASE_PROJECT_REF` con `theiqspavkqozlmuftxc`. Luego ejecuta el flujo **Desplegar función game** en la pestaña Actions. El flujo también se ejecuta solo cuando cambias algo en `supabase/functions/` en `main`.

   **Comprobar el despliegue.** La cabecera `X-Game-Build` de la respuesta debe ser igual a la huella que imprime `node tests/store.test.js` (línea `info: huella del código (X-Game-Build) = ...`), y `getRoomInfo` debe responder `{ok: true, result: {active: false}}` mientras no haya sala:

   ```powershell
   $url = 'https://theiqspavkqozlmuftxc.supabase.co/functions/v1/game'
   $headers = @{ apikey = 'sb_publishable_HQPqH3ZWu89JAljiWQlQPg_6sRvu_2g' }
   $body = '{"fn":"getRoomInfo","args":[]}'
   Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $body | ConvertTo-Json
   (Invoke-WebRequest -UseBasicParsing -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $body).Headers['X-Game-Build']
   node tests/store.test.js | Select-String 'huella'
   ```

2. **Publicar la página en GitHub Pages.** Sube el repositorio a GitHub y en **Settings > Pages > Source** elige **GitHub Actions**. El flujo **Publicar en GitHub Pages** copia `Index.html` como `index.html` y `config.js` en cada cambio en `main`. La dirección queda como `https://<usuario>.github.io/<repositorio>/`. GitHub Pages en un repositorio privado necesita un plan de pago de GitHub; si el repositorio es privado y no quieres pagar, sube `Index.html` (renombrado a `index.html`) y `config.js` a [Cloudflare Pages](https://pages.cloudflare.com/) o [Netlify](https://www.netlify.com/) (arrastrar la carpeta basta).

3. **Activar el respaldo diario.** En **Settings > Secrets and variables > Actions > Secrets** crea `GAME_API_URL` (`https://theiqspavkqozlmuftxc.supabase.co/functions/v1/game`), `GAME_ADMIN_SECRET` (cópialo de tu `.env`) y `BACKUP_PASSPHRASE` (una frase larga que solo tú conozcas y guardes aparte). Ejecuta una vez **Respaldo diario** a mano para comprobarlo.

4. **Opcional: limitar el origen.** Cuando sepas la dirección de Pages, en Supabase **Edge Functions > Secrets** crea `GAME_ALLOWED_ORIGIN` con `https://<usuario>.github.io` para que solo tu página pueda llamar a la función desde un navegador.

5. **Probar.** Abre la página publicada, crea una sala de prueba, entra con otro navegador, haz una acción y comprueba que el otro la ve en pocos segundos. Si no vas a jugarla, bórrala con el botón **Borrar sala** (como anfitrión) o con `npm.cmd run admin -- close` (en ambos casos queda una copia).

### Guía de recuperación con la CLI

Si algún día hay que montar el proyecto de nuevo (otro proyecto, o algo se borró), estos son los pasos equivalentes a lo que ya se hizo:

```powershell
npx supabase@latest login
npx supabase@latest link --project-ref <ref>
npx supabase@latest db push                     # aplica supabase/migrations
npx supabase@latest functions deploy game --project-ref <ref> --no-verify-jwt --use-api
# Opcional, secretos de la función (si no, se usan Vault y los valores por defecto):
npx supabase@latest secrets set GAME_TIMEZONE=America/Bogota GAME_ALLOWED_ORIGIN=https://<usuario>.github.io --project-ref <ref>
```

En el SQL Editor, crea los secretos de Vault (usa valores aleatorios largos, por ejemplo de `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, y guarda el de administración en tu `.env`):

```sql
select vault.create_secret('https://<ref>.supabase.co', 'game_project_url');
select vault.create_secret('<secreto del programador>', 'game_cron_secret');
select vault.create_secret('<secreto de administración>', 'game_admin_secret');
select jobname, schedule, active from cron.job;   -- deben aparecer game-tick y game-cron-cleanup
```

`--use-api` evita Docker. `--no-verify-jwt` es necesario porque los jugadores entran con PIN y no con cuentas de Supabase (ya está en `supabase/config.toml`).

## 5. Cómo cambia la ronda cada día

- Cada ronda termina a medianoche, hora de Bogotá (`America/Bogota`, UTC-5 sin horario de verano).
- En la base de datos, `pg_cron` revisa cada minuto si vence un plazo (`game_due()`). Solo entonces llama a la función con `tick`, que cierra la ronda y abre la siguiente aunque no haya nadie conectado.
- Los navegadores también avisan: unos segundos después de vencer un plazo piden el estado y el servidor cierra la ronda si el programador se retrasó.
- **Terminar ronda** solo avisa a los demás que ya terminaste por hoy. No adelanta la ronda.
- La fecha final marca el fin: con el 15 de diciembre, la última ronda es la del 14, la partida termina el 14 de diciembre a las 24:00 y se muestra el ranking global.
- En las rondas de ONU la fase de acción termina a las 18:00, la ONU vota de 18:00 a 23:00 y de 23:00 a 24:00 se ve el cierre (y la Asamblea si aplica).
- **Pausa:** el anfitrión puede pausar el reloj. Al reanudar, la ronda en curso vuelve a terminar a la siguiente medianoche.
- Si el programador fallara varios días, la siguiente ronda salta al día que corresponde y el registro lo anota.

## 6. Respaldos y restauración

Los datos están protegidos de varias formas:

- **Copias dentro de Supabase** (`game_snapshots`): al empezar cada ronda, al terminar la partida, como mucho una por hora con cambios, al cerrar y al restaurar. Se guardan las 500 más recientes. Las salas cerradas nunca se borran.
- **Respaldo diario cifrado** con GitHub Actions (00:30 hora de Bogotá): un archivo `backup-AAAA-MM-DD.json.enc` que se guarda 90 días como artefacto del flujo **Respaldo diario**. Para descargarlo: pestaña **Actions > Respaldo diario > (una ejecución) > Artifacts**. Para descifrarlo con OpenSSL (en Windows viene con Git: ábrelo desde Git Bash, o usa `"C:\Program Files\Git\usr\bin\openssl.exe"` en PowerShell):

  ```powershell
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in backup-2026-12-10.json.enc -out backup.json
  ```

  Te pedirá la frase `BACKUP_PASSPHRASE`. La llamada diaria también mantiene activo el proyecto gratuito.
- **Copia local** cuando quieras (lee `GAME_API_URL` y `GAME_ADMIN_SECRET` de tu `.env`): `npm.cmd run backup` deja `backups/backup-<fecha>.json` (carpeta fuera de git).
- **Administración** con `npm.cmd run admin -- <comando>`:
  - `list` muestra las copias guardadas en Supabase.
  - `restore [id]` restaura la copia indicada (o la más reciente).
  - `close` cierra la sala activa (queda una copia) para poder crear otra. El anfitrión puede hacer lo mismo desde el juego con **Borrar sala**.
  - `import <archivo>` carga un estado JSON (un respaldo, una copia o el archivo de Apps Script).
- **Copia completa de la base de datos** (opcional): con la cadena de conexión de **Project Settings > Database > Connection string**, `pg_dump "<cadena de conexión>" -n public -f respaldo.sql`.

Una partida restaurada o importada queda **en pausa** hasta que el anfitrión pulsa **Reanudar reloj**; así nadie pierde tiempo mientras se revisa.

## 7. Pasar la partida actual de Apps Script

1. En Google Drive, descarga el archivo `2080 · estado.json` de la partida.
2. Cuando la función ya esté desplegada (paso 1 de la sección 4), impórtalo:

   ```powershell
   npm.cmd run admin -- import "C:\ruta\2080 · estado.json"
   ```

3. Entra con tu nombre y PIN, revisa que todo esté bien y pulsa **Reanudar reloj**.

Si ya había una sala activa en Supabase, la importación la cierra antes y guarda una copia. El archivo contiene los PIN de los jugadores: no lo compartas ni lo subas a GitHub. Bórralo cuando termines.

## 8. Probar en local

No hace falta desplegar ni tener cuentas. El servidor local ejecuta el mismo motor y la misma API que la función de Supabase, y sirve su propio `config.js` vacío (no el del repositorio), así que el juego queda en modo local.

```powershell
npm.cmd install
npm.cmd run dev
```

Abre `http://127.0.0.1:3000`.

1. En una ventana normal, elige **Crear sala**, completa tu nombre, PIN y rol, y ajusta el modo de tiempo.
2. Comparte el código de 6 dígitos que aparece en el lobby.
3. Si quieres más países, abre ventanas de incógnito o navegadores distintos y elige **Unirse a una sala** con el código, un nombre, un PIN y un rol libre.
4. El anfitrión pulsa **Comenzar partida**. No hay mínimo de países.

El juego admite una sola sala activa. Mientras exista, la pantalla de inicio muestra su código (botón **Usar este código**) y bloquea **Crear sala**. Para retomar un país desde cualquier dispositivo basta con el código, el mismo nombre y el mismo PIN. El anfitrión también juega y no puede consultar las reservas privadas de otros países.

El estado local se guarda en `.dev-state.json` y sus copias en `.dev-state.snapshots.json` (fuera de git). Para empezar de cero: detén el servidor (Ctrl+C) y ejecuta `npm.cmd run dev:reset`. Otras opciones: `node dev-server.js --port 3001`, la variable `STATE_FILE=<ruta>` y `GAME_ADMIN_SECRET=<secreto>` para usar las funciones de administración en local con la cabecera `x-admin-secret`. El servidor local llama a `tick()` cada 30 segundos y consulta el estado cada 3 s; no simula Supabase, Realtime ni `pg_cron`.

### Pruebas automáticas

```powershell
npm.cmd test          # reglas, motor, API y almacén en memoria
npm.cmd run test:store # almacén de Supabase con un cliente falso, SQL, capa HTTP y admin.js
npm.cmd run test:ui    # interfaz real con jsdom, en modo local y en modo Supabase simulado
npm.cmd run test:all
```

Detalles en `tests/README.md`. Para medir el tamaño del estado: `node scripts/measure-state.js [jugadores]`.

## 9. Supuestos

- Zona horaria `America/Bogota` para el cambio de ronda. Se puede cambiar con el secreto de la función `GAME_TIMEZONE` (valor por defecto del servidor) o en la configuración de la sala (`timeZone`).
- Una sola sala activa por proyecto. Para otra partida, cierra la actual (`npm.cmd run admin -- close`); los datos de la anterior se conservan.
- La partida diaria admite como máximo 60 rondas.

## 10. Seguridad

- Cada jugador entra con su PIN (4 a 8 números); el servidor lo comprueba en cada llamada y nunca lo envía a otros jugadores.
- La clave secreta de Supabase solo existe dentro de la función (Supabase la inyecta). Los secretos de administración y del programador están en Vault y en tu `.env` local; nunca en el repositorio.
- La clave publicable (`sb_publishable_...`) de `config.js` es pública por diseño. Con ella solo se puede leer `room_status` (código, versión, fase, ronda y número de países) y llamar a la función.
- RLS está activado en todas las tablas. `games`, `game_snapshots` y `player_presence` no tienen políticas, así que nadie las lee con la clave publicable; solo la función con la clave secreta, a través de funciones RPC.
- `tick` exige el secreto del programador y las funciones de administración el de administración (comparación en tiempo constante).
