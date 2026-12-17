---
status: draft
updated: 2026-12-17
sources:
  - ../../app/manufactura/
  - ../../app/api/manufactura/
  - ../../components/manufactura/
  - ../../lib/manufactura/
  - ../../lib/reports.ts
  - ../../postcss.config.mjs
  - "App de Manufactura (repositorio FirplakDesarrollador/Manufactura, carpeta Desktop/Manufactura, commit a42d8b6): app/indicadores-productividad/page.tsx"
---

# Indicadores de la app de Manufactura

Traspaso al portal, una por una, de las pestañas del **Tablero de Control** de la app de Manufactura (`/indicadores-productividad` en la app). No es una migración de Power BI: no usa la skill `migrar-bi`. Pedido del desarrollador el 2026-12-17. Rama `proyecto/indicadores-manufactura`, creada desde `main`.

## Origen

- Repositorio de la app: `FirplakDesarrollador/Manufactura`, carpeta `Desktop/Manufactura`. El 2026-12-17 la rama local `Milton` iba 127 commits detrás de `origin/main` y sin commits propios; se actualizó por avance rápido (`Milton` y `main` en `a42d8b6`, PR #195).
- Página de origen: `app/indicadores-productividad/page.tsx` de la app, 13 pestañas.

## Inventario y estado

| # | Pestaña en la app | Componente de origen | Fuentes | Estado en el portal |
|---|---|---|---|---|
| 1 | Tiempo Real | `components/indicadores/HoraAHoraPlantasView.tsx` + `app/api/indicadores/hora-a-hora` | Supabase Manufactura (`trazabilidad_dia`, `query_trazabilidad_ms`, `query_trazabilidad_fv`) | Traspasada: [`/manufactura/tiempo-real`](../../app/manufactura/tiempo-real/page.tsx). Ruta probada con datos el 2026-12-17; falta la revisión visual con sesión |
| 2 | Tablero de Control (tarjetas por planta) | La misma página + `app/api/indicadores/nivel-servicio`, `app/api/indicadores/calidad`, `lib/informe-turno/rmoldTablero.ts` | API del Semáforo, Supabase, SharePoint (Calidad FV), tablas `rmold_*` | Pendiente |
| 3 | Control de Piso | iframe de Power BI | Power BI | No se traspasa (D1) |
| 4 | Nivel de Servicio | `components/indicadores/ns-plantas/` | Reporting API `/api/v1/ns-plantas` | No se traspasa: ya está en [`/ns-plantas`](../bi/ns-plantas.md) (D1) |
| 5 | Productividad | `components/productividad/ProductividadView.tsx` | Supabase (`prod_*`) | Traspasada: [`/manufactura/productividad`](../../app/manufactura/productividad/page.tsx), sin la pestaña "Registrar día". Probada con datos |
| 6 | Paros | `components/productividad/TablaParos.tsx` | Supabase (`prod_*`) | Traspasada: [`/manufactura/paros`](../../app/manufactura/paros/page.tsx), sin agregar, corregir, quitar, editar varios ni completar vacíos |
| 7 | Calidad | `components/calidad/IndicadoresCalidadView.tsx` (26 archivos, ~9 600 líneas) | Supabase, SharePoint (Calidad FV) | Traspasada en parte: [`/manufactura/calidad`](../../app/manufactura/calidad/page.tsx) con MS, RMOLD, Saldos y Destrucciones y Plan de Vigilancia. IFI general y FV, pendientes de SharePoint. Probada con datos |
| 8 | Sistema de Producción | `components/sistema-produccion/CumplimientoSPDashboard.tsx` | Supabase Manufactura y Supabase Talento Humano | Traspasada: [`/manufactura/sistema-produccion`](../../app/manufactura/sistema-produccion/page.tsx). Probada con datos; 3 tablas sin permiso (`pendiente`, ver abajo) |
| 9 | Mantenimiento | — | — | No se traspasa: "En construcción" en la app (D1) |
| 10 | RMOLD | `components/indicadores/RmoldDashboard.tsx` | Supabase (`rmold_*`) | Traspasada: [`/manufactura/rmold`](../../app/manufactura/rmold/page.tsx), sin "Registrar cierre". Probada con datos |
| 11 | Variación | `components/indicadores/VariacionDashboard.tsx` | Supabase + **SAP Service Layer** | Pendiente; la parte de SAP va a la Reporting API (D2) |
| 12 | Indicadores Supervisores | `components/indicadores/SupervisoresDashboard.tsx` | Supabase + Variación (SAP) + NS + Calidad IFI | Pendiente; reservada en la app (`puedeVerSupervisores`) |
| 13 | Ausentismo | iframe de Power BI | Power BI | No se traspasa (D1) |

## Decisiones

- **D1 (2026-12-17):** no se traspasan Control de Piso ni Ausentismo (iframes de Power BI), Nivel de Servicio (ya está en `/ns-plantas`) ni Mantenimiento (en construcción).
- **D2 (2026-12-17):** lo que la app lee de Supabase se lee igual, desde el servidor del portal con la service role. Lo que la app consulta por SAP Service Layer se organiza en la Reporting API (por definir con el desarrollador).
- **D3 (2026-12-17):** solo lectura. El portal no escribe en Manufactura; la captura y las correcciones (paros, variación, supervisores, saldos de calidad, cierre de RMOLD) siguen en la app. Las ediciones en memoria del Tablero, que no guardan nada, sí se pueden conservar.
- **D4 (2026-12-17):** solo datos reales. Donde la app muestra valores fijos de ejemplo, el portal muestra "Sin dato".

## Arquitectura en el portal

- Informe `tablero-manufactura` (área Operaciones) en [`lib/reports.ts`](../../lib/reports.ts): páginas `/manufactura/*`, API `/api/manufactura/*`. Nadie lo ve hasta asignarlo en `/admin/permisos`. Menú lateral: `manufacturaNavigation` en [`lib/dashboard/navigation.ts`](../../lib/dashboard/navigation.ts). `/manufactura` abre por ahora Tiempo Real; cuando se traspase el Tablero, será la página por defecto, como en la app.
- **Estilos:** los componentes se copian con sus clases de Tailwind. Tailwind v4 está instalado (dependencias de desarrollo y [`postcss.config.mjs`](../../postcss.config.mjs)), pero solo lo importa [`app/manufactura/manufactura.css`](../../app/manufactura/manufactura.css). Esa hoja se carga solo en `/manufactura` y genera únicamente las clases de `components/manufactura` y `app/manufactura`. No usa el preflight de Tailwind; `.mf-root` aplica un reinicio mínimo. Verificado en el build del 2026-12-17: las hojas del resto del portal no cambian.
- **Datos de Supabase:** [`lib/manufactura/server.ts`](../../lib/manufactura/server.ts) es el cliente de servidor (service role) para las rutas copiadas. Para los componentes que en la app consultan desde el navegador, [`lib/manufactura/client.ts`](../../lib/manufactura/client.ts) apunta supabase-js al proxy [`/api/manufactura/sb`](../../app/api/manufactura/sb/[...path]/route.ts). El proxy acepta solo GET y HEAD sobre las tablas de [`lib/manufactura/tablas.ts`](../../lib/manufactura/tablas.ts); POST, PATCH, PUT y DELETE responden 405, y las rutas RPC, auth y storage responden 404.
- **Variables nuevas** ([`.env.example`](../../.env.example)): `SUPABASE_MANUFACTURA_URL` y `SUPABASE_MANUFACTURA_SERVICE_ROLE_KEY`. `pendiente`: el desarrollador debe ponerlas en `.env.local` (el 2026-12-17 no estaban).
- **ESLint:** en `components/manufactura/indicadores/**` y `lib/manufactura/app/**` no se exigen `no-explicit-any`, `no-unused-vars` ni `exhaustive-deps`, para que las copias sigan iguales al original ([`eslint.config.mjs`](../../eslint.config.mjs)).

## Copia de archivos

Los archivos de la app se copian con su misma ruta bajo [`components/manufactura/app/`](../../components/manufactura/app/) y [`lib/manufactura/app/`](../../lib/manufactura/app/), con una línea de cabecera que dice de dónde vienen. Los imports se reescriben: `@/lib/supabase` pasa a [`lib/manufactura/client.ts`](../../lib/manufactura/client.ts), `@/lib/supabase_talento_humano` pasa a [`lib/manufactura/clientTalentoHumano.ts`](../../lib/manufactura/clientTalentoHumano.ts), y `@/components/…` y `@/lib/…` pasan a las carpetas `app/`. Lo demás queda igual, salvo los cambios de solo lectura de cada pestaña. Las descargas a Excel usan `xlsx` (SheetJS 0.20.3 del CDN, el mismo origen que la app).

## Talento Humano

Sistema de Producción lee `empleados`, `query_vacaciones` y `query_hilu` del Supabase de Talento Humano. Es el proyecto "TH y TI" (`jdtjtkncptwqdhlxmzds`), el mismo del Planner: se verificó el 2026-12-17 comparando solo el identificador de la URL pública de la app. Por eso usa las variables `SUPABASE_PLANNER_*` que el portal ya tiene, sin variables nuevas. El proxy [`/api/manufactura/th`](../../app/api/manufactura/th/[...path]/route.ts) solo deja leer las columnas que la app pide ([`lib/manufactura/talentoHumano.ts`](../../lib/manufactura/talentoHumano.ts)), porque son datos de personas: `select=*` sobre `empleados` responde 403. La lógica de los dos proxies está en [`lib/manufactura/proxy.ts`](../../lib/manufactura/proxy.ts).

## Productividad, Paros, RMOLD y Sistema de Producción

- **Productividad:** igual que la app, sin la pestaña "Registrar día" (`RegistroProduccionDia`). Prueba del 2026-12-17: 4 639 días (2023-01-10 a 2026-12-16) en 1,8 s y 13 617 paros en 4,2 s. FIRPLAK: octubre 90,1 %, noviembre 89,6 %, diciembre 88,6 %. Un intento de insertar un paro respondió 405.
- **Paros:** la tabla BD_PAROS con sus filtros y su búsqueda, sin los botones que escriben (agregar, corregir, quitar, editar varios y completar vacíos).
- **RMOLD:** igual que la app, sin "Registrar cierre". `cargarRmold` ya no exige sesión de Supabase de la app (en el portal la sesión la exige el middleware). Prueba: 509 cierres hasta el 2026-12-16 y 459 paros en 0,4 s.
- **Sistema de Producción:** al abrir el tablero, la app **guarda** la foto semanal de TE y EE (upsert en `sp_te_semanal`, `sp_ee_semanal` y `sp_ee_sup_semanal`) y luego lee el histórico. En el portal, `actualizarTrabajoEstandarizado`, `actualizarEntrenamientoEstandarizado` y `actualizarSupervisoresEE` no guardan: calculan la semana en curso, leen lo guardado por la app y los unen, con la misma regla de "gana la fecha más reciente". En pantalla queda lo mismo que en la app después del upsert. Prueba: 100 filas de TE y 72 de EE por semana y planta, 28 supervisores, ausencias sin error, todas las llamadas GET.
- `pendiente` **(permisos en la base de Manufactura):** `seguimiento_bitacora`, `plantas` y `plantillas_actividades` responden 403 (`42501`) incluso con la service role: les falta el GRANT. Sin ellas, Sistema de Producción muestra el error y no cuenta las ejecuciones de la bitácora. El desarrollador decide si corre `GRANT SELECT ON public.seguimiento_bitacora, public.plantas, public.plantillas_actividades TO service_role;`.
- `pendiente`: revisión visual con sesión. El portal usa recharts 2 y la app recharts 3; los tipos compilan, pero falta comparar las gráficas en pantalla.

## Calidad

Copia de `IndicadoresCalidadView` y de sus piezas de Supabase (`CalidadMsDashboard`, `CalidadSaldosDashboard`, `IndicadoresVigilanciaView`, `SelectorOperarioTH`, `msCalidad`, `saldosDestrucciones`, `vigilanciaIndicadores`, `plantasCalidadConfig` y `cacheMemoria`). Las subpestañas se muestran dentro de la vista, como cuando la app la usa sola.

| Parte | En la app | En el portal |
|---|---|---|
| Calidad IFI · general plantas | `/api/calidad/ifi-general` (Supabase + SharePoint FV) | Aviso "Sin dato", pendiente de SharePoint |
| Calidad IFI · MS y RMOLD | Supabase | Igual. Prueba del 2026-12-17: MS, 115 649 piezas revisadas en 2026 (7,9 s); RMOLD, 5 404 y calidad 91,5 % |
| Calidad IFI · FV | Lista de SharePoint (`CalidadFVDashboard`) | Aviso "Sin dato", pendiente de SharePoint |
| Calidad IFI · QZ, MBL y CEFI | **Valores fijos** en el código (p. ej. QZ 95,0 %, 128 inspeccionadas; MBL 94,8 %, 1 450; CEFI 95,2 %, 820) y opción de iframe de Power BI | "Sin dato" en los mismos recuadros (D4), sin iframe (D1) |
| Saldos y Destrucciones | Supabase; registrar saldo; "+ AGREGAR EVENTO"; el panel de abajo arranca con `SALDOS_REAL_DATA` (4 registros fijos del 13-oct-2026) y en esa fecha | Sin registrar ni agregar (D3); sin los registros fijos y con todas las fechas (D4). Prueba: 954 eventos y 6 763 costos por SKU |
| Plan de Vigilancia | Supabase (16 tablas `pv_*`) + empleados de Talento Humano (`supabaseTH`, mismo proyecto "TH y TI") | Igual. Prueba: 2 119 registros y 337 empleados |
| RRC y QRQC | Tarjeta con enlace al módulo de fichas RRC de la app y tarjeta "en construcción" | No se traspasan (D1) |

Las URL de Power BI de Calidad quedan vacías en el código copiado, para que no aparezca ningún iframe aunque se definan las variables.

## Tiempo Real

Copia de `HoraAHoraPlantasView.tsx` y de `app/api/indicadores/hora-a-hora/route.ts` de la app. En el portal: [componente](../../components/manufactura/indicadores/HoraAHoraPlantasView.tsx), [ruta](../../app/api/manufactura/hora-a-hora/route.ts) y [contrato](../../lib/manufactura/horaAHora.ts). Como en la app, abre en el día hábil anterior ([`lib/manufactura/fechas.ts`](../../lib/manufactura/fechas.ts)).

Hallazgo en la app (2026-12-17): la mayor parte de Tiempo Real son valores fijos.

| Dato | En la app | En el portal (D4) |
|---|---|---|
| MS, real por hora | `trazabilidad_dia` (fila `CEDI`, sin filtrar por fecha) o, si no está, `query_trazabilidad_ms` del día | `trazabilidad_dia` solo si la fecha es hoy (es la vista del día en curso: verificado el 2026-12-17); si no, `query_trazabilidad_ms` del día |
| FV, real por hora | `query_trazabilidad_fv` desde la fecha, **sin límite superior** (contaba días posteriores); sin registros, una curva inventada | Solo el día elegido; sin registros, 0; si la consulta falla, sin dato |
| RTM, MBL, CEFI y RMOLD | Curvas fijas escritas en el código | Sin dato |
| Calidad de las 6 plantas | Fija (92; 88,5; 95; 94,2; 91,5; 96) | Sin dato |
| Día y hora de cada registro | `cedi_fecha` y `vaciado_fecha` se guardan **en UTC sin zona**, y la app las lee como hora local: filtra el día de 00:00 a 23:59 UTC y, en Vercel, pone la hora en UTC (5 horas corrida) | Día de Colombia = 05:00 a 05:00 UTC; hora pasada a Colombia. Verificado el 2026-12-17: hoy, los 116 de CEDI dicen 13 h y `trazabilidad_dia` los pone en la hora 8 |
| Metas del día | 500, 28, 15, 250, 200 y 24, fijas | Las mismas |

Prueba de la ruta con datos (2026-12-17, ejecutando `GET` con las variables de `.env.local`): respuesta 200 en 0,3 a 1,6 s. MS del 16-dic: 469 entregas (todas las del día; con el corte de la app eran 255), en las horas 9, 10, 13 y 15; MS de hoy: 116 a las 8, igual que `trazabilidad_dia`; FV del 16-dic: 20; domingo 13-dic: 0.

## Fuentes que no son Supabase (para la Reporting API)

- **SAP Service Layer, Variación:** `app/api/sap/variacion/route.ts` de la app. Hace GET a `InventoryGenExits` (salidas) e `InventoryGenEntries` (entradas) con `$select=DocEntry,DocumentLines`, filtra `DocDate` entre desde y hasta (máximo 7 días por llamada) y excluye `JournalMemo` que empieza por `Emisi` o `Recibo`. Las líneas se agregan por planta, concepto y artículo con `agregar`/`unir` de `lib/variacion/reglas.ts`. Supervisores reutiliza esta misma consulta. `pendiente`: diseñar el endpoint con el desarrollador.
- **API del Semáforo, nivel de servicio de las tarjetas del Tablero:** `app/api/indicadores/nivel-servicio/route.ts` de la app llama a `SEMAFORO_API_URL`, que por defecto es un túnel temporal de `trycloudflare.com`. Relación con el [Semáforo de producción](semaforo-produccion.md) (`dbo.SEMAFORO`): `pendiente` de decidir con el desarrollador.
- **SharePoint (Microsoft Graph), Calidad FV:** `lib/calidad/fvSharepoint.ts` de la app lee una lista de SharePoint con credenciales de aplicación. La usan Calidad, Calidad IFI general y la calidad de las tarjetas del Tablero. `pendiente`.

## Pendientes

- Revisión visual de Tiempo Real con sesión en el portal.
- Asignar el informe `tablero-manufactura` a los cargos en `/admin/permisos`.
- Permisos de lectura de `seguimiento_bitacora`, `plantas` y `plantillas_actividades` para `service_role`.
- Traspasar Tablero de Control, Variación y Supervisores, y las secciones IFI general y FV de Calidad (dependen del Semáforo, SharePoint o SAP).
