---
status: draft
updated: 2026-12-11
sources:
  - ../../proyectos/semaforo-produccion/fuentes/SEMAFORO_original.sql
  - ../../sql/semaforo-produccion/01_informe_semaforo_produccion.sql
  - ../../sql/semaforo-produccion/02_job_semaforo_produccion.sql
  - ../../sql/semaforo-produccion/03_validacion.sql
  - ../../components/SemaforoProduccionDashboard.tsx
  - ../../lib/semaforo-produccion/types.ts
  - ../../lib/semaforo-produccion/filters.ts
  - ../../app/api/semaforo-produccion/route.ts
  - ../../app/api/semaforo-produccion/export/route.ts
  - ../../tests/semaforo-produccion.test.mjs
  - ../../docs/semaforo-produccion-api.md
  - ../../sql/ns-plantas/01_informe_ns_plantas.sql
  - ../bi/ns-plantas.md
---

# Proyecto: Semáforo de producción

Informe nuevo en el portal a partir del SP `Planos_Symphony.dbo.SEMAFORO`. **No es una migración de BI**: no hay `.pbip` y no sigue la skill `migrar-bi`, aunque usa el mismo patrón (tabla de reporte + SP + job, endpoint y dashboard). Rama `proyecto/semaforo-produccion`.

Entrega del frontend preparada en `proyecto/semaforo-dashboard` (2026-12-11), integrada con `desarrollador/main` (`daea0bd`). Incluye filtros fijos y botón Mostrar más / Mostrar menos en semáforo y facturación. El desarrollador solicita subir la rama **sin crear PR**; no se une el frontend a main. Las fuentes Excel/Power BI locales quedan fuera de esta entrega.

- **Dueño de negocio:** `pendiente` (Manufactura; en NS Plantas dijeron que "los amortiguadores son fijos y están en el semáforo de producción", [respuesta 1](../bi/ns-plantas.md)).
- **Consumidores actuales de `dbo.SEMAFORO`:** `pendiente` (Excel u otros reportes que lo llamen).
- **Estado:** tabla y SP conciliados el 2026-11-23; job creado y contrato/API aprobados e implementados el 2026-11-24. El desarrollador aprobó L2, L3 y L5–L12 el 2026-12-09, definió L1 y ajustó el mensaje de L4. Conciliación de la corrida del 2026-12-09 cerrada: 3.133 OP en ambos, sin duplicados ni OP exclusivas; B3 sin diferencias en cantidades, disponible PT01, capacidad y amortiguador; B6 vacío. Original 8.850 ms frente a nuevo 1.616 ms. Dashboard implementado localmente en `/semaforo-produccion`, con lint/build y 8 pruebas aisladas correctas. Pendientes: revisión visual, prueba autenticada de API/Excel, permisos, despliegue y cierre con Manufactura. Pruebas específicas L1/L4 aplazadas por decisión del desarrollador.

## Qué calcula

Una fila por orden de fabricación (OP) de `OWOR` en estado planificada (`P`) o liberada (`R`), o cerrada (`L`) en los últimos 30 días, de las bodegas `PT-01`, `PT-02` y `PT-08`, con pedido de venta (`ORDR`), familia en `@FIR_FAM_SYMPH`, amortiguador en `@FIR_AMORTIGUADORES` y molde en `OITM`. Tres semáforos, todos medidos en días hábiles contra el amortiguador de la familia:

| Semáforo | Mide | Fecha meta | Consumo | Colores |
|---|---|---|---|---|
| Liberación | ¿Se liberó la OP a tiempo? | Fecha recomendada de liberación: STOCK = día hábil siguiente a la creación; STANDARD = entrega del lote menos el amortiguador | Días hábiles desde la fecha recomendada hasta la liberación (u hoy) | `>= 100 %` BLACK, `>= 66,6` RED, `>= 33,3` YELLOW, `>= 0` GREEN, negativo CYAN |
| Producción (planta) | ¿La planta cerró dentro del amortiguador? | Fecha ideal = inicio hábil de producción + amortiguador − 1 días hábiles. Inicio = liberación si es hábil; de lo contrario, próximo día hábil (L1, 2026-12-09). | Días hábiles desde ese inicio (día 1) hasta el cierre (u hoy) | `> 100` BLACK, `> 66,6` RED, `> 33,3` YELLOW, `>= 0` GREEN |
| Firplak (programa) | ¿Se cumplió la entrega del lote? | `OWOR.DueDate` | Días hábiles de retraso (negativo = faltan días) | `> 0` BLACK, `> −33,3` RED, `> −66,6` YELLOW, `> −100` GREEN, resto CYAN |

Además: cantidad pendiente de la OP y del lote (todas las OP abiertas del mismo `pedido-línea`), disponible en `PT-01`, capacidad del molde (moldes activos en `OSRN` × `U_NumVueltas` × turnos de la planta) y fecha prometida del ítem (`RDR1.ShipDate` menos los días de distribución del tipo de pedido).

## Problemas de lógica del SP original

Corregidos en el SP nuevo (cada uno tiene su causa en la consulta B4 de [`03_validacion.sql`](../../sql/semaforo-produccion/03_validacion.sql)):

