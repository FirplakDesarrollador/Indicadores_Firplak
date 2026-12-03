---
status: en-migracion
fase: 0
updated: 2026-12-03
sources:
  - ../../bi-origen/bi-facturas-sin-aprobar/
---

# BI: Facturas sin aprobar

Facturas registradas en la lista de SharePoint de Contabilidad que todavía no tienen aprobación. Se publica junto con los indicadores de **tiempos de aprobación de facturas**, que hoy existen en otra aplicación (ver [Alcance](#alcance-facturas-sin-aprobar-y-tiempos-de-aprobación)).

## 0. Inventario

| Campo | Valor |
|---|---|
| Nombre en Power BI | `BI Facturas sin aprobar` ([proyecto .pbip](../../bi-origen/bi-facturas-sin-aprobar/BI%20Facturas%20sin%20aprobar.pbip)) |
| Dueño de negocio (valida las cifras) | Contabilidad |
| Desarrollador responsable | Milton Rendón |
| Usuarios y frecuencia de uso | `mateo.benavides@firplak.com`; frecuencia `pendiente` |
| Prioridad | Baja |
| Rama | `bi/facturas-sin-aprobar` |

### Alcance: facturas sin aprobar y tiempos de aprobación

Decisión del desarrollador (2026-12-03): este BI se une con los indicadores de **tiempos de aprobación de facturas**, que ya existen en otra aplicación y solo hay que traer al portal. Las dos partes forman un solo informe del catálogo.

- Origen de los tiempos de aprobación: una aplicación; el desarrollador descargará el proyecto para revisarlo. Fuente de datos y fórmula de cada indicador: `pendiente`.
- Ruta: `/aprobacion-facturas` (facturas sin aprobar) y `/aprobacion-facturas/tiempos` (tiempos de aprobación), aprobada por el desarrollador el 2026-12-03; detalle en la sección 5.

Primer hallazgo: la tabla `Registro_de_Facturas` se carga desde una **lista de SharePoint** (sitio `FPKContabilidad`), no desde SQL Server ([Registro_de_Facturas.tmdl](../../bi-origen/bi-facturas-sin-aprobar/BI%20Facturas%20sin%20aprobar.SemanticModel/definition/tables/Registro_de_Facturas.tmdl)). Es un riesgo que requiere una decisión del desarrollador en la fase 1.

## 1. Análisis

### Fuentes de datos

| Tabla del modelo | Tipo de fuente | Origen (base.esquema.objeto o archivo) | Observaciones |
|---|---|---|---|

<details><summary>SQL original de cada fuente</summary>

```sql
-- Pegar aquí el Query de cada Sql.Database
```

</details>

### Transformaciones (Power Query M)

| Tabla | Paso | Qué hace | ¿Pasa al SP? |
|---|---|---|---|

### Relaciones

| Desde | Hacia | Cardinalidad | Dirección |
|---|---|---|---|

### Indicadores (medidas DAX)

| Indicador | Regla de negocio | DAX original | Vivirá en (SP / summary API / frontend) |
|---|---|---|---|

Medidas sin uso en visuales (no migrar, confirmar):

-

### Visuales y filtros

| Página | Visual | Medidas | Dimensiones |
|---|---|---|---|

Filtros y segmentadores:

| Filtro | Columna de origen | Valores reales (confirmados) |
|---|---|---|

### Seguridad (RLS)

- ¿Tiene roles? Sí / No
- Reglas:

### Riesgos y preguntas para el dueño de negocio

-

**Validación del dueño de negocio:** nombre — fecha — `pendiente`

## 2. Tabla de reporte y carga incremental

| Campo | Valor |
|---|---|
| Tabla | `Planos_Symphony.dbo.Informe_<tema>` |
| Grano (una fila por…) | |
| Clave | |
| Fecha de referencia (filtros por periodo) | |
| Estrategia incremental | Ventana móvil de N días / marca de modificación |
| SP | `dbo.sp_Actualizar_Informe_<tema>` |
| Job y horario | |
| Índices | |

Validación de totales (origen vs. tabla):

| Periodo | Filas origen | Filas tabla | Total origen | Total tabla |
|---|---|---|---|---|

## 3. Contrato del endpoint

`GET /api/v1/<tema>`

Parámetros:

| Parámetro | Tipo | Columna | Descripción |
|---|---|---|---|
| `page`, `pageSize` | entero | — | Paginación |
| `anio`, `mes` | entero | `<FechaReferencia>` | Periodo |

Respuesta:

```json
{
  "rows": [],
  "years": [],
  "pagination": { "page": 1, "pageSize": 50, "total": 0, "totalPages": 1 },
  "summary": {},
  "filterOptions": {},
  "source": "sql-server",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

**Aprobación del contrato:** nombre — fecha — `pendiente`

## 4. Endpoint

- Archivos tocados en `reporting-api`:
- Variables nuevas en `.env.example`:
- Prueba contra la base: fecha — resultado

## 5. Dashboard

Ruta aprobada por el desarrollador (2026-12-03), con el mismo patrón de `/pkt` y `/pkt/graficas`: un solo informe en el catálogo [`lib/reports.ts`](../../lib/reports.ts), área `contabilidad-finanzas`, con dos páginas.

| Página | Ruta | Contenido |
|---|---|---|
| Facturas sin aprobar | `/aprobacion-facturas` | Este BI |
| Tiempos de aprobación | `/aprobacion-facturas/tiempos` | Indicadores traídos de la otra aplicación |

- Slug del informe en el catálogo y en `/admin/permisos`: `aprobacion-facturas`; `pagePaths` con las dos rutas.
- Proxy: `app/api/aprobacion-facturas/route.ts` (propuesto)
- Componentes reutilizados:
- Revisión visual (375 / 820 / 1440 px): fecha

## 6. Conciliación con Power BI

| Indicador | Periodo | Dashboard | Power BI | Diferencia | Causa |
|---|---|---|---|---|---|

**Firma del dueño de negocio:** nombre — fecha — `pendiente`

## 7. Despliegue y retiro

- API desplegada (versión / fecha):
- Frontend desplegado (commit / fecha):
- Documentación en VibeWorkFlow (flujo, área, id y fecha de aprobación):
- Power BI retirado (fecha):
- Rollback:
