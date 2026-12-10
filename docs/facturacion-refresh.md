# Actualización comercial bajo demanda

Implementación preparada el 2026-11-30. **Activación y validación en SQL Server pendientes.**

## Paquete para subir al servidor (2026-11-30)

Archivo vigente: `reporting-api-facturacion-refresh-20261130-sincronizada.zip`, disponible en la raíz del portal y en el repositorio vecino `reporting-api`. Parte de la versión publicada `origin/deploy/2026-11-30` (`f45f6a1`), integra `origin/main` (`af91a90`) y conserva el refresco de facturación. Incluye la API compilada en `dist/`, código fuente, pruebas, `package.json`, lockfile, `.env.example`, SQL de instalación, instrucciones y manifiestos de versión y SHA-256. No contiene `.env`, `.env.local`, tokens ni `node_modules`.

**El ZIP anterior `reporting-api-facturacion-refresh-20261130.zip` queda obsoleto:** partía de `deploy/2026-11-24` y no incluía los cambios del consolidado comercial ya publicados. Se conserva como respaldo; no usarlo para actualizar el servidor.

Respaldar el `dist/` del servidor y extraer el contenido en la carpeta de la API, conservando su `.env` real. No requiere compilar en el servidor; si es una instalación nueva, instalar dependencias con `npm ci --omit=dev`. Instalar SQL y coordinar los jobs según los pasos siguientes antes de activar las variables y reiniciar el servicio. El ZIP de la API no despliega el frontend.

El portal muestra un único mensaje compacto debajo del título: **Datos actualizados: fecha y hora (Colombia)**, con segundos en `America/Bogota` (UTC−5). Usa la carga más antigua entre facturación y entregas para representar ambas fuentes; cada detalle usa su fuente correspondiente. No muestra tarjetas ni la hora de consulta. Si falta `loadedAt` válido en alguna fuente, indica que la hora no está disponible; durante la petición muestra **Actualizando datos…** y si falla indica que no fue posible verificarla.

### Si no aparece en localhost

`npm start` sirve la última compilación de `.next/`; no incorpora cambios nuevos de los archivos fuente. Durante el desarrollo, ejecutar `npm run dev` desde este repositorio y abrir `http://localhost:3000/facturacion-diaria`. Si se necesita usar `npm start`, ejecutar primero `npm run build` y reiniciar. No mantener dos servidores sobre el mismo puerto ni sobre el mismo directorio `.next`.

Diagnóstico del 2026-11-30: localhost:3000 servía una compilación del 24 de noviembre sin `DataFreshnessStatus`; se verificó que su manifiesto coincidía con el del proyecto y se reinició ese servidor en modo `next dev`, puerto 3000. El ZIP de la API y el despliegue publicado son independientes de este ajuste local.

## Comportamiento

Cada consulta autenticada de facturación o entregas y cada descarga de esos informes espera el refresco de su tabla antes de consultar. La API comparte una promesa por reporte dentro del proceso; SQL serializa las cargas entre procesos con `sp_getapplock` y comprueba la vigencia después de adquirir el bloqueo. La vigencia predeterminada es de 60 segundos, medida desde la última carga exitosa, en UTC. No hay polling del navegador: la actualización ocurre por petición (abrir, filtrar, paginar o pulsar **Actualizar**).

El refresco llama a los SP existentes en modo `INCREMENTAL`, con `@DiasAtras = 1`; conserva sus reglas y la ventana de detección de modificaciones. La carga y el registro de `LoadedAt` forman una transacción. Si falla, la API responde con su error genérico 502 y permite reintentar; no presenta una carga fallida como actualizada. El rollback exterior puede revertir también la entrada de `Cargas_Log` de esa ejecución: consultar el log del servicio para errores.

`updatedAt` conserva la hora de consulta; `loadedAt` trae la última carga exitosa o `null` cuando el mecanismo está desactivado. La pantalla muestra ambas horas y no inventa una fecha de carga con APIs anteriores. Ventas y entregas tienen fechas y transacciones independientes: no constituyen una foto simultánea de SAP. Los SP conservan sus consultas de origen, incluidos los `NOLOCK` existentes.

## Instalación

