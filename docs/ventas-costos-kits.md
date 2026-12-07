# Activación de Ventas y costos con kits

Informe nuevo en `/ventas-costos-kits`, independiente de Costo actual PT. La API consulta SAP bajo demanda; no requiere tabla de carga ni job. Rango máximo: 31 días.

## Estado comprobado

- Procedimiento `Planos_Symphony.dbo.SP_Consultar_Ventas_Costos_Kits` instalado y ejecutado por el desarrollador con la corrección de `TreeType = 'P'`.
- Del 1 al 7 de diciembre de 2026: 471 filas, 135 kits, cero pendientes y cero exclusiones; venta 569.464.737,95, costo 276.363.195,11 y diferencia 293.101.542,84. Tiempos SQL de 94–116 ms por llamada.
- Portal: lint y build correctos. API: compilación y 17 pruebas correctas, incluida la ruta HTTP real con token de prueba y sin conexión SQL. Núcleo SQL: 17 escenarios locales correctos.
- API y portal nuevos aún sin desplegar en producción. El [PR del portal #31](https://github.com/FirplakDesarrollador/Indicadores_Firplak/pull/31) y el [PR de API #13](https://github.com/Firplak/firplak-reporting-api/pull/13) están en borrador. Vercel generó la vista previa automática del portal con validación correcta; no se ha probado el login SQL del servicio ni una sesión real del portal. El entorno del agente no tiene URL/token de API ni configuración SQL; no se copiaron secretos.

Paquete preparado: `reporting-api-ventas-costos-kits-20261207-0054399.zip` (ubicación local: `_logs/kits-release/`). API commit `0054399`; incluye manifiesto y huellas verificadas, sin archivos de entorno. SHA-256: `7932ed0db6fcd8e25e79698c4c34edb969d3b744ad8aadea2697ef3ac995d72f`.

## 1. Actualizar la API en el servidor Windows

La entrega incluye el servicio completo, basado en `Firplak/firplak-reporting-api` actualizado a `e3360e0`, más el endpoint de kits. Incluye también las rutas existentes de inventario, VAB MP, facturación, entregas y demás informes. Revisar el commit y las huellas del manifiesto del paquete antes de reemplazar la versión instalada.

1. Identificar la carpeta y el servicio vigentes. Conservar un respaldo de su versión completa y registrar el método de reinicio habitual. No se asume el nombre del servicio ni de la carpeta del servidor.
2. Conservar la configuración real del servidor. El paquete **no incluye archivos `.env` ni tokens**; no sustituir la configuración existente.
3. Con el servicio detenido mediante el procedimiento habitual, copiar los archivos de aplicación del paquete a la carpeta vigente. El paquete ya contiene `dist/` compilado. Sincronizar dependencias desde esa carpeta:

   ```powershell
   npm ci --omit=dev --ignore-scripts --no-audit --no-fund
   ```

4. Confirmar que `REPORT_DB_NAME` apunta a `Planos_Symphony`. No se necesitan nuevas variables para el informe.
5. Verificar el acceso del login SQL del servicio: `EXECUTE` sobre el procedimiento y lectura de sus fuentes en `FIRPLAK_SA`, o el mecanismo de firma de módulos definido por DBA. El éxito con la cuenta administrativa del desarrollador no acredita esos permisos. No usar `db_owner` ni habilitar `TRUSTWORTHY` como solución.
6. Reiniciar el servicio habitual y comprobar `/health`. No ejecutar una segunda instancia en el mismo puerto.

Si se actualiza desde código en vez del paquete, instalar las dependencias de desarrollo y ejecutar `npm run build` antes del reinicio.

## 2. Probar el endpoint con datos reales

En una sesión del desarrollador con `REPORTING_API_TOKEN` disponible en el entorno, ejecutar el script incluido sin imprimir el token:

```powershell
& .\sql\ventas-costos-kits\05_validar_api.ps1 -BaseUrl 'https://api.firplak.com:8443'
```

La URL debe corresponder al servicio real de esta instalación. El script no carga `.env`; usar el mecanismo habitual del servidor para disponer del token en la sesión sin copiarlo al chat. Verifica factura 172779: una fila, dos componentes, costo 260.129,94 y diferencia 240.207,06. No ejecutar contra el proxy de Next.js, que requiere sesión Microsoft.

Probar además el periodo `fechaDesde=2026-12-01&fechaHasta=2026-12-07`, sus filtros y una segunda página. Comparar con SQL ejecutado al mismo tiempo, porque SAP puede recibir nuevos documentos después de la muestra de las 14:29. Revisar tiempos del rango máximo antes de ampliar el uso.

## 3. Publicar y habilitar el portal

1. Integrar el cambio revisado del frontend y desplegarlo con el flujo vigente de Vercel. Mantener `REPORTING_API_URL` y el token existentes; no se agregan variables.
2. Con sesión de administrador, abrir `/ventas-costos-kits` y consultar la factura 172779. Confirmar las tarjetas y desplegar sus dos componentes; comprobar que los componentes no cambian los totales.
3. Revisar el diseño en móvil y escritorio, búsqueda, filtros, paginación, recarga y mensajes de error.
4. En `/admin/permisos`, asignar el informe **Ventas y costos con kits** al cargo o usuarios acordados. Registrar el soporte requerido por la administración de permisos (correo o tarea de Planner, solicitante y aprobación). El catálogo ya incluye el slug `ventas-costos-kits`; no se necesita insertar registros a mano ni otra migración de Supabase.
5. Confirmar acceso con una cuenta autorizada y denegación con otra sin el informe. Los administradores tienen acceso por la regla existente.

Los destinatarios del permiso están pendientes de definir. No se han modificado permisos de usuarios en esta sesión.

## Diagnóstico

| Resultado | Comprobar |
|---|---|
| `/health` funciona y kits devuelve 404 | Servicio ejecutando una versión anterior de `dist/server.js`, ruta de IIS o reinicio pendiente |
| 401 en el backend | Token de la sesión y token del servicio; comprobar sin imprimirlos |
| 403 en el portal | Cargo/excepción del informe, soporte del cambio y sesión |
| 400 | Fechas válidas, máximo 31 días, filtros y tamaño de página |
| 502 | Logs del servicio: SP instalado en la base correcta, permisos del login SQL y timeout |
| Advertencia de filas excluidas | Cruces de cliente, dirección, subgrupo, vendedor, territorio y zona del query original |
| Costo o diferencia vacíos | Estado de revisión de la fila; no sustituir un costo desconocido por cero |

## Rollback

Retirar el acceso al nuevo informe y restaurar las versiones anteriores del frontend y del servicio, conservando la configuración real. El procedimiento puede quedar instalado sin consumidores. No modificar datos SAP ni eliminar tablas de otros informes. Verificar `/health` y los informes existentes después de restaurar.

Evidencia y reglas: [ficha del proyecto](../llm-wiki/proyectos/ventas-costos-kits.md), [SQL](../sql/ventas-costos-kits/03_consulta_plataforma.sql) y [prueba del periodo](../sql/ventas-costos-kits/04_validar_periodo.sql).
