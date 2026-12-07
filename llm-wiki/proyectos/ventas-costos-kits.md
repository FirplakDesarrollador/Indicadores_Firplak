---
status: implementado-pendiente-validacion
updated: 2026-12-07
sources:
  - ../../sql/ventas-costos-kits/00_diagnostico_factura.sql
  - ../../sql/ventas-costos-kits/01_validar_kit_factura.sql
  - ../../sql/ventas-costos-kits/02_consolidacion_kits.sql
  - ../../sql/ventas-costos-kits/test-consolidacion.mjs
  - ../../sql/ventas-costos-kits/03_consulta_plataforma.sql
  - ../../sql/ventas-costos-kits/04_validar_periodo.sql
  - ../../sql/ventas-costos-kits/05_validar_api.ps1
  - ../../components/VentasCostosKitsDashboard.tsx
  - ../../lib/ventas-costos-kits/types.ts
  - ../../app/api/ventas-costos-kits/route.ts
  - ../../lib/reports.ts
  - ../../docs/ventas-costos-kits.md
  - ../../sql/costo-actual-pt/01_informe_costo_pt.sql
  - https://help.sap.com/doc/089315d8d0f8475a9fc84fb919b501a3/10.0/en-US/SDKhelp/INV1.html
---

# Ventas y costos con kits: migración de consulta SAP

## Alcance y regla del proceso

El desarrollador aclaró el 2026-12-07 que el origen es una consulta de SAP, no un Power BI. El dueño del proceso, Juan Esteban Correa Mesa, indicó en un mensaje compartido por el desarrollador: el código del kit que tiene el precio también debe tener el costo para analizar el margen de contribución.

Se prepara como informe independiente de [Costo actual PT](../bi/costo-actual-pt.md). La consulta suministrada usa `OINV` + `INV1`, rango de `DocDate`, `Series <> '88'`, `CANCELED = 'N'` y `TAXONLY = 'N'`; mantiene las líneas con `LineTotal = 0`. Incluye vendedor, cliente, punto de venta, territorio, familia, cantidades, valor de venta y `GrossBuyPr`. La fuente original sigue siendo el mensaje del desarrollador; no se modifica.

El informe existente calcula una foto actual de costos de fabricación con `ITT1` y `OITW`. La consulta nueva parte del costo guardado en la factura. No deben intercambiarse sin una decisión explícita.

## Diseño propuesto

- Una fila comercial por kit facturado con su venta y el costo consolidado de sus componentes.
- Componentes consultables en el detalle para explicar el costo, sin volver a sumar su costo al total del informe.
- Artículos independientes conservan su venta y costo de línea.
- Consolidar por documento y ocurrencia de kit, nunca solo por código: el mismo kit puede aparecer varias veces en una factura.
- Usar las líneas históricas del documento; la lista de materiales actual puede haber cambiado desde la facturación.
- Verificar si el encabezado ya tiene costo antes de sumar componentes: no sumar ambas representaciones del mismo costo.
- Propuesta de indicadores: venta, costo consolidado, diferencia venta menos costo y porcentaje sobre venta, con porcentaje nulo cuando la venta sea cero.

La regla de ubicar precio y costo en el kit está confirmada por el mensaje del dueño. La identificación de sus componentes y la fórmula general están **pendientes** de validar. La expresión `Quantity * GrossBuyPr` es una base de conciliación, no una fórmula de kits validada para todos los casos. También están pendientes moneda, descuentos de cabecera y si se requieren otros costos variables antes de llamar al resultado «margen de contribución».

## Primera muestra recibida (2026-12-07)

Resultado de diagnóstico aportado por el desarrollador: `DocEntry = 170228`, factura `172779`, serie `310`, fecha `2026-12-07`, no cancelada. Kit `VROP05-0007-000-0300`, cantidad 1, venta `500.337,00`, `GrossBuyPr = 260.129,94` y costo extendido `260.129,94`. Componentes `VROP03-0003-000-0100` y `VROP02-0006-000-0300`, ambos con cantidad 1, venta 0 y `GrossBuyPr = 0`.

En esta muestra el encabezado **ya contiene el costo**. Debe conservarse: reemplazarlo por la suma de `GrossBuyPr` de los componentes daría incorrectamente cero. La diferencia venta menos costo es `240.207,06`, equivalente al `48,01 %` de la venta, antes de cualquier ajuste adicional. No generalizar esta distribución a todas las facturas ni inferir el costo de inventario de los componentes por su `GrossBuyPr = 0`.