| # | Problema | Efecto en el original | Corrección |
|---|---|---|---|
| L1 | La versión inicial del SP nuevo contaba la liberación como día 1 incluso en días no hábiles. | La fecha ideal y el consumo de producción empezaban antes del inicio hábil definido por el desarrollador. | Decisión del desarrollador (2026-12-09): si la fecha real de liberación no es hábil, el próximo día hábil cuenta como día 1. La fecha ideal y el consumo de producción usan ese inicio. Se conserva la fecha real de SAP. |
| L2 | La liberación recomendada STANDARD empieza a buscar en `n = 1`, así que nunca devuelve la fecha de entrega. | Amortiguador 1 (`MBLP`): un día calendario antes de la entrega, que puede ser sábado o domingo. | Amortiguador 1 = la fecha de entrega del lote. |
| L3 | La búsqueda de la liberación STANDARD solo recorre 15 días calendario (`TOP 15 ... sys.objects`). | Amortiguador 13 (`ESPGAB`): necesita 12 días hábiles (~16 calendario) y queda en `NULL`. | Sin límite: se calcula con el calendario. |
| L4 | La fecha centinela `1900-01-01` solo se reemplaza si hay fecha de entrega y amortiguador. | OP STANDARD sin `DueDate`: fecha recomendada 1900-01-01, consumo de ~46.000 días, BLACK y "No cumplió". | Sin centinela. Si falta la entrega: `La orden de fabricación no tiene fecha de entrega` en color y cumplimiento Firplak; también en liberación para STANDARD, cuya fecha recomendada depende de la entrega. El desarrollador indica que SAP exige esta fecha; se cubre como excepción (2026-12-09). |
| L5 | La liberación STOCK cuenta el día de creación entre los no laborables. | OP STOCK creada un sábado o festivo: recomendada el segundo día hábil, no el primero. | El día hábil siguiente a la creación. |
| L6 | Los días de distribución también empiezan en `n = 1`; si no encuentran fecha en 15 días, restan días calendario. | Tipo de pedido con 0 días: resta 1 día igual. | Días hábiles exactos; 0 = la fecha de envío. |
| L7 | Días de retraso Firplak de una OP **cerrada antes** de la entrega: `BETWEEN FEntLote AND FCierreOP` con los extremos al revés cuenta 0 no laborables. | Días calendario en lugar de hábiles: la OP se ve más adelantada (más GREEN o CYAN). | Días hábiles en los dos sentidos. |
| L8 | Cumplimiento Firplak compara `GETDATE()` (con hora) con la fecha de entrega. | Una OP abierta aparece "No Cumplió" desde las 00:00 del mismo día de entrega. El cumplimiento de planta sí usaba `CAST(GETDATE() AS DATE)`. | Se compara con la fecha de hoy. |
| L9 | Consumo de amortiguador `ELSE 0` para las OP sin liberar. | El color de producción sale GREEN; `SIN LIBERAR` nunca aparece. | Consumo `NULL` y color `SIN LIBERAR`. |
| L10 | El `ELSE` de los colores atrapa los `NULL`. | Sin fecha recomendada o sin fecha de entrega, el color es CYAN ("adelantada"). | Color `SIN DATO`, salvo falta de fecha de entrega: mensaje explícito L4. |
| L11 | El cumplimiento de liberación cae en `ELSE 'Sin liberar'` cuando no hay fecha recomendada. | Una OP **liberada** de tipo distinto a STANDARD/STOCK dice "Sin liberar". Igual con el cumplimiento de planta sin fecha ideal (`NULL`). | `Sin fecha recomendada` y `Sin fecha ideal`. |
| L12 | El lote se arma con `SUBSTRING`/`PATINDEX`: sin dos guiones da `''` o `pedido-`. | Todas las OP con lote vacío o incompleto se suman como un solo lote en la cantidad pendiente del lote. | Lote `NULL` si no tiene el formato `pedido-línea-consecutivo`; no se agrupa. |

### Aprobación de reglas (2026-12-09)

- **Aprobadas por el desarrollador:** L2, L3, L5, L6, L7, L8, L9, L10, L11 y L12.
- **L1 definida:** liberación en día no hábil pasa al próximo hábil para iniciar el cálculo de producción.
- **L4 ajustada:** mensaje explícito si falta la entrega. La obligatoriedad de la fecha en SAP fue informada por el desarrollador; no se verificó la configuración de SAP desde este entorno.
- Estas decisiones no cierran las preguntas R3, R5 y R6 ni equivalen a despliegue o aceptación de Manufactura.

Además, con el original:

- **El SP puede fallar completo.** El `UPDATE` de `FPromEntitem` hace `SUBSTRING` con longitud negativa si un lote no tiene dos guiones, y `CONVERT(INT, ...)` si la línea no es numérica. Como el optimizador puede evaluar la expresión antes del filtro, basta un lote mal escrito en `OWOR`. El nuevo valida el formato antes de convertir (consulta A4).
- **OP repetidas.** El `DISTINCT` no garantiza una fila por OP: si `@FIR_FAM_SYMPH` o `@FIR_AMORTIGUADORES` repiten clave, o si dos pedidos comparten `DocNum` (series distintas), la OP sale dos veces y el cursor (`WHERE Codigo = ...`) les pone la misma fecha ideal. El nuevo falla con aviso en `Cargas_Log` y conserva la carga anterior (consultas A1 y A3).
- **Calendario que vence.** `@FIR_FECHAS_PROD` solo tiene fechas del 2025 al 2028-01-01 ([NS Plantas](../bi/ns-plantas.md)). Para fechas anteriores o posteriores, el original cuenta sábados y domingos como hábiles. El nuevo usa `dbo.Calendario_Laboral` (2013–2040).

Se conservan sin cambio, `pendiente` de confirmar con Manufactura:

| # | Comportamiento | Riesgo |
|---|---|---|
| R1 | `INNER JOIN OITM T7` por `U_Molde`: las OP cuyo artículo no tiene molde no salen. | Si hay plantas sin moldes (p. ej. muebles), desaparecen del semáforo sin aviso. Consulta A2, columna `SinMolde`. |
| R2 | Pedido por `OriginNum = DocNum` y no por `OriginAbs = DocEntry`. | Pedido equivocado si se repite el número. Consulta A3. |
| R3 | La cantidad pendiente del lote suma OP abiertas de **todas** las bodegas, no solo `PT-01/02/08`. | Puede ser intencional. |
| R4 | `U_Linea` fuera de `F01`–`F07`, `F09`–`F11` (p. ej. `F08`): planta `NULL`. | Las OP aparecen sin planta. Consulta A2 por `U_Linea`. |
| R5 | Umbrales con `>=` en liberación y `>` en producción y Firplak. | El 100 % exacto es BLACK en liberación y RED en producción. |
| R6 | `WITH (NOLOCK)` en todas las lecturas de SAP. | Lecturas sucias; aceptable para un semáforo que se recarga cada hora. |

