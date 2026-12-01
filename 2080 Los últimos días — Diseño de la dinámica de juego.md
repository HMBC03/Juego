# 2080: Los últimos días — Diseño de la dinámica de juego

Nov 24, 2026 · @has

## 1. Visión general

El juego pasa de una simulación guiada por un manipulador a una partida de 3 a 10 países que compiten por sobrevivir y cooperan para evitar el colapso global. Se recomiendan 4 a 8 jugadores y 12 rondas.

Cada jugador gobierna un país con población, recursos, confianza y tecnología propias. Recibe sus propios eventos climáticos, tiene un objetivo secreto distinto y puede negociar libremente con los demás. Cada tres rondas, todos se sientan en la ONU para decidir medidas que afectan a la comunidad.

### Qué cambia respecto a hoy

| Aspecto | Hoy | Juego nuevo |
| --- | --- | --- |
| Moderación | El manipulador aplica eventos, consumo y trueques | No hay manipulador: el sistema ejecuta todas las reglas |
| Anfitrión | Solo administra | Crea la sala, ajusta la configuración y también juega |
| Vista del jugador | Una carta de personaje y la bolsa común | Panel de país: recursos, población, confianza, pronóstico, ofertas y objetivo |
| Recursos | Bolsa común = suma de mochilas | Cada país tiene su inventario; la suma global queda solo como indicador |
| Eventos | Un mismo evento para todos | Un evento propio por jugador, con pronóstico |
| Trueque | Lo registra el manipulador con equivalencias fijas | Libre entre jugadores, sin tabla fija de precios |
| Confianza | Un solo valor para toda la comunidad | Un valor por jugador que se gasta, se apuesta y se pierde |
| Ganar | No existe | Objetivo propio, niveles de resultado y puntaje de legado |
| Decisiones colectivas | Votación extraordinaria vía manipulador | Sesiones ONU cada 3 rondas |

### Principios de diseño

1. **Todo es automático.** Ninguna persona arbitra: el sistema valida inventarios, aplica eventos y cierra rondas.
2. **Cada país tiene su propio destino.** Eventos, objetivos y secretos son distintos, así que nadie juega la misma partida.
3. **Nadie se salva solo.** Si la mitad de los países colapsa, o el índice de crisis llega a 100, la partida termina mal para todos.
4. **La confianza es moneda.** Se gana cumpliendo tratos, se gasta en acciones fuertes y se apuesta como garantía.
5. **La información es asimétrica.** Las reservas exactas son privadas, los pronósticos son parciales y cada rol guarda un secreto con efecto real.

## 2. Estado de cada país

Cada jugador maneja seis variables; la población es lo que realmente consume y puntúa, y los refugios la limitan. Los valores iniciales son la base de todos los países, y cada rol los modifica en la sección 3.

| Variable | Rango | Inicio | Qué hace |
| --- | --- | --- | --- |
| Población | 0 a sin tope | 10 | Consume agua y alimentos, suma puntos y puede crecer o morir |
| Agua | 0 o más | 10 | Consumo y moneda de cambio (valor de referencia 3) |
| Alimentos | 0 o más | 10 | Consumo y moneda de cambio (valor de referencia 2) |
| Refugios | 0 o más | 6 | Cada refugio aloja 2 personas (valor de referencia 1) |
| Confianza | 0 a 10 | 6 | Estabilidad interna; se gasta, se apuesta y se pierde |
| Tecnología | 0 a 5 | 0 | Aumenta la producción y reduce el daño de los eventos |

**Qué es público y qué es privado.** Todos ven población, confianza, tecnología, rol y el historial de tratos cumplidos e incumplidos. Las cantidades exactas de agua, alimentos y refugios son privadas; los demás solo ven un nivel (Crítico, Bajo, Estable o Alto).

### Población y consumo

Al cierre de cada ronda se resuelve en este orden:

1. **Consumo.** Cada país gasta agua y alimentos iguales a la población dividida entre 5, redondeada hacia arriba. Con 10 personas son 2 y 2; con 11 a 15 son 3 y 3; con 16 a 20 son 4 y 4.
2. **Déficit.** Por cada unidad que falte, la población baja 1. Si hubo cualquier déficit, la confianza baja 1; con déficit en dos rondas seguidas baja 2.
3. **Capacidad.** La capacidad es refugios × 2. Si la población la supera, se pierde 1 persona y la confianza baja 1 (hacinamiento).
4. **Crecimiento.** Sin déficit, con capacidad libre y confianza de 4 o más, la población crece 1. Con confianza de 8 o más crece 2.

### Confianza

La confianza es el recurso más frágil porque se gasta para actuar y se pierde por fallar.

