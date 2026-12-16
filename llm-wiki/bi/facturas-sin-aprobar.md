---
status: en-migracion
fase: 7
updated: 2026-12-11
sources:
  - ../../bi-origen/bi-facturas-sin-aprobar/
  - ../../bi-origen/bi-facturas-sin-aprobar/BI Facturas sin aprobar.SemanticModel/definition/tables/Registro_de_Facturas.tmdl
  - ../../bi-origen/bi-facturas-sin-aprobar/BI Facturas sin aprobar.Report/definition/pages/
  - App de Contabilidad (proyecto aparte, Desktop/Contabilidad): src/app/page.tsx, src/app/api/dashboard-stats/route.ts, src/app/api/dashboard-history/route.ts, src/app/api/cron/record-daily-stats/route.ts
---

# BI: Facturas sin aprobar

Seguimiento de las facturas de proveedores de Contabilidad: en qué estado de aprobación están, cuántos días tardó cada una en aprobarse (desde el registro) y en causarse (desde la aprobación), quién las aprueba y quién las digita. Se publica junto con los indicadores operativos de la app de Contabilidad (ver [Alcance](#alcance-facturas-sin-aprobar-y-tiempos-de-aprobación)).

## 0. Inventario

| Campo | Valor |
|---|---|
| Nombre en Power BI | `BI Facturas sin aprobar` ([proyecto .pbip](../../bi-origen/bi-facturas-sin-aprobar/BI%20Facturas%20sin%20aprobar.pbip)) |
| Dueño de negocio (valida las cifras) | Contabilidad |
| Desarrollador responsable | Milton Rendón |
| Usuarios y frecuencia de uso | `mateo.benavides@firplak.com`; frecuencia `pendiente` |
| Prioridad | Baja |
| Rama | `bi/facturas-sin-aprobar` (fase 0), `bi/facturas-sin-aprobar-analisis` (fases 1 a 3) |

### Alcance: facturas sin aprobar y tiempos de aprobación

Decisión del desarrollador (2026-12-03): este BI se une con los indicadores de **tiempos de aprobación de facturas**, que ya existen en otra aplicación y solo hay que traer al portal. Las dos partes forman un solo informe del catálogo.

- Origen de los tiempos de aprobación: la **app de Contabilidad** (Next.js + Supabase, proyecto aparte en `Desktop/Contabilidad`), página de inicio "Resumen Operativo". Analizada el 2026-12-10 en [Indicadores de la app de Contabilidad](#indicadores-de-la-app-de-contabilidad).
- Ruta: `/aprobacion-facturas` (facturas sin aprobar) y `/aprobacion-facturas/tiempos` (tiempos de aprobación), aprobada por el desarrollador el 2026-12-03; detalle en la sección 5.

Hallazgo principal (2026-12-10): el Power BI lee la **lista de SharePoint** `Registro_de_Facturas` (sitio `FPKContabilidad`), pero la app de Contabilidad dice que **esa sincronización está desactivada y que Supabase es la única base activa** (`src/app/api/cron/sync-sharepoint/route.ts` de la app). Si es así, el Power BI muestra datos que ya no se actualizan, y la fuente correcta para el portal es la tabla `public.Registro_Facturas` del Supabase de la app. **Confirmado por el desarrollador el 2026-12-10 (D1):** la única fuente es Supabase.

## 1. Análisis

Analizado el 2026-12-10 a partir del proyecto [`BI Facturas sin aprobar.pbip`](../../bi-origen/bi-facturas-sin-aprobar/BI%20Facturas%20sin%20aprobar.pbip) (una página, "Página 1", 10 visuales) y del código de la app de Contabilidad. No se validó con datos: el Supabase de la app no está entre los proyectos a los que llega el conector de Supabase de esta sesión (se revisaron los 6 proyectos de la organización y ninguno tiene `Registro_Facturas`), y el repositorio no lee `.env`. Ver las [consultas de validación](#consultas-de-validación-para-el-desarrollador).

### Fuentes de datos

| Tabla del modelo | Tipo de fuente | Origen | Observaciones |
|---|---|---|---|
| `Registro_de_Facturas` | `SharePoint.Tables` (import) | Sitio `https://firplaksa.sharepoint.com/sites/FPKContabilidad`, lista con Id `f2b08754-807d-4b36-9f08-f86c5e7566a6` (`Registro_de_Facturas`) | Única tabla de datos: una fila por factura registrada. **Riesgo:** no es SQL Server y, según la app, la lista ya no se actualiza (ver el hallazgo principal). |
| `LocalDateTable_*` (4) y `DateTableTemplate_*` | Automáticas de Power BI | — | Jerarquías de fecha de `Created`, `Modified`, `FechaProcesado` y `FechaAprobacion`. No se migran. |

No hay fuentes SQL Server. La equivalente en la app de Contabilidad es `public.Registro_Facturas` en Supabase, con estas columnas (tomadas de `src/app/api/sharepoint/all/route.ts` de la app; tipos `pendiente`):

| Columna en Power BI (SharePoint) | Columna en Supabase (`Registro_Facturas`) |
|---|---|
| `NIT` (era `Title`) | `Nit` |
| `Proveedor` | `Proveedor` |
| `Nro_Factura` | `Nro_Factura` |
| `Aprobacion_Doliente` | `Aprobacion_Doliente` |
| `Gestion_Contabilidad` | `Gestion_Contabilidad` |
| `Created` | `Creado` |
| `FechaAprobacion` | `FechaAprobacion` |
| `FechaProcesado` | `FechaProcesado` |
| `DigitadoPor` | `DigitadoPor` |
| `Personalizado` (nombre + apellido de `ResponsabledeAutorizar`) | `Responsable_de_Autorizar` (ya es el nombre) |
| `Valortotal` | `Valor_total` (probablemente texto: el trigger de la app lo compara con `''` y lo convierte con `::NUMERIC`; ver V3) |

### Transformaciones (Power Query M)

| Tabla | Paso | Qué hace | ¿Pasa a la consulta? |
|---|---|---|---|
| `Registro_de_Facturas` | `Columnas con nombre cambiado` | Renombra `ID` a `ID.1`. | No: técnico. |
| | `Se expandió ResponsabledeAutorizar` + `Personalizada agregada` | Arma el nombre del responsable de autorizar con `FirstName & " " & LastName` en la columna `Personalizado` (el visual la muestra como "Responsable"). | No hace falta: en Supabase `Responsable_de_Autorizar` ya trae el nombre. |
| | `Columnas quitadas` y `Columnas quitadas1` | Quita columnas técnicas de SharePoint. | No. |
| | `Tipo cambiado` / `Tipo cambiado1` | `Created`, `FechaProcesado` y `FechaAprobacion` pasan a **fecha sin hora**; `Modified` queda con hora. | Sí: los días se cuentan entre fechas sin hora. |
| | `Columnas con nombre cambiado1` | Renombra `Title` a `NIT`. | No. |

### Relaciones

Solo las relaciones automáticas de cada columna de fecha con su `LocalDateTable` (`Created`, `Modified`, `FechaProcesado`, `FechaAprobacion`). No hay relaciones entre tablas de datos.

### Indicadores (medidas DAX)

El modelo **no tiene medidas**. Los tiempos son dos columnas calculadas, y los visuales usan agregaciones implícitas.

| Indicador | Regla de negocio | DAX original | Vivirá en |
|---|---|---|---|
| Días de aprobación | Días calendario desde que se registró la factura hasta que el responsable la aprobó. Vacío si no está aprobada. | `DATEDIFF(Registro_de_Facturas[Created], Registro_de_Facturas[FechaAprobacion], DAY)` | Consulta (por fila) |
| Días de causación | Días calendario desde la aprobación hasta que Contabilidad la procesó (digitó). Vacío si falta alguna de las dos fechas. | `DATEDIFF(Registro_de_Facturas[FechaAprobacion], Registro_de_Facturas[FechaProcesado], DAY)` | Consulta (por fila) |
| Facturas por responsable | Cantidad de facturas por responsable de autorizar (visual con conteo de `Aprobacion_Doliente` no vacío). | Implícita: `CountNonNull(Aprobacion_Doliente)` | Resumen del endpoint |
| Máximo de días de causación por digitador | El mayor tiempo de causación de cada persona que digita, sin las filas sin digitador. | Implícita: `Max(Dias de causacion)` con filtro `DigitadoPor` distinto de vacío | Resumen del endpoint |

Medidas sin uso en visuales: no hay. Las columnas `Modified`, `Consecutivo`, `Observaciones`, `Valortotal`, `centro_costos`, `tiene_anticipo` y demás técnicas no las usa ningún visual: no se migran, salvo que Contabilidad las pida (P6).

### Visuales y filtros

| Página | Visual | Medidas | Dimensiones |
|---|---|---|---|
| Página 1 | Tabla (`tableEx`), ordenada por `Created` descendente | Días de aprobación, días de causación (suma por fila) y conteo de facturas en el total | Proveedor, Nro_Factura, Created, FechaAprobacion, FechaProcesado, DigitadoPor, Responsable, Aprobacion_Doliente |
| Página 1 | Columnas agrupadas | Conteo de facturas, de mayor a menor | Responsable (`Personalizado`) |
| Página 1 | Columnas agrupadas | Máximo de días de causación, de mayor a menor | DigitadoPor (sin vacíos) |

Filtros y segmentadores (ninguno trae valores guardados por defecto):

| Filtro | Columna de origen | Tipo | Valores reales |
|---|---|---|---|
| Fecha de registro | `Created` | Rango de fechas | — |
| Estado de aprobación | `Aprobacion_Doliente` | Lista | `pendiente` confirmar. La app usa `Por Aprobar`, `Aprobado`, `Rechazado` y `Pendiente`. |
| Gestión de Contabilidad | `Gestion_Contabilidad` | Lista | `pendiente`. La app busca el texto `POR PROCESAR`. |
| Responsable | `Personalizado` | Lista | `pendiente` |
| Digitado por | `DigitadoPor` | Lista | `pendiente`. La app nombra a tres digitadores. |
| Días de aprobación | columna calculada | Rango numérico | — |
| Días de causación | columna calculada | Rango numérico | — |

El nombre del BI dice "sin aprobar", pero el informe muestra todas las facturas: "sin aprobar" sale de filtrar el estado con el segmentador.

### Indicadores de la app de Contabilidad

Página de inicio "Resumen Operativo" (`src/app/page.tsx` de la app). Lee Supabase con dos rutas propias. Cubre **cuatro módulos**: aprobación de facturas (`Registro_Facturas`), aprobación de documentos (`Documento_Soporte`), radicados de importación (`Radicados_de_importacion`) y facturas Viventta (`Facturas_Viventta`). El Power BI solo tiene el primero.

**En vivo** (`/api/dashboard-stats`), por módulo:

| Indicador | Regla en la app (módulo de facturas) |
|---|---|
| Por aprobar | `Aprobacion_Doliente = 'Por Aprobar'`. Documentos y radicados cuentan también `Pendiente`; Viventta, todo lo que no sea `Aprobado` ni `Rechazado`. |
| Por procesar | `Aprobacion_Doliente = 'Aprobado'`, `Gestion_Contabilidad` contiene `POR PROCESAR` y `FechaProcesado` vacía (el filtro de `FechaProcesado` solo se aplica en facturas). |
| Vencidas (+2 días) | Por aprobar con `Creado` en o antes de hace **2 días hábiles** (lunes a viernes, sin festivos). |
| Por aprobar por persona | Por aprobar de los cuatro módulos, agrupadas por responsable, con cuántas están vencidas. |
| Totales | Suma de los cuatro módulos. |

**Historial diario** (`/api/dashboard-history`): lee la tabla `Historial_Metricas_Diarias` (una fila por fecha y módulo) que llena el cron `/api/cron/record-daily-stats` todos los días a las 04:50 UTC (23:50 en Colombia):

| Columna | Regla |
|---|---|
| Nuevas (hoy) | Registros con fecha de creación del día. |
| Acumuladas (mes) | Registros creados desde el primer día del mes. |
| Gestionadas (hoy) | **Calculada, no medida:** por aprobar del día anterior + nuevas del día − por aprobar de hoy (mínimo 0). |
| Total gestionadas (mes) | Suma de las gestionadas del mes. |
| Por aprobar, vencidas, por procesar | La foto del día (mismas reglas de arriba). |
| Digitadas por persona | `FechaProcesado` del día con `DigitadoPor` (o `ProcesadoPor`) igual a uno de **tres nombres fijos en el código**. |
| Total digitadas (mes) | Suma de las digitadas del mes. |

Observaciones:

- **No hay un indicador de "tiempo de aprobación" en días en la app.** Lo más cercano son las vencidas a 2 días hábiles. Los días de aprobación y de causación por factura solo están en el Power BI.
- El historial es una **foto diaria que no se puede recalcular**: si el cron no corrió un día, ese día no existe.
- "Gestionadas" es una resta, no un conteo de aprobaciones: una factura reasignada o borrada cuenta como gestionada.
- Los digitadores están fijos en el código: si cambia el equipo, el indicador deja de contarlos.
- Las vencidas usan días hábiles; los días de aprobación del Power BI, días calendario.

### Seguridad (RLS)

- ¿Tiene roles? No (no hay `role` en el modelo).
- El portal controla el acceso con el permiso del informe `aprobacion-facturas` en `/admin/permisos`.
- El informe muestra proveedores, números de factura y nombres de personas: la lectura de Supabase debe hacerse del lado del servidor, con una clave que no llegue al navegador.

### Propuesta de arquitectura (aprobada, D2)

Los datos viven en Supabase, no en SAP ni en SQL Server. Se propone el mismo patrón de [Moldes](moldes.md): el portal lee el Supabase de Contabilidad **desde un Route Handler de Next.js** (`app/api/aprobacion-facturas/route.ts`) con variables de servidor nuevas `SUPABASE_CONTABILIDAD_URL` y `SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY` (vacías en `.env.example`). Así:

- Las fases 2 (tabla y SP en SQL Server) y 4 (endpoint en la Reporting API) no aplican.
- Los filtros se aplican en la consulta a Supabase, no en el navegador.
- Los días de aprobación y de causación se calculan al leer (resta de fechas). Si el volumen no cabe en una consulta paginada, se pide crear una vista en el Supabase de Contabilidad, previa aprobación del desarrollador, porque es la base de otra app.

Alternativa: sincronizar `Registro_Facturas` a SQL Server, como en [Liberación](liberacion.md). Tiene sentido solo si se quiere el dato junto a SAP. Para este informe no hace falta.

### Preguntas planteadas (resueltas en las decisiones D1 a D4)

Para el desarrollador:

- **P1. Fuente.** ¿Confirmas que la lista de SharePoint ya no se actualiza y que el portal debe leer `Registro_Facturas` del Supabase de la app de Contabilidad? ¿En qué proyecto de Supabase está? No está en los 6 proyectos de la organización que ve el conector.
- **P2. Arquitectura.** ¿Apruebas el patrón Moldes (Route Handler de Next.js que lee Supabase, sin tabla en SQL Server ni endpoint en la Reporting API)?
- **P3. Permiso de lectura.** ¿Usamos la service role de ese proyecto o creamos una clave o un usuario de solo lectura? Recomiendo solo lectura: el portal no escribe en la app de Contabilidad.

Para Contabilidad:

- **P4. Módulos.** ¿La página de tiempos debe traer los cuatro módulos de la app (facturas, documentos soporte, radicados de importación y facturas Viventta) o solo facturas?
- **P5. Días.** ¿Los días de aprobación y de causación se cuentan en días calendario, como el Power BI, o en días hábiles, como las vencidas de la app? ¿Cuentan los festivos?
- **P6. Columnas.** ¿Se agrega a la tabla del detalle el valor de la factura, el NIT o el consecutivo? El Power BI no los muestra.
- **P7. Historial diario.** ¿Se trae la tabla "Registro diario (historial)" de la app tal como está (foto diaria, con "gestionadas" calculada como resta y tres digitadores fijos), o se prefiere calcular las gestionadas y digitadas desde las fechas de cada factura, que se puede recalcular para cualquier periodo?
- **P8. Indicador nuevo.** ¿Se agregan el promedio y la mediana de días de aprobación y de causación (por responsable, por digitador y por mes)? El Power BI solo tiene el máximo de causación por digitador. Sería un indicador nuevo, no una migración.
- **P9. Vencidas.** ¿La regla de "vencida" (más de 2 días hábiles por aprobar) aplica también a la página de facturas sin aprobar?

### Decisiones del desarrollador (2026-12-10)

| # | Decisión |
|---|---|
| D1 | **La única fuente es Supabase**, proyecto **"Otros desarrollos, visitantes y proveedores"** (el de la app de Contabilidad). La lista de SharePoint ya no se usa. |
| D2 | Se aprueba el **patrón Moldes**: Route Handlers de Next.js leen ese Supabase del lado del servidor. Sin tabla en SQL Server (la fase 2 no aplica) ni endpoint en la Reporting API (la fase 4 se hace en el portal). |
| D3 | Lectura con la **service role** del proyecto, en variables de servidor `SUPABASE_CONTABILIDAD_URL` y `SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY` (sin prefijo `NEXT_PUBLIC_`). El portal solo lee. |
| D4 | **No se hacen preguntas a Contabilidad: se traslada exactamente lo que ya existe.** La página `/aprobacion-facturas` replica el Power BI y `/aprobacion-facturas/tiempos` replica el "Resumen Operativo" de la app, con sus mismas reglas. Con eso, las preguntas P4 a P9 quedan resueltas así: |

Cómo quedan resueltas las preguntas por D4:

- **P4 (módulos):** los cuatro módulos de la app en `/tiempos`; solo facturas (`Registro_Facturas`) en `/aprobacion-facturas`, como el Power BI.
- **P5 (días):** días calendario en los días de aprobación y de causación (regla del Power BI); días hábiles de lunes a viernes, sin festivos, en las vencidas (regla de la app).
- **P6 (columnas):** las mismas columnas del Power BI, sin agregar otras.
- **P7 (historial):** se lee `Historial_Metricas_Diarias` tal como la llena el cron de la app, con "gestionadas" calculada como resta y las columnas de los tres digitadores.
- **P8 (indicador nuevo):** no se agrega ninguno.
- **P9 (vencidas):** solo en `/tiempos`, como en la app.

Validación: el desarrollador cerró la fase 1 el 2026-12-10 con D1 a D4. Como no hay reglas nuevas, no se pide la validación de Contabilidad antes de construir; Contabilidad revisará el resultado en la conciliación (fase 6). Las consultas V1 a V4 se correrán con la service role al construir (fase 4), para confirmar los nombres de las columnas, sus tipos y los valores de los filtros.

### Consultas de validación para el desarrollador

Solo lectura, en el Supabase de la app de Contabilidad (SQL Editor):

```sql
-- V1. Volumen y rango de fechas
select count(*) as filas, min("Creado") as primera, max("Creado") as ultima
from public."Registro_Facturas";

-- V2. Valores reales de los filtros
select "Aprobacion_Doliente", count(*) from public."Registro_Facturas" group by 1 order by 2 desc;
select "Gestion_Contabilidad", count(*) from public."Registro_Facturas" group by 1 order by 2 desc;
select "DigitadoPor", count(*) from public."Registro_Facturas" group by 1 order by 2 desc;

-- V3. Tipos de las columnas de fecha y valor
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'Registro_Facturas'
  and column_name in ('Creado', 'FechaAprobacion', 'FechaProcesado', 'Valor_total');

-- V4. Coherencia de fechas (aprobada antes de registrada, procesada antes de aprobada)
select count(*) filter (where "FechaAprobacion"::date < "Creado"::date) as aprobada_antes,
       count(*) filter (where "FechaProcesado"::date < "FechaAprobacion"::date) as procesada_antes
from public."Registro_Facturas";
```

## 2. Tabla de reporte y carga incremental

**No aplica (D2).** Los datos se leen en vivo desde Supabase: no hay tabla en `Planos_Symphony`, SP ni job. El historial diario ya lo guarda la app en `Historial_Metricas_Diarias`.

## 3. Contrato del endpoint

Dos Route Handlers de Next.js, los dos bajo el `apiPath` `/api/aprobacion-facturas` del informe (`lib/reports.ts`), así que heredan su permiso. Leen el Supabase de Contabilidad con la service role, solo del lado del servidor (D3). Responden `Cache-Control: no-store`.

### `GET /api/aprobacion-facturas`: facturas (réplica del Power BI)

Fuente: `public.Registro_Facturas`.

Parámetros (todos opcionales):

| Parámetro | Tipo | Columna | Descripción |
|---|---|---|---|
| `desde`, `hasta` | fecha `AAAA-MM-DD` | `Creado` | Rango de la fecha de registro, con los dos extremos incluidos. Sin valor: sin límite, como el segmentador del Power BI. |
| `estado` | texto, repetible | `Aprobacion_Doliente` | Uno o varios estados. |
| `gestion` | texto, repetible | `Gestion_Contabilidad` | Uno o varios valores. |
| `responsable` | texto, repetible | `Responsable_de_Autorizar` | Uno o varios responsables. |
| `digitadoPor` | texto, repetible | `DigitadoPor` | Uno o varios digitadores. |
| `diasAprobacionMin`, `diasAprobacionMax` | entero | calculada | Rango de días de aprobación. |
| `diasCausacionMin`, `diasCausacionMax` | entero | calculada | Rango de días de causación. |
| `page`, `pageSize` | entero | — | Paginación de `rows`. `pageSize` por defecto 50 y como máximo 200. |

Los filtros de columna se aplican en la consulta a Supabase (`.gte`, `.lte`, `.in`). Los de días dependen de columnas calculadas, que Supabase no tiene. Por eso se aplican en el Route Handler, del lado del servidor, antes de resumir y paginar; nunca en el navegador. Para eso se lee el conjunto filtrado completo en bloques de 1 000 filas.

Reglas por fila:

- `diasAprobacion` = días calendario entre la fecha (sin hora, en Colombia) de `Creado` y la de `FechaAprobacion`; `null` si falta alguna de las dos.
- `diasCausacion` = días calendario entre `FechaAprobacion` y `FechaProcesado`; `null` si falta alguna.

Respuesta:

```json
{
  "rows": [
    {
      "id": 0,
      "proveedor": "",
      "nroFactura": "",
      "creado": "2026-12-01",
      "fechaAprobacion": "2026-12-02",
      "diasAprobacion": 1,
      "fechaProcesado": null,
      "diasCausacion": null,
      "digitadoPor": null,
      "responsable": "",
      "estado": "Por Aprobar"
    }
  ],
  "pagination": { "page": 1, "pageSize": 50, "total": 0, "totalPages": 1 },
  "summary": {
    "facturas": 0,
    "porResponsable": [{ "responsable": "", "facturas": 0 }],
    "maxCausacionPorDigitador": [{ "digitadoPor": "", "maxDias": 0 }]
  },
  "filterOptions": {
    "estados": [],
    "gestiones": [],
    "responsables": [],
    "digitadores": []
  },
  "source": "supabase",
  "updatedAt": "2026-12-10T00:00:00.000Z"
}
```

- `rows`: ordenadas por `creado` descendente, igual que la tabla del Power BI.
- `summary.facturas`: total de facturas filtradas (el conteo del total de la tabla).
- `summary.porResponsable`: facturas con estado no vacío por responsable, de mayor a menor (gráfica 1). Sin responsable se agrupa como `(En blanco)`.
- `summary.maxCausacionPorDigitador`: máximo de `diasCausacion` por digitador, sin las filas sin digitador, de mayor a menor (gráfica 2).
- `filterOptions`: valores distintos de cada columna en toda la tabla, ordenados.

### `GET /api/aprobacion-facturas/tiempos`: resumen operativo (réplica de la app)

Fuentes: `Registro_Facturas`, `Documento_Soporte`, `Radicados_de_importacion`, `Facturas_Viventta` (en vivo) e `Historial_Metricas_Diarias` (historial).

Parámetros:

| Parámetro | Tipo | Columna | Descripción |
|---|---|---|---|
| `anio`, `mes` | entero | `Historial_Metricas_Diarias.fecha` | Mes del historial. Por defecto, el mes en curso en Colombia. |

Reglas: las de la app, sin cambios (ver [Indicadores de la app de Contabilidad](#indicadores-de-la-app-de-contabilidad)).

- Por aprobar, por procesar y vencidas por módulo, con los mismos filtros de estado de cada tabla.
- Vencida: por aprobar con fecha de creación en o antes de hace 2 días hábiles (lunes a viernes, sin festivos), contados desde hoy en Colombia.
- Gestionadas del día: por aprobar del día anterior + nuevas − por aprobar de hoy, mínimo 0. El primer día del mes usa el último día del mes anterior.

Respuesta:

```json
{
  "modulos": [
    { "modulo": "Aprobación de facturas", "porAprobar": 0, "porProcesar": 0, "vencidas": 0 }
  ],
  "totales": { "porAprobar": 0, "porProcesar": 0, "vencidas": 0 },
  "porPersona": [{ "responsable": "", "porAprobar": 0, "vencidas": 0 }],
  "historial": [
    {
      "fecha": "2026-12-09",
      "nuevas": 0,
      "nuevasMes": 0,
      "gestionadas": 0,
      "gestionadasMes": 0,
      "porAprobar": 0,
      "vencidas": 0,
      "porProcesar": 0,
      "digitadas": 0,
      "digitadasMes": 0,
      "digitadores": [{ "nombre": "Mateo", "digitadas": 0 }],
      "modulos": [
        {
          "modulo": "Aprobación de facturas",
          "nuevas": 0, "nuevasMes": 0, "gestionadas": 0, "gestionadasMes": 0,
          "porAprobar": 0, "vencidas": 0, "porProcesar": 0, "digitadasMes": 0,
          "digitadores": [{ "nombre": "Mateo", "digitadas": 0 }]
        }
      ]
    }
  ],
  "periodo": { "anio": 2026, "mes": 12 },
  "source": "supabase",
  "updatedAt": "2026-12-10T00:00:00.000Z"
}
```

- `modulos`: siempre los cuatro, en el orden de la app (facturas, documentos, radicados de importación, Viventta).
- `porPersona`: por aprobar de los cuatro módulos por responsable, de mayor a menor. Sin responsable: `Sin Asignar`, como en la app.
- `historial`: un elemento por fecha con registro, de la más reciente a la más antigua. Un día sin registro del cron no aparece.
- `digitadores`: las tres columnas `procesadas_mateo`, `procesadas_duvan` y `procesadas_jesus` de la tabla, con las etiquetas de la app (Mateo, Duvan, Jesus).

Errores de los dos endpoints: `400` si un parámetro no es válido (fecha mal escrita, `desde` mayor que `hasta`, mínimo mayor que máximo, mes fuera de 1 a 12) y `500` si Supabase no responde, con `{ "error": "..." }`.

**Aprobación del contrato:** Milton Rendón (desarrollador) — 2026-12-10 — aprobado.

## 4. Endpoint

Construido en el portal el 2026-12-10 (D2), con la misma estructura de Moldes:

- [`lib/aprobacion-facturas/types.ts`](../../lib/aprobacion-facturas/types.ts): tipos del contrato.
- [`lib/aprobacion-facturas/supabase.ts`](../../lib/aprobacion-facturas/supabase.ts): lectura PostgREST con la service role, solo servidor (`fetchAll` en bloques de 1 000 filas y `countRows` con `count=exact`).
- [`lib/aprobacion-facturas/dates.ts`](../../lib/aprobacion-facturas/dates.ts): fecha de Colombia, días calendario y la regla de 2 días hábiles de la app.
- [`lib/aprobacion-facturas/service.ts`](../../lib/aprobacion-facturas/service.ts): facturas (réplica del Power BI). Las opciones de filtro se guardan en memoria 5 minutos.
- [`lib/aprobacion-facturas/tiempos.ts`](../../lib/aprobacion-facturas/tiempos.ts): resumen operativo (réplica de la app).
- [`app/api/aprobacion-facturas/route.ts`](../../app/api/aprobacion-facturas/route.ts) y [`app/api/aprobacion-facturas/tiempos/route.ts`](../../app/api/aprobacion-facturas/tiempos/route.ts): validan los parámetros (`400`) y responden `500` sin exponer el detalle de Supabase.
- Variables nuevas en `.env.example`: `SUPABASE_CONTABILIDAD_URL`, `SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY`.

Prueba contra la base (2026-12-10, servicios ejecutados directamente con la service role, solo lectura):

| Prueba | Resultado |
|---|---|
| Facturas sin filtros | 7 048 (igual al conteo de la tabla), 75 responsables, 8 digitadores con `(En blanco)` |
| Estado `Por Aprobar` | 89 (igual que "por aprobar" de la app) |
| Registro del 1 al 30 de noviembre de 2026 | 794 |
| Responsable "Daniela Patiño Isaza" (con y sin espacio final) | 2 734 |
| Digitado por `(En blanco)` | 684 |
| Resumen operativo | Por aprobar 92, por procesar 75, vencidas 42; historial de diciembre con 9 días; agosto con 31 días |

Tiempos de respuesta: unos 2 s las facturas (lee la tabla completa filtrada) y 0,5 s el resumen operativo.

### Hallazgos en los datos (2026-12-10)

- **Fechas como texto.** En `Registro_Facturas`, `Creado`, `FechaAprobacion` y `FechaProcesado` son `text`, con tres formatos (`…Z`, `….000Z` y `…-05:00`; 1 885 filas con `-05:00` en `Creado`). Por eso el filtro de fechas pide a Supabase un día de margen y corta por fecha de Colombia en el servidor.
- **`FechaAprobacion` reescrita en bloque.** 3 176 facturas tienen la fecha de procesado *antes* que la de aprobación, y sus días de causación salen negativos. Las fechas de aprobación de esas filas se concentran en cargas masivas: 1 781 el 2026-08-04, 519 el 08-05, 490 el 09-21, 176 el 07-31 y 112 el 07-28. Es un dato de origen de la app: el portal replica la regla del Power BI tal cual (D4) y marca los negativos en rojo. Por esto el máximo de causación de "Andrey Uribe Cano" (−29) y "Alejandro Isaza" (−76) es negativo.
- **Digitadores que no son personas.** `DigitadoPor` incluye "SharePoint App" (460 facturas, máximo de causación 95 días) y "Contabilización Automática" (2). Se muestran como vienen.
- **Responsables con espacio final** ("Daniela Patiño Isaza " en 689 filas): se muestran y filtran juntos con el nombre sin espacio.
- **Proveedores con entidades HTML** (`&amp;`): la página las muestra decodificadas.
- **Historial.** `Historial_Metricas_Diarias` empieza el 2026-07-23 y tiene una columna `procesadas_automatica` que la app no muestra; el portal tampoco (D4).

## 5. Dashboard

Ruta aprobada por el desarrollador (2026-12-03), con el mismo patrón de `/pkt` y `/pkt/graficas`: un solo informe en el catálogo [`lib/reports.ts`](../../lib/reports.ts) (`aprobacion-facturas`, área `contabilidad-finanzas`), con dos páginas. Navegación en `invoiceApprovalNavigation` de [`lib/dashboard/navigation.ts`](../../lib/dashboard/navigation.ts); estilos en [`app/styles/invoice-approval.css`](../../app/styles/invoice-approval.css).

| Página | Ruta | Componente | Contenido |
|---|---|---|---|
| Facturas sin aprobar | `/aprobacion-facturas` | [`AprobacionFacturasDashboard.tsx`](../../components/AprobacionFacturasDashboard.tsx) | Réplica del Power BI: fecha de registro (desde y hasta), estado, gestión, responsable, digitador y rangos de días de aprobación y de causación, en borrador con **Aplicar filtros**; tarjeta de facturas; facturas por responsable; máximo de días de causación por digitador; tabla paginada (50) con los días negativos en rojo. |
| Tiempos de aprobación | `/aprobacion-facturas/tiempos` | [`AprobacionTiemposDashboard.tsx`](../../components/AprobacionTiemposDashboard.tsx) | Réplica del "Resumen Operativo" de la app: totales por aprobar, por procesar y vencidas; tabla por módulo; gráfica por aprobar y por procesar por módulo; por aprobar por persona; historial del mes (año y mes al cambiar) con clic en un día para ver sus cuatro módulos. |

- Route Handlers: sección 4. Los dos quedan bajo el permiso `aprobacion-facturas`: el middleware compara por prefijo.
- Componentes reutilizados: `DashboardShell`, `MetricCard`, `MultiSelectFilter`, `ShareList`, `TablePager` y las clases `billing-*`.
- Validación: `tsc --noEmit`, `npm run lint` y `npm run build` sin errores (2026-12-10).
- Revisión visual (375 / 820 / 1440 px): `pendiente`. Necesita una sesión real con el permiso asignado. No se hizo la copia temporal sin middleware que propone la skill, porque el proyecto trabaja en una sola carpeta.
- Permisos: el desarrollador asignó `aprobacion-facturas` en `/admin/permisos` (2026-12-11).
- Variables de entorno: el desarrollador configuró `SUPABASE_CONTABILIDAD_URL` y `SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY` en el despliegue (2026-12-11).

## 6. Conciliación con Power BI

Hecha el 2026-12-11. El Power BI se abrió en Power BI Desktop con su caché (`cache.abf`, sin actualizar) y se consultó con DAX de solo lectura. Después se cruzó fila por fila con `public.Registro_Facturas` de Supabase, usando las reglas del portal ([`lib/aprobacion-facturas`](../../lib/aprobacion-facturas/)). Scripts temporales: no quedan en el repositorio.

### Cobertura de cada fuente

| | Power BI (lista de SharePoint) | Portal (Supabase de la app) |
|---|---|---|
| Facturas | 1.485 | 7.080 (2026-12-11) |
| Fecha de registro | 2026-07-31 a 2026-09-23 | desde 2026-03 hasta hoy |
| Última modificación | 2026-10-02 (`Modified`) | en línea |

La lista de SharePoint dejó de recibir facturas hacia el **2026-09-22**, cuando la app pasó a Supabase: las 63 facturas del 22 y el 23 de septiembre ya solo están en Supabase, con identificadores nuevos. Por eso diciembre y noviembre no se pueden comparar (el Power BI no tiene datos) y septiembre solo hasta el 21.

### Cruce fila por fila

Las 1.485 facturas del Power BI existen en Supabase con el mismo `ID` (y el mismo proveedor y número). Las diferencias de campos se explican así:

| Campo | Filas | Causa |
|---|---|---|
| Fecha de registro | 55 | Zona horaria. El Power BI convierte a fecha la hora UTC de SharePoint; el portal usa la fecha de Colombia. Una factura registrada después de las 7:00 p. m. cae al día siguiente en el Power BI. |
| Fecha de procesado | 100 | 99 por la misma zona horaria; 1 cambió después del corte. |
| Fecha de aprobación | 400 | 21 por zona horaria. 305 tienen en Supabase la misma fecha del procesado, y 72 una fecha posterior a la del Power BI: la app reescribió `FechaAprobacion` después de la migración (sección 4). 2 no tenían fecha en el Power BI. |
| Días de causación | 483 | Consecuencia de las dos fechas anteriores. |
| Responsable | 101 | 43 sin responsable en Supabase (28 aprobadas, 15 rechazadas); 58 con otro nombre: reasignaciones (por ejemplo, 15 de Daniela Patiño Isaza a Daniel Alfonso Cortés) y nombres cortos (22 "Maria Elena Perez Ospina" como "Maria Elena Perez"). |
| Estado, gestión y digitador | 1 cada uno | Facturas gestionadas después del corte (ID 53160 aprobada; ID 53071 procesada por Mateo Benavides Rios). |

No se encontró ninguna diferencia causada por el cálculo del portal: con los mismos datos de entrada, los días y los conteos siguen las reglas del Power BI.

### Indicadores por periodo

Periodos comparables: agosto de 2026 completo y septiembre de 2026 hasta el 21. Diciembre y noviembre se registran solo con el valor del portal.

| Indicador | Periodo | Dashboard | Power BI | Diferencia | Causa |
|---|---|---|---|---|---|
| Facturas | Ago 2026 | 803 | 805 | −2 | Zona horaria en la fecha de registro (entran y salen facturas del borde del mes). |
| Aprobado / Rechazado | Ago 2026 | 776 / 27 | 778 / 27 | −2 / 0 | La misma. |
| Gestión Procesado / Por Procesar | Ago 2026 | 776 / 27 | 778 / 27 | −2 / 0 | La misma. |
| Facturas | Sep 2026 | 918 | 664 | +254 | La lista de SharePoint no tiene las facturas desde el 22 de septiembre. |
| Facturas | Nov 2026 | 794 | — | — | Sin datos en el Power BI. |
| Facturas | Dic 2026 (1-11) | 320 | — | — | Sin datos en el Power BI. |
| Máximo de días de causación | Ago 2026 | Mateo Benavides Rios 10; Duvan Esteban Ramirez Rua 7; Jesús Angel Villalobos Rincon 7 | Mateo Benavides Rios 14; Duvan Esteban Ramirez Rua 7; Jesús Angel Villalobos Rincon 7 | −4 / 0 / 0 | `FechaAprobacion` reescrita en Supabase: con la fecha de aprobación más tardía, la causación es más corta. |
| Facturas por responsable (3 primeros) | Ago 2026 | Daniela Patiño Isaza 321; Laura Lorena Buitrago 79; Maria Elena Perez Ospina 73 | Daniela Patiño Isaza 333; Maria Elena Perez Ospina 99; Laura Lorena Buitrago 78 | −12 / −26 / +1 | Responsables reasignados o con nombre corto en Supabase ("Maria Elena Perez" suma 23 aparte), más la zona horaria. |

La página `/aprobacion-facturas/tiempos` no existe en el Power BI: replica el "Resumen Operativo" de la app de Contabilidad, que lee las mismas tablas de Supabase.

**Conclusión:** el portal es fiel a la fuente vigente. El Power BI muestra un corte viejo de SharePoint (hasta el 2026-09-23, fechas en UTC), así que no sirve de referencia desde octubre.

Consultas de solo lectura que explican cada cifra (SQL Editor del Supabase de la app). Cambia las fechas del periodo:

```sql
-- C1. Facturas, por estado y por gestión
select "Aprobacion_Doliente", "Gestion_Contabilidad", count(*)
from public."Registro_Facturas"
where (("Creado")::timestamptz at time zone 'America/Bogota')::date between '2026-11-01' and '2026-11-30'
group by grouping sets ((), ("Aprobacion_Doliente"), ("Gestion_Contabilidad"))
order by 1, 2;

-- C2. Facturas por responsable (con estado, como el visual del Power BI)
select coalesce(nullif(trim("Responsable_de_Autorizar"), ''), '(En blanco)') as responsable, count("Aprobacion_Doliente") as facturas
from public."Registro_Facturas"
where (("Creado")::timestamptz at time zone 'America/Bogota')::date between '2026-11-01' and '2026-11-30'
group by 1 order by 2 desc;

-- C3. Máximo de días de causación por digitador (días calendario en hora de Colombia)
select "DigitadoPor",
       max((("FechaProcesado")::timestamptz at time zone 'America/Bogota')::date
         - (("FechaAprobacion")::timestamptz at time zone 'America/Bogota')::date) as max_dias
from public."Registro_Facturas"
where (("Creado")::timestamptz at time zone 'America/Bogota')::date between '2026-11-01' and '2026-11-30'
  and nullif(trim("DigitadoPor"), '') is not null
  and nullif("FechaAprobacion", '') is not null and nullif("FechaProcesado", '') is not null
group by 1 order by 2 desc;
```

**Visto bueno del dueño de negocio:** Mateo Benavides (Contabilidad) — 2026-12-11 — aprobado (comunicado por el desarrollador).

## 7. Despliegue y retiro

- API desplegada (versión / fecha):
- Frontend desplegado (commit / fecha):
- Documentación en VibeWorkFlow (flujo, área, id y fecha de aprobación):
- Power BI retirado (fecha):
- Rollback:
