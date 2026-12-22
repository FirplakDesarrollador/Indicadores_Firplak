---
status: draft
updated: 2026-11-19
sources:
  - ../../sql/estados-financieros/01_informe_cuentas_14_74.sql
  - ../../sql/estados-financieros/02_informe_balance.sql
  - ../../sql/estados-financieros/03_job_estados_financieros.sql
---

# Proyecto: Estados Financieros (balance y cuentas 14 y 74)

Proyecto nuevo; **no es una migración de BI**. Rama `bi/estados-financieros` en este repositorio y en `reporting-api`.

- **Consumidor:** la app de Estados Financieros (repositorio `FirplakDesarrollador/Estados_financieros`, Next.js), páginas de balance general, estado de resultados y estado de costos.
- **Desarrollador responsable:** Milton Rendón.
- **Estado (2026-11-19):** scripts SQL escritos (el desarrollador los está ejecutando); contratos aprobados y endpoints implementados en `reporting-api`. `pendiente`: primera carga, validación, prueba de los endpoints contra SQL Server y despliegue.

## Por qué

Hasta el 2026-11-19 la app leía dos tablas de Supabase (`estados financieros.balance` y `estados financieros.cuentas_14_y_74`) que se llenaban a mano con el resultado de dos queries de Contabilidad. El query del balance, corrido en SAP de una vez, tardaba demasiado y bloqueaba SAP. Como paso intermedio se armó una sincronización por el Service Layer de SAP hacia Supabase, programada en un PC de la red (repositorio de Estados Financieros, `scripts/sap-sync.mjs`). Se reemplaza por el patrón estándar del portal: tabla + SP en `Planos_Symphony`, job del SQL Server Agent y endpoint en `reporting-api`.

## Objetos en `Planos_Symphony`

| Objeto | Grano | Carga |
|---|---|---|
| `dbo.Informe_cuentas_14_74` | Asiento + cuenta + tercero + tipo de transacción + fecha | Incremental: últimos 60 días. Completa: desde 2021-01-01 |
| `dbo.Informe_mov_contable_diario` | Cuenta + día (toda la historia, todas las cuentas) | Incremental: últimos 7 días y días tocados por asientos con `TransId` mayor al último leído. Completa: mes por mes |
| `dbo.Informe_mov_contable_control` | Una fila: último `TransId` leído | La actualiza el SP del balance |
| `dbo.Informe_balance` | Año + mes + código de cuenta (niveles 1 a 5) | Se calcula desde `Informe_mov_contable_diario`, sin leer SAP; la incremental recalcula desde el mes anterior o desde el mes más antiguo tocado |

SP: `sp_Actualizar_Informe_cuentas_14_74` y `sp_Actualizar_Informe_balance`. Bitácora: `dbo.Cargas_Log` (procesos `Informe_cuentas_14_74`, `Informe_mov_contable_diario` e `Informe_balance`). Jobs: `BI - Estados financieros carga incremental` (diario 5:00) y `BI - Estados financieros carga completa` (domingo 3:00).

## Reglas

### Cuentas 14 y 74 (query de Contabilidad, 2026-11-19)

- `OJDT.U_HBT_AreVal IN ('Comun', 'IFRS')` (sin `''` ni `NULL`, a diferencia del balance).
- Cuentas 14050505, 14050510, 14050520, 14050555, 14050560, 14350505 y 14350510 con `TransType` 18, 19, 20 y 21, más `TransType` 69 solo de terceros `PE%`.
- Cuentas 74010505, 74010510, 74010515, 74010520 y 74010525 con `TransType` 18, 19, 20 y 21.
- Débito y crédito redondeados a pesos (`numeric(12,0)`) por fila; saldo = débito − crédito redondeados.
- `CodigoTercero` vacío se guarda como `''` porque es parte de la clave.

### Balance (query de Contabilidad, 2026-11-11)

- `U_HBT_AreVal IN ('Comun', '', 'IFRS')` o `NULL`; cuentas de nivel 5, imputables, de 8 dígitos.
- Niveles: `Lvl1` = primer dígito + 14 ceros; `Lvl2`, `Lvl3`, `Lvl4` = primeros 2, 4 y 6 dígitos. Nombre de cada nivel por `INNER JOIN` con `OACT`.
- Fecha = fin de mes; en el mes en curso, hoy.
- Cambios sin efecto en las cifras: el día sale de `OJDT.RefDate` (se comprobó que coincide con `JDT1.RefDate` en todas las líneas de 2025-2026) y el saldo acumulado se calcula mes por mes porque `SUM() OVER (... ROWS ...)` no funciona en nivel de compatibilidad 100.