| Sube | Baja |
| --- | --- |
| +1 por trato cumplido (máximo +2 por ronda) | −1 por déficit en el cierre (−2 si es la segunda ronda seguida) |
| +1 si la población creció en la ronda | −1 por hacinamiento |
| +1 con la acción Acto público | −2 por incumplir un trato diferido |
| +1 por ayudar a un país en déficit (máximo 1 por ronda) | −1 por Racionamiento de emergencia; −2 por Producción forzada |

**Umbrales.** Con confianza de 8 o más la población crece 2 por ronda. Con 3 o menos la producción baja 1 por acción (tensión social). Con 2 o menos hay disturbios y se pierde 1 persona por ronda. Con 0 durante dos rondas seguidas el país colapsa.

### Tecnología

Investigar cuesta 3 más el nivel actual, pagado con cualquier mezcla de agua y alimentos. Pasar de 0 a 1 cuesta 3; de 4 a 5 cuesta 7.

| Nivel | Efecto acumulado |
| --- | --- |
| 1 | +1 de producción en una acción de producir por ronda |
| 2 | Cada evento causa 1 unidad menos de daño (mínimo 1) |
| 3 | Ves tu pronóstico con 2 rondas de anticipación |
| 4 | Otro +1 de producción en una acción por ronda |
| 5 | Los eventos causan la mitad de daño (redondeado hacia arriba) |

## 3. Los 10 roles

Se mantienen los 10 roles del código, pero cada uno gana efectos numéricos propios y deja de depender de que un manipulador autorice sus poderes. Un rol es único por sala y no se puede repetir.

### Verificación del código actual

Los 10 roles existen con objetivo, recurso y secreto, pero tienen tres problemas que este diseño corrige:

- **Dependen de un árbitro.** Científica, Presidenta y Periodista nombran al manipulador de forma explícita. Los otros siete describen propuestas sin decir quién las resuelve.
- **No cambian la economía.** Todos arrancan con las mismas mochilas, así que el rol no altera cuánto produces ni cuánto sufres.
- **Objetivos y secretos son solo texto.** No se pueden medir ni verificar, y ningún secreto cambia el juego.

### Respuestas a las dudas de diseño

**¿Reciben recursos por ronda o producen?** Producen. No hay sueldo fijo: cada ronda tienen 2 acciones para producir, construir, investigar o hacer diplomacia (sección 4). Además, cada rol tiene un pasivo pequeño que se cobra solo y marca su vocación.

**¿Se pueden repetir roles?** No. Cada rol tiene objetivo y secreto únicos, y repetirlos rompería la asimetría y el balance. Los jugadores eligen entre los roles libres, o el anfitrión activa la asignación aleatoria. Si hay menos de 10 jugadores, los roles sin elegir quedan fuera de la partida.

### Perfil económico

| Rol | Arranque (solo lo que cambia) | Pasivo por ronda | Debilidad |
| --- | --- | --- | --- |
| Agricultor | Alimentos 12, agua 8 | +2 alimentos gratis | Sequía y Plaga le causan ×1,5 de daño; Captar agua rinde −1 |
| Médico de emergencia | Sin cambios | Pierde la mitad de población por hambre y epidemias | Ambas acciones de producir rinden −1 |
| Científica climática | Tecnología 1 | Investigar cuesta la mitad (redondeado hacia arriba) | Consume 1 agua extra por ronda |
| Presidenta del gobierno | Confianza 7 | +1 confianza | Toda pérdida de confianza se duplica |
| Empresario energético | Confianza 4 | Genera 1 crédito de energía | Tormenta e Incendio le causan ×1,5 de daño |
| Líder comunitaria | Sin cambios | +1 confianza al ayudar sin pedir nada a cambio (máximo 1 por ronda) | Cultivar rinde −1 |
| Representante de desplazados | Población 12, refugios 3 | Construir refugio cuesta 1 alimento menos | Hacinamiento desde la ronda 1 |
| Activista ambiental | Sin cambios | Incendio y Sequía causan la mitad de daño | Investigar cuesta +50%; construir cuesta +1 alimento |
| Representante militar | Sin cambios | +1 refugio gratis | Captar agua rinde −1; confiscar cuesta confianza |
| Periodista | Refugios 4 | Ve el tipo de evento que recibirá cada país | Sus reservas exactas son siempre públicas |

### Habilidad activa y secreto

La habilidad se usa cuando el jugador quiere y tiene recarga. El secreto es información o un activo oculto que solo el jugador conoce al inicio.

