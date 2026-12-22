---
status: en-migracion
fase: 5
updated: 2026-12-09
sources:
  - ../../sql/inventario-disponible/01_informe_inventario_disponible.sql
  - ../../sql/inventario-disponible/02_job_inventario_disponible.sql
  - ../../sql/inventario-disponible/03_conciliacion.sql
  - ../../lib/inventario-disponible/types.ts
  - ../../app/api/inventario-disponible/route.ts
  - ../../components/InventarioDisponibleDashboard.tsx
  - ../../app/styles/inventory.css
---

# BI: Inventario disponible

Foto del stock disponible de producto terminado: la bodega PT-01 y las salas de venta (Sala Disponible y Sala Exhibición) de Medellín, Cali y Bogotá. Se migra del Power BI `BI_Inventario_Disponible_1.pbix` (creado desde el servicio; no hay proyecto `.pbip` en `bi-origen/`).

## Estado de las fases

| Fase | Estado | Evidencia |
|---|---|---|
| 0. Inventario | Cerrada | Dueña, responsable, prioridad y visibilidad en la sección 0. |
| 1. Análisis | Reglas decididas por el desarrollador el 2026-12-01 (sección 1, «Decisiones»). Confirmación escrita de la dueña de las reglas: `pendiente` de anotar. | Sección 1 |
| 2. Tabla y SP | Ejecutada por el desarrollador en SSMS (carga 397, OK, 2.219 filas). **Job de 15 minutos: pendiente.** | [`sql/inventario-disponible/`](../../sql/inventario-disponible/01_informe_inventario_disponible.sql) |
| 3. Contrato | Aprobado por el desarrollador; `summary.rows` y el 400 por valores inválidos se agregaron en la fase 4 | Sección 3 |
| 4. Endpoint | Hecho y **validado contra la base real** (rama `inventario-disponible` de `Firplak/firplak-reporting-api`, commit `96a8bda`; sin pull request ni despliegue) | Sección 4 |
| 5. Dashboard | En `main` (ajuste visual del 2026-12-03: franja única de título, actualización y KPIs, filtros en una fila y gráfica de familias en la primera pantalla de 1366×768). Falta la revisión visual con datos reales. | Sección 5 |
| 6. Conciliación | Pendiente | Sección 6 |
| 7. Despliegue y retiro | Pendiente | Sección 7 |

## 0. Inventario

| Campo | Valor |
|---|---|
| Nombre en Power BI | Inventario disponible (`BI_Inventario_Disponible_1.pbix`; título del encabezado del informe) |
| Dueño de negocio (valida las cifras) | Mayerly Marín Galeano |
| Desarrollador responsable | Esteban Muñoz |
| Usuarios y frecuencia de uso | Todos los empleados (comerciales y parte administrativa): no es información sensible y les sirve para ver la disponibilidad cuando van a comprar. Frecuencia `pendiente`. |
| Prioridad | Alta |
| Rama | `bi/inventario-disponible` |
| Dataset / informe en el servicio | DatasetId `55ec597e-df89-4a78-839e-8c0e7897f6de`, ReportId `869aa4d3-a4b5-473b-862d-8b1d10c7a67b`, workspace `a1ccbe9f-cb7c-43e0-b992-e402869c983f` (solo identificadores) |

## 1. Análisis

### Fuentes de datos

| Tabla del modelo | Tipo de fuente | Origen (base.esquema.objeto o archivo) | Observaciones |
|---|---|---|---|
| InventarioDisponible | SQL Server (consulta nativa, modo Import) | Servidor `ITPLAKINFO`, base `FIRPLAK_SA`. Tablas SAP Business One: `OITM` (artículos), `OITW` (saldos por bodega), `OITB` (grupos de artículo) | Una sola consulta embebida en Power Query. `OITB` se une y no se usa en el `SELECT` ni en el `WHERE`. No hay credenciales en el M ni en `Connections`. |

No hay otras tablas, Excel, SharePoint ni parámetros M.

Última actualización del modelo embebido en el `.pbix`: **2025-09-17 16:15:49** (hora guardada en la partición; sin zona). El archivo se guardó o descargó el 2026-12-01. Las cifras del modelo (630 filas, 5.103 unidades) están viejas y solo sirven como referencia, no para conciliar hoy.

<details><summary>SQL original de cada fuente</summary>

