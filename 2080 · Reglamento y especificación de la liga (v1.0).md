# 2080 · Reglamento y especificación de la liga (v1.2)

Nov 30, 2026 · @has

## 1. Propósito y alcance

Este documento fija las reglas de la liga 2080 como un reglamento editable: cada regla tiene un código R-xx y cada número vive en una tabla de parámetros P-xx. Para cambiar el juego se edita la regla o el parámetro y se anota en el control de cambios (sección 9).

Lo usan tres lectores: los organizadores del semillero, que deciden las reglas; quien implementa, que las traduce a código; y quien revisa lo ya construido, que las usa como lista de verificación (sección 8).

### Qué cambia respecto al diseño anterior

| Aspecto | Diseño anterior | Liga v1.1 |
| --- | --- | --- |
| Duración | 12 rondas continuas | 1 sesión en vivo de 3 rondas hasta el ganador |
| Jugadores | 3 a 10 en una sola sala | 16 a 20 en un único mundo |
| Roles | Únicos por sala | 10 roles que se repiten cuando hay más de 10 jugadores |
| Ganador | Mayor legado de la partida | Ganador por puntos de la sesión (ranking único) |
| ONU | Cada 3 rondas, en una sola sala | Una ONU por partida (entre ronda 1 y 2) con todo el mundo |


Lo que no cambia es el núcleo: cada jugador gobierna un país con población, recursos, confianza y tecnología; recibe eventos propios; negocia libremente y tiene un objetivo secreto distinto.

## 2. Formato de la liga

La liga es una sola sesión en vivo con todos los jugadores en el mismo mundo, como una guerra de dominio total. Se juega hasta que haya un ganador: no hay sesiones múltiples ni reagrupación.

### Calendario

| Sesión | Fecha | Rondas | Peso en el puntaje |
| --- | --- | --- | --- |
| Única | Martes por confirmar | 3 | ×1,0 |
| Cierre y premiación | Al terminar la sesión | — | Ranking y premios |

### Reglas de formato

- **R-2.1 Una sola sesión.** Toda la liga se resuelve en una única sesión; no se arrastra estado entre partidas.
- **R-2.2 Un único mundo.** Todos los jugadores comparten el mismo mundo: un solo índice de crisis, un solo mercado y los mismos eventos globales. No hay grupos separados.
- **R-2.3 Un solo grupo.** El mundo es también el grupo de puntaje: la posición y los bonos se calculan sobre todos los jugadores.
- **R-2.4 Roles.** Los 10 roles se reparten entre los jugadores. Si hay más de 10 jugadores, los roles se repiten de forma equilibrada; no hay roles sin asignar.
- **R-2.5 ONU única.** Entre la ronda 1 y la ronda 2 hay una sola votación de la ONU con todos los jugadores. Los efectos son globales.
- **R-2.6 Reputación.** Los tratos cumplidos e incumplidos se registran, son visibles para todos y alimentan el ranking y los reconocimientos.
- **R-2.7 Comercio.** El trueque es libre entre cualquier pareja de jugadores del mundo.

### Reparto

Un único grupo con todos los jugadores conectados (16 a 20). No hay reagrupación ni sorteo de grupos.

### Guion de la sesión

| Bloque | Duración | Qué ocurre |
| --- | --- | --- |
| Apertura | 10 minutos | Conexión, asignación de rol, lectura privada del objetivo y el secreto |
| Rondas | Hasta que todos marquen Listo | Evento, acciones y trueque libres; cierre al marcar Listo |
| ONU | 20 minutos | Entre la ronda 1 y la 2: debate y votación secreta de 3 mociones |
| Cierre | 10 minutos | Resumen, puntaje de la sesión y ranking final |

En la partida diaria (modo por defecto) cada ronda cierra sola a medianoche (hora de Bogotá) y Terminar ronda solo avisa que ya terminaste por hoy; en el modo en vivo la ronda cierra cuando todos los países vivos pulsan Terminar ronda o al vencer el plazo.

## 3. Reglas del juego

Cada regla lleva un código R-3.x y cita entre paréntesis los parámetros P-xx de la sección 5, que son los números que se pueden cambiar sin reescribir la regla. Los valores son propuestos y están calibrados para sesiones cortas de 2 o 3 rondas; falta simularlos.

### 3.1 País, ronda y acciones

- **R-3.1 Estado del país.** Cada país tiene población, agua, alimentos, refugios, confianza (0 a 10) y tecnología (0 a 5). Los valores iniciales son P-08 a P-13 y cada rol los modifica según la tabla de la sección 3.4.
- **R-3.2 Visibilidad.** Son públicos la población, la confianza, la tecnología, el rol y los contadores de tratos. Son privados el agua, los alimentos y los refugios exactos; los demás solo ven un nivel (Crítico, Bajo, Estable o Alto).
- **R-3.3 Fases de la ronda.** Cada ronda es una semana del año 2080. (1) Evento propio y catástrofe semanal, que se omiten en la ronda 1 (semana de calma); (2) pronóstico del evento de la ronda siguiente; (3) ventana de acción, con trueque, chat y habilidades; (4) cierre automático. Cada jugador pulsa **Terminar ronda** cuando acabe; la ronda cierra en cuanto todos los países vivos (no colapsados ni expulsados) la terminan. Los países abandonados, en piloto automático, cuentan como terminados para que un ausente no bloquee al resto. P-06 solo es un respaldo de tiempo. El resumen de cierre también avanza en cuanto todos los vivos pulsan Terminar ronda. Esto vale para los modos en vivo y continuo; en la partida diaria (R-3.3b) Terminar ronda no adelanta la ronda.
- **R-3.3b Partida diaria.** El modo por defecto es la partida diaria (P-06b): el anfitrión elige una fecha final (por defecto el próximo 15 de diciembre, como máximo 60 días después de hoy) y se juega 1 ronda por día natural en la zona horaria de la sala (America/Bogota). La ronda N es el día N contado desde el día de inicio y cada ronda cierra sola a medianoche; la partida termina a las 00:00 de la fecha final (para el 15 de diciembre, el 14 a las 24:00) y se muestra el ranking global. El número de rondas se calcula con las fechas al comenzar. En los días de ONU la ventana de acción termina a las 18:00, la ONU vota de 18:00 a 23:00 y de 23:00 a 24:00 queda visible el cierre de la ronda, cuando la Líder comunitaria puede convocar la Asamblea (la votación repetida cierra a medianoche). Los días sin ONU la ronda siguiente empieza a medianoche sin pausa; cada jugador ve el resumen del último cierre una vez al volver a abrir el juego. **Terminar ronda** solo avisa a los demás que ya terminaste por hoy y el anfitrión no puede cerrar la ronda antes; si pausa y reanuda, el plazo vuelve a ser la próxima medianoche. Si el activador falla y pasan días sin cierre, la ronda salta al día del calendario y queda registrado en las noticias. El modo en vivo (minutos por ronda) sigue disponible para pruebas rápidas. En producción, un activador de tiempo ejecuta `tick()` cada minuto y cierra la fase vencida aunque nadie tenga la partida abierta; se instala una vez ejecutando `installTicker()` desde el editor de Apps Script.
- **R-3.3c Borrar sala.** Solo hay una sala activa a la vez. El anfitrión puede borrarla en cualquier fase con el botón **Borrar sala** (en el lobby, en la barra de la ronda y en el resultado final), tras confirmar. La sala se cierra para todos y se puede crear otra de inmediato; los demás jugadores vuelven al inicio con el aviso «El anfitrión cerró la sala». No se pierde nada: queda una copia de seguridad «cerrada» que quien administra el juego puede restaurar.
- **R-3.4 Acciones.** Cada jugador dispone de P-14 acciones por ronda (5) y puede repetirlas. Comerciar, chatear y votar no gastan acciones (R-3.5).

