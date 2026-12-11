# API: semáforo de producción — 2026-12-10

Paquete compilado completo de la API sincronizada, commit `f455a42`: integra `origin/main` (`e3360e0`), los cambios locales de kits (`0054399`) y `origin/deploy/2026-12-10` (`987e708`). Incluye el semáforo y la descarga Excel, junto con los demás informes actuales, incluido ventas y costos con kits. Se conservan la base publicada `f45f6a1` y los cambios de despliegue del 10 de diciembre; VERSION.json identifica todas las rutas. No es un parche de un único archivo ni despliega el portal Next.js.

## Instalación

1. Identificar la carpeta y el servicio existentes de la Reporting API. Respaldar su `dist/`, `package.json` y `package-lock.json` antes de sustituirlos. Conservar la configuración real del servidor; este ZIP no contiene archivos `.env` ni credenciales.
2. Detener el servicio existente. Extraer el ZIP en una carpeta temporal y copiar `dist/`, `package.json` y `package-lock.json` a la carpeta de la API, sin crear un nivel adicional. Conservar las demás carpetas operativas. No es necesario compilar en el servidor.
3. Si las dependencias instaladas no corresponden al lockfile del paquete, o es una instalación nueva, ejecutar `npm ci --omit=dev` en la carpeta de la API antes de reiniciar. No se incluyen `node_modules`.
4. Confirmar que `REPORT_DB_NAME` apunta a la base que contiene el reporte (en este proyecto, `Planos_Symphony`). El semáforo usa por defecto `REPORT_SEMAFORO_TABLE_SCHEMA=dbo` y `REPORT_SEMAFORO_TABLE=Informe_semaforo_produccion`. Usa la conexión SQL y `REPORTING_API_TOKEN` existentes; no requiere un token nuevo.
5. El usuario SQL de la API necesita SELECT sobre `dbo.Informe_semaforo_produccion`. Confirmar que la tabla existe y el job la carga. Los scripts de `sql/semaforo-produccion/` son una copia de referencia del estado actual; no se ejecutan automáticamente. Si ya se aplicaron para conciliar 3.133 OP, no es necesario repetirlos por instalar este ZIP. No recrear el job existente ni activar la sección opcional que cambia `dbo.SEMAFORO`.
6. Reiniciar el servicio existente y comprobar `/health`, JSON y Excel. Desde PowerShell, en la carpeta donde se extrajo el ZIP:

```powershell
.\VERIFICAR-SEMAFORO.ps1 -BaseUrl 'http://127.0.0.1:8090'
```

Cambiar la URL/puerto si el servicio instalado usa otro. El script pide el token con entrada oculta, muestra cantidad de OP y fecha de carga y descarga un Excel completo en `validacion-semaforo/`. No imprime el token ni desactiva la verificación TLS. Abrir el archivo y comprobar filtros contra el portal cuando este se publique.

## Rutas

- `GET /api/v1/semaforo-produccion`: datos, resumen, filtros, paginación y corte.
- `GET /api/v1/semaforo-produccion/export`: Excel con los mismos filtros, sin limitarse a la página visible.

Ambas requieren `Authorization: Bearer <token existente>`.

## Validación del paquete

TypeScript compilado de nuevo desde el código local. Pruebas aisladas de la API, incluidas `/health` y autenticación del JSON/Excel del semáforo, ejecutadas sin conexión SQL ni credenciales reales. VERSION.json registra resultados y huellas SHA-256; el archivo SHA256SUMS.json permite verificar todos los demás archivos del ZIP. Estas pruebas no demuestran respuesta 200 con datos en el servidor ni validan L1/L4, aplazadas por el desarrollador.

## Diagnóstico y rollback

- 404 en semáforo: revisar que el servicio ejecuta el `dist/server.js` del paquete, en la carpeta y puerto correctos, y reiniciarlo.
- 401: revisar que portal/prueba usan el token ya configurado, sin exponerlo en logs ni comandos.
- 502: revisar el log del servicio, conexión SQL, SELECT del usuario y existencia de la tabla. No desactivar la autenticación ni la verificación TLS.
- Corte ausente o antiguo: revisar el job y `dbo.Cargas_Log` con `Proceso = N'Informe_semaforo_produccion'`.
- Rollback: detener el mismo servicio, restaurar `dist/`, package.json/lockfile del respaldo y dependencias si cambiaron; conservar la configuración real y reiniciar. Instalar este ZIP no modifica tablas, SP ni jobs.

## Actualizaci?n de Estados Financieros incluida

Tambi?n incorpora `POST /api/v1/estados-financieros/actualizar` y `GET /api/v1/estados-financieros/actualizacion`, procedentes de la rama remota de despliegue del 10 de diciembre. La cola, los permisos EXECUTE y el job se instalan manualmente con `sql/estados-financieros/05_actualizacion_desde_app.sql`, incluido desde el main actual del portal (`87e7e37`). Si ya se aplic?, verificarlo antes de repetirlo. No es un requisito para consultar el sem?foro y no se ejecuta autom?ticamente al instalar la API. Sin esa instalaci?n SQL, la actualizaci?n financiera no estar? operativa aunque las rutas existan.
