---
status: active
updated: 2026-12-10
sources:
  - https://github.com/Firplak/firplak-reporting-api/blob/main/src/server.ts
  - https://github.com/Firplak/firplak-reporting-api/blob/main/src/db.ts
  - https://github.com/Firplak/firplak-reporting-api/blob/main/package.json
  - https://github.com/Firplak/firplak-reporting-api/blob/main/.env.example
---

# Reporting API

## Responsabilidad

Servicio Node.js que permanece cerca de SQL Server. Valida el token compartido, transforma columnas de `Informe_ventas`, aplica filtros y devuelve una página más agregados.

## Ventas y costos con kits (preparado localmente, 2026-12-07)

`GET /api/v1/ventas-costos-kits`, autenticado con el Bearer existente. Implementado en la copia local del repositorio vecino `../reporting-api` (`src/ventas-costos-kits.ts`, `src/server.ts` y `tests/ventas-costos-kits.test.mjs`), sin publicación ni despliegue. El [proxy del portal](../../app/api/ventas-costos-kits/route.ts) lo consume desde el servidor.

Usa [SP_Consultar_Ventas_Costos_Kits](../../sql/ventas-costos-kits/03_consulta_plataforma.sql) en `REPORT_DB_NAME` (previsto: Planos_Symphony), cuya instalación y muestra de la factura 172779 confirmó el desarrollador. Consulta FIRPLAK_SA bajo demanda, con hasta 31 días; no hay tabla ni job para este informe. Los filtros, los totales de filas confirmadas y la paginación se aplican en SQL. La respuesta conserva costos nulos y componentes por ocurrencia; no publica margen para filas pendientes. `excludedByDimensions` advierte sobre exclusiones causadas por los cruces del query original.