| Acción | Efecto | Costo |
| --- | --- | --- |
| Captar agua | +P-15 agua | Ninguno |
| Cultivar | +P-15 alimentos | Ninguno |
| Construir refugio | +2 refugios | P-16 |
| Investigar | +1 tecnología | P-17, pagado con cualquier mezcla de agua y alimentos: el jugador elige cuánta agua paga y el resto sale de sus alimentos |
| Acto público | +1 confianza (máximo 1 por ronda) | Ninguno |
| Inteligencia | Ver el próximo evento del país elegido en «País objetivo» y su nivel de reservas | Ninguno |

- **R-3.5 Acciones libres.** Enviar o aceptar ofertas, chatear, votar y usar una habilidad de rol no gastan acción, salvo Operación de recuperación, Publicar y Reubicación, que gastan una.
- **R-3.6 Jugadas de riesgo.** Producción forzada: una acción de producir rinde +6 en lugar de +P-15, cuesta −2 confianza y suma +2 al índice de crisis. Racionamiento de emergencia: el consumo del cierre baja 1 de agua y 1 de alimentos, cuesta −1 confianza y se usa una vez por ronda.
- **R-3.7 Cálculo de producción.** Se aplica en este orden: producción base, modificadores de rol, bonos de tecnología, penalizaciones por Sequía o por confianza de 3 o menos, y un mínimo de 1 unidad por acción de producir.

### 3.2 Cierre de ronda, población y confianza

- **R-3.8 Consumo y déficit.** Cada país gasta agua y alimentos según P-18. Por cada unidad que falte, la población baja 1; con cualquier déficit la confianza baja 1, y 2 si el déficit se repite en la ronda siguiente.
- **R-3.9 Capacidad y hacinamiento.** La capacidad es refugios × P-19 y es el límite de la población. Se puede superar (por Migración climática, Éxodo climático, Reubicación o Cuotas de acogida), pero el sistema avisa y al cierre hay hacinamiento: se pierde la mitad del exceso, redondeada hacia arriba y como mínimo 1 persona (P-19b), y la confianza baja 1. Las Cuotas de acogida protegen de esta pérdida.
- **R-3.10 Crecimiento.** Sin déficit, con capacidad libre y confianza de 4 o más, la población crece 1; con confianza de 8 o más, crece 2. Si tras el consumo quedan agua y alimentos de al menos la mitad de la población (excedente), crece 1 más. El crecimiento nunca supera la capacidad libre. Cada jugador ve una previsión de población: capacidad, plazas libres, crecimiento y pérdidas proyectadas y sus motivos, calculada con las mismas reglas del cierre.
- **R-3.11 Confianza.** La confianza es un recurso propio de cada país. Sube +1 por trato cumplido (máximo +2 por ronda), +1 extra la primera vez que una pareja cierra un trato (nueva ruta comercial, dentro del mismo máximo de +2), +1 por abastecer el mercado de la semana (R-3.16c), +1 si la población creció, +1 por Acto público y +1 por ayudar a un país en déficit (máximo 1 por ronda). Baja por déficit, hacinamiento, incumplimiento, racionamiento, producción forzada y algunas catástrofes. Con 3 o menos, la producción baja 1 por acción; con 2 o menos, se pierde 1 persona por ronda.
- **R-3.12 Tecnología.** Los niveles dan efectos acumulativos: nivel 1, +1 de producción en una acción por ronda; nivel 2, cada evento causa 1 de daño menos (mínimo 1); nivel 3, pronóstico con 2 rondas de anticipación; nivel 4, otro +1 de producción en una acción; nivel 5, los eventos causan la mitad de daño.
- **R-3.13 Colapso de país.** Un país colapsa según P-20 y pasa a ser observador: ve la partida y chatea en público, pero no actúa, no vota ni comercia.

## 4. Puntaje de la sesión y ganador

El ganador es quien más puntos suma al cierre de la sesión. Cada jugador puede sumar hasta 69 puntos por tres vías: sobrevivir, cumplir el objetivo y cooperar. Como todos compiten en el mismo mundo, los puntos premian el desempeño frente al resto.

### Puntos de una sesión

| Componente | Cómo se calcula | Máximo |
| --- | --- | --- |
| Supervivencia (P-31) | 10 si el país no colapsó; 0 si colapsó | 10 |
| Objetivo (P-32) | 20 × condiciones cumplidas ÷ condiciones totales, redondeado | 20 |
| Cooperación (P-33) | 2 por trato cumplido (máx. 8), 3 por ayuda a un país en déficit (máx. 6), 3 por moción ONU aprobada que el jugador votó Sí y pagó (máx. 6) y 2 por cada semana en que abasteció el mercado de la semana (máx. 4, P-33b) | 24 |
| Bono de mundo (P-34) | 5 si ningún país del mundo colapsó | 5 |
| Posición en el mundo (P-35) | 10 al mayor legado del mundo y 5 al segundo | 10 |
| Penalización | −3 por cada trato incumplido; la cooperación no baja de 0 | — |