## Rendimiento del SP original

| # | Problema | Costo |
|---|---|---|
| P1 | `INNER JOIN RDR1` y `WOR1` sin usar sus columnas, más `DISTINCT`. | Cada OP se multiplica por (líneas del pedido × componentes de la OP) y luego se ordena todo para quitar duplicados. Es el mayor costo de la primera consulta. |
| P2 | Cursor para la fecha ideal, con `UPDATE ... WHERE Codigo = @Codigo` sobre una tabla temporal sin índice. | N iteraciones × (30 conteos sobre `#FechasProd` + recorrido completo de `#TT_INTERFASE`): crece como N². |
| P3 | Subconsultas correlacionadas por fila contra `#FechasProd` (sin índice) en ocho `UPDATE`, y `TOP 15 ... FROM sys.objects` como tabla de números. | Lee el catálogo del sistema por cada fila. |
| P4 | `FPromEntitem` vuelve a unir `OWOR`, `ORDR` y `RDR1` con una expresión de texto en el `ON`. | Lecturas repetidas de SAP; además puede fallar (ver arriba). |
| P5 | La cantidad pendiente del lote agrupa todo `OWOR` abierto por una expresión `SUBSTRING`/`PATINDEX` repetida. | `GROUP BY` sobre una expresión y unión no sargable con `COLLATE` en los dos lados. |
| P6 | Unos 20 `UPDATE` sobre la tabla temporal y `GETDATE()` evaluado en cada uno. | Pasadas extra; "hoy" puede cambiar a medianoche durante la ejecución. |
| P7 | Se ejecuta completo contra SAP cada vez que alguien lo consulta. | Sin caché: cada uso del semáforo es una consulta pesada en producción. |

## Diseño nuevo

Scripts (los revisa y ejecuta el desarrollador):

- [`01_informe_semaforo_produccion.sql`](../../sql/semaforo-produccion/01_informe_semaforo_produccion.sql): tabla `dbo.Informe_semaforo_produccion` y SP `dbo.sp_Actualizar_Informe_semaforo_produccion`.
- [`02_job_semaforo_produccion.sql`](../../sql/semaforo-produccion/02_job_semaforo_produccion.sql): job `BI - Semáforo producción carga`.
- [`03_validacion.sql`](../../sql/semaforo-produccion/03_validacion.sql): consultas previas (parte A) y comparación con `dbo.SEMAFORO` (parte B).

| Tema | Decisión |
|---|---|
| Grano | Una fila por OP. PK `DocEntry`. |
| Alcance | El mismo del original (ver "Qué calcula"). `WOR1` pasa a `EXISTS` para no cambiar qué OP entran. |
| Carga | Recarga completa en cada corrida: el alcance son unas miles de OP. Dentro de una transacción (`TRUNCATE` + `INSERT`), con `sp_getapplock` y bitácora en `dbo.Cargas_Log` (`Proceso = Informe_semaforo_produccion`). Si falla, la tabla conserva la carga anterior. |
| Días hábiles | `dbo.Calendario_Laboral` de [NS Plantas](../bi/ns-plantas.md) (sábados, domingos, festivos de Colombia y `@FIR_FECHAS_PROD`). Con `NumDiaHabil`, los días hábiles entre dos fechas son una resta y cada fecha meta es una unión con el calendario: sin cursor ni subconsultas por fila. Dependencia: el job semanal de NS Plantas reconstruye el calendario; si falta la fecha de hoy, la carga falla con aviso. |
| Valores que dependen de hoy | Consumos, colores y cumplimientos se calculan en la carga con `@Hoy`. Quedan al corte de `FechaCarga`; por eso el job corre también a las 0:05. |
| Job | Todos los días cada hora de 6:00 a 20:00 (15 corridas) y a las 0:05. Decisión del desarrollador el 2026-11-24 (antes se proponía cada 15 minutos). |
| Índices | PK agrupada por `DocEntry`; `IX_..._Planta` por (`Planta`, `FechaRecomendadaEntrega`) con los colores incluidos, para el filtro principal. |
| `dbo.SEMAFORO` | No se modifica. Opcional, después de validar: que lea la tabla con los mismos nombres de columna (sección 5 del script), para que sus consumidores dejen de recalcular contra SAP. |

### Columnas: original → tabla

| Original | Tabla | Notas |
|---|---|---|
| `Originnum`, `Nro OP`, `SKU`, `Descripción Artículo`, `Cliente` | `PedidoOrigen`, `DocNum`, `CodArticulo`, `Articulo`, `Cliente` | |
| `Planta`, `Familia`, `Tipo Orden`, `Estado`, `Destino` | `Planta`, `Familia`, `TipoOrden`, `Estado`, `Bodega` | `TipoOrden` en mayúsculas y sin espacios. |
| `Cant. Pendiente`, `Cant. Pend. Item`, `Cantidad total`, `Disponible PT01` | `CantidadPendiente`, `CantidadPendienteLote`, `CantidadTotal`, `DisponiblePT01` | |
| `Fecha Creación OP`, `Fecha Recomendada Liberación`, `Fecha Real Liberación` | `FechaCreacion`, `FechaLiberacionRecomendada`, `FechaLiberacion` | |
| `Consumo Para Liberar`, `Color Liberación`, `Color Liberación Txt`, `Cumplimiento Liberación` | `ConsumoLiberacion`, `PctLiberacion`, `ColorLiberacion`, `CumplimientoLiberacion` | |
| `Fecha Entrega Lote`, `Fecha Recomendada de Entrega`, `Fecha Cierre OP`, `Fecha Ideal Entrega Producción` | `FechaEntregaLote`, `FechaRecomendadaEntrega`, `FechaCierre`, `FechaIdealProduccion` | |
| `Consumo Amortiguador Planta`, `Color Producción`, `Color Producción Txt`, `Cumplimiento Planta` | `ConsumoAmortiguador`, `PctProduccion`, `ColorProduccion`, `CumplimientoPlanta` | |
| `Dias Retrazo Firplak`, `Color Firplak`, `Color Firplak Txt`, `Cumplimiento Firplak` | `DiasRetrasoFirplak`, `PctFirplak`, `ColorFirplak`, `CumplimientoFirplak` | |
| `Fecha Prometida Entrega Item`, `NumLote`, `Molde`, `Capacidad Molde`, `Fecha Carga Molde`, `Amortiguador` | `FechaPrometidaItem`, `NumLote`, `Molde`, `CapacidadMolde`, `FechaCargaMolde`, `Amortiguador` | `CapacidadMolde` pasa de texto a `decimal`. |
| — | `DocEntry`, `TipoPedido`, `DiasDistribucion`, `Lote`, `CodMolde`, `FechaCarga` | Nuevas, para filtros y trazabilidad. |

