---
status: draft
updated: 2026-12-22
sources:
  - ../../proyectos/informe-junta-canal-propio/fuentes/transcripcion-reunion-2026-12-11.txt
  - ../architecture/data-flow.md
---

# Proyecto: Informe de junta del canal propio B2C

Proyecto nuevo; **no es una migración de BI**. No sigue la skill `migrar-bi` y no se mezcla con otros proyectos ni BI en curso.

- **Solicitante:** Daniela Castro Correa (Comercial).
- **Origen:** reunión de Teams con el desarrollador; [transcripción automática](../../proyectos/informe-junta-canal-propio/fuentes/transcripcion-reunion-2026-12-11.txt) recibida el 2026-12-11. La transcripción tiene errores de reconocimiento y se corta al final. Fecha exacta de la reunión: `pendiente`.
- **Uso:** informe que la solicitante presenta en junta sobre el canal propio (e-commerce y salas físicas / Firplak Home).
- **Estado:** hojas 1 y 2 construidas y en pull request (2026-12-14), con la primera ronda de correcciones de la solicitante aplicada en parte. Rama `proyecto/informe-junta-canal-propio` en el portal y en `reporting-api`; presupuesto 2026 cargado.

## Objetivo

Reemplazar el informe que hoy se arma a mano para la junta por una vista en el portal, dividida en dos hojas que no se mezclan:

| Hoja | Qué mide | Fuente |
|---|---|---|
| 1. Facturación | Lo que se factura en el mes: facturación detallada menos notas crédito, histórico de varios años | SAP; candidata `Planos_Symphony.dbo.Informe_ventas` (`pendiente` de confirmar, ver [Flujo de datos](../architecture/data-flow.md)) |
| 2. Colocación | Lo que se vende (oportunidades cerradas) | Solo el CRM nuevo, sin cruzar con SAP: tablas `CRM_*` del Supabase "Servicios y comercial" (ver [Fuente del CRM](#fuente-del-crm)) |

La solicitante insiste en que son dos conceptos distintos: "una cosa es lo que yo vendo y una cosa es lo que yo facturo dentro del mes".

## Hoja 1: Facturación

**Filtro global "Subgrupo"** (e-commerce / salas / ambos): uno solo para todas las gráficas, no uno por gráfica. Por defecto muestra los dos.

| # | Visual | Requerimiento |
|---|---|---|
| F1 | Venta año anterior vs. año actual, por mes | Comparación pareja: los años anteriores se cortan en el mismo mes que el año en curso (si vamos en noviembre, no se muestra diciembre de otros años). Variación % por mes graficada. Total con valores abreviados (ej. "716 M"). Tarjetas informativas con e-commerce y salas por separado. |
| F2 | Venta vs. presupuesto (consolidado) | Dos columnas por mes (venta y presupuesto) y una línea de % de cumplimiento. Tarjetas con el cumplimiento de e-commerce y de salas por separado. Presupuesto desde un archivo que entrega la solicitante. |
| F3 | ~~Participación por medio (físico / digital)~~ | **Descartada** por la solicitante: genera cuestionamientos en la junta. |
| F4 | Ranking de venta por asesor | Por medio (e-commerce o salas, nunca mezclados; se elige con el filtro). Torta de participación por asesor. Preferencia: total del periodo por asesor (top del año) con filtro de fecha, en vez del detalle mes a mes. |
| F5 | Venta por categoría, por mes | Una columna por mes con etiqueta de valor visible (en la junta revisan el número). Filtro de selección múltiple que queda fijo; por defecto las categorías más representativas: indoor, outdoor, cocina, tina. Requiere **homologar categorías**. |
| F6 | Zoom de dos categorías | Indoor y outdoor (en la práctica, hidromasajes) por mes con línea de tendencia. Cambia entre salas y e-commerce con el filtro global. |
| F7 | Venta por sala, por categoría | Mismas categorías de F5 **más griferías**. Solo el año en curso por defecto (con filtro de año). Filtro por tienda para mostrar cada sala (Cali, Bogotá, etc.) con su tendencia. |
| F8 | Venta total por mes de las salas | Las salas juntas, un color por sala, sin categoría. Con **tabla de datos** debajo, para quienes prefieren leer las cifras. |

## Hoja 2: Colocación (CRM)

Solo canal propio en el CRM. Filtros: año de cierre, mes de cierre, semana de cierre, etapa de venta, tipo de oportunidad (ej. arquitectos) y asignado a. Selector **Digital / Físico / Otros / Todos** por asesor asignado: es clave porque el CRM tiene asesores que ya no están en la empresa y distorsionan el dato.

| # | Visual | Requerimiento |
|---|---|---|
| C1 | Razones de cierre por mes de cierre | Cantidad de oportunidades por razón de cierre y mes. Para que la gráfica no sea interminable, se muestran solo las razones principales con una regla tipo Pareto 80/20 (las razones rotan de posición). El filtro permite ajustar cuáles se ven. |
| C2 | Cerradas ganadas vs. cerradas perdidas | Cantidad de oportunidades por **mes de cierre**, en barras. El título debe decir "mes de cierre" porque existe otro análisis por mes de origen. Se clasifica por la fase (cerrada ganada / cerrada perdida), no por un campo de estado. |
| C3 | Ticket promedio | Valor de las cerradas ganadas / cantidad de cerradas ganadas (ej. 183 M / 61 ≈ 3 M). Solo fase cerrada ganada. Por mes, comparando años con un color distinto por año. |

## Fuente del CRM

Exploración de solo lectura del 2026-12-11 en el Supabase **"Servicios y comercial"** (ref `lnphhmowklqiomownurw`), esquema `public`, más el código de la app CRM (repositorio local `Desktop/CRM`). Hay otro proyecto Supabase llamado "CRM" (creado el 2026-11-06); el desarrollador indicó que los datos viven en "Servicios y comercial".

### Tablas que usa la hoja 2

| Tabla | Uso | Notas |
|---|---|---|
| `CRM_Oportunidades` | Hechos: `fase_id`, `amount`, `owner_user_id`, `razon_perdida`, `razon_perdida_id`, `fecha_cierre_estimada`, `_sync_metadata`, `categoria_oportunidad`, `origen_oportunidad`, `is_deleted` | ~70 800 filas. No tiene columna de fecha de cierre real. |
| `CRM_FasesOportunidad` | Fase y canal (`canal_id`) | Canal Propio = `PROPIO`: activas 116 a 122 (Primer contacto … **121 Cerrada ganada**, **122 Cerrada Perdida**); 82 a 88 son las mismas fases inactivas con datos históricos. Se filtra por nombre de fase, no por id. |
| `CRM_RazonesPerdida` | Catálogo de razones | Las de B2C llevan prefijo `N-`, `INT-` o `RED-` (`lib/lossReasonCatalog.ts` del CRM). |
| `CRM_Canales_Vendedores` | Asesor → `Tipo_Canal` (`Fisico` / `Online`) en `PROPIO` | Solo 9 asesores (5 Físico, 4 Online). Es la misma fuente del filtro Físico/Online de los indicadores del CRM (`lib/hooks/useCanalPropioVendedores.ts`). "Otros" = dueño que no está en esta tabla. |
| `CRM_Usuarios` | Nombre del asesor (`full_name`), `Canal_Venta`, `es_tienda`, `is_active` | 19 usuarios con `Canal_Venta = PROPIO` (5 con `es_tienda`). |
| `CRM_Canales`, `CRM_OrigenesOportunidad`, `CRM_Segmentos`, `CRM_TiposCuenta` | Catálogos para filtros | El "tipo" de oportunidad (ej. arquitectos) aún no está ubicado: `pendiente`. |
| `CRM_Log`, `CRM_HistorialModificaciones` | Bitácoras de cambios (`fase_id`, `razon_perdida`, `fecha_cierre_estimada`) | Desde 2026-03 y 2026-10; sirven para auditar cierres, no como fuente principal. |

Las tablas `*_bk_*`, `*_Backup_*` y `*_pre_restore_*` son respaldos de arreglos de datos y no se usan.

### Reglas que ya tiene el CRM

- **Cerrada = fase** "Cerrada ganada" o "Cerrada perdida"; el estado ya no se usa ([`lib/opportunityCloseDate.ts`](../../../CRM/lib/opportunityCloseDate.ts) del CRM). Coincide con lo que pidió la solicitante ("nunca me hables de estado").
- **Fecha de cierre** (función `resolveOpportunityCloseDate`), en este orden: `_sync_metadata.fase_id` (epoch ms del último cambio de fase) → `_sync_metadata.estado_id` → `fecha_cierre_estimada` (en B2C la app la pone en "hoy" al cerrar; en los datos migrados trae la fecha del CRM anterior).
- Las páginas de indicadores del CRM (`components/indicadores/reportes/Page1EstadosTiempo.tsx`, `Page3MontoAsesor.tsx`) usan **solo `fecha_cierre_estimada`**, no la función anterior. Las dos reglas no coinciden (siguiente sección).

### Hallazgos de datos (Canal Propio, cerradas, sin borradas)

| Hallazgo | Detalle |
|---|---|
| H1. Cierre masivo en octubre de 2026 | Con la regla de `_sync_metadata`, octubre de 2026 tiene **14 276 perdidas** (un mes normal tiene ~1 000), y 13 699 de ellas tienen `fecha_cierre_estimada` en otro mes. Es el cierre histórico de la migración del CRM (hay un respaldo `CRM_Actividades_bk_cierre_historico_20261106`). En noviembre pasa lo mismo con 1 639. Con `fecha_cierre_estimada` esas perdidas caen en su mes original. **Puede ser la "falta de concordancia" que la solicitante iba a mostrar** (`pendiente` de confirmar). Resuelto con la decisión D1: manda `fecha_cierre_estimada`. |
| H7. Cerradas sin `fecha_cierre_estimada` | Con D1 quedan fuera del informe: 13 629 perdidas (533 creadas en 2026) y 54 ganadas (17 creadas en 2026). Además 10 cerradas tienen fecha futura. |
| H2. Razón de pérdida en texto libre | `razon_perdida` (texto) está casi siempre lleno; `razon_perdida_id` solo en ~15 000 filas, casi todas "Sin clasificación". El texto tiene variantes de la misma razón ("N- No va comprar" / "N- No va a comprar"; "INT- Abandona conversacion" / "INT - Abandona Conversación"; "RED - Mac" / "RED- MAC"). Hay que **normalizar** contra `CRM_RazonesPerdida` antes del Pareto. |
| H3. "Sin clasificación" | 14 728 perdidas con esta razón, casi todas anteriores a 2026 (69 con fecha estimada en 2026). |
| H4. Fechas inválidas | `fecha_cierre_estimada` tiene valores fuera de rango (ej. año 20206). Se filtran por rango. |
| H5. Ticket promedio de referencia | Con la regla de `_sync_metadata`, ticket mensual de 2026 entre 1,9 M y 6,0 M (septiembre, 926 M / 155). Orden de magnitud igual al ejemplo de la solicitante (~3 M). |
| H6. Clasificación Físico/Online | El histórico 2025 sale casi todo como "Online": la clasificación es por el asesor actual (`owner_user_id`), no por el medio de la venta. En noviembre de 2026 hay 913 cierres de "Otros". |

## Columnas de `Informe_ventas` para la hoja 1

Lista completa de las 46 columnas, que el desarrollador consultó en SQL Server el 2026-12-11. Las candidatas para la hoja 1:

| Necesidad | Columnas candidatas | Estado |
|---|---|---|
| Subgrupo (Firplak Home / e-commerce) | `SubgrupoCliente` (código `106-01` / `106-02` o nombre, igual que en el [Consolidado comercial](consolidado-comercial.md)) | Confirmar |
| Sala / tienda | `CodigoPuntoVenta`, `DescripcionPuntoVenta`, `CentroCostos` | `pendiente`: revisar valores |
| Categoría (indoor, outdoor, cocina, tina, griferías) | `GrupoArticulo`, `Familia` | `pendiente`: homologación con la solicitante |
| Asesor | `VendedorSenior` (decisión 14 del Consolidado comercial) | Confirmar |
| Venta neta | `ValorTotal` con `TipoDocumento` (factura menos nota crédito) | Igual que facturación diaria |

Otras columnas: `Empresa`, `DocEntry`, `LineNum`, `FechaContabilizacion`, `DocNum`, `VendedorJunior`, `TipoVentas`, `Zona`, `Territorio`, `GrupoCliente`, `CodCliente`, `NombreCliente`, `CodigoArticulo`, `DescripcionArticulo`, `Cantidad`, `PrecioVenta`, `PorcentajeDescuento`, `PrecioTrasDescuento`, `Costo`, `CostoTotal`, `UtilidadBruta`, `MargenBruta`, `Obra`, `Ciudad`, `Telefono`, `FechaFinNovedad`, `SegmentoCliente`, `EstrategiaCliente`, `TipoCliente`, `CodigoTipoNC`, `TiposNC`, `CodigoConceptoNC`, `ConceptosNotasCredito`, `Comentarios`, `Costo_MO`, `Costo_CIF`, `FechaCarga`.

## Hoja 1: contrato (aprobado el 2026-12-11)

Patrón estándar: endpoint `GET /api/v1/informe-junta/facturacion` en `reporting-api` (rama `proyecto/informe-junta-canal-propio`) sobre `Planos_Symphony.dbo.Informe_ventas`, con proxy en el portal (`/api/informe-junta/facturacion`). Descubrimiento de valores: [`sql/informe-junta/01_descubrimiento.sql`](../../sql/informe-junta/01_descubrimiento.sql), ejecutado por el desarrollador el 2026-12-11 (resultados 1 a 6 abajo).

**Base:** `Empresa = 'Firplak'`, `GrupoCliente = 'Canal B2C'` y `SubgrupoCliente` en `Firplak Home` o `e-commerce`. Resultado 1 del descubrimiento (2026-12-11, desde 2025): `Informe_ventas` trae el **nombre** del subgrupo, no el código. En Canal B2C, e-commerce suma 5 871,8 M y Firplak Home 7 121,8 M. Fuera de Canal B2C quedan e-commerce en Canal Alternativo (0,8 M) y en Canal Distribución (2,6 M), y Firplak Home en Servicios (5,3 M): menos del 0,1 %. Se excluyen MAC (decisión 12 del Consolidado), Ventas a Empleados y Ventas de Servicios. Venta neta = `SUM(ValorTotal)` (las notas crédito ya vienen en negativo, `pendiente` de confirmar con el resultado 5).

**Resultado 2 del descubrimiento (salas, desde 2025):** `CodigoPuntoVenta` y `DescripcionPuntoVenta` vienen vacíos en el canal propio; la sala sale de `CentroCostos`.

| Sala | Centros de costos | Neto |
|---|---|---|
| Medellín | `GV-FHMED` (2 958,6 M) + `GV-BHMED` (1 773,9 M) | 4 732,5 M |
| Cali | `GV-FHCAL` (1 380,7 M) + `GV-BHCAL` (−32,2 M) | 1 348,5 M |
| Bogotá | `GV-FHBOG` | 980,7 M |
| Sin sala (Firplak Home) | `GV-SOPTE` 45,4 M, `GV-COBR1` 16,0 M, `GV-OSER1` 2,3 M, `GV-ADIS1` 0,5 M, vacío 1,2 M | 65,4 M |

E-commerce va casi todo en `GV-SOPTE` (5 873,1 M), así que no tiene sala.

**Reemplazado por D9 (2026-12-14):** la tabla de abajo era un borrador; la regla vigente es la de la solicitante.

**Resultado 3 del descubrimiento (categorías, desde 2025):** `Familia` no es confiable para homologar, porque el mismo grupo aparece en dos familias (`BAN11-Espejos` en ESPEJOS y en BAÑO; `GRI03` en GRIFERIA y en BAÑO; `BAN10-Sanitarios` y `PLM01` en GRIFERIA). Propuesta: homologar por el **prefijo de 3 letras de `GrupoArticulo`**. Es un borrador que debe validar la solicitante:

| Categoría propuesta | Prefijos de `GrupoArticulo` | Neto aprox. | Supuesto |
|---|---|---|---|
| Indoor | `HEM` (hidromasajes de empotrar: Multipe, Premium, Constru) | 2 640 M | Indoor = empotrar (`pendiente`) |
| Outdoor | `HPT` (hidromasajes portátiles: Océano, Forma, SpaMulti, HSPA), `OUT` | 3 866 M | Outdoor = portátil o exterior (`pendiente`) |
| Tina | `TIN` | 612 M | |
| Cocina | `COC` | 581 M | |
| Griferías | `GRI` | 420 M | |
| Baño | `BAN` | 1 770 M | |
| Zona de labores | `ROP` | 2 044 M | |
| Accesorios de hidromasajes | `MPD04`, `HCM`, `REP01` | 610 M | |
| Otros | `PLM`, `QUA`, `PYM`, `MPD05`, `INS`, `OMP`, `PRD`, `EST`, `CLO`, `IPR`, `ZNOPE`, resto | ~420 M | |

**Resultado 4 del descubrimiento (asesores, desde 2025):** `VendedorSenior` sirve para el ranking (F4).

- E-commerce: 4 asesores principales (Juan Fernando Ospina 2 061 M, Claudia Granada 1 985 M, Katherine Villegas 880 M, Brian Stiven Rua Polo 731 M).
- Firplak Home: Natalia Gomez Usme 3 605 M, Hernando Tovar Mendoza 1 401 M, Juan Diego Giraldo 1 040 M, Victor Julio Hernandez Gonzalez 550 M, Medardo Gabriel Hoyos Herrera 384 M y otros menores.
- Casos especiales:
  - El vendedor genérico **"Firplak"** suma +183,7 M en e-commerce y −134,9 M en Firplak Home (posiblemente notas crédito sin asesor; `pendiente`). Propuesta: mostrarlo como "Sin asesor".
  - "Erika Natalia Gomez Usme (Inactivo)" (−0,3 M) parece la misma persona que "Natalia Gomez Usme" (`pendiente`).
  - Vendedores de apoyo `* - APBOG` y "-Ningún empleado del departamento de ventas-" con montos menores.
  - Varios asesores venden en los dos subgrupos (por ejemplo, Juan Fernando Ospina 22,9 M en Firplak Home): el ranking se separa por subgrupo, como pidió la solicitante.

**Resultado 5 del descubrimiento (venta por mes):**

- Las notas crédito ya vienen en negativo en `ValorTotal`, así que venta neta = `SUM(ValorTotal)`.
- **Octubre de 2026 suma 716,7 M** (e-commerce 298,9 M + Firplak Home 417,8 M). Coincide con los "716 millones" que la solicitante mostró en la reunión, lo que valida la base (Canal B2C, los dos subgrupos, neto).
- Los 795 M del otro visual de su presentación no salen de esta base (el facturado bruto de octubre es 758,5 M). `pendiente`: confirmar con ella de dónde salen; es el descuadre de la pregunta 2.
- Firplak Home tiene notas crédito grandes en febrero, marzo y agosto de 2025 (−175,8 M, −179,0 M y −351,2 M), con facturado alto los mismos meses. Posiblemente sean refacturaciones (`pendiente`). Con venta neta se compensan.

| Mes de 2026 | Neto canal propio |
|---|---|
| Enero | 472,4 M |
| Febrero | 511,0 M |
| Marzo | 592,1 M |
| Abril | 574,8 M |
| Mayo | 532,6 M |
| Junio | 590,7 M |
| Julio | 820,6 M |
| Agosto | 655,0 M |
| Septiembre | 861,3 M |
| Octubre | 716,7 M |
| Noviembre | 681,0 M |

**Resultado 6 del descubrimiento (tipos de documento y de venta):** solo hay `Factura` y `Nota Crédito`. `TipoVentas` toma los valores Nacional (14 271,9 M en facturas), Excluido (53,1 M), Exterior (0,8 M), Zona Franca (0,7 M y −0,7 M) y vacío (−6,7 M en notas crédito). No hay **donaciones** en el canal propio. "Excluido" parece la categoría tributaria (excluido de IVA), no una venta para excluir. Propuesta: no filtrar por `TipoVentas`.

**Parámetros:**

| Parámetro | Columna | Notas |
|---|---|---|
| `anio` | `FechaContabilizacion` | Año principal; por defecto el actual. |
| `anioComparar` | `FechaContabilizacion` | Por defecto `anio - 1`. Se corta en el mismo mes y día que el año principal (F1, "ir parejo"). |
| `mes` (varios) | `FechaContabilizacion` | |
| `subgrupo` (varios) | `SubgrupoCliente` | `Firplak Home`, `Ecommerce`; vacío = ambos. Filtro global de la hoja. |
| `asesor` (varios) | `VendedorSenior` | |
| `sala` (varios) | `CentroCostos` vigente | `Medellín` (`GV-FHMED` + `GV-BHMED`), `Cali` (`GV-FHCAL` + `GV-BHCAL`), `Bogotá` (`GV-FHBOG`). Los `GV-BH*` son centros inhabilitados que se traducen a `GV-FH*`, igual que `billingCostCenterSql` del Consolidado comercial en `reporting-api`. El resto de Firplak Home va como `Sin sala`. |
| `categoria` (varios) | `pendiente` (homologación sobre `GrupoArticulo` / `Familia`) | Por defecto indoor, outdoor, cocina y tina. |

**Respuesta:**

- `summary`: `venta`, `ventaAnterior`, `variacion`, `presupuesto`, `cumplimiento` y `porSubgrupo` con lo mismo por Firplak Home y e-commerce (tarjetas de F1 y F2).
- `porMes`: `mes`, `venta`, `ventaAnterior`, `variacion`, `presupuesto`, `cumplimiento` (F1 y F2).
- `asesores`: `asesor`, `subgrupo`, `venta`, `participacion` (F4).
- `categorias`: `mes`, `categoria`, `venta`, `ventaAnterior` (F5 y F6).
- `salas`: `sala`, `mes`, `categoria`, `venta` (F7 y F8).
- `filterOptions`: `anios`, `subgrupos`, `asesores`, `salas`, `categorias`. Más `source` y `updatedAt`.

**Presupuesto (F2):** tabla `Planos_Symphony.dbo.Presupuesto_canal_propio` (`Anio`, `Mes`, `Subgrupo`, `Valor`), cargada desde el archivo de la solicitante (D6). Script: [`sql/informe-junta/02_presupuesto.sql`](../../sql/informe-junta/02_presupuesto.sql). Mientras no exista, el presupuesto y el cumplimiento van en `null`.

**Carga 2026:** [`sql/informe-junta/03_carga_presupuesto_2026.sql`](../../sql/informe-junta/03_carga_presupuesto_2026.sql), generado del archivo "Presupuesto canal propio.xlsx" de la solicitante (millones → pesos; 9 247,7 M en el año). Ejecutado por el desarrollador el 2026-12-14. El presupuesto de octubre de 2026 es 795,3 M: es el "795" de la presentación, que en el Excel manual estaba invertido con la venta (716,7 M), así que daba 111 % en lugar de 90 %.

**Implementación:** los nombres de los campos de la respuesta quedaron en inglés (`sales`, `previousSales`, `variation`, `budget`, `compliance`…), como en los demás endpoints. El contrato exacto está en [`lib/informe-junta/types.ts`](../../lib/informe-junta/types.ts) (`JuntaBillingPayload`) y en el README de `reporting-api`.

## Construido

### Hoja 1: facturación (2026-12-11; PR el 2026-12-14)

- **API** (`reporting-api`, rama `proyecto/informe-junta-canal-propio`): `src/informe-junta.ts` (filtros, periodos D5, lote SQL con 8 recordsets, presupuesto opcional), ruta en `src/server.ts`, `reportSource` exportado en `src/db.ts`, variables `REPORT_JUNTA_BUDGET_TABLE_SCHEMA` y `REPORT_JUNTA_BUDGET_TABLE` en `.env.example`, README y `tests/informe-junta.test.mjs`. Build sin errores y 25 de 25 pruebas.
- **Sin probar contra SQL Server:** no hay conexión desde el equipo de desarrollo. El SQL se revisó a mano. Paquete `reporting-api-dist-informe-junta-20261211.zip` en el Escritorio, `pendiente` de desplegar.
- **Portal:** proxy `/api/informe-junta/facturacion` (reenvía los parámetros repetidos con `append`), página `/informe-junta` ([`components/FacturacionJuntaDashboard.tsx`](../../components/FacturacionJuntaDashboard.tsx)) con F1, F2, F4 a F8, tarjetas por subgrupo y selector Canal propio / Salas / E-commerce. El informe ahora abre en `/informe-junta`. `tsc`, lint y build sin errores.
- Decisiones de pantalla: F4 usa la lista de participación del portal (`ShareList`) en lugar de torta. F6 depende de que Indoor y Outdoor estén en el filtro de categorías. F7 muestra las categorías del filtro más Griferías. F7 y F8 se ocultan con el subgrupo E-commerce.

### Hoja 2: colocación (2026-12-11; PR el 2026-12-14)

- Informe `informe-junta-canal-propio` en [`lib/reports.ts`](../../lib/reports.ts) (área Ventas), página `/informe-junta/colocacion` ([`components/ColocacionDashboard.tsx`](../../components/ColocacionDashboard.tsx), [`app/styles/junta.css`](../../app/styles/junta.css)) y Route Handler `GET /api/informe-junta/colocacion` ([`app/api/informe-junta/colocacion/route.ts`](../../app/api/informe-junta/colocacion/route.ts)).
- Servicio [`lib/informe-junta/colocacion.ts`](../../lib/informe-junta/colocacion.ts): aplica D1 a D3 y calcula en el servidor. Contrato en [`lib/informe-junta/types.ts`](../../lib/informe-junta/types.ts). Normalización de razones en [`lib/informe-junta/razones.ts`](../../lib/informe-junta/razones.ts).
- Parámetros: `anio` (varios; por defecto el año en curso y el anterior), `mes`, `semana` (ISO, igual que el CRM), `medio` (`todos`, `Fisico`, `Online`, `Otros`), `asesor` (id del dueño) y `razon`. El filtro `razon` solo cambia las razones que se grafican en C1; no filtra C2, C3 ni los KPI.
- Los meses del año en curso se cortan en el mes actual.
- Prueba con datos reales: 2025 a 2026 sin filtros dan 3 769 ganadas, 17 149 perdidas y ticket de 2,61 M. El Pareto deja 6 razones (81,1 %). 13 693 cerradas no tienen fecha válida (H7). Responde en unos 4 s.
- `tsc`, lint y build sin errores. Revisión visual con sesión `pendiente`.
- Permiso `informe-junta-canal-propio` asignado en `/admin/permisos` por el desarrollador (2026-12-14).
- **Despliegue del portal:** la hoja 2 necesita `SUPABASE_COMERCIAL_URL` y `SUPABASE_COMERCIAL_SERVICE_ROLE_KEY` en las variables del despliegue (no solo en `.env.local`). El 2026-12-15 el portal desplegado respondía "No fue posible consultar el CRM" porque faltaban; el servicio funcionaba en local con las mismas variables. Desde entonces la ruta responde 503 con el nombre de las variables (`CrmConfigError` en [`lib/informe-junta/supabase.ts`](../../lib/informe-junta/supabase.ts)). `pendiente`: que el desarrollador las configure y redespliegue.

### Correcciones de la solicitante (chat de Teams, 2026-12-14)

Aplicadas en la hoja 1:

- **Ticket promedio de facturación** = venta neta / clientes distintos facturados (`CodCliente` con alguna línea de valor positivo; un cliente con solo notas crédito no cuenta). Tarjeta y gráfica por mes contra el año de comparación. El total no suma los subgrupos porque un cliente puede comprar en ambos (recordset 8 de la API).
- **F5:** categorías por defecto con Zona de labores (ROPAS) y Baño. **F5 y F6:** selector propio Canal propio / Salas / E-commerce (la API entrega `categories` por subgrupo).
- **F7:** todas las categorías de la sala, de mayor a menor venta, en líneas como la F6. **F8:** en líneas, con fila de totales en la tabla.
- **Filtros guardados** en `sessionStorage` ([`lib/informe-junta/storage.ts`](../../lib/informe-junta/storage.ts)), mismo patrón del Consolidado comercial.
- API: 26 de 26 pruebas. Paquete `reporting-api-dist-junta-liberacion-20261214.zip` (rama local `deploy/2026-12-14-junta-liberacion`: este proyecto más el commit `0c5ba9e` de liberación, que el desarrollador pidió incluir). Reemplaza al paquete del 2026-12-11.

Segunda tanda (rama `proyecto/informe-junta-canal-propio` desde `main`, 2026-12-14):

- **Categorías** con la regla de la solicitante (D9), en `juntaCategorySql` de `reporting-api/src/informe-junta.ts`. Requiere desplegar la API.
- **F1:** variación en verde o rojo (D10).
- **Exportar** en las dos hojas (D11): [`components/informe-junta/ExportMenu.tsx`](../../components/informe-junta/ExportMenu.tsx).
- **Hoja 2:** filtros guardados en la sesión; cantidad dentro de cada tramo de C1 (si el tramo mide al menos 14 px); tabla "Cerradas ganadas por mes de cierre y asesor" con selección de varios meses (por defecto el último con ganadas), asesor, medio (Digital, Físico u Otros), cantidad y valor, subtotal por mes y total. El servicio entrega `asesoresPorMes`. Prueba con el CRM real: 3 776 ganadas en 2025 y 2026, y la tabla suma lo mismo; septiembre de 2026 da 102 Digital, 17 Físico y 15 Otros.

Tercera tanda (2026-12-14): C4 (D12) y C5 (D13), también en la exportación; familias en singular y plural (D9). Prueba con el CRM real: diciembre de 2026 da 314 Digital, 20 Físico y 10 Otros creadas (igual que el conteo por SQL); las semanas de C5 suman las 1 722 ganadas de 2026.

F6 en pesos y unidades (D14). `pendiente` de respuesta: la nota "311 en digital, 81 en físico" (pregunta 14).

### Comparación de históricos con las cifras de la solicitante (2026-12-22)

La solicitante comparó la venta por año y mes con un consolidado propio (e-commerce de 2018 a 2026 y Firplak Home de 2025 y 2026). Resultado, contra la API desplegada:

- **2026:** sus cifras llegan hasta noviembre; de enero a noviembre la diferencia es menor al 0,1 % (noviembre cuadra al peso en los dos subgrupos). Lo que el informe suma de más es diciembre al corte.
- **2025:** e-commerce cuadra (−0,04 %). Firplak Home da 113 M más: en enero de 2025 el informe trae 124,6 M de Firplak Home y su consolidado no tiene nada (allí las salas empiezan en febrero).
- **2020 a 2024:** e-commerce entre 1,4 % y 3,6 % por debajo de sus cifras, con diferencias por mes en los dos sentidos. Su consolidado tiene 2018 y 2019; `Informe_ventas` no tiene venta de estos subgrupos antes de 2020.
- Fuera del Canal B2C, `Informe_ventas` solo tiene montos de menos de 3 M por año (Servicios, Ventas Especiales, Canal Alternativo, Canal Distribución): los filtros de empresa y grupo no explican la diferencia.
- **Fuente confirmada (2026-12-22):** el Excel «Informe de Ventas 2018-2026 actualizado a noviembre» (hoja `Informe`, 316 597 líneas, columnas «Grupo de Cliente», «Subgrupo de Cliente» y «Valor Total»; sus tablas dinámicas son de 2023). Guarda la clasificación del cliente **al momento de facturar**: hasta 2023 el grupo se llamaba «Canal Propio» y desde 2024 «Canal B2C»; las salas se llamaban **«Be Home»** hasta enero de 2025 y «Firplak Home» desde febrero. `Informe_ventas` usa la clasificación **actual** del cliente, por eso el informe muestra salas antes de 2025.
- **Su cifra de e-commerce** es el subgrupo e-commerce **en cualquier grupo** (Canal Propio o B2C, Servicios, Ventas Especiales, Canal Constructores, etc.): la reproduce al peso en todos los años (2024: 2 624 638 789 en Canal B2C + 162 857 en Servicios = 2 624 801 646). Su cifra de Firplak Home 2025 no suma enero porque ese mes las salas aún eran «Be Home» (114,2 M).
- **Salas antes de 2025:** «Be Home» en su archivo coincide con Firplak Home del informe (2021: 1 722,4 M contra 1 723,5 M; 2022: 1 574,4 M contra 1 574,6 M). 2018 y 2019 solo están en su archivo (1 032,3 M y 1 098,0 M).
- **E-commerce 2020 a 2024:** aun contando solo el canal, el informe queda por debajo de su archivo (2024: 2 548,8 M contra 2 624,6 M). Son clientes que entonces eran e-commerce y hoy tienen otro subgrupo en el maestro. `pendiente`: la solicitante decide si el histórico de la junta va con la clasificación de hoy (`Informe_ventas`) o con la del momento de la venta (su archivo; no está en SQL Server).

## Decisiones tomadas

| # | Decisión | Fecha | Quién |
|---|---|---|---|
| D1 | **Mes y año de cierre = `fecha_cierre_estimada`** de `CRM_Oportunidades`, igual que los indicadores actuales del CRM. No se usa la fecha de `_sync_metadata` (`resolveOpportunityCloseDate`), que mete el cierre masivo de la migración en octubre de 2026 (H1). Las cerradas sin esa fecha quedan fuera (H7) y las fechas fuera de rango se descartan (H4). | 2026-12-11 | Desarrollador |
| D2 | **Físico / Online / Otros** según `CRM_Canales_Vendedores.Tipo_Canal` del dueño de la oportunidad (`owner_user_id`); "Otros" = dueño que no está en la tabla. Supuesto aprobado mientras la solicitante confirma (pregunta 5). | 2026-12-11 | Desarrollador |
| D3 | **Pareto de razones de cierre (C1):** razones que suman el 80 % acumulado de las oportunidades del periodo filtrado, previa normalización del texto de `razon_perdida` contra `CRM_RazonesPerdida` (H2). Supuesto aprobado mientras la solicitante confirma (pregunta 6). | 2026-12-11 | Desarrollador |
| D5 | **Comparación pareja (F1):** el año principal va del 1 de enero a hoy (o al 31 de diciembre si es un año cerrado) y el de comparación se corta en el **mismo mes y día** (29 de febrero → 28 en años no bisiestos). | 2026-12-11 | Desarrollador |
| D6 | **Presupuesto** en una tabla nueva `Planos_Symphony.dbo.Presupuesto_canal_propio` que crea TI y carga con el archivo de la solicitante; la API la lee si existe. | 2026-12-11 | Desarrollador |
| D7 | El endpoint de la hoja 1 vive en `reporting-api`, rama `proyecto/informe-junta-canal-propio` desde `main`. | 2026-12-11 | Desarrollador |
| D8 | **Filtros automáticos** en las dos hojas: se aplican solos al cambiar un filtro (espera de 400 ms; las respuestas viejas se descartan), sin botón "Aplicar filtros". Es una excepción al patrón de la skill `crear-dashboard`, solo para este informe. | 2026-12-11 | Desarrollador |
| D4 | La hoja 2 lee el Supabase "Servicios y comercial" desde Route Handlers del portal (patrón Moldes / Facturas sin aprobar), con las variables `SUPABASE_COMERCIAL_URL` y `SUPABASE_COMERCIAL_SERVICE_ROLE_KEY` (solo servidor). Sin tabla en SQL Server ni endpoint en la Reporting API. | 2026-12-11 | Desarrollador |
| D9 | **Categorías (regla de la solicitante, igual que su informe manual):** hidromasajes (`GrupoArticulo` HEM y HPT) en **Outdoor** si el grupo es multipersonal (HEM05-Hidros MULTIPE, HEM06-Hidroaero MULT, HPT05-HidroaerSPAMUL, HPT09-Hidro SPAMULTI; regla: "MUL" en la descripción) e **Indoor** el resto. Lo demás por `Familia`: MPDIRECT = Acc. hidros; BAÑO = Baño; CLOSET(S) y COCINA(S) = Cocina; ESPEJOS; GRIFERIA = Grifería; CUIDYMNTTOHIDROS, INDIPROD y PRODUCCN = Mantenimiento de agua; OTRASMP y PLOMERIA = Plomería; QUARTZSTONE = Quarz; REPUESTO; ROPAS; SERVICIOS; BAÑERA(S) = Bañeras; el resto = Otros (en la base: PROTYMUEST, prototipos y muestras, y FINANZAS, no operacional). Por defecto se grafican Indoor, Outdoor, Cocina, Bañeras, Ropas y Baño. Validación: [`sql/informe-junta/04_validar_categorias.sql`](../../sql/informe-junta/04_validar_categorias.sql) (ejecutada el 2026-12-14: la familia viene como `BAÑERA` y `CLOSETS`, no como la dictó la solicitante; se aceptan singular y plural. Indoor y Outdoor del e-commerce 2026 quedan en 1 163,7 M y 582,9 M, mismo orden que el informe manual). | 2026-12-14 | Solicitante |
| D10 | **Color de la variación (F1):** verde (`--success`) si crece y rojo (`--danger`) si cae. | 2026-12-14 | Solicitante |
| D14 | **F6 en pesos y en unidades:** dos gráficas lado a lado con el mismo selector de subgrupo. Unidades = `SUM(Cantidad)` de `Informe_ventas` tal como viene, igual que la tabla dinámica del informe manual. Validado el 2026-12-14 con la consulta 3 de `04_validar_categorias.sql`: las 50 líneas de valor negativo de hidromasajes desde 2025 traen la cantidad en negativo (−55 unidades, −461,4 M) y las positivas suman 825 unidades (6 912,4 M), así que la suma neta es correcta. | 2026-12-14 | Solicitante |
| D15 | **Colores y forma de las gráficas según la sección 8 del [manual de identidad](../../docs/manual-identidad-web.md)** (el desarrollador reportó colores ajenos a la marca y una variación ilegible, 2026-12-14): series en navy, sage, navy al 45 % y sage al 45 % (`chartSeriesColors` en `lib/brand.ts`), «Otros» en `--gray-200`, máximo 5 series, rótulos en tinta de texto y un solo eje por gráfica. F1 y F2 llevan la variación y el cumplimiento en una franja aparte debajo de las barras (verde o rojo con el signo escrito); F5 es una gráfica pequeña por categoría con los dos años; F7 muestra 3 categorías más «Otras» y una tabla con todas; C1 grafica hasta 4 razones del Pareto (el resto va a «Otras razones»; la tabla sigue con todas); C5 cambia entre valor y cantidad en vez de usar dos ejes; las líneas se distinguen también por el trazo. Piezas compartidas en [`components/informe-junta/charts.tsx`](../../components/informe-junta/charts.tsx). | 2026-12-14 | Desarrollador |
| D16 | ~~**Presupuesto del mes en curso prorrateado por días:**~~ Reemplazada por D24 el 2026-12-22. el cumplimiento compara la venta al corte contra el presupuesto del mes multiplicado por día / días del mes (al 15 de diciembre, 15/31). Antes se usaba el mes completo y el cumplimiento anual salía en 76,8 % el 2026-12-15. Años cerrados sin prorrateo. `budgetProration` en la respuesta; F2 lo explica en la descripción. | 2026-12-15 | Desarrollador |
| D17 | **Segunda ronda de correcciones de la solicitante:** F2 y ticket rotulan las dos barras (texto vertical); F5 con gráficas más grandes (dos por fila) y selector «Categorías a ver»; F6 en pesos y unidades una debajo de otra, sin desplazamiento horizontal; F7 en barras horizontales de mayor a menor con pestañas «Todas», cada sala y «E-commerce», y tabla con total por categoría y por mes (la API envía el e-commerce como una sala más en `rooms`; F8 sigue solo con salas físicas). Colocación: C1 con los tonos corporativos alternando oscuro y claro (`chartStackColors`, ΔE entre tramos vecinos 19) y filtros propios de razón y mes; C5 con valor en cada punto y selector de canal; ganadas por asesor como tabla cruzada (asesores por meses, totales en filas y columnas, de mayor a menor valor, selector de medio y de medida); C3 con selector de medio; C4 rotula cada punto del total, también por día. Los selectores de medio de cada gráfica solo aparecen con la hoja en «Todos». | 2026-12-16 | Solicitante |
| D18 | **Tercera ronda (2026-12-22): cifras horizontales en todas las gráficas, línea de tendencia y ticket por subgrupo.** Un solo componente, `ChartLabels` en [`charts.tsx`](../../components/informe-junta/charts.tsx), rotula cada barra o punto de la gráfica en horizontal y acomoda los rótulos juntos: encima de su barra (o encima y debajo de su punto), corrido a un lado si es más ancho que la barra y más arriba si choca con otro rótulo o con otra barra. Si no cabe, ese rótulo pierde el decimal (los demás lo conservan); si tampoco cabe así, se omite y queda en el tooltip, para que nunca se monten dos cifras. Aplica a F1 (ahora también el año anterior), F2 y ticket (antes en vertical), F5, F6 y F8 (todas las series), C2, C3, C4 (todas las líneas) y C5; C1 sigue con el rótulo dentro de cada tramo y F7 con el valor al final de la barra. **Línea de tendencia** (recta de mínimos cuadrados, punteada, en el color de su serie) en F1, F2, ticket, F5, F6, F8, C2, C3, C4 y C5; en C1, sobre el total de perdidas del mes. F7 no la lleva porque su eje son categorías, no tiempo. F5 con una o dos categorías elegidas: cada gráfica a todo el ancho y más alta. Ticket promedio: dos tarjetas dentro del panel con el ticket de salas y de e-commerce frente al año anterior al mismo corte (`summary.bySubgroup`). Se revisó con datos reales renderizando las gráficas en Chromium sin interfaz. | 2026-12-22 | Solicitante |
| D19 | **Picos de venta por asesor (después de F4):** venta neta de cada asesor mes a mes, para ver si viene desmejorando. Pestañas de canal (Canal propio, Salas, E-commerce; solo con la hoja en «Canal propio») y selector de hasta 4 asesores (uno por tono de la paleta); sin elegir, los 3 que más venden en el canal. Cada punto con su valor y cada asesor con su línea de tendencia. El portal hace una consulta a `/api/v1/informe-junta/facturacion` por asesor con los filtros de la hoja y `asesor=<nombre>` (y `subgrupo` del canal): no hubo que tocar la API. Se comprobó que el total de cada asesor cuadra con el ranking de F4. Va también en «Exportar». `pendiente`: la solicitante iba a explicar más el detalle de lo que quiere ver. | 2026-12-22 | Solicitante |
| D20 | **Cuarta ronda (2026-12-22):** F5 rotula sus valores solo cuando se eligen categorías en «Categorías a ver» (con todas, sin valores). Las tablas de F7 y F8 van en millones sin «$» ni «M» («Cifras en millones de pesos» encima) y compactas, para verlas completas sin desplazarse en pantallas anchas. F8 con más color sin salir de lo corporativo: Medellín navy, Cali ocre `#C08A3E`, Bogotá verde azulado `#2F8A84` y «Sin sala» gris claro, líneas continuas (`chartRoomColors` en [`lib/brand.ts`](../../lib/brand.ts); validada con el script de paletas: ΔE mínimo 19,3 con visión normal y 11,4 con daltonismo). | 2026-12-22 | Solicitante |
| D21 | **Tendencia solo del año en curso:** F1, ticket y F5 ya no trazan la del año anterior, F2 solo la de la venta (no la del presupuesto) y C3 solo la del año más reciente. Las demás gráficas ya eran de un solo periodo. | 2026-12-22 | Desarrollador |
| D22 | **Tasa de cierre por mes de creación (tabla antes de C2):** oportunidades del canal propio (sin borradas) agrupadas por el mes de `created_at` en hora de Colombia: ingresadas (todas, abiertas o cerradas) y su valor (`amount`), cerradas ganadas y su valor, cerradas perdidas, y la **tasa de cierre** = ganadas / ingresadas en cantidad y valor ganado / valor ingresado, por mes y en dos tarjetas del periodo. Usa los filtros de año, mes, medio y asesor de la hoja sobre el mes de creación; no el de semana. Incluye las cerradas sin fecha de cierre válida (H4), por eso suma más perdidas que C2. Los meses recientes salen con tasa baja porque muchas oportunidades siguen abiertas. Con 2025 y 2026 (2026-12-22): 24 884 ingresadas, 3 787 ganadas (15,2 %), 32 632 M ingresados y 9 702 M ganados (29,7 %). Campo `cerradasPorCreacion` del servicio [`colocacion.ts`](../../lib/informe-junta/colocacion.ts); también en «Exportar». | 2026-12-22 | Solicitante |
| D23 | **Picos por asesor y F6 con color:** picos por asesor sin línea de tendencia y con un botón por asesor del canal (de mayor a menor venta) que prende o apaga su línea, hasta 6 a la vez (al abrir, los 3 que más venden; no se puede apagar el último). Cada asesor conserva su color mientras esté prendido. F6 y picos por asesor usan `chartCategoricalColors` ([`lib/brand.ts`](../../lib/brand.ts)): navy, ocre, verde azulado, terracota, azul y gris claro, en líneas continuas (validada: ΔE mínimo 17,6 con visión normal y 9,0 con daltonismo entre vecinas). Reemplaza el selector desplegable de D19. | 2026-12-22 | Solicitante |
| D24 | **Presupuesto completo y cumplimiento promedio mensual en F2:** la solicitante pidió que el presupuesto del mes en curso no se prorratee por días; ahora va completo como los demás meses (en la API, `budgetProration.factor` queda siempre en 1 y se conserva por compatibilidad). Con datos al 22 de diciembre de 2026, diciembre queda en 36,4 % y el acumulado del año pasa de 80,3 % a 78,5 %. F2 suma tres cuadros: **cumplimiento promedio mensual** del año y **promedio semestre 1** (enero a junio) y **semestre 2** (julio a diciembre). Los tres son el promedio simple del cumplimiento de cada mes con presupuesto y avisan si incluyen el mes en curso sin cerrar. El cuadro de cumplimiento acumulado (venta / presupuesto) se quitó a pedido del desarrollador el mismo día; con datos al 22 de diciembre de 2026 da S1 69,2 %, S2 87,8 % y año 78,5 %. Requiere desplegar `reporting-api`. | 2026-12-22 | Solicitante |
| D25 | **Picos por asesor arranca con todos los asesores:** sin asesores prendidos, la gráfica muestra una sola línea con la venta de todos los asesores del canal (botón «Todos los asesores»). Al prender asesores se ve asesor por asesor (hasta 6) y al apagar el último vuelve a «Todos». Reemplaza el arranque con los 3 que más venden de D23. Verificado: la línea de «Todos» cuadra con la suma de los asesores en canal propio, salas y e-commerce. | 2026-12-22 | Solicitante |
| D26 | **Tarjetas de promedio en todas las gráficas de las dos hojas:** cada gráfica de Facturación (F1, F2, ticket, F4, picos, F5, F6, F7, F8) y de Colocación (C1, tasa de cierre por creación, C2, C5, ganadas por asesor, C3, C4) lleva una fila de tarjetas pequeñas con el promedio por periodo (mes, semana o día) de cada serie que se ve, con los mismos filtros de fecha. Los vacíos no cuentan y un mes sin venta cuenta como cero. Los rankings y las tablas por categoría o asesor muestran el promedio por mes y por asesor o categoría. Componente `AverageCards` en [`components/informe-junta/charts.tsx`](../../components/informe-junta/charts.tsx). | 2026-12-22 | Solicitante |
| D27 | **Tablas de mayor a menor:** la tabla de F8 ordena las salas por venta del periodo (la gráfica conserva el color de cada sala) y la de ganadas por asesor ordena por la medida elegida (valor o cantidad). F7, el Pareto de C1 y los rankings de F4 ya iban así. La tabla por mes de creación sigue en orden de mes, porque sus filas son meses. | 2026-12-22 | Solicitante |
| D12 | **C4, oportunidades que ingresan:** línea con las oportunidades del canal propio (fase del canal PROPIO, abiertas o cerradas) por `created_at` en hora de Colombia, con rango de fechas propio (por defecto los últimos 90 días) y agrupación por día, semana ISO o mes. Una línea por medio más el total. Responde a los filtros de medio y asesor, no a los de cierre. `created_at` conserva la fecha real de creación (no la de la migración). Ruta `GET /api/informe-junta/colocacion/creadas`. | 2026-12-14 | Solicitante |
| D13 | **C5, colocado por semana de cierre:** línea con el valor de las cerradas ganadas (eje izquierdo) y su cantidad (eje derecho) por semana ISO de cierre (rotulada "Semana N") o por mes, con los filtros de la hoja (medio, asesor, año, mes y semana). | 2026-12-14 | Solicitante |
| D11 | **Exportar:** botón en las dos hojas con la lista de gráficas para marcar; baja un Excel con una hoja por gráfica (las cifras que se ven) y una hoja con los filtros activos. Se arma en el navegador con `exceljs`, sin otra consulta. | 2026-12-14 | Solicitante |

## Fuera de alcance por ahora

- **Análisis de calidad de clientes:** la solicitante lo hacía a mano con el CRM anterior, que se cerró el 2026-10-20. Lo quiere al final, cuando lo anterior esté listo. Tiene cortes con un dato dinámico y uno fijo; hay que entender la metodología con ella antes de diseñarlo. Lo usa para calificar a la agencia y replicar buenas acciones.
- **Eventos:** se presentan fuera de la junta y ya están en el tablero de CRM (ubicación `pendiente`; no está en este repositorio).

## Estilo

Colores corporativos sobrios, sin paletas muy coloridas. Aplica el [Manual de identidad web](../../docs/manual-identidad-web.md).

## Insumos

| Insumo | Estado |
|---|---|
| Archivo de presupuesto (por mes, por subgrupo) | `pendiente` (la solicitante lo envía) |
| Presentación de junta de referencia | `pendiente` (la solicitante la envía) |
| Homologación de categorías (qué agrupa indoor, outdoor, cocina, tina, griferías) | Recibida de la solicitante (D9, 2026-12-14) |
| Acceso a los datos del CRM nuevo | Ubicado: tablas `CRM_*` del Supabase "Servicios y comercial" (2026-12-11). Falta el campo del "tipo" de oportunidad. |
| Clasificación de asesores en Digital / Físico / Otros | Existe: `CRM_Canales_Vendedores.Tipo_Canal` (9 asesores). Falta validar con la solicitante si está completa. |

## Preguntas abiertas

1. ¿La venta de la hoja 1 sale de `Informe_ventas` con las mismas reglas que el [Consolidado comercial](consolidado-comercial.md) (solo Firplak, sin IVA, tienda física / e-commerce por subgrupo)? `pendiente`
2. ¿De dónde sale el descuadre entre los dos totales que ve hoy la solicitante (716 M vs. 795 M)? El portal debe mostrar un solo total.
3. ¿Qué salas existen y cómo se identifica cada una en la facturación (centro de costos, bodega, subgrupo)?
4. ~~¿Qué agrupa cada categoría homologada y en qué campo de `Informe_ventas` se apoya?~~ Resuelta con D9.
5. ¿La lista de `CRM_Canales_Vendedores` (5 Físico, 4 Online) es la clasificación correcta? ¿Quién la mantiene? ¿El histórico se clasifica por el asesor actual (H6) o por otra regla?
6. Regla exacta del Pareto de C1: ¿80 % acumulado de oportunidades en el periodo filtrado o un top N?
7. ¿El presupuesto viene por subgrupo (e-commerce / salas) o solo consolidado?
8. Al final de la reunión la solicitante iba a mostrar algo del CRM que "no tiene concordancia" y la transcripción se corta. ¿Qué era?
9. ¿Quién debe ver el informe (permisos en el portal)?
10. ~~¿Qué fecha define el "mes de cierre"?~~ Resuelta con D1.
12. ¿Las cerradas sin `fecha_cierre_estimada` (H7) se dejan fuera o se les asigna otra fecha? Por ahora quedan fuera.
13. ~~F6: ¿unidades o pesos?~~ Resuelta con D14: las dos.
14. Nota de la solicitante: "311 en digital, 81 en físico, comparar con los valores; esto es de colocación". Ninguna cifra del CRM da ese par: ni cantidades (ganadas, perdidas, cerradas o creadas por mes de cierre o de creación en 2026) ni valor ganado en millones por mes de cierre (lo más cercano: físico en agosto de 2026 = 81,1 M, pero digital = 412,3 M). `pendiente`: periodo, medida (cantidad o millones) y de dónde sacó las cifras.
11. ¿Qué campo es el "tipo" de oportunidad (arquitectos, etc.): `categoria_oportunidad`, `origen_oportunidad` o el tipo de la cuenta (`CRM_Cuentas.tipo_id`)?