El legado que ordena a todos los jugadores es:

```latex
\text{Legado} = 5P + 3C + 4T + \frac{3A + 2F + R}{10}
```

P es población, C confianza, T tecnología, A agua, F alimentos y R refugios, todos al cierre de la última ronda. Un jugador que no cumple el objetivo sigue puntuando por supervivencia, cooperación y posición.

**Vista de misión.** Cada jugador ve su objetivo como una misión al estilo de los juegos de estrategia: un título y un breve encargo propios del rol, y la lista de condiciones con el valor actual, la meta y si ya se cumple. La misión indica cuánto vale cada condición dentro de los 20 puntos de objetivo. Las condiciones de la misión son exactamente las que se usan para puntuar.

### Puntos de liga

La sesión tiene peso ×1,0 (P-07), así que los puntos de la sesión son los puntos finales. El ranking de la partida ordena a todos los jugadores y el primero es el ganador.

**Ejemplo.** Una jugadora sobrevive (10), cumple 2 de 3 condiciones de su objetivo (13), cierra 4 tratos (8), ningún país del mundo colapsó (5) y queda segunda del mundo (5). Suma 41 puntos.

### Desempates y reconocimientos

1. Más puntos de cooperación.
2. Menos tratos incumplidos.
3. Mayor legado.

Además del ganador se pueden entregar reconocimientos sin puntaje: mejor negociador (más tratos cumplidos), mayor cooperador (más puntos de cooperación) y más confiable (cero incumplidos y más tratos cumplidos). Los premios concretos los definen los organizadores.

## 5. Parámetros editables

Esta tabla es la única fuente de los números del juego: cambiar una celda cambia la regla que la cita, sin tocar el texto del reglamento. Los valores son propuestos y ninguno está validado en simulación; el rango sugerido marca hasta dónde moverlos antes de rehacer el balance.

| ID | Parámetro | Valor actual | Rango sugerido | Regla |
| --- | --- | --- | --- | --- |
| P-01 | Rondas de la sesión única | 3 | 2 a 4 | R-2.1 |
| P-02 | Número de sesiones | 1 | 1 | R-2.1 |
| P-03 | Jugadores por mundo | hasta 20 (mínimo 1 país) | 1 a 20 | R-2.2 |
| P-04 | Comercio entre todos | Sí (un solo mundo) | Sí | R-2.7 |
| P-05 | Ventana entre sesiones | No aplica | — | Sección 2 |
| P-06 | Cierre de ronda | Partida diaria: a medianoche (America/Bogota); en vivo: cuando todos los países vivos pulsan Terminar ronda o al vencer el plazo | 15 a 40 min de respaldo en vivo | R-3.3, R-3.3b |
| P-06b | Modo de sesión por defecto | Diaria, 1 ronda por día hasta la fecha final (por defecto el próximo 15 de diciembre); ONU de 18:00 a 23:00 y cierre visible de 23:00 a 24:00 (Asamblea); activador `tick()` cada minuto | 1 a 60 días | R-3.3b |
| P-07 | Peso de la sesión | ×1,0 | 1,0 | Sección 4 |
| P-08 | Población inicial | 10 | 8 a 12 | R-3.1 |
| P-09 | Agua inicial | 6 | 4 a 10 | R-3.1 |
| P-10 | Alimentos iniciales | 6 | 4 a 10 | R-3.1 |
| P-11 | Refugios iniciales | 5 | 3 a 8 | R-3.1 |
| P-12 | Confianza inicial | 6 | 4 a 8 | R-3.1 |
| P-13 | Tecnología inicial | 0 | 0 a 1 | R-3.1 |
| P-14 | Acciones por ronda | 5 (máximo 6 con energía) | 3 a 6 | R-3.4 |
| P-15 | Producción por acción | +4 | 3 a 6 | R-3.4 |
| P-16 | Costo de construir refugio | 2 alimentos por +2 refugios | 1 a 3 alimentos | R-3.4 |
| P-17 | Costo de investigar | 3 + nivel actual | Base de 2 a 4 | R-3.4 |
| P-18 | Consumo por ronda | Población ÷ 5, hacia arriba | ÷ 4 a ÷ 6 | R-3.8 |
| P-19 | Personas por refugio | 2 | 2 a 3 | R-3.9 |
| P-19b | Pérdida por hacinamiento | Mitad del exceso hacia arriba, mínimo 1 | 1 a exceso completo | R-3.9 |
| P-19c | Bono de crecimiento por excedente | +1 si agua y alimentos tras el consumo ≥ población ÷ 2 | 0 a 2 | R-3.10 |
| P-20 | Colapso de país | Población ≤ 4, o confianza 0 durante 2 rondas | Población ≤ 3 a ≤ 5 | R-3.13 |
| P-21 | Índice de crisis inicial | 20 | 10 a 30 | R-3.15 |
| P-22 | Avance natural del índice | +6 por ronda | 4 a 8 | R-3.15 |
| P-23 | Umbrales de intensidad | ×1,5 desde 30 y ×2 desde 50 | ±10 | R-3.14 |
| P-24 | Colapso global del mundo | Índice ≥ 70, o mitad de los países colapsados | Índice 60 a 80 | R-3.15 |
| P-25 | Ofertas activas por jugador | 5 | 3 a 8 | R-3.18 |
| P-26 | Garantía de confianza en tratos diferidos | 1 a 3 puntos | 1 a 4 | R-3.17 |
| P-26b | Aval de confianza por oferta | Hasta 2 puntos por lado; quien da conserva al menos 1 | 1 a 3 | R-3.16b |
| P-27 | Tratos por pareja que puntúan | 3 | 2 a 5 | R-3.18 |
| P-28 | Mociones por ONU | 3 | 2 a 4 | R-3.20 |
| P-29 | Quórum de la ONU | 50% de los países con derecho a voto, contando solo votos reales | 40% a 66% | R-3.20 |
| P-30 | Peso del voto de la Presidenta | 2 | 1 a 3 | R-3.20 |
| P-31 | Puntos de supervivencia | 10 | 5 a 15 | Sección 4 |
| P-32 | Puntos de objetivo | 20 | 10 a 30 | Sección 4 |
| P-33 | Puntos de cooperación | 24 (2 por trato, 3 por ayuda, 3 por ONU, 2 por mercado) | 10 a 30 | Sección 4 |
| P-33b | Mercado de la semana | +1 confianza una vez por semana; +2 puntos por semana abastecida, máximo 2 semanas | 0 a 3 | R-3.16c |
| P-34 | Bono por mundo sin colapsos | 5 | 0 a 10 | Sección 4 |
| P-35 | Puntos de posición en el mundo | 10 al primero y 5 al segundo | 5 a 15 | Sección 4 |
| P-36 | Desfase del índice oficial | −10 desde la ronda 2 | 0 a 20 | R-3.15 |
| P-37 | Catástrofe semanal | Una por semana desde la semana 2, sin repetir la anterior; daño × intensidad de crisis | 0 a 1 por semana | R-3.14b |