```sql
SELECT
    T0.ItemCode 'Codigo Artículo',
    T0.ItemName 'Descripción Artículo',
    T1.OnHand - T1.IsCommited 'Disponible',
    T0.U_TypeOC 'Tipo TOC',
    CASE
        WHEN T0.U_Grupo = 'HIDROPOR' THEN 'HIDRO'
        WHEN T0.U_GRUPO = 'HIDROEMP' THEN 'HIDRO'
        ELSE T0.U_Grupo
    END 'Familia'
FROM
    OITM T0
    INNER JOIN OITW T1 ON T0.ItemCode = T1.ItemCode
    INNER JOIN OITB T2 ON T0.ItmsGrpCod = T2.ItmsGrpCod
WHERE
    T1.WhsCode = 'PT-01'
    AND T0.SellItem = 'Y'
    AND (
        T0.ItemCode LIKE 'VROP%' OR T0.ItemCode LIKE 'VH%' OR T0.ItemCode LIKE 'VBAN%'
        OR T0.ItemCode LIKE 'VCOC%' OR T0.ItemCode LIKE 'CGRI%' OR T0.ItemCode LIKE 'VTIN%'
        OR T0.ItemCode LIKE 'CROP%' OR T0.ItemCode LIKE 'CBAN%' OR T0.ItemCode LIKE 'CCOC%'
    )
    --AND T0.ItemCode = 'CGRI03-0052-000-0000'
    AND (T1.OnHand - T1.IsCommited) > 0
```

</details>

Reglas que ya están en el SQL (hay que confirmarlas con el dueño):

- Bodega fija: `WhsCode = 'PT-01'`.
- Solo artículos vendibles: `SellItem = 'Y'`.
- Solo stock disponible positivo: `OnHand - IsCommited > 0` (se ocultan ceros y negativos).
- Disponible = existencias en bodega (`OnHand`) menos comprometido (`IsCommited`; el nombre en SAP va con esa ortografía).
- Prefijos de código: `VROP`, `VH`, `VBAN`, `VCOC`, `CGRI`, `VTIN`, `CROP`, `CBAN`, `CCOC`. El prefijo `VH%` es más amplio que los demás; en el snapshot solo aparecen `VHEM` y `VHPT` (familia HIDRO).
- Familia: el campo de usuario `U_Grupo`, agrupando `HIDROPOR` e `HIDROEMP` como `HIDRO`. En el `CASE` el campo se escribe `U_Grupo` y `U_GRUPO`; en SQL Server suele ser la misma columna si la intercalación no distingue mayúsculas.
- Tipo TOC: campo de usuario `U_TypeOC`.
- Hay un filtro de un artículo concreto (`CGRI03-0052-000-0000`) comentado; hoy no aplica.

### Transformaciones (Power Query M)

| Tabla | Paso | Qué hace | ¿Pasa al SP? |
|---|---|---|---|
| InventarioDisponible | Origen (`Sql.Database`) | Ejecuta la consulta anterior contra `ITPLAKINFO` / `FIRPLAK_SA`. No hay pasos M después (`Table.SelectRows`, tipos, agrupaciones, etc.). | Sí: todo el SQL va al SP o a la carga de la tabla de reporte. |

### Relaciones

No hay relaciones. El modelo tiene una sola tabla, `InventarioDisponible`. No hay columnas calculadas, tablas calculadas, jerarquías, políticas de actualización incremental ni roles RLS.

### Indicadores (medidas DAX)

No hay medidas DAX. El único indicador es la columna `Disponible`, que en la tabla del informe se agrega con **suma implícita** (`Sum(InventarioDisponible.Disponible)`), con nombre visible «Disponible».

| Indicador | Regla de negocio | DAX original | Vivirá en (SP / summary API / frontend) |
|---|---|---|---|
| Disponible (por artículo) | `OITW.OnHand - OITW.IsCommited` en la bodega PT-01, solo si el resultado es mayor que 0 | No hay DAX; columna de la consulta | SP |
| Disponible (total o por filtro) | Suma de la columna `Disponible` sobre las filas visibles | Suma implícita del visual de tabla | Summary de la API (total general y, si se pide, por familia o tipo TOC) |
| Conteo de artículos | No aparece como KPI; se deduce de las filas de la tabla | — | Summary de la API, si el dueño lo quiere ver como tarjeta |

Medidas sin uso en visuales (no migrar, confirmar):