| Rol | Habilidad activa (recarga) | Secreto con efecto real |
| --- | --- | --- |
| Agricultor | Recuperación agrícola: una acción de Cultivar rinde ×2 (cada 3 rondas) | Tiene 2 semillas resistentes: quien reciba una es inmune a Plaga y sufre media Sequía durante 3 rondas |
| Médico de emergencia | Triaje: evita hasta 2 pérdidas de población en un país, propio o ajeno; si es ajeno, +1 confianza (cada 2 rondas) | Su refugio principal cae con la primera Inundación: esa vez pierde 2 refugios extra |
| Científica climática | Informe científico: reduce a la mitad un evento, propio o ajeno (cada 3 rondas); su primera investigación es gratis | Ve el índice de crisis real; desde la ronda 4 los demás ven una cifra 15 puntos menor |
| Presidenta del gobierno | Sesión extraordinaria: convoca una votación ONU fuera de calendario (una vez por partida); su voto vale 2 | Sus reservas se muestran un nivel por encima del real hasta que alguien las exponga |
| Empresario energético | Contrato energético: vende créditos que dan +1 acción a quien los use en una ronda | Tiene un depósito privado de 6 agua y 6 alimentos que no cuenta en su nivel público |
| Líder comunitaria | Asamblea: obliga a repetir una votación ONU recién cerrada (una vez por partida) | Su comunidad guarda 8 agua ocultas que puede negociar |
| Representante de desplazados | Reubicación: manda hasta 3 de población a un país que acepte (cada 2 rondas); añade Cupos de evacuación a la agenda ONU | Si un país acepta recibir 6 personas de una vez, ambos ganan +2 confianza |
| Activista ambiental | Veto ambiental: bloquea una moción de riesgo ambiental (una vez por partida); Evaluación de impacto muestra el efecto de una moción en el índice de crisis (cada 3 rondas) | Santuario natural: entrega +4 agua o +4 alimentos a un país sin gastar los propios y baja 2 el índice de crisis (cada 4 rondas) |
| Representante militar | Operación de recuperación: tira un dado, con 3 a 6 gana 6 recursos a elección, con 1 o 2 pierde 1 población y 1 confianza (cada 3 rondas); puede confiscar 3 unidades a un país con confianza de 2 o menos | Conoce un laboratorio abandonado: una operación especial da +2 tecnología con 50% o −3 población con 50% |
| Periodista | Publicar: revela las reservas exactas de un país a todos (cada 2 rondas); si ocultaba algo, pierde 2 confianza y el periodista gana 1 | El sistema le avisa en privado qué país tiene acopio clandestino, sin decir cuánto |

## 4. Economía: cómo se farmean recursos

Cada país tiene 2 acciones por ronda y todo lo que consigue sale de ellas, del trueque o de su rol. Un país de 10 personas gasta 2 agua y 2 alimentos por ronda; con dos acciones de producir genera 8 unidades, así que le sobran unas 4 para construir, investigar o negociar.

### Acciones

Una acción puede repetirse. Con un crédito de energía se gana una acción extra, y el máximo es 3 por ronda.

| Acción | Efecto | Costo |
| --- | --- | --- |
| Captar agua | +4 agua | Ninguno |
| Cultivar | +4 alimentos | Ninguno |
| Construir refugio | +2 refugios | 2 alimentos |
| Investigar | +1 tecnología | 3 más el nivel actual, en agua y/o alimentos |
| Acto público | +1 confianza (máximo 1 por ronda) | Ninguno |
| Inteligencia | Ver el próximo evento de un país y su nivel de reservas | Ninguno |

Estas acciones no gastan acción: enviar o aceptar ofertas, chatear, votar en la ONU y usar una habilidad de rol. Las excepciones son Operación de recuperación, Publicar y Reubicación, que gastan 1 acción.

### Jugadas de riesgo

Son gratuitas en acciones, pero cuestan confianza y empujan el índice de crisis.

| Jugada | Efecto | Costo |
| --- | --- | --- |
| Producción forzada | Una acción de producir rinde +6 en lugar de +4 | −2 confianza y +2 al índice de crisis |
| Racionamiento de emergencia | El consumo baja 1 de agua y 1 de alimentos en el cierre (una vez por ronda) | −1 confianza |

### Orden de cálculo de la producción

1. Producción base de la acción.
2. Modificadores de rol (por ejemplo, Agricultor +2 gratis o Médico −1 por acción).
3. Bonos de tecnología.
4. Penalizaciones por Sequía o por confianza de 3 o menos.
5. Mínimo de 1 unidad por acción de producir.

### Índice de crisis

Es un valor global de 0 a 100 que arranca en 20 y sube 4 por ronda, así que sin intervención llega a unos 68 al final. Define la intensidad de los eventos de toda la partida.

| Índice | Intensidad de eventos |
| --- | --- |
| 0 a 39 | ×1 |
| 40 a 69 | ×1,5 (redondeado hacia arriba) |
| 70 a 99 | ×2 |
| 100 | Colapso global: la partida termina |

**Qué lo sube.** Cada Producción forzada suma 2, una Geoingeniería fallida suma 15 y el avance natural suma 4 por ronda. **Qué lo baja.** La Moratoria climática resta 10 y el Santuario natural del activista resta 2 por uso.

