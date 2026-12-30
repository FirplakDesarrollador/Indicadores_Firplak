---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/calidad/page.tsx
  - ../../../app/api/manufactura/calidad/
  - ../../../components/manufactura/calidad/
  - ../../../lib/manufactura/calidad/
  - ../../../lib/manufactura/proxyPorModulo.ts
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/calidad/, lib/calidad/, calidad_fv.sql y app/api/calidad/"
---

# Módulo Calidad

Cuarto módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la pestaña "Calidad" del Tablero de Control de la app, con sus subpestañas.

## Qué entra y qué queda pendiente

Regla del desarrollador (2026-12-29): solo se pasa lo que no necesita SharePoint; lo que lo necesita queda pendiente.

| Parte | Fuente en la app | En el módulo |
|---|---|---|
| Calidad IFI · MS y RMOLD | Supabase | Sí. Igual que la app |
| Calidad IFI · QZ, MBL y CEFI | **Valores fijos** en el código (p. ej. QZ 95,0 %, 128 inspeccionadas; MBL 94,8 %, 1 450; CEFI 95,2 %, 820) y opción de iframe de Power BI | "Sin dato" en los mismos recuadros, sin iframe |
| Saldos y Destrucciones | Supabase | Sí, sin "Registrar saldo" ni "+ AGREGAR EVENTO". Sin los 4 registros fijos del 13-oct-2026 con que arranca la app, y con todas las fechas |
| Plan de Vigilancia | Supabase (16 tablas `pv_*`) + empleados de Talento Humano | Sí. Igual que la app |
| Calidad IFI · general plantas | `/api/calidad/ifi-general`: FV en vivo de SharePoint + lo guardado en Supabase | **Pendiente (SharePoint)**. Aviso en su lugar |
| Calidad IFI · FV | Lista de SharePoint por Microsoft Graph (`CalidadFVDashboard`) | **Pendiente (SharePoint)**. Aviso en su lugar |
| RRC y QRQC | Enlace al módulo de fichas RRC de la app; QRQC "en construcción" | No se traspasan (D1 del proyecto) |

### Por qué FV e IFI general dependen de SharePoint (verificado el 2026-12-29)

- **Origen de los datos de FV:** se registran todos los días en la app de Power Apps "Registro de Calidad FV". Esa app escribe en la lista de SharePoint "Reporte de defectos Fibra de Vidrio" (sitio `CalidadMPyTC`).
- **Cómo los lee la app:** en vivo, con credenciales de aplicación de Graph (`lib/calidad/fvSharepoint.ts`).
- **La tabla nueva no se usa todavía:** la app de Manufactura tiene desde el 4-dic su propio registro de FV por etapas, en la tabla `fv_reporte_defectos` (`calidad_fv.sql`, "reemplaza la app Registro de Calidad FV de Power Apps"). Al 29-dic esa tabla tiene solo 12 registros (3-dic y 17-dic), mientras SharePoint tiene de 9 a 16 piezas cada día hábil.
- **Los indicadores siguen en SharePoint:** los de FV en la app leen SharePoint, no esa tabla.
- **IFI general, vista por mes:** lee FV en vivo de SharePoint y guarda el resultado por día en `calidad_ifi_diaria` (`fuente = sharepoint_fv`).
- **IFI general, vista anual:** usa solo lo guardado en `calidad_ifi_diaria` y `calidad_ifi_mensual`. Esa tabla diaria también tiene lo digitado a mano de MBL, CEFI y RTM.
- **Decisión del desarrollador (2026-12-29):** FV e IFI general quedan pendientes hasta que FV esté en Supabase. El portal no leerá la lista de SharePoint.
- `pendiente`: cuando calidad deje Power Apps y registre en la app, FV se leerá de `fv_reporte_defectos` como MS, sin SharePoint. Falta confirmar con calidad y con el equipo de la app cuándo pasa y si la app moverá sus indicadores a esa tabla.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-calidad`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/calidad`](../../../app/manufactura/calidad/page.tsx) |
| API | Proxies de solo lectura [`/api/manufactura/calidad/sb`](../../../app/api/manufactura/calidad/sb/[...path]/route.ts) (Manufactura) y [`/api/manufactura/calidad/th`](../../../app/api/manufactura/calidad/th/[...path]/route.ts) (Talento Humano) |
| Tablas y columnas | [`lib/manufactura/calidad/tablas.ts`](../../../lib/manufactura/calidad/tablas.ts): 26 tablas de Manufactura; de Talento Humano solo `empleados` con `nombreCompleto` y `planta` |
| Componentes | [`components/manufactura/calidad/`](../../../components/manufactura/calidad/): `IndicadoresCalidadView`, `CalidadMsDashboard`, `CalidadSaldosDashboard` y `vigilancia/` |
| Librerías | [`lib/manufactura/calidad/`](../../../lib/manufactura/calidad/): `msCalidad`, `saldosDestrucciones`, `vigilanciaIndicadores`, `plantasCalidadConfig` y `cacheMemoria` |
| Copia compartida | `components/manufactura/app/calidad/FiltroPbi.tsx` (lo usan varios módulos) |

- El middleware protege la página y los dos proxies con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- [`lib/manufactura/proxyPorModulo.ts`](../../../lib/manufactura/proxyPorModulo.ts) manda las consultas de los dos clientes (Manufactura y Talento Humano) a los proxies de Calidad cuando la página abierta es `/manufactura/calidad`.
- El proxy de Talento Humano de Calidad deja leer menos que el común: solo nombre y planta. Pedir `cargo` responde 403.
- Los archivos de la app no cambiaron entre `a42d8b6` y `7fc1aec`, salvo `FiltroPbi`, que ya se actualizó con [Productividad](productividad.md). Por eso se movieron las copias que ya existían.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/calidad`:
  - MS: 118 407 piezas revisadas en 2026 (9,2 s), con catálogo de 74 defectos y 86 referencias.
  - RMOLD: 5 521 piezas, calidad 91,4 %.
  - Saldos y Destrucciones: 966 eventos y 6 763 costos por SKU. Aviso de la propia vista: 1 evento de MS sin costo.
  - Plan de Vigilancia: 16 tablas, 2 143 registros.
  - Selector de operarios: 335 empleados.
  - Las consultas pasaron solo por `/api/manufactura/calidad/sb` y `/calidad/th`, todas GET o HEAD.
  - Rechazos: `prod_paros` por este proxy (403), `cargo` de empleados (403) y un insert (405).
- Permisos por ruta (`reportForPath`): página y proxies en `manufactura-calidad`; el proxy común de Talento Humano seguía entonces en `tablero-manufactura`, que se quitó ese mismo día.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- `pendiente`: revisión visual con sesión. El portal usa recharts 2 y la app recharts 3.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-calidad` en `/admin/permisos`.
- 403 "La tabla … no está habilitada" o "solo se pueden leer estas columnas": la vista pidió algo que no está en `tablas.ts`.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `calidad` de `MODULOS_CON_PROXY` en `proxyPorModulo.ts` y las carpetas del módulo. No hay tablas ni escrituras que revertir.