## 6. Registro de investigación

Cada cosa que ocurre en la partida se guarda como un registro inmutable con sello de tiempo, para que el semillero pueda analizar después quién confió, quién engañó y quién cooperó. El registro es automático y no depende de que ningún jugador anote nada.

### Qué se registra

| Registro | Campos principales | Qué permite estudiar |
| --- | --- | --- |
| Oferta | Emisor, receptor, contenido, tipo, garantía, estado y tiempo de respuesta | Disposición a confiar, regateo y percepción de justicia |
| Trato | Partes, ronda, montos, cumplido o incumplido, garantía perdida | Cooperación, engaño y reciprocidad |
| Mensaje de chat | Emisor, canal, hora y texto | Persuasión, promesas y coordinación de alianzas |
| Voto ONU | Jugador, moción, voto, peso y ronda | Free riding y bloques de votación |
| Acción | Jugador, tipo, resultado y ronda | Estrategias de producción frente a negociación |
| Habilidad y secreto | Uso, objetivo y si se reveló | Manejo de información privada |
| Estado al cierre | Las seis variables de cada país en cada ronda | Trayectorias de éxito o caída |
| Evento | Tipo, daño recibido y mitigación | Respuesta a shocks y petición de ayuda |
| Sesión | Mundo, rol, puntos y posición | Efecto del rol y del mundo en el resultado |

### Indicadores derivados

- **Reciprocidad.** Tratos cumplidos entre tratos aceptados, por jugador.
- **Engaño.** Incumplimientos con garantía alta o después de recibir lo pactado.
- **Free riding.** Votos No en mociones de las que el jugador igualmente se benefició.
- **Ayuda espontánea.** Regalos a países en déficit sin pedir nada a cambio.

### Exportación

Cada tabla se exporta en CSV con identificadores seudónimos de jugador (J-01, J-02, …). La correspondencia con nombres reales la guarda solo la coordinación del semillero.

### Consideraciones éticas

- Los jugadores aceptan el uso de sus datos con un consentimiento informado antes de la sesión 1, y pueden retirarse sin penalización.
- Los textos del chat solo los ven los investigadores autorizados.
- Los secretos y las mentiras forman parte de las reglas del juego; al terminar la liga se hace una sesión de cierre donde se explica qué se midió.
- La coordinación del semillero debe confirmar si el estudio requiere aval de un comité de ética antes de publicar resultados.

## 7. Modelo de datos

Este es el modelo mínimo que la implementación debe tener para cumplir el reglamento. La regla de oro es que ningún número del juego vive en el código: todo se lee de la tabla Parámetro, para poder editar el juego sin reprogramar.

| Entidad | Campos clave | Notas |
| --- | --- | --- |
| Parámetro | Clave (P-xx), valor, rango, fecha de cambio | Fuente única de los números de la sección 5 |
| Liga | Nombre, fechas, estado, parámetros vigentes | Una liga por semillero |
| Jugador | Seudónimo (J-xx), nombre, PIN, consentimiento, reputación | La reputación se registra durante la partida |
| Sesión | Número, fecha, rondas, estado, peso | Estados: programada, lobby, en curso, ONU, cerrada |
| Mundo (grupo único) | Sesión, jugadores, índice de crisis real y oficial | Un solo mundo para todos los jugadores |
| Participación | Jugador, sesión, grupo, rol, puntos de sesión | Une jugador, mundo y rol; el rol puede repetirse si hay más de 10 jugadores |
| País | Participación, ronda, población, agua, alimentos, refugios, confianza, tecnología, estado | Una fila por ronda para tener la trayectoria completa |
| Evento | País, ronda, tipo, daño, mitigación | Incluye el pronóstico publicado |
| Acción | País, ronda, tipo, parámetros, resultado | Incluye jugadas de riesgo y habilidades |
| Oferta | Emisor, receptor, contenido, tipo, garantía, plazo, estado | Estados: enviada, aceptada, rechazada, contraoferta, expirada |
| Trato | Oferta, ronda de entrega, cumplido o incumplido | Alimenta la reputación |
| Mensaje | Canal, emisor, destinatarios, hora, texto | Canales: público, privado y subgrupo |
| Moción | Sesión, tipo, costo, efecto, resultado | Se sortea del mazo de la sección 3.3. En el estado se guardan solo los campos base; la pregunta, el debate y las consecuencias se añaden al publicar |
| Voto | Moción, jugador, voto, peso | Secreto hasta el cierre de la votación; los votos automáticos de ausentes se marcan y no cuentan para el quórum |
| Catástrofe semanal | Identificador, semana, impacto por país (cambios y si se mitigó) | Los textos se leen del mazo; cada jugador solo ve su propio impacto |
| Mercado de la semana | Recurso escaso, entregas por país, semana del último bono | Contadores `scarceDeliveries` y `marketBonusRound` por país |
| Misión | Título, encargo, condiciones con valor actual y meta, puntos | Se calcula a partir del objetivo del rol; no se guarda |
| Previsión de población | Capacidad, plazas libres, crecimiento y pérdida proyectados, motivos | Se calcula con las reglas del cierre sobre una copia; no se guarda |
| Registro | Tipo, referencia, sello de tiempo, datos | Bitácora inmutable de la sección 6 |

### Estados de una ronda