**Índice oficial.** Desde la ronda 4 los jugadores ven un índice oficial 15 puntos menor que el real. Solo la Científica ve el valor real, y es el real el que define la intensidad.

## 5. Rondas y sesión continua

La sala permanece abierta durante toda la partida y cada ronda se cierra sola, por tiempo o cuando todos marcan Listo. La sesión de cada jugador se conserva con su PIN, así que puede salir y volver sin perder su país.

### Antes de empezar

El anfitrión crea la sala y comparte el código. Cada jugador elige un rol libre (o recibe uno al azar) y lo ve en privado junto con su objetivo y su secreto. La partida arranca con 3 jugadores o más y, al empezar, los roles quedan bloqueados.

### Estructura de una ronda

1. **Evento.** Se aplica a cada país el evento que ya conocía por su pronóstico. La ronda 1 no tiene evento para que todos entiendan el panel.
2. **Pronóstico.** Cada jugador ve el tipo del evento que recibirá en la ronda siguiente, sin su intensidad exacta.
3. **Ventana de acción.** Es el corazón de la ronda: cada jugador gasta sus 2 acciones, usa habilidades, chatea y negocia libremente.
4. **ONU.** Al final de la ventana de las rondas 3, 6 y 9 se vota la agenda (sección 8).
5. **Cierre automático.** El sistema resuelve consumo, población, confianza, tratos diferidos, índice de crisis y colapsos, y publica un resumen.

### Modos de tiempo

El anfitrión elige el modo al crear la sala y puede ajustar la duración. Si todos los jugadores activos marcan Listo, la ronda se cierra antes.

| Modo | Duración por ronda | Partida de 12 rondas | Uso recomendado |
| --- | --- | --- | --- |
| Sesión en vivo | 6 minutos | Cerca de 1 hora y 15 minutos | Clase, taller o evento con todos conectados |
| Continua | 24 horas (ajustable de 6 a 48) | 12 días | Amigos o equipos que juegan a ratos |

### Poderes del anfitrión

- Antes de empezar: elige modo, número de rondas (8 a 16), asignación de roles y mociones activas.
- Durante la partida: puede pausar el reloj para todos y expulsar a un jugador inactivo.
- Nunca ve información privada de otros países ni puede alterar resultados.

### Inactividad y reconexión

Si un jugador no actúa en una ronda, entra el piloto automático: produce lo necesario para cubrir el consumo, no acepta tratos y se abstiene en la ONU. Tras 3 rondas seguidas inactivo pasa a estado Abandonado, sigue contando en el cálculo de colapso global y puede volver en cualquier momento con su PIN.

La campana de notificaciones avisa de ofertas recibidas, eventos, ONU abierta y cierre de ronda.

## 6. Eventos climáticos individuales

Cada jugador roba un evento propio por ronda, de un mazo de 10 cartas con probabilidades distintas según su rol. Como cada país conoce su evento una ronda antes, siempre hay tiempo para prepararse, pedir ayuda o vender un excedente.

### Mazo base

| Evento | Efecto base |
| --- | --- |
| Ola de calor | −3 agua |
| Sequía | −2 de producción de alimentos por acción durante 2 rondas |
| Inundación | −2 refugios |
| Plaga | −3 alimentos |
| Epidemia | −2 población |
| Incendio forestal | −2 alimentos y −1 refugio |
| Tormenta extrema | −1 refugio y −1 confianza |
| Crisis social | −2 confianza |
| Migración climática | +3 población entrante; sin capacidad libre produce hacinamiento |
| Lluvias favorables | +3 agua (único evento puramente positivo) |

### Cómo se calcula el daño

1. Efecto base de la carta.
2. Multiplicador del índice de crisis (×1, ×1,5 o ×2).
3. Multiplicador del rol (vulnerable o resistente, tabla siguiente).
4. Reducción por tecnología (nivel 2 o más).
5. Informe científico, Semillas resistentes o Triaje si alguien los usó.
6. Mínimo de 1 unidad de daño cuando el evento es negativo.

Con el índice de crisis en 70 o más, cada jugador roba un segundo evento por ronda con la mitad de intensidad.

### Afinidad de cada rol

Los eventos frecuentes pesan el doble en el mazo del jugador. Vulnerable significa que el daño se multiplica; resistente, que se reduce a la mitad.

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

### Pronóstico e información

- **Pronóstico propio.** Cada jugador ve el tipo del evento de la ronda siguiente, sin la intensidad exacta. Con tecnología 3 lo ve con 2 rondas de anticipación.
- **Pronóstico ajeno.** El periodista ve el de todos; cualquiera puede espiar el de un país con la acción Inteligencia.
- **Sin verificación.** Un jugador puede contar su pronóstico a otros, y mentir sobre él es parte del juego.
- **Eventos públicos.** Una vez aplicado, todos ven qué evento golpeó a cada país.

### Mitigación