## Validación previa (Supabase, 2026-11-13)

Con los movimientos diarios traídos de SAP por el Service Layer y el mismo cálculo:

- Enero a noviembre de 2025 cuadraron exacto (diferencia 0,00) con la tabla `balance` existente.
- Diciembre 2025 a septiembre 2026 diferían: el asiento 2334829 (31/12/2025, "CIERRE 1355", reclasificación de retención en la fuente por 1.475.019.000 a `13552005`) se registró después de cargar la tabla, y septiembre 2026 estaba cargado a mitad de mes (15.939 M de débitos contra 69.326 M en SAP). Se recalcularon desde SAP.

Las cifras de referencia para validar las tablas de SQL Server están en la sección 4 de cada script.

## Endpoints (contrato aprobado el 2026-11-19)

Implementados en `reporting-api`, rama `bi/estados-financieros` (desde `main`), en el módulo `src/estados-financieros.ts`, aparte de `db.ts`, para no cruzarse con las ramas de NS Plantas y consolidado comercial. Compilan; probados sin base de datos (400, 401, 404 y 502). Prueba contra SQL Server y despliegue `pendientes`.

- `GET /api/v1/balance`: `anio` y `mes` obligatorios (400 si faltan), `nivel` y `cuenta` (prefijo) opcionales. Devuelve `rows` del mes, `previousYear` (mismo mes del año anterior), `periods` y `loadedAt`. Los estados acumulados de la app piden el mes y enero.
- `GET /api/v1/cuentas-14-74`: `fechaDesde`, `fechaHasta`, `anio`, `mes`, `cuenta`, `origen`, `tercero`, `search` y paginación. Devuelve el detalle, `summary` con `byAccount` y `byOrigin` sobre todo el filtro (la app suma enero a mes por cuenta), `filterOptions` y `loadedAt`.
- Variables nuevas: `REPORT_BALANCE_TABLE_SCHEMA`, `REPORT_BALANCE_TABLE`, `REPORT_CUENTAS_14_74_TABLE_SCHEMA` y `REPORT_CUENTAS_14_74_TABLE`.

## Pendientes

1. El desarrollador ejecuta `01` y `02`, la primera carga completa de cada SP y la validación.
2. Aprobar el contrato e implementar los endpoints.
3. Cambiar la capa de datos de la app de Estados Financieros a la API y retirar la sincronización por Service Layer y las tablas `sap_*` de Supabase.

## Viventta (2026-11-19)

El desarrollador pidió agregar Viventta por la misma vía que Firplak (API, no Supabase). Base `DBViventta`, en la misma instancia.

Verificación (consultas del 2026-11-19):

| Tema | Resultado |
|---|---|
| Compatibilidad y collation | Nivel 130 (los SP corren en `Planos_Symphony`, nivel 100); `SQL_Latin1_General_CP850_CI_AS`, igual que Firplak |
| Columnas | Las mismas; `AcctName` y `CardName` son `nvarchar(200)` (se ampliaron las columnas de nombres). No existe `OACT.U_IFRS_Tipo` (no se usa) |
| Índice `OJDT_REFDATE` | Existe |
| Plan de cuentas | 296 cuentas imputables de nivel 5 y 8 dígitos; 9 imputables fuera de la regla (nivel 2 o 4, o con letras), todas sin movimientos: la regla del balance no cambia |
| `U_HBT_AreVal` | `Comun` (4.263 asientos) y vacío (623), desde el 2025-08-11 |
| Volumen | 4.886 asientos; octubre 2026: 1.388 líneas, débito = crédito = 111.367.753,56 |
| Cuentas 14 y 74 | Solo existen 14350505 y 14350510, sin movimientos. Viventta es de servicios: mueve 14100515, 14300510, 61359505 y 7305xx. La tabla queda vacía para Viventta hasta que Contabilidad defina sus cuentas (`pendiente`) |

Cambios:

- `04_multiempresa.sql`: columna `Empresa` en las cuatro tablas (las filas existentes quedan como `Firplak`), al inicio de claves e índices; nombres ampliados a 200.
- `01` y `02`: SP con `@Empresa` (`Firplak` lee `Firplak_SA`, `Viventta` lee `DBViventta`, con `sp_executesql`). Sin `@Empresa` corren las dos, así que los jobs no cambian. Bitácora: `Informe_balance_Viventta`, `Informe_mov_contable_diario_Viventta`, `Informe_cuentas_14_74_Viventta`. El balance de cada empresa empieza en su primer mes con movimientos.
- API: parámetro `empresa=firplak|viventta` (por defecto `firplak`) en los dos endpoints.
- App: `fuente.ts` pide a la API la empresa del selector (`empresa2` → `viventta`); el consolidado suma las dos.
- `pendiente`: las fórmulas del estado de costos están hechas con cuentas de Firplak; para Viventta (servicios) hay que revisarlas con Contabilidad.