- Ninguna. Time Intelligence está habilitado en el metadato del archivo (`__PBI_TimeIntelligenceEnabled = 1`), pero no hay columna de fecha ni medidas de tiempo.

### Visuales y filtros

Una sola página, **Página 1**, 1280×720. El fondo es la imagen `invetario.png` (marco con franja oscura, cuatro recuadros para filtros y un área de tabla). Arriba a la izquierda va el logo blanco «FIRPLAK / Inspirando hogares»; abajo a la derecha, el logo azul del mismo texto. El título «Inventario disponible» está en el encabezado (cuadro de texto, Lucida Sans Unicode 43 pt). El panel de filtros del informe está plegado y no tiene filtros a nivel de informe, de página ni de visual.

| Página | Visual | Medidas | Dimensiones |
|---|---|---|---|
| Página 1 | Título (cuadro de texto) | — | Texto fijo: «Inventario disponible» |
| Página 1 | Imagen (logo superior izquierdo) | — | `Imagen19203517398867689.png` (decorativo) |
| Página 1 | Imagen (logo inferior derecho) | — | `Logo-Firplak5553944739807084.png` (decorativo) |
| Página 1 | Segmentador de búsqueda (visual personalizado Text Search Slicer) | — | `Codigo Artículo` (título «Código») |
| Página 1 | Segmentador de búsqueda (mismo visual personalizado) | — | `Descripción Artículo` (título «Descripción») |
| Página 1 | Segmentador desplegable | — | `Tipo TOC` |
| Página 1 | Segmentador desplegable | — | `Familia` |
| Página 1 | Tabla (`tableEx`) | Suma de `Disponible` | Columnas: Código Artículo, Descripción Artículo, Disponible, Tipo TOC, Familia. Orden: Descripción Artículo descendente. |

En el portal no hace falta el visual de marketplace: bastan cajas de búsqueda y desplegables nativos. Los logos y el marco son decorativos; el dashboard nuevo sigue el manual de identidad (Montserrat y tokens de marca), no esta plantilla.

Filtros y segmentadores:

| Filtro | Columna de origen | Valores reales (confirmados) |
|---|---|---|
| Código (búsqueda) | `Codigo Artículo` | 630 códigos distintos en el snapshot. Prefijos presentes: `VBAN` (250), `VCOC` (121), `CGRI` (99), `VROP` (55), `CBAN` (40), `CCOC` (18), `VHEM` (17), `VTIN` (14), `CROP` (9), `VHPT` (7). Sin nulos ni duplicados. |
| Descripción (búsqueda) | `Descripción Artículo` | 630 descripciones; sin nulos en el snapshot. |
| Tipo TOC (desplegable) | `Tipo TOC` (`OITM.U_TypeOC`) | `MTOSTD` (349 filas, 2.374 uds.), `PTO` (154 / 1.386), `MTS` (115 / 1.179), `PTS` (12 / 164). Sin nulos. |
| Familia (desplegable) | `Familia` (`OITM.U_Grupo`, con HIDROPOR/HIDROEMP → HIDRO) | `BAÑO` (288 / 2.422), `COCINAS` (139 / 850), `GRIFERIA` (98 / 1.011), `ROPAS` (64 / 739), `HIDRO` (24 / 38), `BAÑERA` (14 / 40), `ESPEJOS` (2 / 2), `MPDIRECT` (1 / 1). Sin nulos. |
| Filtros ocultos del informe | — | Ninguno en el Layout. Los recortes de negocio van en el `WHERE` del SQL (bodega, vendibles, prefijos, disponible > 0). |

Valores del snapshot (modelo al 2025-09-17): 630 artículos, suma de Disponible = 5.103. Hay que volver a contarlos en SQL Server antes de conciliar.

### Seguridad (RLS)

- ¿Tiene roles? No
- Reglas: no hay RLS ni OLS. En el portal el informe se publica por cargo o persona en `/admin/permisos`, como el resto.

### Riesgos y preguntas para el dueño de negocio

Riesgos:

- El origen es SAP productivo (`FIRPLAK_SA` en `ITPLAKINFO`), no una tabla de `Planos_Symphony`. La tabla de reporte debe materializarse en `Planos_Symphony` y el SP leerá SAP en solo lectura. No hay fecha de documento: este informe es una **foto del stock actual**, no una serie histórica. La skill de carga incremental por ventana de días no encaja; lo razonable es una **recarga completa periódica** (como en costo de PT), con `updatedAt` de la última carga.
- El `.pbix` trae datos de septiembre de 2025. No sirve para validar cifras de hoy.
- `OITB` se une y no se usa: no hay filtro por grupo de artículo, o quedó a medias.
- El prefijo `VH%` puede colar códigos futuros que no sean hidro. En el snapshot solo entran `VHEM` y `VHPT`.
- No se muestran `OnHand`, `IsCommited`, otras bodegas ni el stock en cero o negativo. Si el negocio los necesita, hay que agregarlos; hoy el BI no los trae.
- Hay un visual personalizado de marketplace (Text Search Slicer). En el portal se reemplaza por búsqueda nativa.
- Time Intelligence está marcado en el archivo, pero no hay fechas. No se migra.
- En `Planos_Symphony` ya existía un job `ejecutar_informeInventarios` (inventario del 2026-11-11). Puede ser otro informe; hay que comprobarlo antes de crear objetos nuevos.

### Decisiones del dueño y del desarrollador (2026-12-01)

| Tema | Decisión |
|---|---|
| Hojas | Dos: **PT-01** y **Salas**. Salas incluye Sala Disponible (PT-10 Medellín, PT-11 Cali, PT-12 Bogotá) y Sala Exhibición (CN-01 Medellín, CN-03 Cali, PT-13 Bogotá). |
| Vendibles | Se mantiene `SellItem = 'Y'` en las dos hojas. |
| Prefijos | Se mantienen, **solo en PT-01**: `VROP`, `VH`, `VBAN`, `VCOC`, `CGRI`, `VTIN`, `CROP`, `CBAN` y `CCOC`. Las salas no tienen filtro de prefijo. |
| Disponible | `OnHand - IsCommited`; se ocultan los artículos con disponible 0 o negativo. No se muestran existencias ni comprometido por separado. |
| Familia | Se mantiene el agrupamiento `HIDROPOR` e `HIDROEMP` → `HIDRO`. |
| Tipo TOC | `MTOSTD` hecho a pedido, `MTS` hecho para stock, `PTO` comprado o comercializado a pedido, `PTS` comprado o comercializado desde stock. |
| Indicadores | Tarjetas con el total de unidades y de referencias, desglose por tipo TOC y por familia (y por ciudad en salas) y tabla con búsqueda por código o descripción. |
| Frecuencia | Recarga completa cada 15 minutos. |
| Histórico | No: solo el inventario de ahora. |
| Visibilidad | Todos los empleados (permiso en `/admin/permisos`; ver sección 7). |

Cifras reales de la carga validada (bitácora 397, 2026-12-01 10:40): **PT-01** 685 referencias / 7.226 unidades; **Salas** 1.534 filas artículo × bodega, 789 referencias distintas, 3.783 unidades (Sala Disponible 919 filas / 596 referencias / 2.865 unidades; Sala Exhibición 615 filas / 450 referencias / 918 unidades). Las 5.103 unidades y las 630 filas del `.pbix` son de septiembre de 2025 y no sirven para conciliar. La cifra de ~42.408 unidades que circuló antes no tiene respaldo.

## 2. Tabla de reporte y carga completa

| Campo | Valor |
|---|---|
| Tabla | `Planos_Symphony.dbo.Informe_inventario_disponible` |
| Grano (una fila por…) | Artículo y bodega, solo con disponible mayor que cero |
| Clave | `(CodigoArticulo, CodigoBodega)` |
| Fecha de referencia (filtros por periodo) | No aplica: es un saldo actual. `FechaActualizacion` es la hora de la carga y la API la devuelve como `updatedAt`. |
| Estrategia | Recarga completa (`TRUNCATE` + `INSERT` en una transacción), sin ventana móvil: ~2.200 filas. |
| SP | `dbo.sp_Actualizar_Informe_inventario_disponible` (bitácora en `dbo.Bitacora_Cargas_Informes`) |
| Job y horario | `BI - Inventario disponible carga completa`, cada 15 minutos, todo el día. **Pendiente de crear** ([`02_job_inventario_disponible.sql`](../../sql/inventario-disponible/02_job_inventario_disponible.sql)). Sin el job la tabla queda congelada; el dashboard muestra la hora de la última carga y avisa si pasan más de 45 minutos. |
| Índices | PK clustered `(CodigoArticulo, CodigoBodega)`; no clustered `(TipoHoja, TipoSala, Ciudad)`, `(TipoHoja, Familia)` y `(TipoHoja, TipoTOC)` |

