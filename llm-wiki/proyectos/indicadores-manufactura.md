---
status: draft
updated: 2026-12-29
sources:
  - ../../app/manufactura/
  - ../../app/api/manufactura/
  - ../../components/manufactura/
  - ../../lib/manufactura/
  - ../../lib/reports.ts
  - ../../lib/dashboard/navigation.ts
  - ../../postcss.config.mjs
  - "App de Manufactura (repositorio FirplakDesarrollador/Manufactura, carpeta Desktop/Manufactura, commits a42d8b6 y 7fc1aec): app/indicadores-productividad/page.tsx"
---

# Indicadores de la app de Manufactura

Traspaso al portal de las pestañas del **Tablero de Control** de la app de Manufactura (`/indicadores-productividad` en la app). No es una migración de Power BI: no usa la skill `migrar-bi`. Pedido del desarrollador el 2026-12-17. Rama `proyecto/indicadores-manufactura`, creada desde `main`.

**Un informe por módulo (pedido del 2026-12-23):** cada pestaña pasó como un informe propio del portal, con:
- su permiso en `/admin/permisos`;
- su tarjeta en el área "Indicadores de manufactura";
- sus proxies;
- sus carpetas;
- su página en esta wiki.

Se pasaron de a una, con la confirmación del desarrollador antes de cada siguiente. El 2026-12-29 quedaron los 8 módulos y se quitaron el informe transitorio `tablero-manufactura` y los proxies comunes.

## Módulos

| Módulo | Informe | Página de la wiki | Estado |
|---|---|---|---|
| Tiempo Real | `manufactura-tiempo-real` | [tiempo-real.md](manufactura/tiempo-real.md) | Listo; falta la revisión visual con sesión |
| Productividad | `manufactura-productividad` | [productividad.md](manufactura/productividad.md) | Listo (copia de la app al 2026-12-29, `7fc1aec`); falta la revisión visual |
| Paros | `manufactura-paros` | [paros.md](manufactura/paros.md) | Listo, solo consulta (en la app es "Editar Tablas"); falta la revisión visual |
| Calidad | `manufactura-calidad` | [calidad.md](manufactura/calidad.md) | Listo sin Calidad FV ni IFI general (SharePoint, pendientes); falta la revisión visual |
| Sistema de Producción | `manufactura-sistema-produccion` | [sistema-produccion.md](manufactura/sistema-produccion.md) | Listo (copia al 2026-12-29; permisos de la bitácora resueltos); falta la revisión visual |
| RMOLD | `manufactura-rmold` | [rmold.md](manufactura/rmold.md) | Listo, sin "Registrar cierre"; falta la revisión visual |
| Variación | `manufactura-variacion` | [variacion.md](manufactura/variacion.md) | Listo con lo que la app ya trajo de SAP (hasta el 15-dic); sin "Traer de SAP"; falta la revisión visual |
| Supervisores | `manufactura-supervisores` | [supervisores.md](manufactura/supervisores.md) | Listo, reservado, sin la calidad IFI (SharePoint, pendiente); falta la revisión visual |

## Origen