Las defensas son tecnología, reservas, refugios libres para la migración, el trueque y las habilidades de rol. Un país con reservas suficientes aguanta un evento; uno sin ellas necesita ayuda o cae.

## 7. Negociación libre

Cualquier jugador puede ofrecer un trato a cualquier otro, sin manipulador y sin tabla de equivalencias; el sistema solo valida inventarios y ejecuta lo acordado. El precio lo fija la negociación, y los valores 3, 2 y 1 de agua, alimentos y refugios quedan como referencia visual, no como regla.

### Qué se puede ofrecer

- Agua, alimentos y refugios.
- Créditos de energía del empresario, semillas del agricultor y servicios de rol (Triaje, Informe científico, Santuario).
- Población, solo mediante Reubicación o un acuerdo de acogida.
- Pactos de voto en la ONU, que son promesas registradas y solo obligan si llevan garantía.

La tecnología y la confianza no se pueden vender ni regalar.

### Tipos de trato

| Tipo | Cómo se ejecuta | Riesgo |
| --- | --- | --- |
| Inmediato | Los dos lados se entregan a la vez cuando el receptor acepta; el sistema valida los inventarios | Ninguno: es atómico |
| Diferido | La entrega ocurre en una ronda futura acordada, con garantía opcional de confianza | Quien entrega después puede incumplir |
| Regalo | Una sola parte entrega y no pide nada | Ninguno; si el receptor estaba en déficit, el donante gana +1 confianza |
| Pacto | Un compromiso de voto o de ayuda condicionada | Solo cumple si lleva garantía |

### Garantía de confianza

Quien promete una entrega diferida puede apostar de 1 a 3 puntos de confianza. Esos puntos se retienen y se descuentan de su confianza hasta que cumpla, y entonces se devuelven. Si incumple, pierde lo que sea mayor entre 2 puntos y la garantía, la contraparte gana +1 y queda una marca pública de incumplidor.

### Ciclo de una oferta

1. El emisor compone la oferta: qué entrega, qué pide, tipo, garantía y plazo.
2. El receptor la acepta, la rechaza o devuelve una contraoferta.
3. Una oferta inmediata expira al cierre de la ronda; una diferida, al vencer su plazo de entrega.
4. Cada jugador puede tener hasta 5 ofertas activas.

### Comunicación y privacidad

Hay chat público de la sala, chat privado entre dos jugadores y grupos de hasta 4 para alianzas. El contenido de cada trato es privado; todos ven que dos países cerraron un trato y el contador de tratos cumplidos e incumplidos de cada jugador.

### Anti-abuso

- Cada pareja de jugadores suma confianza y legado solo por sus 3 primeros tratos cumplidos, para evitar pactos de granja.
- El bono por ayudar solo se otorga cuando el receptor tiene reservas Bajas o Críticas, o déficit proyectado en el cierre.
- Un jugador no puede ofrecer recursos que no tiene; el sistema rechaza la oferta antes de enviarla.

## 8. Sesiones ONU

Cada país sigue siendo gobernado por su jugador, y cada 3 rondas todos se reúnen en la ONU para votar medidas cuyo costo recae en quienes dicen Sí y cuyo beneficio puede alcanzar a todos. Ese desajuste crea el dilema del polizón: conviene que otros paguen, pero si nadie paga el índice de crisis sube y todos pierden.

### Cuándo y cómo

Hay sesión al final de las rondas 3, 6 y 9, y la Presidenta puede convocar una extraordinaria una vez por partida.

1. **Agenda.** El sistema sortea 3 mociones del mazo. Los desplazados pueden añadir Cuotas de acogida y la Presidenta puede elegir una al convocar su sesión.
2. **Debate.** Hay una ventana de chat de la ONU de 3 minutos en vivo o 6 horas en modo continuo.
3. **Votación.** Cada país vota Sí, No o Abstención y el voto es secreto hasta el cierre. El voto de la Presidenta vale 2.
4. **Resultado.** Gana la moción con más Sí que No; las abstenciones no cuentan y un empate la rechaza. Se necesita que voten al menos la mitad de los jugadores activos.
5. **Efectos.** El sistema los aplica de inmediato, y los votos se vuelven públicos.

### Tipos de efecto

- **Aporte.** Solo pagan quienes votaron Sí, pero el beneficio llega a todos.
- **Obligatoria.** Si pasa, afecta a todos los países por igual, hayan votado lo que hayan votado.
- **Mixta.** Costo y beneficio se reparten según el voto.

### Mazo de mociones