Scripts: [`01_informe_inventario_disponible.sql`](../../sql/inventario-disponible/01_informe_inventario_disponible.sql) (bitácora, tabla, SP y rollback), [`02_job_inventario_disponible.sql`](../../sql/inventario-disponible/02_job_inventario_disponible.sql) y [`03_conciliacion.sql`](../../sql/inventario-disponible/03_conciliacion.sql). El desarrollador ejecutó una versión del SP en SSMS antes de que existiera el script del repositorio: **comparar con `OBJECT_DEFINITION` y dejar en el repositorio la definición que realmente corre** (`pendiente`).

Validación de totales (origen vs. tabla), carga 397 del 2026-12-01:

| Hoja | Filas | Referencias | Unidades |
|---|---:|---:|---:|
| PT-01 | 685 | 685 | 7.226 |
| Salas | 1.534 | 789 | 3.783 |

## 3. Contrato del endpoint

`GET /api/v1/inventario-disponible` (Bearer `REPORTING_API_TOKEN`). Sin `anio`, `mes` ni fechas.

| Parámetro | Columna | Descripción |
|---|---|---|
| `page`, `pageSize` | — | Paginación (50 por defecto) |
| `tipoHoja` | `TipoHoja` | `PT-01` (por defecto) o `SALA`; otro valor responde 400 |
| `tipoSala` | `TipoSala` | `Disponible` o `Exhibicion`, solo en `SALA`; otro valor responde 400 |
| `bodega`, `ciudad` | `CodigoBodega`, `Ciudad` | Filtros de sala |
| `familia`, `tipoToc` | `Familia`, `TipoTOC` | Filtros comunes |
| `search` | `CodigoArticulo`, `DescripcionArticulo` | Búsqueda por código o descripción (la Reporting API). El portal sigue aceptándola |

El portal, en [`app/api/inventario-disponible/route.ts`](../../app/api/inventario-disponible/route.ts), agrega sin cambiar el contrato de la Reporting API:

| Parámetro del portal | Columna | Descripción |
|---|---|---|
| `codigo` | `CodigoArticulo` | Coincidencia parcial, sin mayúsculas ni tildes. Se combina con `descripcion` (las dos tienen que cumplirse) y con familia, tipo TOC y los filtros de sala |
| `descripcion` | `DescripcionArticulo` | Igual que `codigo`, sobre la descripción |

El proxy pide a la API todas las filas del filtro estructural (hoja, ciudad, tipo de sala y bodega). **Familia y tipo TOC admiten varios valores** (parámetro repetido, `?tipoToc=PTO&tipoToc=MTS`; desde 2026-12-09) y, como la API acepta uno solo, el proxy no los envía y los aplica él mismo ([`query.ts`](../../lib/inventario-disponible/query.ts), `applyInventoryView`). Después aplica `codigo`, `descripcion` y, si viene, `search`, y **ordena por disponible descendente antes de paginar**. La API no documenta un parámetro de orden. `summary` se recalcula sobre ese conjunto ya filtrado; `filterOptions` sigue saliendo de la API y solo depende de la hoja.

Respuesta:

```json
{
  "rows": [
    { "itemCode": "", "item": "", "warehouse": "PT-01", "warehouseName": "", "city": null, "sheet": "PT-01",
      "roomType": null, "tocType": "MTOSTD", "family": "COCINAS", "available": 2 }
  ],
  "pagination": { "page": 1, "pageSize": 50, "total": 685, "totalPages": 14 },
  "summary": {
    "units": 7226, "items": 685, "rows": 685,
    "byTocType": [{ "name": "PTS", "items": 0, "units": 0 }],
    "byFamily": [{ "name": "COCINAS", "items": 0, "units": 0 }],
    "byCity": []
  },
  "filterOptions": { "families": [], "tocTypes": [], "cities": [], "warehouses": [{ "code": "", "name": "", "city": null, "roomType": null }] },
  "source": "sql-server",
  "updatedAt": "2026-12-01T15:40:30.000Z"
}
```

- `summary` se calcula sobre todo el filtro, no sobre la página. `items` cuenta artículos distintos (en salas, uno en varias bodegas cuenta una vez); `rows` cuenta filas artículo × bodega y es igual a `pagination.total`. `byCity` solo trae datos con `tipoHoja=SALA`.
- `filterOptions` solo respeta `tipoHoja`: no se reduce al elegir otros filtros. Las bodegas llevan ciudad y tipo de sala para armar la lista dependiente.
- Errores: 401 sin token, 400 con `tipoHoja` o `tipoSala` inválidos, 502 sin detalle interno y 503.

**Aprobación del contrato:** Esteban Muñoz — fecha `pendiente` de anotar (después aprobó agregar `summary.rows` y el 400 por valores inválidos).

## 4. Endpoint

- Repositorio: `Firplak/firplak-reporting-api`, rama `inventario-disponible` (commit `96a8bda`). Sin pull request ni despliegue todavía. El `main` de la API no compilaba por restos de PKT; la rama solo quita esos restos: revisar el diff antes de unir.
- Variables nuevas en `.env.example` de la API: `REPORT_INVENTARIO_DISPONIBLE_TABLE_SCHEMA=dbo` y `REPORT_INVENTARIO_DISPONIBLE_TABLE=Informe_inventario_disponible`.
- Prueba contra la base real (equipo de Esteban con acceso a SQL Server; fecha `pendiente` de anotar): 10 pruebas OK y los números coinciden exacto con SQL: PT-01 685 / 685 / 7.226; Salas 1.534 filas / 789 referencias / 3.783 unidades; Sala Disponible 919 / 596 / 2.865; Sala Exhibición 615 / 450 / 918; `HIDRO` 8 referencias y 19 unidades; búsqueda `VROP` 60 referencias y 1.319 unidades; 401 sin token y 400 con `tipoHoja` o `tipoSala` inválidos.

## 5. Dashboard

- Ruta: `/inventario-disponible` ([`InventarioDisponibleDashboard.tsx`](../../components/InventarioDisponibleDashboard.tsx)), con las dos hojas como pestañas **PT-01** y **Salas**. Una sola vista: no hay detalle aparte, la tabla paginada está en la misma página.
- Proxy: [`app/api/inventario-disponible/route.ts`](../../app/api/inventario-disponible/route.ts) (token solo en el servidor). Tipos: [`lib/inventario-disponible/types.ts`](../../lib/inventario-disponible/types.ts). Estilos: [`app/styles/inventory.css`](../../app/styles/inventory.css).
- Catálogo: informe `inventario-disponible` en [`lib/reports.ts`](../../lib/reports.ts), área **Logística** (`pendiente` confirmar con la dueña), y navegación en [`lib/dashboard/navigation.ts`](../../lib/dashboard/navigation.ts).
- Contenido (ajuste visual del 2026-12-03, pedido de Esteban):
  - **Tres filas alineadas** (pedido de Esteban, 2026-12-03): cabecera con el título a la izquierda y la última actualización a la derecha (la descripción solo en el icono de información); KPIs en una tarjeta a todo el ancho, partida en mitades; desde 1200 px, pestañas, cuatro campos iguales y botones en una sola línea. Por debajo, pestañas, filtros en dos columnas y botones a la derecha; en móvil, una columna. El aviso de datos viejos es una pastilla; «se recarga cada 15 minutos» queda en el tooltip.
  - **Unidades por familia** empieza justo debajo, con título de 14 px y columnas de unos 130 px, para que la gráfica quepa en una pantalla de 1366×768. En Salas se mantiene el desglose por ciudad. Se quitó la tarjeta de unidades por tipo TOC y su leyenda; el filtro y la columna Tipo TOC siguen.
  - **Tabla paginada** (50 filas), ordenada en el servidor por disponible descendente: artículo (la descripción parte en varias líneas, con el texto completo en el `title`), bodega, ciudad y tipo de sala (solo Salas), tipo TOC, familia y disponible. La columna Disponible queda fija a la derecha y la tabla tiene desplazamiento horizontal de respaldo.
  - **Descargar Excel** junto a los filtros: `GET /api/inventario-disponible/export` genera el `.xlsx` en el servidor con exceljs (todas las filas filtradas, sin paginar, mismo orden). Hoja `Inventario PT-01` o `Salas`. Archivo `inventario-disponible-pt-01-AAAA-MM-DD.xlsx` o `inventario-disponible-salas-AAAA-MM-DD.xlsx`, con la fecha en `America/Bogota`. El mismo middleware de permisos cubre la ruta; `REPORTING_API_TOKEN` no sale al navegador.
