---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/variacion/page.tsx
  - ../../../app/api/manufactura/variacion/sb/[...path]/route.ts
  - ../../../components/manufactura/variacion/
  - ../../../lib/manufactura/variacion/tablas.ts
  - ../../../lib/manufactura/app/variacion/
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/indicadores/Variacion*.tsx, lib/variacion/ y app/api/sap/variacion/route.ts"
---

# Módulo Variación

Séptimo módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la pestaña "Variación" del Tablero de Control de la app, que reemplaza el Excel "Variación 2026". Muestra ajuste de inventario, destrucción y entregas de indirectos por planta, salidos de SAP, contra la producción de la app. La meta es el promedio de 2025 de cada planta.

No usa SharePoint.

## Cómo llegan los datos en la app

- **Traer de SAP (escribe):** un editor de la app usa "Traer de SAP". La app consulta SAP Service Layer por `app/api/sap/variacion/route.ts`:
  - entidades `InventoryGenExits` (salidas) e `InventoryGenEntries` (entradas), en tramos de 3 días;
  - sin emisiones ni recibos de producción.
- **Lo que se guarda:** agrega las líneas por planta, concepto y artículo (`lib/variacion/reglas.ts`, por bodega y cuenta) y las guarda en Supabase: `variacion_detalle` (artículos) y `variacion_mensual` (totales, con `sap_hasta` y `sap_consultado`).
- **Valores a mano (escribe):** los editores pueden escribir valores a mano en `variacion_mensual`.
- **Lectura del tablero:** el tablero lee solo Supabase: `variacion_mensual`, `variacion_detalle` y la producción de `prod_dia_planta`.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-variacion`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/variacion`](../../../app/manufactura/variacion/page.tsx) |
| API | Proxy de solo lectura [`/api/manufactura/variacion/sb`](../../../app/api/manufactura/variacion/sb/[...path]/route.ts) |
| Tablas que puede leer | [`lib/manufactura/variacion/tablas.ts`](../../../lib/manufactura/variacion/tablas.ts): `variacion_mensual`, `variacion_detalle` y `prod_dia_planta` |
| Componentes | [`components/manufactura/variacion/`](../../../components/manufactura/variacion/): `VariacionDashboard` y `VariacionVentanas` |
| Copias compartidas con Supervisores | `lib/manufactura/app/variacion/` (`calculo`, `datos`, `formato` y `reglas`) y `lib/manufactura/app/escalaColor.ts` |

- El middleware protege la página y el proxy con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- [`lib/manufactura/proxyPorModulo.ts`](../../../lib/manufactura/proxyPorModulo.ts) manda las consultas al proxy de Variación cuando la página abierta es `/manufactura/variacion`.
- Los archivos no cambiaron en la app entre `a42d8b6` y `7fc1aec`; se movieron las copias que ya existían.

## Diferencias con la app

Solo lectura (decisión D3 del proyecto): en `VariacionDashboard`, `editor` es siempre falso.

| En la app (editores) | En el portal |
|---|---|
| Botón "Traer de SAP" | No está |
| "Editar valores" en el resumen y valor a mano en la ventana de cada celda | No están; la ventana solo muestra de dónde sale el valor |

Lo demás es igual: gráficas, tarjetas, filtros, artículos y resumen.

**Frescura:** el portal muestra SAP hasta la última vez que alguien usó "Traer de SAP" en la app. Al 2026-12-29 fue el **15-dic** (`sap_hasta = 2026-12-15`), así que diciembre está incompleto en los dos lados hasta que se vuelva a traer.

## Pendiente: SAP desde el portal

Para no depender de "Traer de SAP" en la app, la consulta a SAP tendría que ir a la Reporting API (decisión D2 del proyecto). `pendiente` de diseñar con el desarrollador:

- La Reporting API (`Desktop/reporting-api`) no tiene hoy Service Layer; lee SQL Server (`Planos_Symphony`).
- **Hipótesis:** la tabla `Informe_movimientos_mercancia` del proyecto de Inventarios ya tiene las entradas (OIGN/IGN1) y salidas (OIGE/IGE1) de SAP por línea. Falta verificar que traiga la **cuenta contable** de cada línea, que es lo que usa `conceptoDe` de `reglas.ts` para separar ajuste, destrucción e indirectos.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/variacion`:
  - 625 filas mensuales (2025-01 a 2026-12) y 240 claves de producción, en 0,8 s.
  - 833 artículos de los últimos 2 meses.
  - Octubre: total −111,7 M (ajuste +11,0 M, destrucción −11,5 M, indirectos −111,2 M). Noviembre: total −97,6 M.
  - Las 3 consultas fueron GET por `/api/manufactura/variacion/sb`.
  - Rechazos: guardar un valor a mano (405) y `prod_paros` por este proxy (403).
- Permisos por ruta (`reportForPath`): página y proxy en `manufactura-variacion`.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- `pendiente`: revisión visual con sesión.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-variacion` en `/admin/permisos`.
- El mes en curso no llega al día: falta "Traer de SAP" en la app (ver `sap_hasta` en `variacion_mensual`).
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `variacion` de `MODULOS_CON_PROXY` y las carpetas del módulo. No hay tablas ni escrituras que revertir.