1. Respaldar `dist/`, la configuración del servicio y los comandos de todos los pasos SQL Agent que llamen a los dos SP. No copiar secretos al repositorio.
2. Revisar en el servidor la definición y parámetros reales de `SP_Generar_Informe_Ventas` y `SP_Generar_Informe_Entregas`: ambos deben aceptar `@Modo` y `@DiasAtras`, propagar errores con `THROW` y no hacer un `COMMIT` de la transacción exterior. La versión local de entregas es compatible; falta verificar la versión instalada de ventas y entregas.
3. Ejecutar [`02_refresh_bajo_demanda.sql`](../sql/facturacion-diaria/02_refresh_bajo_demanda.sql) en `Planos_Symphony`. El script crea una tabla de estado y tres SP coordinadores; no cambia los SP de negocio ni ejecuta cargas.
4. Cambiar **todos** los pasos inventariados al final del script para usar `sp_Cargar_Ventas_Coordinado` o `sp_Cargar_Entregas_Coordinado`. Conservar base, `@Modo`, `@DiasAtras` y horarios. Aplicar lo mismo a llamadas manuales. Detener o esperar las ejecuciones que ya estuvieran en curso antes de habilitar el mecanismo. Las llamadas directas a los SP originales no toman el bloqueo y podrían superponerse.
5. Confirmar la cuenta SQL del servicio y otorgarle únicamente `EXECUTE` sobre `dbo.sp_Refrescar_Informe_Comercial` (ejemplo comentado al final del SQL). Verificar con esa cuenta la cadena de propiedad hacia los SP existentes y sus fuentes. No otorgar permisos generales de escritura ni `db_owner`.
6. Desplegar el código de Reporting API (`src/report-refresh.ts`, cambios en `src/server.ts`, `src/types.ts`, `.env.example` y `tests/report-refresh.test.mjs`) y compilar con `npm run build`. Agregar al entorno del servicio:

   ```env
   REPORT_COMMERCIAL_REFRESH_ENABLED=true
   REPORT_COMMERCIAL_REFRESH_SECONDS=60
   ```

   El código conserva el funcionamiento anterior si no está habilitado. No se debe activar antes de coordinar los jobs.
7. Reiniciar el servicio y desplegar el frontend. No cambian sus variables de entorno ni dependencias.

## Validación antes de activar para usuarios

- Medir duración de las cargas incrementales y de la consulta con la cuenta de la API. Deben caber juntas en los 60 segundos del proxy; el bloqueo espera hasta 15 segundos y las consultas conservan `REPORT_DB_REQUEST_TIMEOUT_MS`. Si no caben con margen, dejar desactivado y optimizar la carga antes de activar. Revisar también el límite del hosting/IIS; no aumentar solo el timeout de SQL.
- Con el entorno habilitado, consultar facturación y entregas: `loadedAt` debe ser una fecha UTC válida. Comparar totales antes/después con las mismas reglas de negocio.
- Lanzar varias consultas simultáneas desde dos procesos API. Debe ocurrir una carga por tabla, y todas las respuestas deben compartir su `loadedAt` dentro de los 60 segundos.
- Repetir antes y después de vencer los 60 segundos: dentro de la vigencia se conserva `loadedAt`; después, avanza. Reiniciar la API no debe perder la vigencia guardada en SQL.
- Probar simultáneamente un job coordinado y una consulta: no deben ejecutar dos cargas de la misma tabla a la vez. Un job mantiene el modo y ventana originales y fuerza su carga programada.
- En un entorno de pruebas, provocar un error del SP: debe devolver 502, conservar la tabla/fecha anteriores y liberar el bloqueo para el siguiente intento.
- Verificar `/health`, filtro de empresa, detalle, paginación y descargas; comprobar que las respuestas 401 no ejecutan cargas.

Pruebas locales de API: `npm run build` y `node --test tests/report-refresh.test.mjs`. Cubren agrupación de peticiones simultáneas, independencia de tablas, limpieza tras error, modo desactivado y validación de vigencia; no reemplazan las pruebas contra SQL Server.

## Diagnóstico y rollback

- **Error 2812 seguido de 229 (reportado el 2026-11-30):** inicialmente no se resolvía `dbo.sp_Refrescar_Informe_Comercial`; las últimas entradas ya encuentran el SP en `Planos_Symphony` pero deniegan `EXECUTE`. Con una cuenta administradora, confirmar el usuario de base de datos de la API y ejecutar `GRANT EXECUTE ON OBJECT::dbo.sp_Refrescar_Informe_Comercial TO [informes];` si ese usuario es `informes`. En el script de instalación el ejemplo de `GRANT` está comentado y no concede permisos por sí solo. Volver a consultar la pantalla después de otorgarlo; no requiere recompilar la API. Resolución efectiva pendiente de verificar en el servidor.

- **502:** revisar el log del servicio (permiso `EXECUTE`, SP ausente, duración, deadlock o espera del bloqueo); consultar `dbo.Informe_comercial_refresh` y `dbo.Cargas_Log`. `LoadedAt` solo se actualiza tras una carga exitosa.
- **Datos viejos con 200:** comprobar que la variable esté habilitada, que `loadedAt` avance y que la ventana incremental del SP detecte ese documento. Las cargas nocturnas completas siguen siendo necesarias.
- **Rollback:** poner `REPORT_COMMERCIAL_REFRESH_ENABLED=false` y reiniciar la API; el frontend conserva compatibilidad. Los jobs pueden seguir usando los wrappers. Si se retira también SQL, esperar las cargas en curso, restaurar primero todos los comandos de jobs respaldados y luego retirar los SP nuevos y la tabla de estado. No borrar ni reconstruir `Informe_ventas`/`Informe_entregas` ni modificar SAP.