## Validación

Orden para el desarrollador:

1. Parte A de [`03_validacion.sql`](../../sql/semaforo-produccion/03_validacion.sql) (solo lectura). Pegar los resultados aquí; definen R1 a R4.
2. Ejecutar [`01_informe_semaforo_produccion.sql`](../../sql/semaforo-produccion/01_informe_semaforo_produccion.sql) (tabla y SP).
3. Parte B en una sola ventana: ejecuta `dbo.SEMAFORO` y el SP nuevo y compara.
   - B0: tiempo del original frente al nuevo.
   - B1 y B2: mismas OP en los dos (esperado: 0 solo en uno u otro, salvo duplicados del original).
   - B3: cantidades, molde, capacidad y amortiguador sin diferencias; fechas y colores con diferencias solo por L1 a L12.
   - B4: cada diferencia con su causa. Las filas `Revisar` se analizan antes de aprobar.
4. Crear el job con [`02_job_semaforo_produccion.sql`](../../sql/semaforo-produccion/02_job_semaforo_produccion.sql).

### Parte A (2026-11-23, desarrollador)

| Consulta | Resultado | Conclusión |
|---|---|---|
| A1 claves repetidas | Ninguna en `@FIR_FAM_SYMPH` ni en `@FIR_AMORTIGUADORES`. | El SP nuevo no debería fallar por duplicados. |
| A2 OP fuera por cada unión | 2.950 OP en el alcance base. 77 sin familia en `@FIR_FAM_SYMPH` (23 de ellas sin pedido; 54 con `U_Linea` vacía). 0 sin amortiguador, 0 sin molde y 0 sin componentes. Todas las líneas presentes (`F01`–`F06`, `F09`–`F11`) tienen planta. | **R1 cerrado:** la unión con el molde no deja OP fuera hoy. **R4 cerrado:** las OP sin `U_Linea` ya salen por no tener familia, así que ninguna queda con planta `NULL`. Las uniones con `WOR1` y `@FIR_AMORTIGUADORES` tampoco excluyen nada. |
| A3 pedido por `DocNum` | 2.924 OP, 0 con `OriginAbs` distinto. | R2 cerrado: la unión por `DocNum` es correcta hoy. |
| A4 formato del lote | 2.924 correctas y 23 vacías; ninguna con formato incompleto. | El fallo por `SUBSTRING` no ocurre hoy, pero puede ocurrir. L12 afecta a las 23 vacías. |
| A5 tipos de pedido | Los 13 tipos (1–4, 6–10, 12–15) tienen `Code`. `U_Dias_Distr` = 1, salvo el tipo 2 = **0** (631 OP) y el tipo 3 = 3 (388 OP). | **L6 afecta a 631 OP**: el original les resta 1 día que no corresponde. |
| A6 tipos de orden | STANDARD 2.251, STOCK 641 y **55 sin tipo** (19 cerradas, 35 planificadas y 1 liberada). | Las 55 no tienen fecha recomendada de liberación: en el original salen CYAN; en el nuevo, `SIN DATO` (L10, L11). |
| A7 calendario | OP abiertas creadas desde el 2013-08-16 y entregas hasta el 2027-11-05; calendario de 2013 a 2040. | Cubierto. Hay OP abiertas de 2013: antes de 2025, el original contaba los fines de semana como días hábiles. |

### Parte B (2026-11-23, desarrollador): comparación histórica cerrada

Estos resultados corresponden a la versión anterior de L1/L4. Los ajustes del 2026-12-09 están en los scripts, **pendientes de ejecución y nueva conciliación en SQL Server**; no prueban que las reglas nuevas estén desplegadas. NS Plantas conserva su propia regla hasta una decisión explícita para ese informe.

Segunda corrida completa (la primera se repitió por errores del script de validación: intercalación de `#orig` y alias en el `ORDER BY`).

- **B0:** original 7.307 ms, nuevo 1.559 ms (4,7 veces más rápido). En la primera corrida: 8.579 frente a 1.824 ms.
- **B1/B2:** 2.880 OP en los dos (2.876 en la corrida anterior: OP nuevas entre corridas), ninguna repetida ni solo en un lado.
- **B3:** sin diferencias en fecha recomendada de entrega, fecha de carga del molde, cantidades, cantidad pendiente del lote, disponible PT-01, capacidad del molde ni amortiguador.
- **B5:** todas las diferencias tienen causa; **0 `Revisar`**. B6 sin filas. B4 (primeras 500 filas, `Revisar` primero): 397 L6, 67 L2, 28 L3 y 8 L1.

| Columna | OP | Causa |
|---|---|---|
| Fecha recomendada de liberación | 67 + 28 | L2 amortiguador 1; L3 amortiguador largo |
| Fecha ideal | 8 | L1 liberación en día no laborable |
| Fecha prometida del ítem | 630 | L6 cero días de distribución (tipo de pedido 2) |
| Consumo / color / cumplimiento de liberación | 86 / 53 / 55 | Derivados de la fecha recomendada (L2 a L5) |
| Consumo del amortiguador | 323 + 8 | L9 sin liberar (0 → `NULL`); L1 |
| Color de producción | 323 + 4 | L9 sin liberar; derivado del consumo (L1) |
| Cumplimiento de planta | 1 | L1, por la fecha ideal |
| Días de retraso Firplak | 850 | L7 cierre antes de la entrega |
| Color Firplak | 377 | Derivado de los días de retraso (L7) |
| Cumplimiento Firplak | 17 | L8 entrega hoy |