- Repositorio de la app: `FirplakDesarrollador/Manufactura`, carpeta `Desktop/Manufactura`.
  - 2026-12-17: la rama local `Milton` iba 127 commits detrás de `origin/main`, sin commits propios. Se actualizó por avance rápido a `a42d8b6` (PR #195).
  - 2026-12-29: se actualizó de nuevo a `7fc1aec`, 71 commits después. Desde entonces, cada módulo se copió o se comparó contra esa versión.
- Página de origen: `app/indicadores-productividad/page.tsx` de la app, 13 pestañas.

## Inventario

| # | Pestaña en la app | Componente de origen | Fuentes | En el portal |
|---|---|---|---|---|
| 1 | Tiempo Real | `components/indicadores/HoraAHoraPlantasView.tsx` + `app/api/indicadores/hora-a-hora` | Supabase Manufactura | [Módulo](manufactura/tiempo-real.md) |
| 2 | Tablero de Control (tarjetas por planta) | La misma página + `app/api/indicadores/nivel-servicio`, `app/api/indicadores/calidad`, `lib/informe-turno/rmoldTablero.ts` | API del Semáforo, Supabase, SharePoint (Calidad FV), tablas `rmold_*`; además, valores fijos | Pendiente (Semáforo y SharePoint) |
| 3 | Control de Piso | iframe de Power BI | Power BI | No se traspasa (D1) |
| 4 | Nivel de Servicio | `components/indicadores/ns-plantas/` | Reporting API `/api/v1/ns-plantas` | No se traspasa: ya está en `/ns-plantas` (D1) |
| 5 | Productividad | `components/productividad/ProductividadView.tsx` | Supabase (`prod_*`) | [Módulo](manufactura/productividad.md) |
| 6 | Paros ("Editar Tablas") | `components/productividad/TablaParos.tsx` | Supabase (`prod_paros`) | [Módulo](manufactura/paros.md) |
| 7 | Calidad | `components/calidad/IndicadoresCalidadView.tsx` (26 archivos) | Supabase, SharePoint (Calidad FV) | [Módulo](manufactura/calidad.md); IFI general y FV pendientes |
| 8 | Sistema de Producción | `components/sistema-produccion/CumplimientoSPDashboard.tsx` | Supabase Manufactura y Talento Humano | [Módulo](manufactura/sistema-produccion.md) |
| 9 | Mantenimiento | — | — | No se traspasa: "En construcción" en la app (D1) |
| 10 | RMOLD | `components/indicadores/RmoldDashboard.tsx` | Supabase (`rmold_*`) | [Módulo](manufactura/rmold.md) |
| 11 | Variación | `components/indicadores/VariacionDashboard.tsx` | Supabase (lo traído de SAP Service Layer) | [Módulo](manufactura/variacion.md); SAP desde el portal pendiente (D2) |
| 12 | Indicadores Supervisores | `components/indicadores/SupervisoresDashboard.tsx` | Supabase, Talento Humano, Reporting API (NS), Calidad IFI | [Módulo](manufactura/supervisores.md); calidad IFI pendiente |
| 13 | Ausentismo | iframe de Power BI | Power BI | No se traspasa (D1) |

## Decisiones

- **D1 (2026-12-17):** no se traspasan Control de Piso ni Ausentismo (iframes de Power BI), Nivel de Servicio (ya está en `/ns-plantas`) ni Mantenimiento (en construcción).
- **D2 (2026-12-17):** lo que la app lee de Supabase se lee igual, desde el servidor del portal con la service role. Lo que la app consulta por SAP Service Layer se organiza en la Reporting API (por definir con el desarrollador).
- **D3 (2026-12-17):** solo lectura. El portal no escribe en Manufactura. La captura y las correcciones (paros, variación, supervisores, saldos de calidad, cierre de RMOLD) siguen en la app.
- **D4 (2026-12-17):** solo datos reales. Donde la app muestra valores fijos de ejemplo, el portal muestra "Sin dato".
- **D5 (2026-12-23):** un informe por módulo, de a uno y con confirmación.
- **D6 (2026-12-29):** solo se pasa lo que no necesita SharePoint; lo que lo necesita queda pendiente.
- **D7 (2026-12-29):** Calidad FV queda pendiente hasta que esté en Supabase (`fv_reporte_defectos`). El portal no leerá la lista de SharePoint. Con ella esperan Calidad IFI general y la calidad de Supervisores.

## Arquitectura en el portal

- **Informes:** cada módulo es un informe en [`lib/reports.ts`](../../lib/reports.ts), área `manufactura` ("Indicadores de manufactura"), con página `/manufactura/<módulo>` y API `/api/manufactura/<módulo>`. Nadie los ve hasta asignarlos en `/admin/permisos`. `/manufactura` no es un informe: redirige a Tiempo Real.
- **Menú lateral:** `manufacturaNavigation` en [`lib/dashboard/navigation.ts`](../../lib/dashboard/navigation.ts). [`ManufacturaShell`](../../components/manufactura/ManufacturaShell.tsx) muestra solo los módulos que la persona puede abrir. Es presentación; quien bloquea es el middleware.
- **Datos de Supabase:**
  - Cada módulo que lee desde el navegador tiene su proxy de solo lectura `/api/manufactura/<módulo>/sb` y, si lee Talento Humano, `/api/manufactura/<módulo>/th`.
  - Cada uno con su lista de tablas y columnas en `lib/manufactura/<módulo>/tablas.ts`.
  - La lógica común está en [`lib/manufactura/proxy.ts`](../../lib/manufactura/proxy.ts): solo GET y HEAD sobre `/rest/v1/<tabla>` permitida; POST, PATCH, PUT y DELETE responden 405; RPC, auth y storage, 404.
  - [`lib/manufactura/client.ts`](../../lib/manufactura/client.ts) y [`clientTalentoHumano.ts`](../../lib/manufactura/clientTalentoHumano.ts) son los clientes supabase-js de las copias. [`proxyPorModulo.ts`](../../lib/manufactura/proxyPorModulo.ts) los manda, en cada consulta, al proxy del módulo de la página abierta. Ya no hay proxy común.
- **Lectura en el servidor:** Tiempo Real lee en su ruta con [`lib/manufactura/server.ts`](../../lib/manufactura/server.ts). El nivel de servicio de Supervisores reutiliza la ruta del informe `ns-plantas`.
- **Carpetas:**
  - Lo de cada módulo va en `app/manufactura/<módulo>`, `app/api/manufactura/<módulo>`, `components/manufactura/<módulo>` y `lib/manufactura/<módulo>`.
  - Las copias que usan varios módulos están en `components/manufactura/app` (`FiltroPbi`) y `lib/manufactura/app`: productividad, variación, sistema de producción, `ficha-rcc`, festivos y `escalaColor`.
- **Estilos:**
  - Los componentes se copian con sus clases de Tailwind. Tailwind v4 está instalado (dependencias de desarrollo y [`postcss.config.mjs`](../../postcss.config.mjs)), pero solo lo importa [`app/manufactura/manufactura.css`](../../app/manufactura/manufactura.css).
  - Esa hoja se carga solo en `/manufactura` y genera únicamente las clases de `components/manufactura` y `app/manufactura`.
  - No usa el preflight de Tailwind; `.mf-root` aplica un reinicio mínimo. Verificado en el build del 2026-12-17: las hojas del resto del portal no cambian.
- **Variables** ([`.env.example`](../../.env.example)): `SUPABASE_MANUFACTURA_URL` y `SUPABASE_MANUFACTURA_SERVICE_ROLE_KEY` (nuevas). Talento Humano usa `SUPABASE_PLANNER_*` y el nivel de servicio `REPORTING_API_*`, que el portal ya tenía.
- **ESLint:** en las subcarpetas de `components/manufactura` y `lib/manufactura` (copias de la app) no se exigen `no-explicit-any`, `no-unused-vars` ni `exhaustive-deps`, para que las copias sigan iguales al original ([`eslint.config.mjs`](../../eslint.config.mjs)).

## Copia de archivos

- Cada archivo copiado lleva una línea de cabecera con su ruta en la app y el commit de origen. "Sin cambios hasta 7fc1aec" quiere decir que se comparó y no cambió.
- Los imports se reescriben:
  - `@/lib/supabase` pasa a `lib/manufactura/client.ts`;
  - `@/lib/supabase_talento_humano` y `@/lib/mtto-autonomo/supabaseTH` pasan a `lib/manufactura/clientTalentoHumano.ts`;
  - las demás rutas pasan a la carpeta del módulo o a la carpeta compartida.
- Lo demás queda igual, salvo los cambios de solo lectura que cada página de módulo describe.
- Las descargas a Excel usan `xlsx` (SheetJS 0.20.3 del CDN, el mismo origen que la app).

## Talento Humano

- **Proyecto:** el Supabase de Talento Humano que lee la app es el proyecto "TH y TI" (`jdtjtkncptwqdhlxmzds`), el mismo del Planner. Se verificó el 2026-12-17 comparando solo el identificador de la URL pública de la app ([`lib/manufactura/talentoHumano.ts`](../../lib/manufactura/talentoHumano.ts)).
- **Quién lo lee:** Calidad, Sistema de Producción y Supervisores, cada uno por su proxy `/th`.
- **Columnas fijas:** cada proxy solo deja leer las columnas que pide su módulo, porque son datos de personas. Por ejemplo, `select=*` o `cargo` en Calidad responden 403.

## Fuentes que no son Supabase

- **SAP Service Layer, Variación:**
  - En la app, `app/api/sap/variacion/route.ts` consulta `InventoryGenExits` e `InventoryGenEntries` y guarda lo agregado en Supabase.
  - El portal lee lo guardado.
  - `pendiente`: diseñar con el desarrollador la consulta desde la Reporting API ([variacion.md](manufactura/variacion.md#pendiente-sap-desde-el-portal)).
- **API del Semáforo, nivel de servicio de las tarjetas del Tablero:**
  - En la app, `app/api/indicadores/nivel-servicio/route.ts` llama a `SEMAFORO_API_URL`, que por defecto es un túnel temporal de `trycloudflare.com`.
  - Relación con el [Semáforo de producción](semaforo-produccion.md) (`dbo.SEMAFORO`): `pendiente` de decidir con el desarrollador.
- **SharePoint (Microsoft Graph), Calidad FV:**
  - `lib/calidad/fvSharepoint.ts` de la app lee en vivo la lista que llena la app de Power Apps "Registro de Calidad FV".
  - La usan Calidad FV, Calidad IFI general (y por ella Supervisores) y la calidad de las tarjetas del Tablero.
  - La tabla nueva `fv_reporte_defectos` de la app todavía casi no tiene registros. Detalle en [calidad.md](manufactura/calidad.md#por-qué-fv-e-ifi-general-dependen-de-sharepoint-verificado-el-2026-12-29).

## Pendientes

- Asignar en `/admin/permisos` los 8 informes `manufactura-*`. `manufactura-supervisores` solo a quien deba ver esa información.
- Revisión visual de cada módulo con sesión. El portal usa recharts 2 y la app recharts 3: los tipos compilan, pero falta comparar las gráficas en pantalla.
- Calidad FV, Calidad IFI general y la calidad de Supervisores: esperan a que FV esté en Supabase (D7).
- Tablero de Control (tarjetas): depende del Semáforo y de Calidad FV.
- La consulta a SAP de Variación desde la Reporting API.