| Moción | Tipo | Costo para quienes votan Sí | Efecto si se aprueba |
| --- | --- | --- | --- |
| Fondo global de agua | Aporte | 3 agua cada uno | Se reparte entre los países con déficit proyectado, hayan votado lo que hayan votado |
| Moratoria climática | Mixta | Producción −1 por acción durante 3 rondas y sin Producción forzada | El índice baja 10 y los eventos de todos pierden 1 punto de intensidad durante 3 rondas |
| Cuotas de acogida | Mixta | Reciben hasta 2 personas de países hacinados | Los países hacinados no pierden población; quienes acogen ganan +1 confianza por persona |
| Geoingeniería | Aporte, riesgo ambiental | 2 agua y 2 alimentos | Con 50% los eventos de todos sufren la mitad de daño durante 3 rondas; con 50% el índice sube 15 y el daño es ×1,5. El activista puede vetarla |
| Racionamiento coordinado | Obligatoria | Ninguno | Todos consumen 1 agua y 1 alimento menos durante 2 rondas, sin perder confianza |
| Sanción a un incumplidor | Mixta | No comerciar con el país objetivo durante 2 rondas | El país con más tratos incumplidos pierde 1 confianza |
| Auditoría transparente | Obligatoria | Ninguno | Todos los países revelan sus reservas exactas, lo que expone los secretos de acopio |
| Pacto de conocimiento | Aporte | 3 unidades de agua o alimentos | Si hay 3 o más Sí, quienes votaron Sí investigan a mitad de costo durante 3 rondas |

### Poderes de rol en la ONU

- **Presidenta.** Su voto vale 2 y convoca una sesión extraordinaria.
- **Líder comunitaria.** Obliga a repetir una votación recién cerrada, una vez por partida.
- **Activista ambiental.** Veta una moción de riesgo ambiental y puede consultar el impacto de una moción sobre el índice.
- **Representante de desplazados.** Introduce Cuotas de acogida en la agenda.

### Incentivos

Cada moción aprobada a la que un jugador votó Sí y cuyo costo pagó suma 3 puntos de legado. Así cooperar tiene recompensa propia, y el polizón gana protección pero no puntos.

## 9. Cómo se gana

Hay varios ganadores posibles: cada jugador gana si cumple su objetivo secreto, y el de mayor legado entre ellos se corona líder. La partida termina en la ronda 12, o antes si ocurre un colapso global.

### Objetivos por rol

Se evalúan al cierre de la última ronda y hay que cumplir todas las condiciones de la fila. El valor de reservas es agua × 3 + alimentos × 2 + refugios.

| Rol | Condiciones del objetivo |
| --- | --- |
| Agricultor | Alimentos ≥ 25, población ≥ 14, agua ≥ 12 |
| Médico de emergencia | Población ≥ 15, confianza ≥ 7, agua ≥ 15 |
| Científica climática | Tecnología 5, población ≥ 12 y al menos la mitad de los países con tecnología ≥ 3 |
| Presidenta del gobierno | Confianza ≥ 9, refugios ≥ 12, población ≥ 12 |
| Empresario energético | Valor de reservas ≥ 90, tecnología ≥ 3, al menos 5 créditos de energía vendidos |
| Líder comunitaria | Confianza ≥ 7, población ≥ 12, al menos 4 ayudas entregadas y ningún país colapsado |
| Representante de desplazados | Población ≥ 12 sin superar la capacidad, confianza ≥ 5, al menos 2 acuerdos de reubicación o acogida cumplidos |
| Activista ambiental | Índice de crisis real ≤ 45, confianza ≥ 6, población ≥ 10 |
| Representante militar | Refugios ≥ 14, alimentos ≥ 20, agua ≥ 15 |
| Periodista | Confianza ≥ 8, al menos 2 publicaciones, población ≥ 10 |

### Niveles de resultado

| Nivel | Condición | Cuenta como |
| --- | --- | --- |
| Colapso | Población en 0, o confianza en 0 durante 2 rondas seguidas | Perdedor |
| Superviviente | Llega a la ronda 12 con vida sin cumplir su objetivo | Ni gana ni pierde |
| Próspero | Cumple su objetivo y tiene confianza de 4 o más | Ganador |
| Líder | El mayor legado entre los prósperos | Ganador absoluto |

Si nadie es próspero, el superviviente con más legado recibe la mención de Superviviente destacado, sin título de líder.

### Puntaje de legado

```latex
\text{Legado} = 5P + 3C + 4T + \frac{3A + 2F + R}{10} + 30\,[\text{objetivo}] + 2\,\min(\text{tratos},10) + 3\,\min(\text{ayudas},5) + 3\,\min(\text{ONU},3) - 5\,\text{incumplidos}
```

P es población, C confianza, T tecnología, A agua, F alimentos y R refugios. Los tratos son los cumplidos (máximo 10, con el límite por pareja de la sección 7), las ayudas son las entregadas a países en déficit (máximo 5) y ONU cuenta las mociones aprobadas que el jugador votó Sí y pagó (máximo 3). El empate se rompe por confianza, luego población y luego tratos cumplidos.

### Colapso global

La partida termina antes de tiempo en dos casos:

- La mitad de los países, redondeada hacia arriba, ha colapsado.
- El índice de crisis real llega a 100.

En ese caso nadie puede ser próspero ni líder: los que siguen en pie quedan como supervivientes y los demás como perdedores. Esta regla obliga a ayudar a los débiles, porque dejarlos caer pone en riesgo la victoria propia.

## 10. Balance, casos límite y hoja de ruta

Todos los números de este documento son un punto de partida y deben simularse antes de programar la interfaz. Conviene guardarlos como parámetros editables para ajustarlos sin tocar el código.

### Parámetros ajustables

| Parámetro | Valor inicial | Qué mueve |
| --- | --- | --- |
| Rondas | 12 | Duración y dificultad total |
| Acciones por ronda | 2 | Ritmo de crecimiento |
| Producción base | +4 por acción | Holgura frente al consumo |
| Consumo | población ÷ 5, hacia arriba | Presión demográfica |
| Personas por refugio | 2 | Límite de crecimiento |
| Confianza inicial | 6 | Margen de error al comenzar |
| Avance natural del índice | +4 por ronda | Escalada de eventos |
| Frecuencia de la ONU | Cada 3 rondas | Número de decisiones colectivas |
| Umbral de colapso global | Mitad de los países | Cuánto castiga el abandono de los débiles |

### Qué hay que probar en simulación

- **Tecnología dominante.** Si el nivel 1 se paga en 3 rondas, todos investigarían primero; el costo creciente debe frenarlo.
- **Producción frente a consumo.** Un país que solo produce debe poder sostener 10 a 15 personas, pero no más.
- **Secretos fuertes.** El depósito del empresario y la reserva de la líder no deben decidir la partida por sí solos.
- **Escalada.** El final debe ser duro, sin eliminar a todos antes de la ronda 9.
- **Meta de equilibrio.** Entre 30% y 50% de jugadores prósperos, menos de 15% de partidas con colapso global y ningún rol con una tasa de victoria que duplique a otro.

La simulación se hace con bots por rol en partidas de 4, 6, 8 y 10 jugadores, repetidas miles de veces.

### Casos límite

| Caso | Regla |
| --- | --- |
| País colapsado | Pasa a observador: ve la partida y chatea en público, pero no actúa, no vota ni comercia, y cuenta como colapsado |
| Oferta que ya no es válida | El sistema la cancela al aceptar si falta algún recurso |
| Dos jugadores actúan a la vez | Se resuelven en el orden en que el servidor las recibe |
| Valor fuera de rango | La confianza se recorta a 0–10 y ningún recurso baja de 0 |
| Rol ausente | Sus poderes de ONU y de secreto no existen en esa partida |
| Hacinamiento y déficit a la vez | Se aplican los dos efectos |
| Anfitrión se desconecta | La partida continúa; el reloj sigue |

### Hoja de ruta de implementación

1. **Modelo de datos.** Sala, jugador, país, oferta, evento, moción y registro de movimientos.
2. **Motor de rondas.** Fases, temporizador, piloto automático y cierre automático.
3. **Panel de país.** Recursos, población frente a capacidad, confianza, pronóstico y objetivo.
4. **Producción y eventos.** Acciones, mazo individual y pronóstico.
5. **Negociación.** Ofertas, contraofertas, garantías, chat público, privado y de grupo.
6. **ONU.** Agenda, votación secreta, efectos y poderes de rol.
7. **Resultados.** Legado, niveles, pantalla final y resumen por país.
8. **Balance.** Simulación con bots, ajuste de parámetros y pruebas con jugadores reales.

### Decisiones abiertas

- ¿La partida se juega principalmente en vivo (6 minutos por ronda) o en modo continuo (24 horas)?
- ¿Los roles se eligen o se asignan al azar por defecto?
- ¿Quieres mantener los 10 roles desde la primera versión, o lanzar con 6 y ampliar después?
- ¿El voto en la ONU debe ser secreto o público desde el inicio?

## 11. Prompt para la skill de diseño

Este prompt está listo para pegar en la skill de diseño: conserva la identidad visual actual y describe las pantallas nuevas que exige la dinámica sin manipulador. Basta con ajustar la lista de pantallas si se lanza por fases.