El adjunto de metadatos confirma que `INV1` tiene `LineNum`, `VisOrder`, `TreeType`, `PrntLnNum`, `Currency`, `Rate`, `TaxOnly`, `StockPrice` y `StockSum`. La [validación específica](../../sql/ventas-costos-kits/01_validar_kit_factura.sql) fue ejecutada por el desarrollador: línea 0, kit `TreeType = 'S'`; líneas 1 y 2, componentes `TreeType = 'I'`; `VisOrder` coincide con `LineNum` y `PrntLnNum = NULL` en las tres. El kit tiene `Currency = '$'`, `Rate = 0` y `StockPrice = 260.129,94`, pero `StockSum = 0`. Los componentes tienen `Currency = NULL`, `Rate = 0`, `StockPrice = 0` y `StockSum = 0`. No usar `StockSum` para sustituir el costo de esta muestra ni multiplicar el costo por `Rate = 0`.

## Prototipo SQL de consolidación

El desarrollador ejecutó [02_consolidacion_kits.sql](../../sql/ventas-costos-kits/02_consolidacion_kits.sql) con la factura de la muestra. Resultado confirmado: una fila comercial con venta `500.337,00`, costo `260.129,94`, diferencia `240.207,06`, porcentaje `48,009053`, 2 componentes, estado `COSTO EN ENCABEZADO` y `RequiereRevision = 0`. El segundo resultado asocia ambas líneas a `LineaKit = 0`, `LineaInforme = 0` y `SoloDetalle = 1`. Con `@DocEntry = NULL` consulta el rango indicado. Conserva los filtros de cabecera del query original y `TaxOnly = 'N'` en las filas comerciales; mantiene todas las líneas durante la identificación para que una línea excluida no una bloques distintos.

La asociación por orden es una **hipótesis para el resto de facturas**: cada bloque de componentes `I` consecutivos se asocia al encabezado `S` inmediatamente anterior, por documento y posición, únicamente si `PrntLnNum` es nulo. Cualquier otra línea corta el bloque. Un parentesco explícito no validado deja el componente como caso pendiente. No se agrupa por código de artículo ni entre documentos.

Reglas implementadas en el prototipo:

- Encabezado con costo y componentes sin costo: conservar el encabezado, como en la muestra.
- Líneas `N` y `P` independientes: conservar `Quantity * GrossBuyPr` como costo facturado; no explotar su lista de producción ni tratarlas como kits de venta `S`. Una diferencia negativa no convierte la fila en pendiente.
- Encabezado con costo cero y componentes con costo: proponer la suma, marcada `REVISAR COSTO DESDE COMPONENTES`; esta distribución aún no tiene muestra real.
- Costo en ambas representaciones, venta en componentes, datos incompletos, tipo no reconocido o estructura ambigua: costo consolidado y margen nulos, con estado para revisión.
- Componentes asociados: solo detalle, no filas adicionales de los indicadores. El detalle conserva el costo original; no sumarlo otra vez.
- El porcentaje es diferencia venta menos costo sobre venta; venta cero produce porcentaje nulo. No aplica descuentos adicionales ni interpreta otros costos variables.

El prototipo devuelve dos resultados: filas comerciales y trazabilidad de líneas. Es el núcleo financiero probado con la muestra. El procedimiento de plataforma que se describe abajo agrega dimensiones, filtros y paginación.

Validación local: `node sql/ventas-costos-kits/test-consolidacion.mjs`, 17 escenarios correctos tras corregir `P`. Ejecuta el bloque relacional del SQL del prototipo en SQLite, adaptando solo tablas temporales, `SELECT INTO` e `ISNULL`. Además de los 12 casos iniciales, cubre `P` con costo, diferencia negativa, frontera de kit, costo nulo y accesorio `N` independiente en el mismo documento. **No sustituye** verificar la sintaxis T-SQL, sus tipos decimales ni conciliar datos del periodo en SQL Server.

## Validación preparada

El desarrollador ejecutó los diagnósticos, el prototipo y el procedimiento completo con dimensiones. La factura 172779 está confirmada en las tres etapas. Siguiente validación: ampliar el rango para revisar estados pendientes y tiempos, y probar con el login de la API.

### Procedimiento completo: muestra confirmada