L4, L5, L10 y L11 no aparecieron en los datos de hoy: el código los cubre, pero ninguna OP cae en esos casos ahora.

**Rollback:** `DROP PROCEDURE dbo.sp_Actualizar_Informe_semaforo_produccion; DROP TABLE dbo.Informe_semaforo_produccion;` y borrar el job (ver el script). `dbo.SEMAFORO` no cambia. **Diagnóstico:** `SELECT TOP (10) * FROM dbo.Cargas_Log WHERE Proceso = N'Informe_semaforo_produccion' ORDER BY Inicio DESC;`.

### Nueva conciliación (2026-12-09): corrida conciliada

Evidencia: resultados tabulados y capturas aportados por el desarrollador; adjunto `Pasted text.txt` con el detalle B4 (500 filas). No equivale a acceso directo del agente al servidor.

| Consulta | Resultado recibido |
|---|---|
| A2 | 3.206 OP base; 19 sin pedido y 73 sin familia (incluyen las 19 sin pedido y 54 con línea vacía). Sin casos sin amortiguador, molde o componentes. La fila NULL de 3.206 es el total de ROLLUP; la de 54 corresponde a U_Linea vacía. |
| A3 | 3.187 OP, 0 con OriginAbs distinto. |
| A4 | 3.187 lotes correctos y 19 vacíos. |
| A5 | Tipos de pedido presentes con Code; tipo 2 con 0 días (703 OP), tipo 3 con 3 días (307 OP); los demás con 1 día. |
| A6 | Visibles 16 cerradas y 35 planificadas sin tipo de orden. Otros conteos truncados en la captura; no se transcriben. |
| A7 | Creación mínima 2013-08-16, entrega máxima 2027-11-05; calendario 2013-01-01 a 2040-12-31. |
| B0 | Original 8.850 ms; nuevo 1.616 ms: aproximadamente 5,48 veces más rápido. |
| B1 | 3.133 filas/OP en el original y 3.133 filas en el nuevo; 0 OP repetidas en el original. |
| B2 | Captura sin filas: mismo alcance. |
| B3 | 3.133 OP en ambos. Cero diferencias en fecha ideal, fecha recomendada de entrega, fecha de carga de molde, cumplimiento de planta, cantidad pendiente del lote, cantidades, disponible PT01, capacidad de molde y amortiguador. Diferencias restantes: fecha recomendada de liberación 96, fecha prometida del ítem 702, consumo/color/cumplimiento de liberación 85/66/66, consumo/color de producción 397/397, retraso/color/cumplimiento Firplak 945/471/13; todas cuadran con B5. |
| B4 | Adjunto con 500 filas: 74 L2, 22 L3 y 404 L6; ninguna con causa Revisar. Es detalle limitado, no el total. |
| B6 | El desarrollador confirma que no generó información: sin diferencias con causa Revisar. |

| B5: columna | Causa | OP |
|---|---|---|
| Fecha recomendada de liberación | L2 amortiguador 1 | 74 |
| Fecha recomendada de liberación | L3 amortiguador largo | 22 |
| Fecha prometida del ítem | L6 cero días de distribución | 702 |
| Consumo de liberación | Por la fecha recomendada (L2 a L5) | 85 |
| Color de liberación | Por el consumo de liberación | 66 |
| Cumplimiento de liberación | Por la fecha recomendada (L2 a L5) | 66 |
| Consumo del amortiguador | L9 sin liberar (0 → NULL) | 397 |
| Color de producción | L9 sin liberar | 397 |
| Retraso Firplak | L7 cierre antes de la entrega | 945 |
| Color Firplak | Por los días de retraso | 471 |
| Cumplimiento Firplak | L8 entrega hoy | 13 |

B5 no presenta diferencias de fecha ideal ni casos L4. Eso no demuestra por sí solo que se hayan ejercitado liberaciones no hábiles ni órdenes sin entrega con la versión nueva. Se mantienen pendientes las verificaciones específicas de L1/L4 y API/Excel. A1 tampoco fue aportada en esta corrida.

**Conclusión:** conciliación de los datos de esta corrida cerrada, sin diferencias sin explicar. No equivale a cobertura de todas las excepciones L1/L4 ni al cierre integral del proyecto. Disponible PT08 se captura del original, pero queda fuera de esta conciliación porque el reporte nuevo no lo incluye.

### Activación y validación específica de L1/L4 (aplazada)

El desarrollador pidió dejar estas validaciones para después y avanzar con el dashboard (2026-12-09). Se conservan pendientes y no bloquean la construcción de la pantalla; no se consideran aprobadas por omisión.

Primer intento del desarrollador del 2026-12-09: error 213, nivel 16, estado 7, procedimiento `SEMAFORO`, línea 417 (lote iniciado en 108). Ejecutado por separado, el desarrollador confirmó una salida de **40 columnas**, con `Disponible PT08` después de `Disponible PT01`; el original guardado y la captura anterior tenían 39. Corregido `#orig` en el script 03 agregando `DPT08` en esa posición y repetida la comparación, con los resultados de arriba. Se captura para compatibilidad de `INSERT EXEC`, sin incorporarla todavía al reporte nuevo ni conciliar su valor. La fuente original guardada permanece inmutable.

El script 01 amplía a `nvarchar(100)` las columnas persistidas y temporales de color/cumplimiento de liberación y Firplak para admitir el mensaje L4, incluso si la tabla ya existe. La API existente admite textos y filtros de hasta 100 caracteres; no requiere cambios de código para transmitirlo o exportarlo.

