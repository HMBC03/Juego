# 2080 · Los últimos días

Juego web multijugador de supervivencia climática y negociación para Google Apps Script. De 3 a 10 jugadores gobiernan sus propios países; el sistema aplica las reglas sin manipulador.

## Qué incluye

- Lobby con anfitrión jugador, roles únicos, configuración de rondas y modo de tiempo.
- Panel de país con reservas privadas, población/capacidad, confianza, tecnología y pronóstico individual.
- Producción, construcción, investigación, actos públicos, inteligencia y jugadas de riesgo.
- Eventos climáticos individuales, índice de crisis y cierre automático de rondas.
- Trueques libres inmediatos, diferidos, regalos y pactos con garantías de confianza.
- Chat público, privado y de grupo.
- Sesiones de la ONU con votación secreta, costos y efectos colectivos.
- Objetivos por rol, colapso, modo observador, resultados y puntaje de legado.
- Vistas segmentadas de País, Recursos, Mapa mundial, Trueque, ONU y Registro.
- Franja superior de recursos, déficit proyectado e indicadores globales agregados sin filtrar reservas privadas.
- Mapa mundial SVG interactivo con países, eventos públicos, crisis y panel de detalle.
- Ilustraciones SVG propias, paleta neutra de alto contraste, navegación móvil, foco visible, objetivos táctiles y movimiento reducido.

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
5. Cuando haya al menos 3 países, el anfitrión pulsa **Comenzar partida** en la primera ventana.

La sesión se guarda por navegador. Para retomar un país después de salir, entra con el mismo nombre, rol y PIN. El anfitrión también juega y no puede consultar las reservas privadas de otros países.

Si editas `Code.gs`, reinicia el servidor para cargar la nueva versión. Los cambios en `Index.html` se ven al refrescar la página.

### Empezar de cero

El estado local se guarda en `.dev-state.json`. Para borrarlo y arrancar una sala nueva:

```bash
npm run dev:reset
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
- `CacheService` en memoria para presencia y estado en línea.
- `LockService`, `Utilities` y `Session`.
- `google.script.run` mediante un shim que llama a `/api`.
- Cierres por tiempo o cuando todos los países activos marcan Listo al consultar el estado.

## Qué no simula

- La URL publicada de Apps Script, el iframe real y sus permisos.
- La persistencia ni las cuotas de Google.
- Triggers reales: en local y en Apps Script, los cierres pendientes se procesan cuando un cliente consulta o actúa.

Para producción hay que guardar `Code.gs` e `Index.html` y crear una nueva versión de la implementación web en Apps Script. Configura un trigger periódico si necesitas que las rondas continúen sin ningún jugador conectado.
