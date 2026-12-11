---
status: active
updated: 2026-12-10
sources:
  - ../../app/page.tsx
  - ../../app/login/page.tsx
  - ../../components/FacturacionDashboard.tsx
  - ../../app/api/facturacion-diaria/route.ts
  - ../../app/api/entregas/route.ts
  - ../../app/globals.css
  - ../../app/styles/
  - ../../docs/manual-identidad-web.md
---

# Frontend

## Stack

- Next.js 15 con TypeScript.
- React 19.
- Supabase SSR para sesión.
- Recharts para visualizaciones.
- Lucide para iconos.

## Rutas

- `/`: portal de accesos. Solo muestra los informes que el usuario puede ver, agrupados por área (catálogo en `lib/reports.ts`: ventas, contabilidad y finanzas —una sola categoría desde el 2026-11-23—, operaciones y logística). El perfil del encabezado (nombre y correo) abre, solo para administradores, el menú con "Permisos de informes"; la barra lateral de los dashboards tiene el mismo menú en el perfil.
- `/login`: inicio de sesión Microsoft 365.
- `/facturacion-diaria`: dashboard comercial.
- `/facturacion-diaria/detalle`: página independiente para el detalle paginado de documentos de facturación.
- `/facturacion-diaria/entregas`: detalle paginado de líneas de entrega ([`EntregasDetalleDashboard.tsx`](../../components/EntregasDetalleDashboard.tsx)).
- `/metas-comerciales` (se abre desde el menú del perfil; sin card en el portal): metas mensuales de facturación y entregas por empresa y días laborales ([`MetasComercialesDashboard.tsx`](../../components/MetasComercialesDashboard.tsx); reglas en [Facturación diaria](../bi/facturacion-diaria.md)).
- `/api/facturacion-diaria`: proxy server-side hacia la Reporting API.
- `/api/entregas`: proxy server-side hacia `GET /api/v1/entregas`.
- `/notas-credito`: dashboard de notas crédito para Cartera ([`NotasCreditoDashboard.tsx`](../../components/NotasCreditoDashboard.tsx); reglas en la [ficha del BI](../bi/notas-credito.md)).
- `/notas-credito/detalle`: detalle paginado de documentos de notas crédito, con filtros y panel lateral.
- `/api/notas-credito`: proxy server-side hacia `GET /api/v1/notas-credito`.
- `/costo-actual-pt`: costo actual de producto terminado para Contabilidad ([`CostoActualPtDashboard.tsx`](../../components/CostoActualPtDashboard.tsx); reglas en la [ficha del BI](../bi/costo-actual-pt.md)). Sin vista de detalle: la lista de materiales del producto elegido está en la misma página.
- `/api/costo-actual-pt`: proxy server-side hacia `GET /api/v1/costo-actual-pt`.
- `/ventas-costos-kits`: nuevo informe independiente, preparado localmente; filtros SQL por fechas, factura, texto, tipo y estado, tarjetas de filas confirmadas y componentes desplegables ([dashboard](../../components/VentasCostosKitsDashboard.tsx), [ficha](../proyectos/ventas-costos-kits.md)). Permiso `ventas-costos-kits` en Contabilidad y finanzas; asignación y despliegue pendientes.
- `/api/ventas-costos-kits`: proxy hacia `GET /api/v1/ventas-costos-kits`, máximo 31 días por consulta. Preserva nulos y estado de revisión. Requiere instalar el procedimiento y actualizar la Reporting API; no está activo en producción.
- `/api/costo-actual-pt/export`: proxy de la descarga en CSV. Reenvía el flujo de la API sin acumularlo (`maxDuration = 300`) y cancela la petición si el usuario aborta la descarga.
- `/consolidado-comercial`: consolidado comercial SAP para Comercial ([`ConsolidadoComercialDashboard.tsx`](../../components/ConsolidadoComercialDashboard.tsx); reglas en la [ficha del proyecto](../proyectos/consolidado-comercial.md)). Tarjetas A–D y total, composición y desglose por asesor, segmento y centro de costos.
- `/consolidado-comercial/detalle`: detalle paginado de las líneas abiertas de A–C, con pestañas por etapa, búsqueda y panel lateral.
- `/api/consolidado-comercial`: proxy server-side hacia `GET /api/v1/consolidado-comercial`.
- `/ns-plantas`: nivel de servicio de plantas para Manufactura ([`NsPlantasDashboard.tsx`](../../components/NsPlantasDashboard.tsx); reglas en la [ficha del BI](../bi/ns-plantas.md)). Abre en el mes en curso, con filtros de año, mes, día y planta que se aplican al cambiarlos: tarjeta de NS general y una por planta (5 plantas; clic filtra), gráfica principal por mes o por día (clic en una barra filtra), tabla de órdenes que no cumplieron, series diaria y mensual, tabla por planta e incumplidas por razón de retraso. Meta del 90 %.
- `/liberacion`: liberación de órdenes de producción para Logística ([`LiberacionDashboard.tsx`](../../components/LiberacionDashboard.tsx); reglas en la [ficha del BI](../bi/liberacion.md)). Las 5 páginas del Power BI: cumplimiento por día (`/liberacion`), acumulado por año, trimestre o mes (`/acumulado`), Pareto de razones (`/razones`), razones por día con tabla y Pareto (`/razones-dia`) y control de OP sin razón (`/control`). Abre en el mes en curso; meta del 98 %.
- `/ns-plantas/detalle`: detalle paginado de órdenes de fabricación, abre en las incumplidas; filtro de cumplimiento, búsqueda y panel lateral.
- `/api/ns-plantas`: proxy server-side hacia `GET /api/v1/ns-plantas`.
- `/semaforo-produccion`: dashboard de estado actual de las OP para Operaciones ([componente](../../components/SemaforoProduccionDashboard.tsx), [ficha](../proyectos/semaforo-produccion.md)). Tres semáforos, OP/unidades pendientes, resumen por planta, filtros con Aplicar, detalle paginado y desplegable, corte en hora de Colombia y Excel con filtros aplicados. Preparado localmente; revisión visual, prueba autenticada y despliegue pendientes.
- `/api/semaforo-produccion` y `/api/semaforo-produccion/export`: proxies JSON y Excel de la Reporting API, protegidos junto a la página por el permiso `semaforo-produccion` en `lib/reports.ts`. Sin concesión automática de acceso. Pruebas aisladas: `npm run test:semaforo`.

