# Pruebas locales

`Code.gs` se ejecuta fuera de Google Apps Script con Node.js simulando `PropertiesService`, `CacheService`, `LockService`, `Utilities` y `Session`.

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

## Interfaz

```bash
npm install
npm run test:ui
```

El test carga `Index.html` en jsdom, simula `google.script.run` y comprueba entrada, creación de sala, lobby, inicio, país, acciones, privacidad, centro de recursos, indicadores globales, mapa mundial, eventos del mapa, trueque, ONU y restauración de sesión. También cubre: sala nueva en sesión continua (24 h), confianza en la franja superior con la parte bloqueada, Terminar ronda y Seguir jugando con el contador de países vivos, compositor con aval de confianza (máximo 2) y frase de resumen, insignia de Demanda de la semana, contador de ofertas, mociones de la ONU con pregunta, debate, resultados, ganancia y costo, banner y aviso único de la catástrofe con el impacto propio, vista Misión con condiciones, progreso y puntos, proyección de población y aviso de hacinamiento, Oportunidades, reingreso sin rol con Volver a mi país y estados antiguos sin los campos nuevos.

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

- Persistencia real de `PropertiesService`.
- `doGet`, URL publicada, iframe y permisos de Apps Script.
- Bloqueos reales entre ejecuciones simultáneas.
- Cuotas, triggers y despliegues de Apps Script.

Para validar eso hay que guardar `Code.gs` e `Index.html` y crear una nueva versión de la implementación web en Apps Script.

## Si usas clasp

Mantén fuera del despliegue `tests`, `package.json`, `package-lock.json` y `node_modules`, por ejemplo con `.claspignore`.