- **Rediseño visual (2026-12-09, pedido de la usuaria):** solo el contenido del módulo; el menú lateral no cambia. Lienzo gris claro con tarjetas blancas; título en Montserrat 300 con antetítulo de la hoja; KPIs en tarjetas separadas con icono y detalle; filtros en una tarjeta con pestañas tipo píldora y botones arriba, y campos con etiqueta encima (el valor ya no se corta); **Unidades por familia** pasa de columnas verticales a un ranking horizontal (nombre y referencias, barra, unidades y %); tabla con cabecera más liviana. **Ajuste del mismo día:** tarjetas más bajas, familias en una grilla compacta de mini barras (unas dos filas) y tabla densa en el orden del Power BI: código, descripción, disponible, tipo TOC y familia (en Salas, bodega, ciudad y tipo de sala van después de la descripción). Disponible ya no queda fija a la derecha. **En Salas** solo se muestra Unidades por ciudad, en una fila a todo el ancho con las mismas mini barras; la tarjeta Unidades por familia se quitó de esa hoja a pedido de la usuaria (el filtro y la columna Familia siguen). Montserrat se mantiene por el manual de identidad. No se revisó en el navegador: el worktree no tiene variables de Supabase ni sesión (`pendiente`).
- Reutilizado: `DashboardShell`, `MetricCard`, y `MultiSelectFilter`. Ciudad ya no usa `ShareList`. El paginador propio, con «Página X de Y» y números de página, es [`InventoryPager.tsx`](../../components/inventario-disponible/InventoryPager.tsx) (`TablePager` no se tocó porque lo usan otros tableros). El ranking por familia y por ciudad es [`FamilyBars.tsx`](../../components/inventario-disponible/FamilyBars.tsx) (antes `VerticalBars.tsx`; `rows` fija el número de filas).
- **Modo demostración:** solo con `NODE_ENV` distinto de `production` y `INVENTARIO_DISPONIBLE_DEMO=true`, el proxy responde con [`demo-data.ts`](../../lib/inventario-disponible/demo-data.ts) y el dashboard muestra un aviso «Datos de demostración». Nunca se activa en producción. Las reglas del repositorio prohíben valores de ejemplo en el dashboard: **borrar `demo-data.ts` y su rama del proxy antes de unir a `main` si el desarrollador lo prefiere** (`pendiente`: decisión del desarrollador).
- Revisión visual (375 / 820 / 1440 px): 820 y 1440 px con datos de demostración (2026-12-02), más una vista de 500 px; 375 px sin comprobar con datos (el navegador sin interfaz no baja de ~500 px). El ajuste del 2026-12-03 no se revisó en el navegador: esta VM no tiene sesión ni variables de Supabase. Falta la revisión con datos reales y sesión.

## 6. Conciliación con Power BI

Consultas de apoyo: [`03_conciliacion.sql`](../../sql/inventario-disponible/03_conciliacion.sql). Comparar contra un Power BI recién actualizado, **no** contra el modelo embebido del 2025-09-17.

| Indicador | Hoja | Dashboard | Power BI | Diferencia | Causa |
|---|---|---|---|---|---|
| Unidades disponibles | PT-01 | | | | |
| Referencias | PT-01 | | | | |
| Unidades disponibles | Salas | | | | El Power BI actual no tiene la hoja de salas |
| Referencias | Salas | | | | |

La hoja de Salas es nueva respecto al Power BI publicado: se concilia contra SAP con la consulta 2 de `03_conciliacion.sql`.

**Firma del dueño de negocio:** Mayerly Marín Galeano — fecha — `pendiente`

## 7. Despliegue y retiro

Orden: 1) crear el job de 15 minutos; 2) pull request y despliegue de la API (`inventario-disponible`); 3) pull request y despliegue del frontend; 4) asignar el informe `inventario-disponible` a todos los cargos o personas en `/admin/permisos`.

- Job de SQL Server Agent creado (fecha): `pendiente`
- API desplegada (versión / fecha): `pendiente`
- Frontend desplegado (commit / fecha): `pendiente`
- Permiso asignado a todos los empleados (fecha): `pendiente`
- Documentación en VibeWorkFlow (flujo, área, id y fecha de aprobación): `pendiente`
- Power BI retirado (fecha): `pendiente`
- Rollback: borrar el job (`sp_delete_job`), quitar el informe de `lib/reports.ts` y revertir el PR; la tabla y el SP se pueden dejar o borrar con el bloque de rollback de `01_informe_inventario_disponible.sql`.