Resultado compartido por el desarrollador: `total = 1`, `pending = 0`, `kits = 1`, `sales = 500337`, `cost = 260129.94`, `difference = 240207.06` y `excludedByDimensions = 0`. Una fila comercial y exactamente dos componentes asociados a la línea 0. Las dimensiones comerciales también fueron devueltas: no hubo pérdida por los cruces del query original. Esto confirma instalación y ejecución del SP en la conexión usada por el desarrollador; no verifica aún acceso del login de la API ni rendimiento del periodo.

Preparados [04_validar_periodo.sql](../../sql/ventas-costos-kits/04_validar_periodo.sql), que consulta del 1 al 7 de diciembre de 2026 con todos/pendientes/confirmados y muestra tiempos, y [05_validar_api.ps1](../../sql/ventas-costos-kits/05_validar_api.ps1), que comprueba el contrato y la muestra después de publicar la API sin leer archivos `.env` ni imprimir tokens. El primero ya fue ejecutado con la versión anterior: resultados y corrección abajo. La prueba de API sigue pendiente.

### Periodo del 1 al 7 de diciembre: hallazgo y corrección P

El desarrollador compartió el resultado anterior a esta corrección: 471 filas comerciales, 203 pendientes, 135 kits y cero exclusiones por dimensiones. El filtro confirmados devolvió 268 filas; sus subtotales coincidieron con el filtro todos: venta `179.458.149,29`, costo `92.093.818,89` y diferencia `87.364.330,40`. Esos valores son **subtotales de 268 filas**, no totales del periodo completo. El filtro pendientes devolvió 203 filas y tarjetas en cero, como se diseñó.