```markdown
Diseña la interfaz completa de "2080: Los últimos días", un juego web multijugador de supervivencia climática y negociación, en español. No hay manipulador: cada jugador gobierna un país y todo lo calcula el sistema.

## Identidad visual (conservar)
- Fondo oscuro verde-azulado casi negro, con degradados radiales sutiles y una retícula tenue.
- Tarjetas de vidrio con bordes finos de color teal y esquinas redondeadas.
- Título en serif de display; etiquetas pequeñas en mayúsculas, monoespaciadas y con tracking alto (por ejemplo "PROTOCOLO 01 · AMENAZA").
- Color con significado fijo: agua = azul, alimentos = verde menta, refugios = ámbar, catástrofe y riesgo = rojo, confianza y éxito = teal brillante, secreto = dorado.
- Pastillas (pills) para estados, barra segmentada de 10 pasos para la confianza, cartas de personaje con icono y halo dorado.
- Sensación general: centro de operaciones del fin del mundo, tenso pero humano, nunca frío ni gamer.

## Contexto del juego
- 3 a 10 jugadores, 12 rondas, un rol único por jugador (10 roles).
- Cada país tiene: población (con capacidad = refugios x 2), agua, alimentos, refugios, confianza 0-10 y tecnología 0-5.
- Cada ronda: se aplica un evento propio, se muestra el pronóstico del siguiente, se juegan 2 acciones, se negocia libremente y el sistema cierra la ronda.
- Cada 3 rondas hay una sesión de la ONU con votación secreta (Sí, No, Abstención).
- Existen un índice de crisis global (0-100) y un puntaje final de legado.

## Pantallas a diseñar
1. Entrada: crear sala o unirse con código de sala y PIN.
2. Lobby: elegir rol (cartas bloqueadas cuando otro las toma), ver objetivo y secreto en privado, marcar Listo; el anfitrión ve la configuración (modo de tiempo, rondas, asignación de roles).
3. Panel de país (pantalla principal): recursos con variación animada (+4, -3), población frente a capacidad en una barra doble, confianza con umbrales marcados en 3 y 8, tecnología en 5 nodos, tarjeta de pronóstico, acciones disponibles (2 por ronda), objetivo y secreto plegables, reloj de ronda y botón Listo.
4. Trueque: bandeja de ofertas recibidas y enviadas con estados (enviada, aceptada, rechazada, contraoferta, vencida), compositor de oferta con tipo (inmediata, diferida, regalo, pacto) y garantía de confianza, y chat público, privado y de grupo.
5. Evento: momento dramático al aplicarse el evento, con daño exacto, mitigaciones aplicadas y el evento de los demás países en una lista pública.
6. ONU: agenda de 3 mociones con etiquetas (Aporte, Obligatoria, Mixta, Riesgo ambiental), costo y efecto de cada una, voto con peso visible, cuenta regresiva, y revelación de votos al cierre.
7. Cierre de ronda: resumen paso a paso (consumo, población, confianza, índice) con animación corta y comprensible.
8. Comunidad: lista de países con población, confianza, tecnología, nivel de reservas (Crítico, Bajo, Estable, Alto) y marcas de tratos cumplidos e incumplidos.
9. Final de partida: niveles (Colapso, Superviviente, Próspero, Líder), objetivo revelado de cada jugador, desglose del legado y línea de tiempo de momentos clave.
10. Modo observador para países colapsados.
11. Carta de rol que voltea para mostrar habilidad activa, debilidad y secreto.

## Componentes y estados
- Medidor de recurso, barra población/capacidad, barra de confianza, nodos de tecnología, termómetro del índice de crisis (oficial vs real solo para quien lo ve).
- Tarjeta de oferta, tarjeta de moción, chip de jugador con rol y estado (en línea, inactivo, piloto automático, abandonado, colapsado).
- Estados vacíos, cargando, error de validación ("No tienes suficiente agua para esta oferta"), reconexión, partida pausada y confirmación de acciones irreversibles.
- Notificaciones en campana: oferta recibida, evento, ONU abierta, ronda por cerrar.

## Requisitos
- Móvil primero (360 px): barra inferior con País, Trueque, ONU y Registro. En escritorio, tres columnas: comunidad, centro de acción y registro.
- Accesibilidad: contraste AA, no depender solo del color (icono + texto), objetivos táctiles de 44 px, foco visible, aria-live para eventos y resultados, respetar reduced motion.
- Microcopy breve en español, en imperativo y con tono narrativo ("Prepárate: la ola de calor llega en la próxima ronda").
- Iconografía propia en SVG; sin personajes ni marcas con derechos de autor.
- Rendimiento: CSS con variables de diseño (tokens), sin librerías pesadas.

## Datos de ejemplo para maquetar
Leonardo, Médico de emergencia: población 10 de 12, agua 10, alimentos 10, refugios 6, confianza 6, tecnología 0, ronda 4 de 12, índice oficial 36, pronóstico: Epidemia, una oferta recibida de Malena (2 agua por 3 alimentos, diferida, garantía 1).

## Entregables
1. Sistema de diseño: tokens de color, tipografía, espaciado, sombras y movimiento.
2. Librería de componentes con todos sus estados.
3. Las pantallas 3, 4 y 6 en HTML y CSS responsive, listas para usar con datos de ejemplo.
4. Guía de microinteracciones: aplicación de evento, ganancia y pérdida de recursos, votación, cierre de ronda y pantalla final.
```
