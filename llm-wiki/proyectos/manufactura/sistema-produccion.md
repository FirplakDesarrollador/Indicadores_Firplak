---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/sistema-produccion/page.tsx
  - ../../../app/api/manufactura/sistema-produccion/
  - ../../../components/manufactura/sistema-produccion/
  - ../../../lib/manufactura/sistema-produccion/
  - ../../../lib/manufactura/app/sistema-produccion/
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/sistema-produccion/, lib/sistema-produccion/, lib/hdt/indicadores.ts y components/ui/FiltroColumnaExcel.tsx"
---

# Módulo Sistema de Producción

Quinto módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la pestaña "Sistema de Producción" del Tablero de Control de la app: cumplimiento de las herramientas del sistema de producción (Hora a Hora, OPT, bitácora, asistencia, Trabajo Estandarizado y Entrenamiento Estandarizado) por planta, rol y persona.

No usa SharePoint.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-sistema-produccion`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/sistema-produccion`](../../../app/manufactura/sistema-produccion/page.tsx), con `altoPx={547}` como en la app |
| API | Proxies de solo lectura [`/api/manufactura/sistema-produccion/sb`](../../../app/api/manufactura/sistema-produccion/sb/[...path]/route.ts) (Manufactura) y [`/th`](../../../app/api/manufactura/sistema-produccion/th/[...path]/route.ts) (Talento Humano) |
| Tablas y columnas | [`lib/manufactura/sistema-produccion/tablas.ts`](../../../lib/manufactura/sistema-produccion/tablas.ts): 19 tablas de Manufactura; de Talento Humano, `empleados`, `query_vacaciones` y `query_hilu` con columnas fijas |
| Componentes | [`components/manufactura/sistema-produccion/`](../../../components/manufactura/sistema-produccion/): `CumplimientoSPDashboard`, `BuscadorPersona` (nuevo en la app) y `FiltroColumnaExcel` |
| Librerías solo de este módulo | [`lib/manufactura/sistema-produccion/`](../../../lib/manufactura/sistema-produccion/): `trabajoEstandarizado.ts` y `hdtIndicadores.ts` (en la app, `lib/hdt/indicadores.ts`) |
| Copias compartidas con Supervisores | `lib/manufactura/app/sistema-produccion/` (`reglas`, `cumplimiento`, `ejecuciones`, `ausenciasSP`, `entrenamientoEstandarizado`), `lib/manufactura/app/ficha-rcc/constants.ts` y `lib/manufactura/app/festivosColombia.ts` |

- El middleware protege la página y los dos proxies con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- [`lib/manufactura/proxyPorModulo.ts`](../../../lib/manufactura/proxyPorModulo.ts) manda las consultas de los dos clientes a estos proxies cuando la página abierta es `/manufactura/sistema-produccion`.

## Versión copiada

Copiado de nuevo desde la app al 2026-12-29 (`7fc1aec`):

- `CumplimientoSPDashboard` y `reglas.ts`: filtro y buscador de persona, Hora a Hora por "Realizado por", filtro de roles como desplegable, pantalla completa y la corrección de la semana ISO 53, que ahora cuenta en diciembre y no en enero.
- `BuscadorPersona`: es nuevo.
- `FiltroColumnaExcel`: cambios menores.
- `trabajoEstandarizado.ts`, `entrenamientoEstandarizado.ts` y `hdt/indicadores.ts` no cambiaron desde `a42d8b6`. Conservan el cambio de solo lectura del portal.

## Diferencias con la app

- **La app guarda una foto semanal al abrir el tablero.** Hace upsert de Trabajo Estandarizado y Entrenamiento Estandarizado en `sp_te_semanal`, `sp_ee_semanal` y `sp_ee_sup_semanal`, y luego lee el histórico.
- **El portal no guarda nada.** `actualizarTrabajoEstandarizado`, `actualizarEntrenamientoEstandarizado` y `actualizarSupervisoresEE` calculan la semana en curso, leen lo guardado por la app y los unen, con la misma regla de "gana la fecha más reciente".
- En pantalla queda lo mismo que en la app después de su upsert.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/sistema-produccion`:
  - Lecturas: Hora a Hora 671, OPT 209, `opt_registros` 231, usuarios 83, histórico de cumplimiento 771, asistencia 2 266, responsables 20 y procesos 9, en 1,8 s.
  - Trabajo Estandarizado: 128 filas de semana por planta. Entrenamiento Estandarizado: 90. Supervisores: 56. Ausencias sin error. Todo en 3,3 s.
  - Todas las consultas fueron GET por los dos proxies del módulo.
  - Rechazos: `select=*` en `empleados` (403), `prod_paros` (403) y un upsert en `sp_te_semanal` (405).
- Permisos por ruta (`reportForPath`): página y proxies en `manufactura-sistema-produccion`.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- **Permisos en la base de Manufactura (resuelto el 2026-12-29):** `seguimiento_bitacora`, `plantas` y `plantillas_actividades` respondían `permission denied` con la service role. La bitácora trae `plantillas_actividades` embebida.
  - Verificado el 2026-12-29: en `public` son vistas con `security_invoker=on` sobre las tablas del esquema `Bitacora`. `service_role` ya puede leer las vistas, pero no tiene `USAGE` en el esquema `Bitacora` ni `SELECT` en sus tablas. Por eso el `GRANT` sobre `public` no alcanzó.
  - Sin estas tablas, el tablero mostraba el error y no contaba las ejecuciones de la bitácora.
  - El desarrollador corrió: `GRANT USAGE ON SCHEMA "Bitacora" TO service_role; GRANT SELECT ON "Bitacora".seguimiento_bitacora, "Bitacora".plantas, "Bitacora".plantillas_actividades TO service_role;` Rollback: los mismos `REVOKE`.
  - Prueba después del permiso, por el proxy del módulo: 56 registros completados de la bitácora en 2026, 8 plantas, y ninguna consulta con error.
  - Visto al revisar: en las tres tablas de `Bitacora`, `anon` y `authenticated` tienen todos los privilegios, con RLS activo y una política por tabla. Las políticas no se revisaron. Es de la app de Manufactura y no se cambia desde aquí.
- `pendiente`: revisión visual con sesión. El portal usa recharts 2 y la app recharts 3.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-sistema-produccion` en `/admin/permisos`.
- "permission denied for table …": faltan los permisos de arriba en la base de Manufactura (el esquema `Bitacora`, no solo `public`); no es del portal.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `sistema-produccion` de `MODULOS_CON_PROXY` (sb y th) y las carpetas del módulo. No hay tablas ni escrituras que revertir.
