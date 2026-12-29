---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/rmold/page.tsx
  - ../../../app/api/manufactura/rmold/sb/[...path]/route.ts
  - ../../../components/manufactura/rmold/RmoldDashboard.tsx
  - ../../../lib/manufactura/rmold/
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/indicadores/RmoldDashboard.tsx y lib/informe-turno/rmold.ts"
---

# Módulo RMOLD

Sexto módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la pestaña "RMOLD" del Tablero de Control de la app: los cierres diarios de la planta de moldes, con producción, productividad, piezas por persona, nivel de servicio y paros.

No usa SharePoint.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-rmold`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/rmold`](../../../app/manufactura/rmold/page.tsx) |
| API | Proxy de solo lectura [`/api/manufactura/rmold/sb`](../../../app/api/manufactura/rmold/sb/[...path]/route.ts) |
| Tablas que puede leer | [`lib/manufactura/rmold/tablas.ts`](../../../lib/manufactura/rmold/tablas.ts): `rmold_registros`, `rmold_paros` y `rmold_meta_personas` |
| Componente | [`components/manufactura/rmold/RmoldDashboard.tsx`](../../../components/manufactura/rmold/RmoldDashboard.tsx) |
| Librería | [`lib/manufactura/rmold/rmold.ts`](../../../lib/manufactura/rmold/rmold.ts) (en la app, `lib/informe-turno/rmold.ts`) |
| Copia compartida | `components/manufactura/app/calidad/FiltroPbi.tsx` |

- El middleware protege la página y el proxy con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- [`lib/manufactura/proxyPorModulo.ts`](../../../lib/manufactura/proxyPorModulo.ts) manda las consultas al proxy de RMOLD cuando la página abierta es `/manufactura/rmold`.
- Los dos archivos no cambiaron en la app entre `a42d8b6` y `7fc1aec`; se movieron las copias que ya existían.

## Diferencias con la app

- **Sin "Registrar cierre":** el botón y su ventana no están.
- **Sin sesión de Supabase de la app:** `cargarRmold` ya no exige esa sesión. En el portal la exige el middleware.
- **Escritura bloqueada:** las funciones de guardar cierres, paros y metas siguen en `rmold.ts`, pero no hay botón que las llame. Si se ejecutaran, el proxy responde 405.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/rmold`:
  - 516 cierres, 466 paros y 8 metas, en 0,4 s.
  - Último cierre, el 28-dic: total 20,3, productividad 92,4 %, nivel de servicio 93,3 %.
  - Las 3 consultas fueron GET por `/api/manufactura/rmold/sb`.
  - Rechazos: un upsert en `rmold_registros` (405) y `prod_paros` por este proxy (403).
- Permisos por ruta (`reportForPath`): página y proxy en `manufactura-rmold`.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- El primer `build` falló en `next/font` (descarga de las fuentes de Google) y pasó al repetirlo, sin cambios: fue la red.
- `pendiente`: revisión visual con sesión.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-rmold` en `/admin/permisos`.
- Build con "An error occurred in `next/font`": falló la descarga de fuentes; repetir el build.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `rmold` de `MODULOS_CON_PROXY` y las carpetas del módulo. No hay tablas ni escrituras que revertir.