## Botón "Actualizar datos" (2026-12-10)

Pedido del desarrollador: que cualquier usuario de la app corra la carga sin esperar al job de las 5:00.

- No se ejecutan los SP desde la API (como el refresh de facturación, `sql/facturacion-diaria/02_refresh_bajo_demanda.sql`): leen `Firplak_SA` y `DBViventta` con `sp_executesql`, que corre con los permisos de quien llama, y el usuario de la API no tiene acceso a SAP.
- En su lugar, una cola ([`05_actualizacion_desde_app.sql`](../../sql/estados-financieros/05_actualizacion_desde_app.sql)): tabla `Informe_estados_financieros_solicitudes`, SP `sp_Solicitar_…` y `sp_Estado_…` (la API solo tiene `EXECUTE` sobre ellos) y `sp_Atender_Solicitudes_Estados_Financieros`, que corre el job "BI - Estados financieros solicitudes app" cada minuto con la carga incremental de las dos empresas.
- No se crea otra solicitud si hay una pendiente o en curso, ni si la última terminó bien hace menos de 5 minutos (`ESTADOS_FINANCIEROS_ACTUALIZAR_VIGENCIA_SEGUNDOS`).
- API: `POST /api/v1/estados-financieros/actualizar` y `GET /api/v1/estados-financieros/actualizacion`. App: botón en el encabezado de todas las páginas, ruta `/api/actualizar`; al terminar vacía la caché de la API en la app y guarda la cookie `ef_datos` para no mostrar cifras de la caché anterior.
- `pendiente`: ejecutar el script, permisos y job; desplegar API y app.

## Balance Local, IFRS y de terceros (2026-12-10)

Tres queries de Contabilidad con fecha inicial y final como parámetros, para Firplak y Viventta. Solo endpoints; las páginas las hace Mateo.

- [`06_balances_area_terceros.sql`](../../sql/estados-financieros/06_balances_area_terceros.sql): movimientos por día en `Informe_mov_area_diario` (cuenta y área: `EsLocal`, `EsIFRS`) e `Informe_mov_terceros_diario` (cuenta y proveedor), más `Informe_terceros` e `Informe_cuentas_contables`. SP `sp_Actualizar_Informe_balance_areas`, agregado como paso 3 de los dos jobs y al botón "Actualizar datos".
- Reglas: Local = `U_HBT_AreVal` `Local`/`Comun`, o vacío con `U_OK1_IFRS` distinto de `I`; IFRS = `IFRS`/`Comun`, o vacío con `U_OK1_IFRS` distinto de `L`. Es decir, sin área: `L` es Local, `I` es IFRS, y `C`, vacío, NULL u otro valor es Común (los dos libros, como el balance de SAP); sin la columna `U_OK1_IFRS` (Viventta), Común. Terceros sin filtro de área (confirmado como intencional por el desarrollador) y solo proveedores.
- Cambio 2026-12-17 (propuesta del desarrollador): antes, sin área, solo contaban `U_OK1_IFRS` `L`/`I`/`C`, como el query original, y el resto no entraba en ningún libro. En Firplak eran 5.550 asientos de 2012 a 2024 (casi todos de 2012-2013), cuadrados por año ([`08_impacto_asientos_sin_area.sql`](../../sql/estados-financieros/08_impacto_asientos_sin_area.sql)). Tras la recarga completa: débitos y créditos de 2026 iguales; cambia el saldo inicial de 259 cuentas y 56 salen por quedar en 0 (p. ej. 39050505 Saldos iniciales). El saldo inicial al 2026-01-01 de las clases 4 a 7 queda en 0 (antes miles de millones): IFRS exacto y Local con un residuo de ±3.600.250,12 entre las clases 4 y 5 (`pendiente` revisar; no viene del cambio). Viventta sin cambios (sus asientos sin área están en 0). El `07` ya compara con la regla nueva.
- API: `GET /api/v1/balance-area` y `GET /api/v1/balance-terceros`, con cualquier rango de fechas (saldo inicial = todo lo anterior a `fechaDesde`).
- Validado el 2026-12-10 con `07_validacion_balances_area_terceros.sql`: 0 diferencias en Local, IFRS y terceros (Firplak, 2026-01-01 a 2026-11-30). `pendiente`: desplegar la API.