El desarrollador debe ejecutar el script 01, recargar y repetir la parte B del script 03. Comprobar L1 con liberación hábil, sábado, domingo y festivo (amortiguadores 1 y mayores); para L4 comprobar STANDARD y STOCK sin entrega, liberadas y sin liberar, mediante datos de prueba aislados, sin alterar SAP. STANDARD debe mostrar el mensaje en liberación y Firplak; STOCK conserva su cálculo de liberación por creación y muestra el mensaje en Firplak. Otros datos faltantes conservan `SIN DATO` (L10). Confirmar que API/Excel muestran el texto completo y que estas excepciones no cuentan como cumplidas ni incumplidas.

Para revertir únicamente L1/L4, restaurar el SP anterior desde Git y recargar; conservar las columnas ampliadas evita truncar datos. No es necesario eliminar tabla ni job. Diagnóstico: `Cargas_Log` y revisión de las OP con `FechaEntregaLote IS NULL`.

## Contrato propuesto del endpoint

Aprobado por el desarrollador el 2026-11-24, con la descarga en Excel (skill [`crear-endpoint`](../../.claude/skills/crear-endpoint/SKILL.md)). Sigue el patrón de `/api/v1/facturacion-diaria`.

`GET /api/v1/semaforo-produccion` con `Authorization: Bearer <REPORTING_API_TOKEN>`. Variables nuevas en `.env.example` de la API: `REPORT_SEMAFORO_TABLE_SCHEMA=dbo` y `REPORT_SEMAFORO_TABLE=Informe_semaforo_produccion`.

**Parámetros** (todos opcionales; sin periodo, porque el semáforo es el estado actual):

| Parámetro | Columna | Notas |
|---|---|---|
| `page`, `pageSize` | — | Como facturación. Orden fijo: `FechaRecomendadaEntrega`, `DocNum`. |
| `search` | `DocNum`, `PedidoOrigen`, `CodArticulo`, `Articulo`, `Cliente`, `NumLote` | `LIKE` parametrizado. |
| `planta`, `familia`, `tipoOrden`, `estado`, `bodega` | `Planta`, `Familia`, `TipoOrden`, `Estado`, `Bodega` | Igualdad. |
| `colorLiberacion`, `colorProduccion`, `colorFirplak` | `ColorLiberacion`, `ColorProduccion`, `ColorFirplak` | `BLACK`, `RED`, `YELLOW`, `GREEN`, `CYAN`, `SIN DATO`, `SIN LIBERAR`. |
| `cumplimientoLiberacion`, `cumplimientoPlanta`, `cumplimientoFirplak` | Columnas de cumplimiento | Texto exacto de la tabla. |
| `fechaEntregaDesde`, `fechaEntregaHasta` | `FechaEntregaLote` | `YYYY-MM-DD`. |

**Respuesta:**

Excepción L4 (2026-12-09): `colorLiberacion`/`colorFirplak` y los cumplimientos correspondientes también admiten el texto `La orden de fabricación no tiene fecha de entrega` según el alcance indicado arriba. El resumen `byColor` puede incluir esa clave; no se interpreta como cumplimiento ni incumplimiento.

```json
{
  "rows": [{
    "docEntry": 0, "opNumber": 0, "salesOrder": 0, "customer": "", "orderType": "", "distributionDays": 0,
    "itemCode": "", "itemName": "", "plant": "", "family": "", "workOrderType": "", "status": "", "warehouse": "",
    "lotNumber": "", "lot": "", "moldCode": "", "mold": "", "moldCapacity": 0,
    "plannedQty": 0, "pendingQty": 0, "lotPendingQty": 0, "availablePt01": 0, "buffer": 0,
    "createdAt": "YYYY-MM-DD", "recommendedReleaseDate": "", "releaseDate": "",
    "releaseConsumption": 0, "releasePct": 0, "releaseColor": "", "releaseCompliance": "",
    "lotDueDate": "", "recommendedDeliveryDate": "", "idealProductionDate": "", "closeDate": "",
    "productionConsumption": 0, "productionPct": 0, "productionColor": "", "plantCompliance": "",
    "firplakDelayDays": 0, "firplakPct": 0, "firplakColor": "", "firplakCompliance": "",
    "itemPromisedDate": "", "moldLoadDate": ""
  }],
  "pagination": { "page": 1, "pageSize": 50, "total": 0, "totalPages": 0 },
  "summary": {
    "ops": 0, "pendingQty": 0,
    "release":    { "byColor": { "BLACK": 0, "RED": 0, "YELLOW": 0, "GREEN": 0, "CYAN": 0, "SIN DATO": 0 }, "compliant": 0, "nonCompliant": 0, "pct": 0 },
    "production": { "byColor": { "BLACK": 0, "RED": 0, "YELLOW": 0, "GREEN": 0, "SIN LIBERAR": 0, "SIN DATO": 0 }, "compliant": 0, "nonCompliant": 0, "pct": 0 },
    "firplak":    { "byColor": { "BLACK": 0, "RED": 0, "YELLOW": 0, "GREEN": 0, "CYAN": 0, "SIN DATO": 0 }, "compliant": 0, "nonCompliant": 0, "pct": 0 },
    "byPlant": [{ "plant": "", "ops": 0, "black": 0, "red": 0, "yellow": 0, "green": 0 }]
  },
  "filterOptions": { "plantas": [], "familias": [], "tiposOrden": [], "estados": [], "bodegas": [] },
  "source": "sql-server",
  "loadedAt": "MAX(FechaCarga)",
  "updatedAt": "ISO"
}
```

- `summary` se calcula en SQL sobre **todo** el filtro, no sobre la página. `byPlant` usa el color de producción. `pct` = cumplidas / (cumplidas + no cumplidas), sin contar las que siguen en curso.
- `filterOptions` sale de la tabla completa, sin aplicar los filtros (no hay periodo).
- Propuesta adicional: `GET /api/v1/semaforo-produccion/export` en Excel con los mismos filtros, como facturación y entregas (los usuarios del SP probablemente lo consumen en Excel; `pendiente` confirmar).

## Endpoint (implementación)