1. Evento propio y catástrofe semanal aplicados (omitidos en la ronda 1).
2. Pronóstico publicado.
3. Ventana de acción abierta.
4. Ventana cerrada por tiempo o porque todos los países vivos pulsaron Terminar ronda.
5. Cierre automático: consumo, población, confianza, índice y colapsos.
6. Resumen publicado.

La ONU ocurre entre la ronda 1 y la ronda 2 de la única sesión.

## 8. Pruebas de aceptación

Estas 20 pruebas permiten revisar lo que ya construyeron sin leer código: se ejecutan jugando y se compara lo que pasa con lo esperado. Lo más práctico es hacer una sesión de ensayo con 6 cuentas de prueba, con P-06 en 2 minutos y 2 rondas, y anotar el resultado de cada fila.

| ID | Prueba (dado y cuando) | Resultado esperado | Resultado obtenido |
| --- | --- | --- | --- |
| A-01 | Un jugador entra por primera vez | No avanza sin aceptar el consentimiento informado | Pendiente |
| A-02 | 18 jugadores conectados al abrir la sesión | Todos entran en un único mundo; no hay reagrupación | Pendiente |
| A-03 | Se asignan roles | Se usan los 10 roles; con más de 10 jugadores los roles se repiten de forma equilibrada | Pendiente |
| A-04 | Arranca la sesión | Cada país empieza con los valores de P-08 a P-13, ajustados por su rol | Pendiente |
| A-05 | Se cambia P-15 de 4 a 5 | Captar agua rinde +5 sin modificar código | Pendiente |
| A-06 | Un jugador usa 5 acciones y trata de usar una sexta | La sexta se rechaza con un mensaje claro; comerciar y chatear no gastan acciones | Automatizada |
| A-07 | Cierre con población 10, y luego con población 11 | Descuenta 2 agua y 2 alimentos con 10, y 3 y 3 con 11 | Pendiente |
| A-08 | Un país cierra con 0 agua y consumo de 2 | Pierde 2 población y 1 confianza | Pendiente |
| A-09 | Se abre la ronda 2 | Cada país recibe un evento propio, y la ronda 1 no tuvo evento | Pendiente |
| A-10 | Se abre la ronda 1 | El jugador ve el tipo del evento de la ronda 2, sin intensidad | Pendiente |
| A-11 | A ofrece 2 agua por 3 alimentos y B acepta | Los dos inventarios cambian a la vez; si A no tiene 2 agua, la oferta ni se envía | Pendiente |
| A-12 | Un trato diferido con garantía 2 vence sin entrega | El deudor pierde 2 confianza, la contraparte gana 1 y queda una marca pública | Pendiente |
| A-13 | Un jugador mira el país de otro | Ve solo población, confianza, tecnología y nivel de reservas, no cantidades exactas | Pendiente |
| A-14 | Votación de la ONU | Nadie ve votos ajenos hasta el cierre; el empate rechaza; el voto de la Presidenta pesa P-30 | Pendiente |
| A-15 | Se aprueba el Fondo global de agua | Solo pagan quienes votaron Sí y el fondo se reparte entre los países con déficit del mundo | Pendiente |
| A-16 | Un país llega a población 4 o menos | Pasa a observador y no puede actuar, votar ni comerciar | Pendiente |
| A-17 | Cierra la sesión con el ejemplo de la sección 4 | Da 41 puntos | Pendiente |
| A-18 | Un jugador cierra la pestaña y vuelve con su PIN | Recupera el mismo país y estado | Pendiente |
| A-19 | Un jugador no actúa en una ronda | El piloto automático cubre el consumo y se abstiene en la ONU | Pendiente |
| A-20 | Se exportan los registros | Se descargan CSV de ofertas, tratos, votos y estados con seudónimos J-xx | Pendiente |
| A-21 | Se crea una sala sin elegir modo el 3 de diciembre de 2026 | La sala queda en partida diaria hasta el 15 de diciembre: 12 rondas, cada una cierra a medianoche (hora de Bogotá) y la partida termina el 14 a las 24:00 con el ranking global | Automatizada |
| A-22 | En la partida diaria todos los países pulsan Terminar ronda | La ronda no cambia hasta medianoche; se muestra "X de Y terminaron" y el anfitrión no puede cerrar la ronda antes | Automatizada |
| A-23 | El reloj de la ronda vence y nadie tiene la partida abierta | `tick()` cierra la fase; si nada venció no guarda | Automatizada |
| A-24 | Empieza la semana 2 | Aparece una catástrofe con titular, historia, base real, efecto y mitigación; cada jugador ve solo su propio impacto; no se repite la de la semana anterior | Automatizada |
| A-25 | A entrega el recurso escaso de la semana a B | A gana +1 confianza una sola vez por semana y suma una entrega escasa a su cooperación | Automatizada |
| A-26 | La Presidenta ofrece 1 de confianza; luego intenta ofrecer 3, o dar 2 teniendo 2 | La primera pasa y pierde solo 1 (sin el doble); las otras se rechazan | Automatizada |
| A-27 | Se abre la ONU | Cada moción muestra la pregunta, argumentos a favor y en contra, qué pasa si se aprueba o se rechaza, qué gana y qué paga quien vota Sí, y la regla de decisión | Automatizada |
| A-28 | Solo 1 de 4 países vota en la ONU y otro está ausente | No hay quórum: los votos automáticos del ausente no cuentan | Automatizada |
| A-29 | Un país con 4 refugios cierra con 16 de población | Pierde 4 personas por hacinamiento; el crecimiento nunca supera la capacidad libre | Automatizada |
| A-30 | Un jugador abre su misión | Ve las condiciones con valor actual y meta, y coinciden con las usadas al puntuar | Automatizada |

## 9. Control de cambios y decisiones abiertas

Cualquier cambio al juego sigue el mismo camino para que lo construido y lo escrito no se separen. Antes de la sesión 1 hay cinco decisiones que conviene cerrar.

### Cómo cambiar una regla

1. Editar la regla R-x.x o el parámetro P-xx en este documento.
2. Anotar el cambio en la tabla de versiones.
3. Avisar a quien implementa con el código de la regla o del parámetro.
4. Repetir las pruebas de aceptación afectadas (sección 8).

### Versiones