Compilación TypeScript y 16 pruebas locales correctas sin conexión SQL. Procedimiento completo corregido probado por el desarrollador: factura 172779 y rango del 1 al 7 de diciembre (471 filas, 135 kits, cero pendientes/exclusiones, 94–116 ms por llamada SQL). Login de lectura de la API, comparación independiente del periodo con SAP, rango máximo/concurrencia y prueba de extremo a extremo: pendientes. Contrato, permisos, excepción al patrón de tabla preparada, diagnóstico y rollback en [la ficha del proyecto](../proyectos/ventas-costos-kits.md#integración-preparada-2026-12-07).

## Base de despliegue vigente (2026-11-30)

Paquete preparado y sincronizado el 2026-12-10: **`reporting-api-semaforo-20261210-sincronizada.zip`**, API completa `f455a42` en la rama local `deploy/2026-12-10-semaforo`. Integra `origin/main` (`e3360e0`), kits (`0054399`) y `origin/deploy/2026-12-10` (`987e708`, actualización financiera); conserva las 22 rutas previas y agrega las dos de actualización de Estados Financieros (24 en total). Compilación y 22 pruebas aisladas correctas; 44 huellas del ZIP verificadas. Sin configuración real ni node_modules. El ZIP anterior sin sufijo queda reemplazado. **Instalación pendiente**; no implica nuevo despliegue vigente. [Instrucciones de instalación, prueba y rollback](../../docs/semaforo-produccion-api.md), [detalle y SHA-256](../proyectos/semaforo-produccion.md#paquete-de-api-para-el-servidor-2026-12-10).

La integración `f455a42` se publicó después en `origin/main` el 2026-12-10 por instrucción del desarrollador (avance desde `e3360e0`, sin reescribir historial). El ZIP sincronizado sigue correspondiendo al código publicado. Publicar main no demuestra instalación en el servidor.

La [ficha del consolidado comercial](../proyectos/consolidado-comercial.md#detalle-por-documento-en-ov-y-tránsito-2026-11-30) registra `origin/deploy/2026-11-30` (`f45f6a1`) como la versión publicada y base de los próximos despliegues. Incluye 17 rutas y el detalle del consolidado agrupado por documento. No preparar actualizaciones desde `deploy/2026-11-24`, porque omitirían cambios ya publicados.

La rama local `deploy/2026-11-30-facturacion-refresh` integra esa base y `origin/main` (`af91a90`), conservando el refresco incremental local. El paquete vigente es `reporting-api-facturacion-refresh-20261130-sincronizada.zip`, con `VERSION.json` para identificar sus commits y rutas. Compilación, pruebas y preservación de las 17 rutas comprobadas; no se desplegó en el servidor en esta sesión. Instalación, permisos, SQL, validación y rollback en el [runbook de facturación](../../docs/facturacion-refresh.md).

## Endpoints

### `GET /health`

No requiere Bearer token. Devuelve el estado del servicio.

### `GET /api/v1/facturacion-diaria`

Requiere:

```http
Authorization: Bearer <REPORTING_API_TOKEN>
```

Parámetros: `page`, `pageSize`, `fechaDesde`, `fechaHasta`, `anio`, `mes`, `zona`, `grupoCliente`, `mercado` (`TipoVentas`), `ciudad` (`Ciudad`), `cliente` (`CodCliente`), `subgrupoCliente` (`SubgrupoCliente`), `empresa` (`Firplak` | `Viventta` | `CEFI`, regla en `companySql`) y `search`. Los dos últimos, desde la rama `feat/facturacion-metas-empresa` ([Facturación diaria](../bi/facturacion-diaria.md#reporting-api), despliegue `pendiente`).

La respuesta incluye `filterOptions` (`markets`, `cities`, `zones`, `customerGroups` y `customers` con `code`/`name`): los valores distintos del periodo, calculados solo con los filtros de fecha para que las listas no se reduzcan; la excepción es `cities`, que con `zona` activa solo trae las ciudades de esa zona. `cityZones` trae las parejas zona-ciudad del periodo sin limitar por zona. Disponible desde la rama `fix/filtros-mercado-ciudad` de la API (`pendiente` de despliegue).

Respuestas principales:

- `200`: filas, paginación y resúmenes.
- `401`: token ausente o inválido.
- `502`: error consultando SQL Server.
- `503`: configuración incompleta.

### `GET /api/v1/entregas`

Consulta `Planos_Symphony.dbo.Informe_entregas` y requiere el mismo Bearer token. Acepta paginación y filtros por `fechaDesde`, `fechaHasta`, `anio`, `mes`, `estadoEntrega`, `estadoItem`, `cancelado`, `grupoCliente`, `cliente` (`CodCliente`), `subgrupoCliente`, `empresa` y `search`. La tabla no tiene mercado, zona ni ciudad. Desde la rama `feat/facturacion-metas-empresa` incluye devoluciones y NC de devolución en negativo y totales `delivered`/`returns`/`net` sin anulados ([Facturación diaria](../bi/facturacion-diaria.md#entregas-con-devoluciones); despliegue `pendiente`).

La respuesta incluye el detalle de entregas, los años disponibles y resúmenes diarios/mensuales con `Cantidad`, `CantidadFacturada` y `ValorSinIVA`. Con el script `01_informe_entregas_devoluciones.sql` la clave pasa de `(DocEntry, LineNum)` a `(Empresa, TipoMovimiento, DocEntry, LineNum)`; `FechaEntrega` sigue siendo la fecha principal.

### `GET /api/v1/notas-credito`

Agregado en la rama `bi/notas-credito` y desplegado en el servidor el 2026-10-27 (el servicio escucha en `127.0.0.1:8090`). Consulta `Informe_ventas` (`REPORT_DB_TABLE`) con el mismo Bearer token. Firplak y Viventta van juntas. Las notas son `TipoDocumento = 'Nota Crédito'` y el denominador, `TipoDocumento = 'Factura'`, filtrado por periodo, `tipoVentas` y `vendedorSenior`.

- Filtros: `fechaDesde`, `fechaHasta`, `anio`, `mes`, `tipoVentas`, `departamento`, `concepto`, `tipoNc`, `vendedorSenior` y `search`.
- Respuesta: detalle por documento, totales, % de notas sobre la facturación, meta del 3 %, serie mensual con el % del año anterior y totales por departamento, concepto, tipo NC agrupado y vendedor.
- Código: `getCreditNoteReport` en `src/db.ts` y `creditNoteFiltersFrom` en `src/server.ts`.
- Reglas: [ficha de Notas crédito](../bi/notas-credito.md#3-contrato-del-endpoint).

### `GET /api/v1/costo-actual-pt` y `/api/v1/costo-actual-pt/export`

Agregados en la rama `bi/costo-actual-pt` (commit `a28da32`, creada desde `bi/notas-credito-2`). Despliegue `pendiente`. Consultan `Informe_costo_pt` (`REPORT_COSTO_PT_TABLE`), que el SP `sp_Actualizar_Informe_costo_pt` recalcula cada hora. Mismo Bearer token.

- Principal: `codigo`, `search` y `alerta`. Sin periodo ni paginación: devuelve la lista de materiales completa del producto (tope de 5.000 líneas), el resumen de costos y alertas, los productos que coinciden con la búsqueda y `loadedAt`.
- Descarga: libro de Excel `.xlsx` generado por `src/xlsx.ts` (sin dependencias; números como números, códigos como texto), en streaming con `request.toReadableStream()` de `mssql` y contrapresión. Con `codigo`, un producto; sin él, todos. Usa un pool aparte con `REPORT_DB_EXPORT_TIMEOUT_MS` (10 min por defecto).
- Código: `getProductCostReport`, `getProductCostExportInfo` y `openProductCostExport` en `src/db.ts`; `productCostFiltersFrom` y `sendProductCostExport` en `src/server.ts`.
- Reglas: [ficha de Costo actual de PT](../bi/costo-actual-pt.md#3-contrato-del-endpoint).

### `GET /api/v1/pkt`

Agregado en la rama `bi/pkt` de `reporting-api` (2026-11-23, sin commit ni despliegue todavía). PKT consolidado de Firplak y Viventta de un mes cerrado: lee `Informe_pkt_saldos` (`REPORT_PKT_TABLE`), que recalcula cada día el SP `sp_Actualizar_Informe_pkt`, y las ventas netas de `Informe_ventas` (todas las compañías). Mismo Bearer token.

- Parámetros: `anio` y `mes`, juntos o ninguno (último corte cargado). `400` si falta uno o si el periodo no está cargado.
- Respuesta: `period`, `periods`, `summary`, `statement`, `series.annualClose`, `series.monthly`, `source` y `updatedAt` (hora de la última carga). Sin paginación.
- Reglas y contrato: [ficha PKT](../bi/pkt.md#3-contrato-del-endpoint).

### `GET /api/v1/facturacion-diaria/export` y `/api/v1/entregas/export`

Agregados el 2026-11-11 en la rama `feat/facturacion-metas-empresa`. Despliegue `pendiente`; no se probaron contra SQL Server porque no hay `.env` local de la API.

- Mismos filtros que `GET /api/v1/facturacion-diaria` y `GET /api/v1/entregas` (`addFilters` y `addDeliveryFilters`), sin paginación: descargan todas las filas filtradas en un `.xlsx`.
- Facturas: **todas las columnas de `Informe_ventas`** en el orden de la tabla (pedido del desarrollador, 2026-11-11), menos los campos internos de SAP (`DocEntry`, `LineNum` y, si existieran, `VisOrder`, `ObjType`, `BaseEntry`, `BaseType`, `BaseLine`, `TransId`, `LogInstanc`, `UserSign`, `UserSign2`), que se confunden con el número de documento. Se leen con `SELECT TOP (0) *` en cada descarga, así que una columna nueva aparece sin cambiar el código. Al final van las calculadas del portal: Empresa (portal, con CEFI), Facturado, NC y Neto (misma regla de nota crédito que los totales).
- Entregas: todas las columnas de la línea, con cantidades, `ValorSinIVA` y fechas.
- El tipo SQL de cada columna decide la celda: enteros y `bit` como enteros, `decimal`/`numeric`/`money`/`float` como números, `date` como fecha y `datetime*` como fecha y hora; el resto como texto.
- Los números salen de SQL como texto con punto decimal (`CONVERT(varchar(60), decimal(38, 6))`) y se escriben como celdas numéricas con formato `#,##0.00`. Las fechas se escriben como fecha de Excel (`yyyy-mm-dd`, tipo `date` agregado a `src/xlsx.ts`).
- Código: `openBillingExport` (con `exportColumnFor`), `openDeliveryExport` y `deliveryExportColumns` en `src/db.ts`; `exportRoutes` y `streamXlsx` en `src/server.ts`.

### `GET /api/v1/inventario-disponible`

Agregado en la rama `inventario-disponible` de `Firplak/firplak-reporting-api` (commit `96a8bda`; sin pull request ni despliegue todavía, y validado contra la base real). Consulta `Informe_inventario_disponible` (`REPORT_INVENTARIO_DISPONIBLE_TABLE_SCHEMA=dbo`, `REPORT_INVENTARIO_DISPONIBLE_TABLE=Informe_inventario_disponible`), una foto del stock sin periodo que recarga cada 15 minutos `sp_Actualizar_Informe_inventario_disponible`. Parámetros, respuesta y errores (400 con `tipoHoja` o `tipoSala` inválidos): [ficha del BI](../bi/inventario-disponible.md#3-contrato-del-endpoint). El portal no le pide el Excel ni el orden: recorre las páginas, filtra código y descripción, ordena por disponible y genera el `.xlsx` con exceljs.

### `GET /api/v1/ns-plantas`

Agregado en la rama `bi/ns-plantas` (commit `18be860`, unida a `main`) y desplegado el 2026-11-18 (paquete `reporting-api-dist-7a016a9.zip`). Consulta `Informe_ns_plantas` (`REPORT_NS_PLANTAS_TABLE_SCHEMA=dbo`, `REPORT_NS_PLANTAS_TABLE=Informe_ns_plantas`, valores por defecto en el código). El cumplimiento de cada orden (`cumplio`, `incumplio`, `enCurso`) se calcula en SQL con la fecha del día; el nivel de servicio solo cuenta las órdenes con fecha ideal vencida (meta 90 %). Filtros por fecha ideal (`anio`, `mes`, `dia`, `semana`, `fechaDesde`, `fechaHasta`) y `planta`; `cumplimiento` y `search` solo filtran las filas. Reglas y respuesta: [ficha de NS Plantas](../bi/ns-plantas.md#3-contrato-del-endpoint).

### `GET /api/v1/liberacion` y `POST /api/v1/liberacion/razones`

Agregados en la rama `bi/liberacion` (módulo `src/liberacion.ts`, con sus tipos, como Estados Financieros) y desplegados el 2026-11-20 desde la rama local `deploy/2026-11-20` (paquete `reporting-api-dist-d5a34f6.zip`).

- **`GET /api/v1/liberacion`**, con el mismo Bearer token. Consulta `Informe_liberacion` (`REPORT_LIBERACION_TABLE`) cruzada con `Informe_liberacion_razones` (`REPORT_LIBERACION_RAZONES_TABLE`). El estado de cada OP (`ok`, `no`, `sinLiberar`, `noMedir`) se calcula en SQL en cada consulta.
  - Filtros de periodo por la fecha recomendada: `anio`, `mes`, `dia`, `fechaDesde` y `fechaHasta`.
  - Solo filtran `rows`: `vista` (`detalle`, `razones` o `control`), `cumplimiento`, `razon` y `search`.
  - Respuesta: `summary` con el %, la meta del 98 %, conteos, `withoutReason`, series diaria, mensual y anual y Pareto de razones; además `loadedAt` y `reasonsSyncedAt`.
  - Código: `buildReleaseQuery` y `getReleaseReport`; `releaseFiltersFrom` en `src/server.ts`.
- **`POST /api/v1/liberacion/razones`**: lo llama Supabase (`pg_net`, proyecto Manufactura) con un token propio, `LIBERACION_RAZONES_TOKEN`, que solo abre esta ruta. Recibe todas las razones vigentes (hasta 25 MB), valida cada fila (400 sin guardar nada si una falla) y reemplaza `Informe_liberacion_razones` con `dbo.sp_Cargar_Informe_liberacion_razones` (parámetro de tabla `dbo.TipoRazonLiberacion`). El usuario de la API (`informes`) solo tiene `EXECUTE` sobre ese SP y el tipo, además de `db_datareader`.
- Reglas: [ficha de Liberación](../bi/liberacion.md#3-contrato-del-endpoint).

## Configuración SQL

```env
REPORT_DB_SERVER=localhost
REPORT_DB_NAME=Planos_Symphony
REPORT_DB_TABLE_SCHEMA=dbo
REPORT_DB_TABLE=Informe_ventas
REPORT_DB_REQUEST_TIMEOUT_MS=60000
REPORTING_API_TOKEN=<secreto>
```

La tabla de entregas se configura con `REPORT_DELIVERIES_TABLE_SCHEMA=dbo` y `REPORT_DELIVERIES_TABLE=Informe_entregas`.

Las tablas de liberación se configuran con `REPORT_LIBERACION_TABLE_SCHEMA=dbo`, `REPORT_LIBERACION_TABLE=Informe_liberacion` y `REPORT_LIBERACION_RAZONES_TABLE=Informe_liberacion_razones` (valores por defecto en el código). El envío de razones usa `LIBERACION_RAZONES_TOKEN=<secreto>`, distinto de `REPORTING_API_TOKEN`.

La tabla de costo de PT se configura con `REPORT_COSTO_PT_TABLE_SCHEMA=dbo` y `REPORT_COSTO_PT_TABLE=Informe_costo_pt`. Las descargas usan `REPORT_DB_EXPORT_TIMEOUT_MS=600000`.

El contrato SQL vigente usa `FechaContabilizacion`, `DocNum` y `TipoVentas` para fecha, documento y canal, respectivamente.

La fuente SQL efectiva es la tabla `[Planos_Symphony].[dbo].[Informe_ventas]`; no se usa una vista heredada.

## Ejecución

```powershell
npm install
npm run build
npm run start
```

Fuente SQL efectiva: la API usa `REPORT_DB_TABLE` con esquema `REPORT_DB_TABLE_SCHEMA`; no hace fallback a una vista heredada. Para este proyecto la fuente esperada es `[Planos_Symphony].[dbo].[Informe_ventas]`, con `FechaContabilizacion`, `DocNum` y `TipoVentas`.

El servicio ejecuta `dist/server.js`. Después de modificar `src/`, siempre hay que recompilar antes de reiniciar el servicio.
