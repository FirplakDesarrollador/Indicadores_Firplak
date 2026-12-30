---
status: draft
updated: 2026-12-29
sources:
  - ../../../app/manufactura/supervisores/page.tsx
  - ../../../app/api/manufactura/supervisores/
  - ../../../components/manufactura/supervisores/
  - ../../../lib/manufactura/supervisores/
  - ../../../lib/reports.ts
  - "App de Manufactura (commit 7fc1aec): components/indicadores/Supervisores*.tsx, lib/supervisores/ y app/indicadores-productividad/page.tsx"
---

# Módulo Supervisores

Octavo módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es "Indicadores Supervisores" del Tablero de Control de la app: la nota mensual de cada supervisor, que pondera varios indicadores con sus pesos y la compara con la meta. Los indicadores son nivel de servicio, productividad, calidad, ajuste, destrucción, HILU, OPT, Hora a Hora y entregas.

**Información reservada.** En la app solo la ven 7 correos (`puedeVerSupervisores` en `lib/supervisores/datos.ts` y `puede_ver_supervisores()` en la base). En el portal la ve solo quien tenga el permiso `manufactura-supervisores`. Esta página no copia nombres ni notas.

## Fuentes

| Fuente | Cómo llega en el portal |
|---|---|
| Configuración y valores registrados (`sup_personas`, `sup_plantas`, `sup_hora_hora`, `sup_pesos`, `sup_valores`) | Proxy del módulo. Las tablas `sup_*` solo se leen por aquí |
| Hora a Hora, OPT, reglas del Sistema de Producción, HILU por semana, usuarios | Proxy del módulo |
| Productividad (`prod_dia_planta`, `prod_plantas_activas`, `prod_parametros`) | Proxy del módulo |
| Variación (`variacion_mensual`; lo que la app ya trajo de SAP) | Proxy del módulo |
| Plantas de la Nomenclatura e inactividad de personas | Proxy del módulo |
| Empleados, vacaciones y HILU (Talento Humano) | Proxy de Talento Humano del módulo, con columnas fijas |
| Nivel de servicio por planta y mes | [`/api/manufactura/supervisores/ns-plantas`](../../../app/api/manufactura/supervisores/ns-plantas/route.ts): la misma consulta a la Reporting API que usa el informe `ns-plantas`, bajo el permiso de este módulo |
| **Calidad IFI general** | **Pendiente (SharePoint).** En la app sale de `/api/calidad/ifi-general?vista=anual`, que mezcla FV de la lista de SharePoint |

Sin la calidad calculada por la app:
- Se usa el valor que ya esté guardado en `sup_valores`: del Excel, del cierre de mes o escrito a mano.
- Si no hay ninguno, el peso de calidad se reparte entre los demás indicadores, igual que hace la app cuando falta un dato.
- La vista muestra el aviso "Calidad: pendiente…".
- Espera a que Calidad FV esté en Supabase (decisión del 2026-12-29, ver [calidad.md](calidad.md#por-qué-fv-e-ifi-general-dependen-de-sharepoint-verificado-el-2026-12-29)).

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-supervisores`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/supervisores`](../../../app/manufactura/supervisores/page.tsx) |
| API | Proxies de solo lectura [`/sb`](../../../app/api/manufactura/supervisores/sb/[...path]/route.ts) y [`/th`](../../../app/api/manufactura/supervisores/th/[...path]/route.ts), y [`/ns-plantas`](../../../app/api/manufactura/supervisores/ns-plantas/route.ts) |
| Tablas y columnas | [`lib/manufactura/supervisores/tablas.ts`](../../../lib/manufactura/supervisores/tablas.ts): 16 tablas de Manufactura; de Talento Humano, `empleados` (con `primer_ingreso`), `query_vacaciones` y `query_hilu` (con las fechas de fin de fase) |
| Componentes | [`components/manufactura/supervisores/`](../../../components/manufactura/supervisores/): `SupervisoresDashboard` y `SupervisoresVentanas` |
| Librerías | [`lib/manufactura/supervisores/`](../../../lib/manufactura/supervisores/): `datos.ts` y `calculo.ts` |
| Copias compartidas | `lib/manufactura/app/` (productividad, variación, sistema de producción, `ficha-rcc`, festivos y `escalaColor`) y `FiltroPbi` |

- El middleware protege la página y las tres rutas con el mismo permiso.
- El menú de manufactura solo muestra "Supervisores" a quien lo tenga.
- Los archivos propios no cambiaron en la app entre `a42d8b6` y `7fc1aec`. Las copias compartidas que cambiaron (`calculo.ts` de productividad, `reglas.ts` del Sistema de Producción y `FiltroPbi`) ya se actualizaron con sus módulos.

## Diferencias con la app

Solo lectura (decisión D3 del proyecto):

| En la app | En el portal |
|---|---|
| Revisa el correo contra la lista de 7 personas | Lo decide el permiso `manufactura-supervisores` |
| "Cerrar mes" y "Configurar" (personas, plantas, responsables de Hora a Hora y pesos) | No están |
| "Editar valores" en el detalle de cada supervisor | No está |
| Ventana de cada celda con campo de cumplimiento a mano y nota, y botón Guardar | Solo muestra de dónde sale el valor y, si existe, lo escrito a mano en la app |
| Calidad IFI general calculada | Pendiente (SharePoint) |

Las funciones de escritura (`guardarValores`, `cerrarMes`, `guardarResponsable`, `guardarPesos`, `guardarPlanta`) siguen en `datos.ts`, pero no hay botón que las llame. Si se ejecutaran, el proxy responde 405.

## Validación

- 2026-12-29, consultas reales simulando la página `/manufactura/supervisores`:
  - Configuración: 9 personas, 10 asignaciones, 4 esquemas de pesos y 566 valores registrados, en 0,4 s.
  - Fuentes en 1,6 s. Nivel de servicio: los 5 meses que hacían falta llegaron por la Reporting API.
  - Único aviso: el de calidad pendiente.
  - Calidad de noviembre: 6 supervisores tienen peso de calidad; 2 tienen valor guardado (del Excel) y 4 no, así que en esos 4 el peso se reparte.
  - Las notas de noviembre y diciembre se calculan para todos los activos.
  - Rutas usadas: solo `/api/manufactura/supervisores/sb`, `/th` y `/ns-plantas`, todas GET.
  - Rechazos: guardar un valor (405) y `prod_paros` por este proxy (403).
- Permisos por ruta (`reportForPath`): página y las tres rutas en `manufactura-supervisores`; `/api/ns-plantas` sigue en su propio informe.
- `npx tsc --noEmit`, `npm run lint` y `npm run build` sin errores. El revisor de secretos no encontró nada.
- `pendiente`: revisión visual con sesión.

## Diagnóstico y rollback

- 403 "No tienes acceso a este informe": falta `manufactura-supervisores` en `/admin/permisos`. Asignarlo solo a quien deba ver esta información.
- Aviso "Nivel de servicio: …": la Reporting API no respondió (`REPORTING_API_URL` o `REPORTING_API_TOKEN`), igual que en el informe `ns-plantas`.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts), `supervisores` de `MODULOS_CON_PROXY` (sb y th), la entrada del menú y las carpetas del módulo. No hay tablas ni escrituras que revertir.