- `/aprobacion-facturas`: facturas sin aprobar para Contabilidad ([`AprobacionFacturasDashboard.tsx`](../../components/AprobacionFacturasDashboard.tsx); reglas en la [ficha del BI](../bi/facturas-sin-aprobar.md)). Réplica del Power BI "BI Facturas sin aprobar": filtros en borrador (fecha de registro, estado, gestión, responsable, digitador y rangos de días), facturas por responsable, máximo de días de causación por digitador y tabla paginada.
- `/aprobacion-facturas/tiempos`: réplica del "Resumen Operativo" de la app de Contabilidad ([`AprobacionTiemposDashboard.tsx`](../../components/AprobacionTiemposDashboard.tsx)): por aprobar, por procesar y vencidas por módulo, por persona e historial diario.
- `/api/aprobacion-facturas` y `/api/aprobacion-facturas/tiempos`: Route Handlers que leen el Supabase de la app de Contabilidad con `SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY` (solo servidor), sin pasar por la Reporting API.
- `/pkt`: PKT (productividad del capital de trabajo) consolidado de Firplak y Viventta para Dirección Financiera ([`PktDashboard.tsx`](../../components/PktDashboard.tsx); reglas en la [ficha del BI](../bi/pkt.md)). Abre en el último mes cerrado: tarjetas de ventas, matriz de capital de trabajo, proveedores de bienes y servicios y KTNO frente al 31 de diciembre anterior, y tarjetas del PKT.
- `/pkt/graficas`: gráficas del PKT (cierre por año y meses del año elegido), con el mismo filtro de periodo.
- `/api/pkt`: proxy server-side hacia `GET /api/v1/pkt`.
- `/inventario-disponible`: inventario disponible de producto terminado para todos los empleados, con las hojas **PT-01** y **Salas** como pestañas ([`InventarioDisponibleDashboard.tsx`](../../components/InventarioDisponibleDashboard.tsx); reglas en la [ficha del BI](../bi/inventario-disponible.md)). Encabezado, filtros y tarjetas compactos; búsquedas separadas por código y descripción; columnas de unidades por familia; tabla ordenada por disponible y con la descripción en varias líneas. En desarrollo, con `INVENTARIO_DISPONIBLE_DEMO=true`, el proxy responde con datos de demostración marcados como tales (nunca en producción).
- `/api/inventario-disponible`: proxy server-side hacia `GET /api/v1/inventario-disponible`. Aplica `codigo` y `descripcion` y ordena por disponible antes de paginar. `/api/inventario-disponible/export` devuelve el `.xlsx` de las filas filtradas.
- `/admin/permisos`: administración de permisos por cargo, con excepciones e historial con soporte; solo para administradores ([Seguridad](../concepts/security-and-secrets.md#permisos-por-informe)).

## Comportamiento del dashboard

> Desde el 2026-11-09: cards de ventas y entregas frente a la meta, gráfica de ventas acumuladas, filtro Empresa, Subgrupo de cliente en lugar de Cliente y todas las zonas con un botón. Reglas en [Facturación diaria](../bi/facturacion-diaria.md); lo que sigue describe la base anterior y prevalece ese documento donde difieran.

El catálogo de años del filtro proviene de `years` en la respuesta de la Reporting API; no se calcula solamente con la página visible de 50 filas. Esto permite mostrar años antiguos sin descargar todos los documentos.

El dashboard incluye una tabla de resumen diario con `Entr día` y `Entr mes` (orden de columnas vigente en [Facturación diaria](../bi/facturacion-diaria.md)), calculados desde los agregados diarios de `GET /api/v1/entregas` usando `ValorSinIVA`. Las columnas de facturación y metas se mantienen en la misma tabla.

La distribución de facturación neta por zona muestra las cinco primeras zonas. La tabla diaria muestra todas las fechas del periodo. Al iniciar o restablecer filtros, se seleccionan el año y mes actuales del navegador.
La tabla diaria se presenta en orden descendente por fecha, comenzando por el día más reciente y continuando hacia atrás. Los acumulados mensuales se calculan antes de invertir la presentación para conservar sus valores correctos.
El resumen diario muestra inicialmente los 7 días más recientes y ofrece `Ver todos los días` cuando existen más registros; el botón alterna entre la vista resumida y la completa.

Se retiraron los elementos sin funcionalidad: tarjeta "Fuente de datos", botones de ayuda, menús "···", insignia "01", botón "Ver documento", tendencias y tarjeta "Cumplimiento" con valores fijos (los KPIs quedan en Facturación bruta, neta y Notas crédito), sección "Más aplicaciones próximamente" y correo del portal. Las pestañas del detalle son `Todos`, `Facturación` (filas con valor facturado) y `Notas crédito`.

La barra lateral del dashboard muestra el nombre y correo del usuario de Microsoft 365 (`user_metadata.full_name`/`name` y `email` de Supabase) con sus iniciales en el avatar. `next.config.ts` desactiva `devIndicators` porque el indicador de desarrollo de Next.js se superponía al perfil.

Los filtros (periodo, mes, búsqueda, Cliente, Grupo, Mercado, Zona y Ciudad) se editan como borrador y solo consultan la API al pulsar `Aplicar filtros`, la lupa o Enter; el botón se habilita únicamente cuando hay cambios sin aplicar. `Limpiar` restablece borrador y filtros aplicados con una sola consulta.

El botón `Filtros` abre un panel avanzado responsive con Cliente, Grupo de cliente, Mercado, Zona y Ciudad. Todos se envían a la Reporting API (`cliente` con el código del cliente, `grupoCliente`, `mercado`, `zona`, `ciudad`), así que KPIs, resumen diario, gráfico, distribución por zona y detalle los respetan. Las opciones salen de `filterOptions` de la API (valores reales del periodo) y, si la API no lo envía, se derivan de la página visible. Ciudad depende de Zona: la lista se filtra en el navegador con `filterOptions.cityZones` según la zona del borrador, sin otra consulta (si la API no envía `cityZones`, se usa `cities`, que ya viene limitada por la zona aplicada), y al cambiar de zona la ciudad vuelve a `Todas`. Entregas solo filtra por `grupoCliente` y `cliente`: `Informe_entregas` no tiene mercado, zona ni ciudad, y el resumen diario lo indica cuando alguno de esos filtros está activo. Antes de 2026-10-27, Cliente, Mercado y Ciudad solo filtraban las 50 filas visibles y Mercado comparaba contra las opciones fijas `Nacional`/`Internacional`, por lo que en la vista principal no tenían efecto.

Los importes de KPIs y distribución se muestran abreviados en millones cuando superan $1.000.000, con formato `es-CO` y sufijo ` M` (por ejemplo `$1.284,5 M`); los porcentajes también usan `es-CO` (`3,2 %`). Los datos numéricos originales se conservan para cálculos, gráficos y exportación.

El dashboard no usa datos demo en el flujo actual. Solicita `pageSize=50` a facturación y entregas en paralelo, conserva el estado de carga con skeletons y envía filtros de año, mes y búsqueda a ambos endpoints; zona y grupo se aplican al endpoint de facturación. Los KPIs se construyen con `summary`, no sumando únicamente la página visible.

El consumo de las APIs valida el tipo de contenido antes de parsear JSON y muestra un mensaje específico si la sesión expiró o si un proxy devuelve una respuesta no válida.

En la composición visual del dashboard, la tabla de acumulados aparece inmediatamente después de las cards de KPIs. La tabla operativa no se muestra en la vista principal: la opción lateral `Detalle de facturas` (antes `Detalle de documentos`) enlaza a `/facturacion-diaria/detalle`, una página independiente con filtros, paginación y detalle de documentos.

La navegación lateral sale de [`lib/dashboard/navigation.ts`](../../lib/dashboard/navigation.ts). Desde el 2026-10-27, por decisión del desarrollador, cada reporte solo muestra su vista principal y su detalle: facturación (`billingNavigation`) muestra Facturación y entregas, Detalle de facturas y Detalle de entregas; notas crédito (`creditNoteNavigation`) muestra Notas crédito y Detalle de notas crédito. Para volver al portal se usa el enlace "Indicadores" de las migas de pan. No muestra `Comparativos`; el encabezado no muestra el estado de conexión SQL Server ni un botón de exportación.

## Componentes comunes de dashboard

Desde el 2026-12-10, el botón que expande filtros en [Facturación](../../components/FacturacionDashboard.tsx) y [Semáforo de producción](../../components/SemaforoProduccionDashboard.tsx) muestra `Mostrar más` con el panel cerrado y `Mostrar menos` al abrirlo. Conserva `aria-expanded`, `aria-controls` y, en facturación, el contador de filtros activos.

Extraídos de `FacturacionDashboard.tsx` el 2026-10-27, antes del segundo dashboard, sin cambiar el comportamiento ni la apariencia de facturación:

- [`components/dashboard/DashboardShell.tsx`](../../components/dashboard/DashboardShell.tsx): barra lateral, menú, perfil de Microsoft 365, cierre de sesión, menú móvil y migas de pan. Recibe `navigation` (grupos del menú del reporte), `activeHref`, `title`, `className` y `overlay` (panel de detalle).
- [`MetricCard.tsx`](../../components/dashboard/MetricCard.tsx) (`MetricCard`, `MetricSkeleton`), [`FilterSelect.tsx`](../../components/dashboard/FilterSelect.tsx) y [`TablePager.tsx`](../../components/dashboard/TablePager.tsx).
- [`ShareList.tsx`](../../components/dashboard/ShareList.tsx): barras horizontales con el peso de cada categoría. Reemplaza a las tortas del Power BI. Extraída de notas crédito el 2026-11-05 para usarla también en costo de PT (`shareLabel` cambia el texto "de las notas").
- [`lib/dashboard/`](../../lib/dashboard/): `format.ts` (formatos es-CO), `fetch.ts` (`readJsonPayload`, que detecta la sesión expirada), `options.ts` y `navigation.ts`.
- Las clases CSS conservan el prefijo `billing-*`. Un dashboard nuevo agrega solo sus estilos propios en `app/styles/<tema>.css`. Atención: `billing.css` oculta `.billing-table-panel` fuera de la vista de detalle y reordena las secciones con `order`; [`credit-notes.css`](../../app/styles/credit-notes.css) y [`product-cost.css`](../../app/styles/product-cost.css) lo compensan con su propio panel de tabla y `order: 0`.

## Estilos e identidad visual

La interfaz aplica el [manual de identidad web](../../docs/manual-identidad-web.md):

- [`app/globals.css`](../../app/globals.css) define los tokens (color, tipografía, espaciado, forma, movimiento) y la base; [`app/styles/`](../../app/styles/) contiene `login.css`, `portal.css`, `billing.css` y `credit-notes.css`, importados desde [`app/layout.tsx`](../../app/layout.tsx).
- Solo Montserrat (300/400/500/600), cargada con `next/font/google`; es necesario tener acceso a Google Fonts en el momento del build. Los titulares van en Montserrat 300 de gran volumen (`--text-display` hasta 64 px en login y portal; `--text-h1` hasta 48 px en el dashboard). Jost se retiró por decisión de Mercadeo (2026-10-27).
- Fondo blanco (`--color-bg`) por decisión de Mercadeo; navy para bloques de volumen (barra lateral, panel del login, cabecera del portal). Los neutros de interfaz son grises fríos (`--gray-100`, `--gray-200`); el crema solo se usa como texto sobre navy.
- El token `--black` existe para el logo monocromático y detalles; el texto de interfaz sigue en navy.
- Puntos de corte mobile-first: 640, 1024 y 1440 px. Las cuadrículas de KPIs y de análisis usan `@container` sobre `.billing-content`. La barra lateral del dashboard funciona como drawer por debajo de 1024 px.
- Logos recortados en `public/brand/firplak-wordmark-*.png` y `firplak-eslogan-*.png`. Los `firplak-es-*.png` originales (600×600 con margen) ya no se referencian.
- El monograma «Λ» es [`components/BrandPeak.tsx`](../../components/BrandPeak.tsx) (marca de agua) y [`app/icon.svg`](../../app/icon.svg) (favicon). Ambos se dibujaron a partir de la geometría del Brand Book; `pendiente` reemplazarlos por el SVG oficial.
- Los colores de Recharts salen de [`lib/brand.ts`](../../lib/brand.ts), que replica los tokens.
- Las filas de la tabla de documentos se abren con teclado (Enter/Espacio) y `Esc` cierra el panel de detalle y el menú lateral.

## Variables del frontend

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `REPORTING_API_URL`
- `REPORTING_API_TOKEN`

Las dos últimas son server-side y no deben tener prefijo `NEXT_PUBLIC_`.

## Descargas de los detalles (2026-11-11)

`Detalle de facturas` y `Detalle de entregas` tienen un botón **Descargar** que baja un `.xlsx` con los filtros aplicados (no los que están sin aplicar). Los proxies [`app/api/facturacion-diaria/export/route.ts`](../../app/api/facturacion-diaria/export/route.ts) y [`app/api/entregas/export/route.ts`](../../app/api/entregas/export/route.ts) usan [`lib/dashboard/xlsxExportProxy.ts`](../../lib/dashboard/xlsxExportProxy.ts) y reenvían la respuesta de la Reporting API en streaming. Las pestañas Todos / Facturación / Notas crédito del detalle de facturas filtran solo en pantalla; la descarga incluye ambos tipos de documento.