Repositorio `reporting-api`, rama `proyecto/semaforo-produccion` (desde `main`), 2026-11-24. Sin commit ni despliegue.

- `src/semaforo.ts` (archivo nuevo, para no chocar con las ramas que también cambian `db.ts`): `getSemaforoReport` y `openSemaforoExport`. Filtros parametrizados (`sql.NVarChar(100)`, `sql.Date`), una sola consulta por lotes con 14 recordsets: 0 página, 1 total, 2 totales, 3–5 colores de liberación, producción y Firplak, 6 cumplimientos, 7 por planta, 8–12 catálogos, 13 `loadedAt`.
- `src/db.ts`: solo se exportan helpers existentes (`getPool`, `getExportPool`, `textValue`, `numberValue`, `dateValue`, `nullableNumberValue`, `safeIdentifier`, `required`, `openExportStream`, `dateExportSql`, `decimalExportSql`).
- `src/types.ts`: `SemaforoFilters`, `SemaforoRow`, `SemaforoIndicator`, `SemaforoSummary`, `SemaforoFilterOptions`, `SemaforoApiResponse`.
- `src/server.ts`: `semaforoFiltersFrom`, ruta `/api/v1/semaforo-produccion` y `/api/v1/semaforo-produccion/export` (archivo `semaforo-produccion_<hora>.xlsx`, 45 columnas).
- `.env.example`: `REPORT_SEMAFORO_TABLE_SCHEMA=dbo`, `REPORT_SEMAFORO_TABLE=Informe_semaforo_produccion`. README actualizado.
- Verificación: `npm run build` sin errores. **Sin probar contra SQL Server** (no hay conexión desde el entorno del agente): `pendiente` prueba local del desarrollador.

### Paquete de despliegue (2026-11-24)