| Versión | Fecha | Cambio |
| --- | --- | --- |
| 1.4 | 4 de diciembre de 2026 | 5 acciones por ronda en lugar de 3 (P-14; 6 con un crédito de energía); las partidas guardadas con 3 reciben las 2 acciones nuevas en cuanto se cargan, también en la ronda en curso. Botón **Borrar sala** del anfitrión (R-3.3c): cierra la sala para todos con una copia de seguridad y permite crear otra. En el panel de acciones, «Objetivo diplomático» pasa a llamarse «País objetivo (para Inteligencia)» y el pago de Investigar se explica: se elige el agua y el resto se paga con alimentos. |
| 1.3 | 3 de diciembre de 2026 | Sin mínimo de países para comenzar (se puede jugar con 1); partida diaria por defecto: 1 ronda por día hasta la fecha final elegida por el anfitrión (por defecto el 15 de diciembre), cierre de cada ronda a medianoche (hora de Bogotá) y ONU de 18:00 a 23:00 con el cierre visible de 23:00 a 24:00 para la Asamblea; Terminar ronda ya no adelanta la ronda en la partida diaria; el modo en vivo queda para pruebas rápidas. |
| 1.2 | 1 de diciembre de 2026 | Sesión continua por defecto con Terminar ronda y activador `tick()`; catástrofe semanal global; mercado de la semana; la confianza se puede negociar como aval; bono por nueva ruta comercial; ONU explicada (pregunta, debate, consecuencias) y quórum con votos reales; vista de misión; población con hacinamiento proporcional, bono por excedente y previsión. |
| 1.1 | 30 de noviembre de 2026 | Un solo mundo y una sola sesión: 16–20 jugadores en el mismo mundo, roles repetidos cuando hay más de 10, puntaje y ranking sobre todos, y una ONU por partida. |
| 1.0 | 30 de noviembre de 2026 | Primera versión formal para la liga: 3 sesiones, grupos de 5 a 6, puntaje acumulado, registro de investigación. Cambios frente al diseño anterior: sesión independiente con estado inicial reducido, ONU global entre la ronda 1 y la 2, la Presidenta ya no convoca sesiones extraordinarias y los objetivos y habilidades se escalaron a 2 o 3 rondas |

### Decisiones abiertas

- **Fecha de la sesión 1.** Si es mañana, martes 1 de diciembre, hay poco tiempo para validar lo construido; conviene hacer la sesión de ensayo de la sección 8 hoy o correr la liga una semana.
- **Roles repetidos.** Con hasta 20 jugadores y 10 roles, varios jugadores comparten rol; falta definir el sorteo equilibrado (con reemplazo) y cómo se refleja en el ranking.
- **Texto del chat.** Se propone guardarlo completo para análisis, con consentimiento; la alternativa es guardar solo metadatos.
- **Premios y reconocimientos.** Falta que los organizadores definan el premio del campeón y si se entregan los reconocimientos adicionales.
- **Simulación de balance.** Ningún parámetro está validado; falta simular partidas con bots de 2 y 3 rondas para comprobar que haya perdedores reales y que ningún rol domine.

### 3.3 Eventos, índice de crisis, trueque y ONU

- **R-3.14 Eventos.** Desde la ronda 2, cada jugador roba un evento propio por ronda de este mazo. Los eventos frecuentes de su rol pesan el doble. El daño es el efecto base × intensidad del índice × multiplicador del rol, menos la reducción por tecnología, con un mínimo de 1. Con intensidad ×2 se roba un segundo evento con la mitad de daño.

| Evento | Efecto base |
| --- | --- |
| Ola de calor | −3 agua |
| Sequía | −2 de producción de alimentos por acción durante lo que resta de la sesión |
| Inundación | −2 refugios |
| Plaga | −3 alimentos |
| Epidemia | −2 población |
| Incendio forestal | −2 alimentos y −1 refugio |
| Tormenta extrema | −1 refugio y −1 confianza |
| Crisis social | −2 confianza |
| Migración climática | +3 población entrante; sin capacidad libre produce hacinamiento |
| Lluvias favorables | +3 agua |

- **R-3.14b Catástrofe semanal.** Desde la semana 2, al abrir cada ronda cae una catástrofe global sobre todos los países vivos, distinta de la de la semana anterior (P-37). Se anuncia con un titular de noticiero, una historia exagerada para 2080, el fenómeno real en el que se basa, su efecto exacto y cómo mitigarla. El daño base se multiplica por la intensidad del índice de crisis (×1,5 o ×2), se ajusta por la Geoingeniería (mitad o ×1,5) y la Moratoria le resta 1. Si el país cumple el umbral de mitigación, cada daño baja según la tabla (puede llegar a 0). Cada jugador ve solo su propio impacto; las reservas ajenas siguen privadas. Cada catástrofe marca además el recurso escaso de la semana (R-3.16c).

| Catástrofe | Efecto base | Mitigación | Escaso | Base real |
| --- | --- | --- | --- | --- |
| Cúpula de calor continental | −3 agua | Tecnología ≥ 2: −1 daño | Agua | Cúpula de calor del noroeste del Pacífico, 2021 |
| Colapso del monzón | −3 alimentos | Agua ≥ 12: −2 daño | Alimentos | Fallos del monzón en India, 2002 y 2009 |
| Huracán de categoría 6 | −2 refugios y −1 confianza | Refugios ≥ 10: −1 a cada daño | Refugios | Huracán Otis, Acapulco, 2023 |
| Gran deshielo y marea alta | −2 refugios y −1 agua | Tecnología ≥ 3: −1 a cada daño | Refugios | Deshielo de Groenlandia y mareas en Miami y Yakarta |
| Plaga de langostas transcontinental | −3 alimentos | Tecnología ≥ 2: −1 daño | Alimentos | Langosta del desierto en África Oriental, 2019 y 2020 |
| Megaincendio amazónico | −2 alimentos, −1 refugio y crisis +2 | Confianza ≥ 6: −1 a cada daño | Agua | Incendios amazónicos de 2019 y sequía de 2023 y 2024 |
| Tormenta solar y apagón | −2 agua y −1 confianza | Tecnología ≥ 3: −1 a cada daño | Confianza | Evento Carrington, 1859, y apagón de Quebec, 1989 |
| Pandemia de dengue tropical | −2 población | Refugios ≥ 10: −1 daño | Agua | Récord de dengue en América, 2024 |
| Éxodo climático masivo | +2 población y −1 alimento | Refugios ≥ 10: −1 daño | Refugios | Inundaciones de Pakistán, 2022 |

