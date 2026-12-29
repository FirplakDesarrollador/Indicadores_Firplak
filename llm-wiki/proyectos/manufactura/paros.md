---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/paros/page.tsx
  - ../../../app/api/manufactura/paros/sb/[...path]/route.ts
  - ../../../components/manufactura/paros/TablaParos.tsx
  - ../../../lib/manufactura/paros/
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/productividad/TablaParos.tsx, lib/productividad/{clasificarParo,listasParos,permisos}.ts y app/indicadores-productividad/page.tsx"
---

# Módulo Paros

Tercer módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la tabla BD_PAROS de la app, con los filtros por planta y fecha y la búsqueda.

## En la app

- Es la subpestaña **"Editar Tablas"** de Productividad (`SUBTABS_PRODUCTIVIDAD` en `app/indicadores-productividad/page.tsx`).
- Desde el 2026-12-28 solo la ven 5 editores: `lib/productividad/permisos.ts`, `puedeEditarTablasProductividad`.
- Sirve para corregir la base: agregar, corregir y quitar paros, editar varios a la vez y completar vacíos con el histórico.
- `TablaParos.tsx`, `clasificarParo.ts` y `listasParos.ts` no cambiaron entre `a42d8b6` y `7fc1aec`.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-paros`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/paros`](../../../app/manufactura/paros/page.tsx) |
| API | Proxy de solo lectura [`/api/manufactura/paros/sb`](../../../app/api/manufactura/paros/sb/[...path]/route.ts) |
| Tablas que puede leer | [`lib/manufactura/paros/tablas.ts`](../../../lib/manufactura/paros/tablas.ts): solo `prod_paros` |
| Componente | [`components/manufactura/paros/TablaParos.tsx`](../../../components/manufactura/paros/TablaParos.tsx) |
| Librerías solo de este módulo | [`lib/manufactura/paros/`](../../../lib/manufactura/paros/): `clasificarParo.ts` y `listasParos.ts` |
| Copias compartidas | `lib/manufactura/app/productividad/calculo.ts` y `datos.ts` (también las usan Productividad y Supervisores) |

- El middleware protege la página y el proxy con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- Quién lo ve lo decide quien asigna `manufactura-paros`; la lista de editores de la app no se usa aquí.
- [`lib/manufactura/proxyPorModulo.ts`](../../../lib/manufactura/proxyPorModulo.ts) manda las consultas al proxy de Paros cuando la página abierta es `/manufactura/paros` (`MODULOS_CON_PROXY`).
- La vista "Detalle de paros" del [módulo Productividad](productividad.md) también muestra los paros, con otra tabla de solo lectura.

## Diferencias con la app

Solo consulta (decisión D3 del proyecto):

| En la app | En el portal |
|---|---|
| Botones "Completar vacíos", "Editar varios" y "Agregar paro" | No están |
| Columna con "Corregir" y "Quitar" en cada fila | No está |
| Lee el correo de la sesión para firmar los cambios | No lo lee |
| "La versión anterior de cada paro corregido queda en el historial…" | "Solo consulta: los paros se corrigen en la app de Manufactura." |

Las funciones de escritura siguen en el código copiado (`datos.ts`), pero no hay botón que las llame. Si alguna llegara a ejecutarse, el proxy responde 405.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/paros`:
  - Diciembre 2026: 1 016 paros (MS 179, FV 58, CEFI 321, MBL 443, RTM 15), en 0,7 s.
  - Todos los paros activos: 15 658, en 4,4 s.
  - Todas las consultas pasaron por `/api/manufactura/paros/sb`.
  - Agregar (POST) y quitar (PATCH) un paro respondieron 405.
  - `prod_dia_planta` por este proxy respondió 403: no es de este módulo.
- Permisos por ruta (`reportForPath`): la página y su proxy caen en `manufactura-paros`.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- `pendiente`: revisión visual con sesión.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-paros` en `/admin/permisos`.
- 403 "La tabla … no está habilitada": la vista pidió una tabla que no está en `tablas.ts`.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `paros` de `MODULOS_CON_PROXY` y las carpetas del módulo. No hay tablas ni escrituras que revertir.