- Rama `proyecto/semaforo-produccion` de `reporting-api` rebasada sobre `origin/main` (que ya trae Liberación, PR #6): commit `58654a1`.
- Rama `deploy/2026-11-24` (local, sin push) = `origin/deploy/2026-11-23` (último despliegue: NS Plantas, consolidado comercial, estados financieros, Liberación y PKT) + semáforo. Commit `c8b0a42`. Frente a `deploy/2026-11-23` solo cambia lo del semáforo (`semaforo.ts`, tipos, ruta, `export` de helpers, `.env.example` y README).
- Paquete: `reporting-api-dist-c8b0a42.zip` en la carpeta padre de los repositorios (14 archivos de `dist/`, incluidos `liberacion.js` y `semaforo.js`).
- Verificado: `npm run build` sin errores; arranque local con `/health` = 200; semáforo, `/export`, liberación, PKT y NS Plantas = 401 sin token; ruta inexistente = 404.
- Corrección: un primer paquete (`d4a4d32`, borrado) partía de `deploy/2026-11-19` porque el `fetch` había fallado por credenciales, y no traía Liberación. Con el `fetch` hecho (sesión de `gh`) apareció `deploy/2026-11-23`, que sí trae todo; la alerta sobre el zip de PKT del 2026-11-23 no aplica al despliegue real.
- `pendiente`: instalación en el servidor y prueba con token.

## Dashboard del portal (implementado localmente, 2026-12-10)

- Página [`/semaforo-produccion`](../../app/semaforo-produccion/page.tsx), componente [`SemaforoProduccionDashboard`](../../components/SemaforoProduccionDashboard.tsx), [tipos](../../lib/semaforo-produccion/types.ts) y [filtros compartidos](../../lib/semaforo-produccion/filters.ts).
- Proxy [JSON](../../app/api/semaforo-produccion/route.ts) y proxy [Excel](../../app/api/semaforo-produccion/export/route.ts), con token solo en servidor, sin caché y cancelación de solicitudes. La descarga usa el helper de streaming existente; el navegador comprueba el tipo de archivo y muestra los errores sin navegar al JSON.
- Dos totales (OP y unidades pendientes), tres tarjetas de cumplimiento/distribución por color y tabla por planta. Los agregados proceden de `summary` completo, nunca de las 50 filas visibles. Porcentaje nulo se muestra como `—`; los valores nulos no se convierten en cero.
- Filtros en borrador con botón Aplicar/Enter: búsqueda, planta, estado y panel de familia, tipo de orden, bodega, tres colores, tres cumplimientos y rango de entrega. Chips eliminables y Limpiar; al aplicar se reinicia la página. Catálogos desde `filterOptions`, con respaldo en filas visibles para APIs anteriores sin catálogo. La descarga usa los filtros aplicados y omite paginación.
- Detalle paginado de OP, con botón operable por teclado para desplegar fechas, consumos, porcentajes, cantidades y molde. El texto L4 completo se conserva en filtros, resumen y detalle; los estados excepcionales no se convierten en un color normal.
- Corte `loadedAt` en hora de Colombia. Recargar consulta la tabla preparada a través de la API; no ejecuta una carga SQL. La pantalla informa la frecuencia del job.
- [Estilos](../../app/styles/semaforo-produccion.css) con tokens existentes, controles de 44 px, tablas con scroll interno y primera columna fija, tarjetas adaptables y carga/vacío/error con Reintentar.
- Desde el 2026-12-10, la barra de filtros queda fija al desplazarse, debajo del encabezado (72 px), en escritorio y móvil. Fondo opaco y z-index inferior al encabezado y al menú; altura limitada al viewport y scroll interno para acceder al panel avanzado en pantallas bajas.
- Registro en [catálogo](../../lib/reports.ts), área Operaciones, permiso `semaforo-produccion`, y [navegación](../../lib/dashboard/navigation.ts). El middleware protege página, JSON y exportación por ese permiso. No se asignaron permisos ni se publicaron cambios.

### Validación y activación del dashboard

- `npm run lint` y `npm run build`: correctos. Verificado en la salida del build: página y ambos proxies generados.
- `npm run test:semaforo`: 8 pruebas aisladas correctas ([fuente](../../tests/semaforo-produccion.test.mjs)): filtros de consulta/exportación, mensaje L4, registro de rutas protegidas, reenvío de token solo al upstream, caché, configuración ausente, respuesta HTML/JSON inválido, estado 403 y flujo Excel sin paginación. Usan respuestas ficticias sin red ni credenciales reales; no prueban SQL ni la sesión de producción.
- Revisión visual a 375/820/1440 px: **pendiente**. Se preparó una copia temporal sin middleware, sin `.env` y con datos ficticios; el host del navegador no estuvo disponible y el intento con la ventana nativa falló por continuación expirada. No se obtuvieron capturas ni se afirma prueba visual o interacción de navegador. Copia temporal eliminada, fuentes y middleware del portal conservados.
- Próximos pasos: revisión visual y prueba con sesión real (cambio de varios filtros, paginación, OP y Excel), verificar versión instalada de la API, asignar el permiso desde `/admin/permisos` a usuarios definidos por el desarrollador y preparar PR/despliegue. L1/L4 permanecen aplazadas por instrucción del desarrollador.
- Rollback del frontend: revertir los archivos del dashboard y su registro/importación de estilos. La tabla, SP y job SQL no dependen de la pantalla. Diagnóstico: error del proxy, estado HTTP 401/403/502/503 y `loadedAt`; revisar la conexión/configuración de la Reporting API en servidor sin exponer secretos.

## Paquete de API para el servidor (2026-12-10)

### Vigente: sincronizado con main y despliegue del día

- **Usar `reporting-api-semaforo-20261210-sincronizada.zip`** (219.137 bytes). Reemplaza al ZIP sin sufijo. SHA-256: `403283358d056ad39829facc06b38719201c77b5942518b92f32299463f59d10`.
- Fetch remoto realizado el 2026-12-10. `origin/main` de la API sigue en `e3360e0`; se descubrió `origin/deploy/2026-12-10` (`987e708`) con dos endpoints de actualización financiera ausentes del paquete inicial. Integrados sin conflictos con kits (`0054399`) en commit `f455a429f216855978b19a1f827275aea4b1143a`, rama local `deploy/2026-12-10-semaforo` del repositorio vecino. Confirmada por Git la inclusión de main, despliegue del día y kits como ancestros; sin push ni despliegue.
- Contiene **24 rutas**: conserva las 22 del paquete anterior y agrega `POST /api/v1/estados-financieros/actualizar` y `GET /api/v1/estados-financieros/actualizacion`. El código fuente del paquete coincide con el checkout sincronizado, normalizando únicamente CRLF/LF para verificarlo.
- Compilación y 22 pruebas correctas, incluida protección del semáforo/Excel, 401 de los endpoints financieros sin token y 400 con id financiero inválido y token ficticio. ZIP abierto y verificadas 44 huellas (45 archivos); sin configuración real ni node_modules. No se probó respuesta con datos SQL.
- Incluye SQL de cola financiera `05_actualizacion_desde_app.sql` desde `desarrollador/main` del portal (`87e7e37`) como referencia de instalación manual. El main del portal se consultó para esa fuente; este ZIP solo instala la API. Ver [instrucciones actualizadas](../../docs/semaforo-produccion-api.md).

**Publicación de la API (2026-12-10):** por instrucción explícita del desarrollador, subida la integración a `origin/main` de `Firplak/firplak-reporting-api`, de `e3360e0` a [`f455a42`](https://github.com/Firplak/firplak-reporting-api/commit/f455a429f216855978b19a1f827275aea4b1143a), sin force push. El semáforo ya estaba en main; se incorporan kits y actualización financiera incluidos en el ZIP. El paquete sincronizado conserva exactamente ese código y sigue válido. Esto publica el repositorio, no instala el servicio ni publica el dashboard. La eliminación local previa de un ZIP antiguo no se incluyó en el commit.

### Paquete inicial reemplazado

- ZIP local: `reporting-api-semaforo-20261210.zip`, en la raíz del portal; 211.156 bytes. SHA-256: `c967facc5219c287031f21e8c36f6d7e0a546d75481d780cb2895acb720383a5` (archivo `.sha256.txt` al lado).
- Compilado de nuevo desde la API local `005439928aa42c49fb78fe40c4ad09f7f4c304c7`, descendiente de la base publicada `f45f6a1`, sin cambios de código API sin commit. No se modificó el repositorio vecino para empaquetar.
- API completa: conserva las 22 rutas del paquete de kits del 2026-12-07, incluido el semáforo y su Excel. Incluye dist, fuentes, package.json/lockfile, pruebas, SQL de semáforo como referencia, VERSION.json, SHA256SUMS.json, instrucciones y `VERIFICAR-SEMAFORO.ps1`. No incluye `.env`, `.env.local`, `.env.example`, credenciales reales ni node_modules.
- Verificación: TypeScript correcto con las dependencias instaladas de la API; 22 pruebas correctas, incluidos health 200 y semáforo JSON/Excel 401 sin token o con token incorrecto. ZIP abierto y verificadas sus 43 huellas (44 archivos). Sintaxis PowerShell del script de prueba correcta; no se ejecutó contra SQL/servidor.
- Instalar siguiendo [instrucciones](../../docs/semaforo-produccion-api.md): respaldar y sustituir dist y package.json/lockfile, conservar configuración real, sincronizar dependencias si hace falta, reiniciar el servicio existente y ejecutar la prueba con el token en entrada oculta. No ejecuta SQL ni despliega el frontend. Instalación y respuesta autenticada con datos reales pendientes.

## Preguntas para Manufactura

1. ¿Quién usa hoy el semáforo y desde dónde llama a `dbo.SEMAFORO`?
2. R1: ¿las OP sin molde deben aparecer? (resultado de A2).
3. ¿Aceptan las correcciones L1 a L12? En especial L1, que hace coincidir la fecha ideal con NS Plantas.
4. ¿Les sirve que los datos se actualicen cada hora de 6:00 a 20:00?
5. R3: ¿la cantidad pendiente del lote debe sumar todas las bodegas o solo `PT-01`, `PT-02` y `PT-08`?