- **R-3.15 Índice de crisis.** El mundo tiene un único índice (P-21 a P-24). Sube por el avance natural, +2 por cada Producción forzada y +15 si una Geoingeniería falla; baja −10 con la Moratoria climática y −2 con cada Santuario natural. Los jugadores ven un índice oficial menor que el real (P-36); solo la Científica ve el real, y es el real el que define la intensidad.
- **R-3.16 Trueque libre.** Cualquier jugador puede ofrecer un trato a cualquier otro jugador del mundo, sin tabla de equivalencias. Los tipos son inmediato (atómico), diferido, regalo y pacto. Se pueden ofrecer agua, alimentos, refugios, créditos de energía, semillas, confianza (R-3.16b), servicios de rol y población (solo por Reubicación o acogida). La tecnología no se transfiere.
- **R-3.16b Aval de confianza.** La confianza es un recurso de cada país y se puede entregar en un trato o regalo: quien da pierde esos puntos y quien recibe los gana (máximo 10). Hasta P-26b puntos por lado y por oferta, y quien da debe conservar al menos 1 de confianza; la confianza retenida como garantía cuenta como ya gastada. Es una transferencia voluntaria, así que no se duplica para la Presidenta. Regalar confianza a un país con 3 o menos cuenta como ayuda. Cada jugador ve su confianza disponible y la que tiene retenida en garantías.
- **R-3.16c Mercado de la semana.** Cada semana hay un recurso en alta demanda: el que marca la catástrofe (agua en la semana de calma). Quien entrega más de ese recurso del que recibe en un trato inmediato, diferido o regalo gana +1 confianza (una vez por semana) y suma una semana abastecida a su cooperación (P-33b).
- **R-3.17 Garantía e incumplimiento.** Quien promete una entrega diferida puede apostar confianza dentro del rango P-26, que se retienen hasta cumplir. Si incumple, pierde lo que sea mayor entre 2 puntos y la garantía, la contraparte gana +1 y queda una marca pública. Un trato diferido debe vencer dentro de la misma sesión; los que sigan abiertos al cerrar la última ronda cuentan como incumplidos.
- **R-3.18 Límites del trueque.** Cada jugador tiene hasta P-25 ofertas activas. Cada pareja de jugadores suma confianza y puntos solo por sus primeros P-27 tratos cumplidos. El bono por ayudar solo se otorga si el receptor tiene reservas Bajas o Críticas, o déficit proyectado. El sistema rechaza ofertas con recursos que el emisor no tiene.
- **R-3.19 Chat.** Hay chat público del mundo, chat privado entre dos jugadores y subgrupos de hasta 4.
- **R-3.20 ONU global.** Se celebra entre la ronda 1 y la ronda 2 de cada sesión, con todos los jugadores del mundo. El sistema sortea P-28 mociones; cada jugador vota Sí, No o Abstención en secreto hasta el cierre. Gana la moción con más Sí que No (las abstenciones no cuentan) y un empate la rechaza. Se requiere quórum P-29, y el voto de la Presidenta pesa P-30.
- **R-3.20b Qué se vota y qué se debate.** Cada moción se presenta como una pregunta literal (por ejemplo: "¿Debe cada país que vote Sí aportar 3 de agua a un fondo común para los países en déficit?"), con dos argumentos a favor y dos en contra para el debate en el chat, lo que pasa si se aprueba, lo que pasa si se rechaza, lo que gana quien vota Sí y lo que paga. El quórum cuenta solo votos reales: las abstenciones automáticas de países ausentes no cuentan para alcanzarlo. Pagar una moción aprobada da +3 puntos de cooperación (máximo 2 aportes).
- **R-3.21 Efectos globales.** La ONU aplica sus efectos a todo el mundo: quienes votaron Sí pagan los costos y los fondos se reparten entre los países con déficit del mundo.
- **R-3.22 Poderes de rol en la ONU.** La Presidenta reemplaza una de las mociones sorteadas por otra del mazo (una vez por sesión). El activista veta una moción de riesgo ambiental (una vez por sesión). Los desplazados añaden Cuotas de acogida a la agenda. La líder obliga a repetir la votación de una moción recién cerrada una vez por sesión en toda la liga; gana quien la pida primero.

| Moción | Tipo | Costo para quienes votan Sí | Efecto si se aprueba |
| --- | --- | --- | --- |
| Fondo global de agua | Aporte | 2 agua cada uno | Se reparte entre los países con déficit proyectado del mundo |
| Moratoria climática | Mixta | Producción −1 por acción y sin Producción forzada | El índice del mundo baja 10 y los eventos pierden 1 punto de intensidad hasta el fin de la sesión |
| Cuotas de acogida | Mixta | Reciben hasta 2 personas de países hacinados | Los países hacinados no pierden población; quienes acogen ganan +1 confianza por persona |
| Geoingeniería (riesgo ambiental) | Aporte | 1 agua y 1 alimento | Con 50% los eventos sufren la mitad de daño hasta el fin de la sesión; con 50% el índice sube 15 y el daño es ×1,5 |
| Racionamiento coordinado | Obligatoria | Ninguno | Todos consumen 1 agua y 1 alimento menos hasta el fin de la sesión, sin perder confianza |
| Sanción a un incumplidor | Mixta | No comerciar con el país objetivo hasta el fin de la sesión | El país del mundo con más tratos incumplidos pierde 1 confianza |
| Auditoría transparente | Obligatoria | Ninguno | Todos los países revelan sus reservas exactas |
| Pacto de conocimiento | Aporte | 2 unidades de agua o alimentos | Con 3 o más Sí en el mundo, quienes votaron Sí investigan a mitad de costo hasta el fin de la sesión |

### 3.4 Roles

**R-3.23** Los 10 roles se reparten según R-2.4. Cada rol tiene arranque, pasivo, debilidad, habilidad, secreto, afinidad con los eventos y objetivo. Las cantidades se redujeron frente al diseño original porque la sesión es corta, y todas están por simular. Las habilidades se limitan por sesión, no por recarga.

**Perfil económico**

