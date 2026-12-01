---
status: active
updated: 2026-12-01
sources:
  - ../../README.md
  - ../../.env.example
  - ../../eslint.config.mjs
  - ../../tsconfig.json
  - https://github.com/Firplak/firplak-reporting-api/blob/main/README.md
  - ../../app/api/facturacion-diaria/route.ts
---

# Runbook operativo

## Desarrollo local

Frontend:

```powershell
npm install
npm run dev
```

La plantilla [`.env.example`](../../.env.example) enumera la configuración de autenticación del portal, Planner, Reporting API y Moldes. Los valores reales permanecen en `.env.local`, excluido de Git. Las variables públicas de autenticación usan `NEXT_PUBLIC_`; las claves de servicio y el token de la API permanecen en el servidor. El alias `SUPABASE_SERVICE_ROLE_KEY` se usa como fallback de Planner en [`lib/supabase.ts`](../../lib/supabase.ts); preferir `SUPABASE_PLANNER_SERVICE_ROLE_KEY` para identificar su proyecto.

### Validación local

Ejecutar `npm run lint` y `npm run build`. Antes de compilar, detener `npm run dev`: ambos procesos usan `.next` y pueden interferir, causando errores internos como `no direct app page entry found for /_not-found`. Reiniciar el servidor de desarrollo al terminar. El lint y TypeScript excluyen `reporting-api/`, que pertenece al repositorio independiente y debe validarse allí.

Un build correcto no verifica los datos remotos ni los permisos de una sesión. Para la validación funcional, iniciar sesión con Microsoft y comprobar los informes autorizados, las consultas de Moldes y el registro diario con una cuenta responsable. No guardar datos de prueba en producción.

Rollback de esta configuración: revertir el commit que modifica `eslint.config.mjs`, `tsconfig.json` y `.env.example`; no reemplazar `.env.local` ni los valores configurados en Vercel. Si reaparecen errores de archivos bajo `reporting-api/`, comprobar las exclusiones de ambos validadores.

Reporting API, si se ejecuta localmente, desde su repositorio separado:

```powershell
git clone https://github.com/Firplak/firplak-reporting-api.git
Set-Location firplak-reporting-api
npm install
npm run dev
```

## Despliegue de la API

1. Actualizar el checkout del repositorio [Firplak Reporting API](https://github.com/Firplak/firplak-reporting-api) en el servidor Windows.
2. Conservar el `.env` real del servidor; no reemplazarlo con `.env.example` sin volver a cargar secretos.
3. Confirmar `REPORT_DB_TABLE_SCHEMA=dbo` y `REPORT_DB_TABLE=Informe_ventas`.
4. Confirmar `REPORT_DELIVERIES_TABLE_SCHEMA=dbo` y `REPORT_DELIVERIES_TABLE=Informe_entregas`.
5. Ejecutar `npm install` si cambiaron dependencias.
6. Ejecutar `npm run build`.
7. Reiniciar el servicio que ejecuta `node dist/server.js`.
8. Probar `/health`, `/api/v1/facturacion-diaria` y `/api/v1/entregas` con el token sin imprimirlo.

## Diagnóstico rápido

| Síntoma | Causa probable | Comprobación |
|---|---|---|
| `ENOTFOUND api.firplak.com` | DNS local | Resolver el dominio desde el servidor y el PC cliente |
| `401` | Token distinto | Comparar el token sin imprimirlo |
| `502` inmediato | Tabla, columna o SQL inválido | Revisar consola de la Reporting API |
| Timeout de 15 s | Driver SQL con valor por defecto | Revisar `REPORT_DB_REQUEST_TIMEOUT_MS` |
| Timeout largo | Fuente sin índices o demasiadas filas | Ejecutar la consulta en SQL Server y revisar plan |

## Rollback

Conservar la versión anterior de `dist/` y del `.env`. Si el nuevo despliegue falla, detener el proceso, restaurar el `dist/` anterior y reiniciar. No borrar la tabla ni alterar datos de SAP como parte de un rollback de la API.
