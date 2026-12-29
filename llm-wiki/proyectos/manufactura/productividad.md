---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/productividad/page.tsx
  - ../../../app/api/manufactura/productividad/sb/[...path]/route.ts
  - ../../../components/manufactura/productividad/
  - ../../../lib/manufactura/productividad/tablas.ts
  - ../../../lib/manufactura/proxyPorModulo.ts
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/productividad/ProductividadView.tsx, TableroPlanta.tsx, graficas.tsx y lib/productividad/"
---

# Módulo Productividad

Segundo módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la pestaña "Productividad" del Tablero de Control de la app, con sus tres vistas: Productividad, Mantenimiento y Detalle de paros. Muestra la productividad, las pérdidas y los paros por planta frente a la meta.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-productividad`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/productividad`](../../../app/manufactura/productividad/page.tsx) |
| API | Proxy de solo lectura [`/api/manufactura/productividad/sb`](../../../app/api/manufactura/productividad/sb/[...path]/route.ts) |
| Tablas que puede leer | [`lib/manufactura/productividad/tablas.ts`](../../../lib/manufactura/productividad/tablas.ts): `prod_dia_planta`, `prod_parametros`, `prod_paros` y `prod_plantas_activas` |
| Componentes (solo de este módulo) | [`components/manufactura/productividad/`](../../../components/manufactura/productividad/): `ProductividadView`, `TableroPlanta` y `graficas` |
| Copias compartidas con otros módulos | `lib/manufactura/app/productividad/calculo.ts` y `datos.ts` (también los usan Paros y Supervisores) y `components/manufactura/app/calidad/FiltroPbi.tsx` (lo usan varios) |

- El middleware protege la página y el proxy con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- El proxy responde 405 a POST, PATCH, PUT y DELETE, y 403 a cualquier tabla que no esté en su lista (probado con `rmold_registros`).
- [`lib/manufactura/proxyPorModulo.ts`](../../../lib/manufactura/proxyPorModulo.ts) (desde el 2026-12-29; antes estaba en `client.ts`) elige el proxy **en cada consulta** según la página abierta. Si es `/manufactura/productividad`, usa el del módulo; si es una pestaña que aún no es módulo, usa el común `/api/manufactura/sb`. Se hace así porque al navegar entre módulos el cliente no se vuelve a crear.

## Versión copiada

Se copió de nuevo desde la app actualizada al 2026-12-29 (`7fc1aec`, 71 commits después de la primera copia). La app trae en esta pestaña:

- Lunes a sábado por defecto en las vistas de planta (29-dic).
- "Seleccionar todo" en los filtros, el clic en un día aplica el filtro, pantalla completa por gráfica y la sección "Top de paros" (28-dic).
- Botón de pantalla completa del tablero y filtros arriba a la derecha (24-dic).
- Filtro cruzado y pantalla completa (22-dic).
- Tablero de MS en kilos para todo 2026, con PHH, KG/HH, mesones y OEE (17-dic).

La pestaña "Registrar día" ya no está en esta vista de la app, así que la copia no necesitó cambios de solo lectura: ninguno de sus tres componentes escribe.

## Diferencias con la app

Ninguna en pantalla. Solo cambian los imports a las rutas del portal y la cabecera "Copia de …" de cada archivo.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/productividad`:
  - Días: 4 692 (2023-01-10 a 2026-12-29; MBL, MS, RTM, CEFI y FV) y 691 días de plantas activas, en 2,1 s.
  - Paros: 14 195, en 4,4 s.
  - FIRPLAK: octubre 90,1 % (26 días), noviembre 89,6 % (23), diciembre 81,1 % (23).
  - Todas las consultas pasaron por `/api/manufactura/productividad/sb`.
  - Un intento de insertar un paro respondió 405.
- Permisos por ruta (`reportForPath`): la página y su proxy caen en `manufactura-productividad`; Paros y el proxy común seguían entonces en `tablero-manufactura`, que se quitó ese mismo día.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- `pendiente`: revisión visual con sesión. El portal usa recharts 2 y la app recharts 3; los tipos compilan, pero falta comparar las gráficas en pantalla.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-productividad` en `/admin/permisos`.
- 403 "La tabla … no está habilitada": la vista pidió una tabla que no está en `tablas.ts`; agregarla solo si es de lectura y la usa este módulo.
- 500 "El portal no tiene configurado el Supabase de Manufactura": faltan `SUPABASE_MANUFACTURA_URL` o `SUPABASE_MANUFACTURA_SERVICE_ROLE_KEY`.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `productividad` de `MODULOS_CON_PROXY` en `proxyPorModulo.ts` y las carpetas del módulo. No hay tablas ni escrituras que revertir.