| Rol | Arranque (solo lo que cambia) | Pasivo por ronda | Debilidad |
| --- | --- | --- | --- |
| Agricultor | Alimentos 8, agua 5 | +2 alimentos gratis | Captar agua rinde −1 |
| Médico de emergencia | Sin cambios | Pierde la mitad de población por hambre y epidemias | Ambas acciones de producir rinden −1 |
| Científica climática | Tecnología 1 | Investigar cuesta la mitad (hacia arriba); ve su pronóstico con 2 rondas de anticipación | Consume 1 agua extra por ronda |
| Presidenta del gobierno | Confianza 7 | +1 confianza | Toda pérdida de confianza se duplica |
| Empresario energético | Confianza 4 | Genera 1 crédito de energía (+1 acción para quien lo use) | Tormenta e Incendio le causan ×1,5 de daño |
| Líder comunitaria | Sin cambios | +1 confianza al ayudar sin pedir nada a cambio (máximo 1 por ronda) | Cultivar rinde −1 |
| Representante de desplazados | Población 12, refugios 3 | Construir refugio cuesta 1 alimento menos | Hacinamiento desde la ronda 1 |
| Activista ambiental | Sin cambios | Incendio y Sequía causan la mitad de daño | Investigar cuesta +50% y construir cuesta +1 alimento |
| Representante militar | Sin cambios | +1 refugio gratis | Captar agua rinde −1; confiscar cuesta confianza |
| Periodista | Refugios 4 | Ve el tipo de evento de todos los países | Sus reservas exactas son siempre públicas |

**Habilidad activa y secreto**

| Rol | Habilidad (usos por sesión) | Secreto con efecto real |
| --- | --- | --- |
| Agricultor | Recuperación agrícola: una acción de Cultivar rinde ×2 (1) | Tiene 2 semillas resistentes: quien reciba una es inmune a Plaga y sufre media Sequía hasta el fin de la sesión |
| Médico de emergencia | Triaje: evita hasta 2 pérdidas de población en un país; si es ajeno, +1 confianza propia (2) | Su refugio principal cae con la primera Inundación: esa vez pierde 2 refugios extra |
| Científica climática | Informe científico: reduce a la mitad un evento propio o ajeno (1); primera investigación gratis | Ve el índice de crisis real |
| Presidenta del gobierno | Agenda: reemplaza una moción sorteada de la ONU (1); su voto pesa P-30 | Sus reservas se muestran un nivel por encima del real hasta que alguien las exponga |
| Empresario energético | Contrato energético: vende créditos a otros jugadores | Tiene un depósito privado de 4 agua y 4 alimentos que no cuenta en su nivel público |
| Líder comunitaria | Asamblea: repite una votación ONU recién cerrada (1 por liga y sesión) | Su comunidad guarda 5 agua ocultas que puede negociar |
| Representante de desplazados | Reubicación: manda hasta 3 de población a un país que acepte (2); añade Cuotas de acogida | Si un país acepta recibir 4 personas de una vez, ambos ganan +2 confianza |
| Activista ambiental | Veto ambiental (1); Evaluación de impacto de una moción (1) | Santuario natural: entrega +3 agua o alimentos a un país sin gastar los propios y baja 2 el índice (1) |
| Representante militar | Operación de recuperación: dado de 3 a 6 gana 4 recursos, de 1 o 2 pierde 1 población y 1 confianza (1); confiscar 3 unidades a un país con confianza de 2 o menos (1) | Conoce un laboratorio abandonado: operación especial con 50% de +2 tecnología o 50% de −3 población |
| Periodista | Publicar: revela las reservas exactas de un país; si ocultaba algo, pierde 2 confianza y el periodista gana 1 (2) | El sistema le avisa en privado qué país tiene acopio clandestino, sin decir cuánto |

**Afinidad con los eventos**

| Rol | Eventos frecuentes | Vulnerable a | Resistente a |
| --- | --- | --- | --- |
| Agricultor | Sequía, Plaga | Sequía y Plaga ×1,5 | Epidemia |
| Médico de emergencia | Epidemia, Ola de calor | Ola de calor ×1,5 | Epidemia (por su pasivo) |
| Científica climática | Tormenta extrema, Incendio | Incendio ×1,5 | Sequía |
| Presidenta del gobierno | Crisis social, Inundación | Crisis social ×2, Inundación ×1,5 | Ola de calor |
| Empresario energético | Tormenta extrema, Incendio | Tormenta e Incendio ×1,5 | Crisis social |
| Líder comunitaria | Migración, Epidemia | Epidemia ×1,5 | Crisis social |
| Representante de desplazados | Migración, Inundación | Inundación ×1,5 | Sequía |
| Activista ambiental | Incendio, Sequía | Plaga ×1,5 | Incendio y Sequía (por su pasivo) |
| Representante militar | Crisis social, Tormenta extrema | Epidemia ×1,5 | Inundación |
| Periodista | Ola de calor, Crisis social | Inundación ×1,5 | Plaga |

**Objetivos** (al cierre de la última ronda de la sesión; hay que cumplir todas las condiciones; valor de reservas = agua × 3 + alimentos × 2 + refugios)

| Rol | Condiciones |
| --- | --- |
| Agricultor | Alimentos ≥ 20, población ≥ 12, agua ≥ 8 |
| Médico de emergencia | Población ≥ 12, confianza ≥ 7, agua ≥ 10 |
| Científica climática | Tecnología ≥ 3, población ≥ 11 y al menos 2 países del mundo con tecnología ≥ 2 |
| Presidenta del gobierno | Confianza ≥ 9, refugios ≥ 8, población ≥ 11 |
| Empresario energético | Valor de reservas ≥ 75, tecnología ≥ 2, al menos 3 créditos de energía vendidos |
| Líder comunitaria | Confianza ≥ 7, población ≥ 11, al menos 2 ayudas entregadas y ningún país del mundo colapsado |
| Representante de desplazados | Población ≥ 11 sin superar la capacidad, confianza ≥ 5, al menos 1 acuerdo de reubicación o acogida cumplido |
| Activista ambiental | Índice de crisis real del mundo ≤ 30, confianza ≥ 6, población ≥ 10 |
| Representante militar | Refugios ≥ 10, alimentos ≥ 14, agua ≥ 10 |
| Periodista | Confianza ≥ 8, al menos 1 publicación, población ≥ 10 |