Las diez filas visibles de pendientes eran `TreeType = 'P'`, con costo facturado, `PrntLnNum = NULL` y sin componentes. La clasificación inicial, que aceptaba solo `N/S/I`, las marcó incorrectamente `TIPO DE ARBOL PENDIENTE`. La [referencia oficial de INV1](https://help.sap.com/doc/089315d8d0f8475a9fc84fb919b501a3/10.0/en-US/SDKhelp/INV1.html) identifica `P` como Production; `S` es Sales e `I`, Sales BOM Component. El tipo de lista no requiere excluir el costo histórico ya guardado en la línea de factura.

Corregidos el núcleo `02` y el procedimiento generado `03` para aceptar `P` como artículo con su costo facturado. No se habilitan automáticamente otros tipos (`A/T`) ni se modifica la asociación de componentes de `S`. Se mantienen alertas por datos nulos y estructura ambigua. Ejemplo verificado en la salida del desarrollador: venta `102.857` y costo `108.000` produce diferencia `-5.143`; esta pérdida no es un fallo estructural ni debe quedar fuera de los indicadores por ser negativa.

En la primera salida no se recibió el conjunto completo de las 203 pendientes ni los mensajes de tiempo. La ejecución corregida posterior resolvió los pendientes y aportó tiempos, como se registra abajo.

### Periodo corregido: ejecución confirmada

Fuente: archivo local `EJECUCION 04.rpt`, aportado por el desarrollador (no versionado, original sin modificar), finalizado el `2026-12-07T14:29:24.3446122-05:00`. Corresponde a las tres llamadas de [04_validar_periodo.sql](../../sql/ventas-costos-kits/04_validar_periodo.sql), rango del 1 al 7 de diciembre de 2026.

| Filtro | Filas | Pendientes | Kits | Venta | Costo | Diferencia | Exclusiones por dimensiones |
|---|---:|---:|---:|---:|---:|---:|---:|
| Todos | 471 | 0 | 135 | 569.464.737,95 | 276.363.195,11 | 293.101.542,84 | 0 |
| Pendientes | 0 | 0 | 0 | 0,00 | 0,00 | 0,00 | 0 |
| Confirmados | 471 | 0 | 135 | 569.464.737,95 | 276.363.195,11 | 293.101.542,84 | 0 |

Se conservaron las 471 filas y los 135 kits; las 203 pendientes iniciales quedaron resueltas tras habilitar `P`. Los totales coinciden entre todos y confirmados. Los tiempos finales de cada llamada fueron CPU/transcurrido: todos `110/102 ms`, pendientes `78/116 ms`, confirmados `94/94 ms`. Son tiempos del SP en esta ejecución, no latencia HTTP ni prueba de concurrencia o del máximo de 31 días.

No aparecen errores de ejecución en el archivo. Hay tres advertencias de eliminación de NULL en agregados; el SQL usa expresiones con NULL en sus agregaciones y ventanas. No se deshabilitaron advertencias ni se alteró el cálculo para ocultarlas. El rango probado respalda mantener la consulta bajo demanda; acceso del login de API y validación de extremo a extremo siguen pendientes.

Antes de activar el informe, conciliar kit simple, dos ocurrencias del mismo kit, artículo independiente, líneas con venta cero, encabezado con costo y factura cancelada. Comprobar que la venta y el costo total no se dupliquen al desplegar los componentes.

## Integración preparada (2026-12-07)

- [Procedimiento completo](../../sql/ventas-costos-kits/03_consulta_plataforma.sql): `Planos_Symphony.dbo.SP_Consultar_Ventas_Costos_Kits`, generado desde el núcleo mediante [build-procedure.mjs](../../sql/ventas-costos-kits/build-procedure.mjs). Consulta `FIRPLAK_SA` con nombres de tres partes; solo lee SAP. Devuelve resumen, página comercial y componentes de esa página. No instala jobs ni modifica datos SAP.
- Conserva las dimensiones comerciales y los `INNER JOIN` del query original. Los cruces se aplican después de asociar kits. `excludedByDimensions` cuenta las filas comerciales excluidas por esos cruces, antes de filtros de texto/tipo/estado. Un índice único temporal detiene la consulta si un catálogo duplica una fila comercial.
- Primera versión bajo demanda, con rango máximo de 31 días y página de hasta 100 filas. Es una excepción al patrón de tabla preparada de [ADR-001](../decisions/ADR-001-reporting-table.md). El rango del 1 al 7 de diciembre se ejecutó en 94–116 ms por llamada SQL; falta validar la API, el rango máximo y la concurrencia. Si los tiempos o carga no resultan aceptables, materializar el resultado en una tabla de reportes.
- Endpoint en la copia local del repositorio vecino `../reporting-api`: `src/ventas-costos-kits.ts`, integración autenticada en `src/server.ts` y pruebas en `tests/ventas-costos-kits.test.mjs`. No publicado ni desplegado. Usa la conexión `REPORT_DB_NAME` y token existentes; no agrega variables ni credenciales.
- [Proxy del portal](../../app/api/ventas-costos-kits/route.ts): `/api/ventas-costos-kits`, reenvía solo parámetros del contrato y mantiene el token en el servidor.
- [Dashboard](../../components/VentasCostosKitsDashboard.tsx): `/ventas-costos-kits`, fechas, factura, búsqueda comercial, filtro kits/artículos y confirmados/pendientes, tabla paginada y componentes desplegables. Abre en el mes actual según Bogotá. Estilos responsive en módulo CSS; revisión visual con sesión real **pendiente**.
- [Catálogo](../../lib/reports.ts): área Contabilidad y finanzas, permiso `ventas-costos-kits`. El middleware existente protege tanto la página como el proxy. Asignación real en `/admin/permisos`: **pendiente**.

### Contrato

`GET /api/v1/ventas-costos-kits`, mismo Bearer token de la Reporting API.

| Parámetro | Regla |
|---|---|
| `fechaDesde`, `fechaHasta` | Obligatorios, fechas reales AAAA-MM-DD, máximo 31 días inclusivos |
| `docNum` | Número de factura opcional; si se repite entre series se incluyen todas, identificadas por DocEntry |
| `buscar` | Texto literal de hasta 100 caracteres en código, descripción y dimensiones comerciales |
| `tipo` | `todos`, `kits`, `articulos` |
| `revision` | `todos`, `pendientes`, `confirmados` |
| `page`, `pageSize` | Página desde 1; tamaño por defecto 50, máximo 100 |

Respuesta tipada en [types.ts](../../lib/ventas-costos-kits/types.ts): `rows` (cada fila incluye `components` por documento y ocurrencia), `summary`, `pagination`, `period`, `source` y `updatedAt` (hora de consulta, no fecha de una carga). `summary` suma exclusivamente filas confirmadas. `pending` mantiene el número de filas por revisar. Una fila pendiente puede tener costo propuesto, pero el endpoint devuelve diferencia y porcentaje nulos; el dashboard los muestra como raya y marca el costo «Por validar». Los componentes originales nunca se vuelven a sumar en la API.

### Validación local y activación pendiente

- `npm run lint`, TypeScript y `npm run build` del portal: correctos; las dos rutas nuevas aparecen en el build.
- Reporting API: compilación correcta; 17 pruebas del informe (16 de filtros/contrato y una HTTP real de autenticación/validación) y 21 en la batería completa, incluidas las 4 del refresco comercial existente. El proceso HTTP usa un puerto aislado, un token aleatorio de prueba y una ruta de configuración inexistente: no consulta SQL ni carga archivos de secretos. Inicialmente se compiló a una salida aislada; para la entrega se compiló también el `dist/` de la copia local del repositorio API, sin servicio local activo ni modificación de producción.
- Núcleo relacional: 17 escenarios correctos en SQLite tras corregir `P`; la muestra inicial del prototipo fue además ejecutada y confirmada en SQL Server por el desarrollador.
- El SP completo corregido quedó instalado y el desarrollador confirmó la factura 172779 y el rango del 1 al 7 de diciembre: 471 filas, cero pendientes y 94–116 ms por llamada. Prueba del login de API, comparación independiente con SAP del total del periodo, rango máximo, concurrencia, prueba integral y revisión visual autenticada **pendientes**. No hay despliegue ni PR en esta sesión.

Instalación de `03` corregido y ejecución de `04`: confirmadas. Siguiente paso: verificar acceso del login de API (`EXECUTE` y lectura de fuentes, o un módulo firmado por DBA). No habilitar `TRUSTWORTHY` ni ampliar credenciales de SAP. Tras publicar la API, ejecutar `05_validar_api.ps1`, desplegar el frontend y asignar el permiso a los usuarios acordados. El chequeo final es abrir `/ventas-costos-kits` con sesión autorizada y comprobar la factura y sus componentes.

### Diagnóstico y rollback

- `400`: fechas, rango o filtros inválidos. `401`: token de la API. `403`: permiso del portal. `502`: revisar instalación del SP, permisos de las fuentes, columnas y timeout en logs de la API. No exponer mensajes SQL internos al navegador.
- Si el índice único temporal falla, un catálogo multiplicó filas: revisar sus claves antes de publicar cifras. Si `excludedByDimensions > 0`, revisar los cruces del query original (cliente, subgrupo, dirección, vendedor, territorio y zona).
- Rollback: retirar permiso `ventas-costos-kits` y restaurar versiones anteriores de frontend/API. El SP puede quedar sin consumidores; eliminarlo solo tras revisar dependencias. El script de instalación crea/actualiza ese procedimiento en Planos_Symphony, pero no cambia SAP. No hay datos persistentes de reporte ni job que revertir.

## Entrega y activación

Pasos concretos de instalación del paquete, prueba real de API, publicación del portal, permisos, diagnóstico y rollback en [el runbook](../../docs/ventas-costos-kits.md). Se preparan ramas `proyecto/ventas-costos-kits` en ambos repositorios. No hay credenciales SQL ni URL/token de API disponibles en el entorno del agente; tampoco un servicio local activo. La prueba SQL real de la API no se puede realizar desde esta sesión. Los destinatarios del permiso aún no están definidos; se consultaron al desarrollador y no se asignó acceso a nadie.

- [PR del portal #31](https://github.com/FirplakDesarrollador/Indicadores_Firplak/pull/31), en borrador; commit de implementación `6c020b6`. Vercel generó vista previa automáticamente y reportó `SUCCESS` para ese commit; esto no verifica una sesión autenticada ni la nueva API real.
- [PR de API #13](https://github.com/Firplak/firplak-reporting-api/pull/13), en borrador; commit `0054399`. Compilación y 21 pruebas locales correctas. No se unió a main ni se actualizó el servidor.
- Paquete local de entrega, no versionado: `_logs/kits-release/reporting-api-ventas-costos-kits-20261207-0054399.zip`, con `dist/`, dependencias bloqueadas, pruebas, SQL, runbook y `VERSION.json`. Excluye archivos de entorno. SHA-256 `7932ed0db6fcd8e25e79698c4c34edb969d3b744ad8aadea2697ef3ac995d72f`; 29 huellas internas verificadas y las 21 rutas de la base conservadas (22 actuales).
- Los PR siguen pendientes de revisión. Falta instalar la API en el servidor y ejecutar `05_validar_api.ps1` con el entorno real. La vista previa automática no reemplaza el despliegue de producción ni la prueba final con permisos.
