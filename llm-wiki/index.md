---
status: active
updated: 2026-12-29
sources:
  - ../README.md
  - ../package.json
  - https://github.com/Firplak/firplak-reporting-api
---

# Índice de la wiki

## Propósito

Indicadores Firplak es un portal interno que presenta indicadores comerciales. El frontend está construido con Next.js y consulta una API Node.js separada, instalada cerca de SQL Server. La fuente operativa de facturación es la tabla `[Planos_Symphony].[dbo].[Informe_ventas]`.

## Mapa del sistema

```text
Usuario
  │ Microsoft 365 / Supabase Auth
  ▼
Next.js (localhost:3000 o Vercel)
  │ /api/facturacion-diaria + /api/entregas + REPORTING_API_TOKEN
  ▼ HTTPS
Firplak Reporting API (repositorio separado, Windows / IIS)
  │ mssql, paginación y resúmenes
  ▼
Planos_Symphony.dbo.Informe_ventas
  ▲
SP o proceso de actualización periódica
```

## Páginas

### Arquitectura

- [Visión general](architecture/system-overview.md): componentes, límites de confianza y flujo de extremo a extremo.
- [Flujo de datos](architecture/data-flow.md): contrato de facturación, mapeo de columnas y rendimiento.

### Componentes

- [Frontend](components/frontend.md): rutas Next.js, autenticación y dashboard.
- [Reporting API](components/reporting-api.md): endpoints, consultas, configuración y despliegue.

### Operación

- [Runbook](operations/runbook.md): desarrollo local, despliegue y diagnóstico.
- [Seguridad](concepts/security-and-secrets.md): límites de secretos, autenticación y permisos por cargo con historial y soporte de cada cambio.

### Diseño

- [Manual de identidad web](../docs/manual-identidad-web.md) (borrador v0.3, basado en el Manual de marca v1-030726 y las decisiones de Mercadeo): tokens, tipografía, responsive, componentes y accesibilidad derivados del Brand Book. Aplicado al portal, al login y al dashboard (ver [Frontend](components/frontend.md#estilos-e-identidad-visual)).

### Migración de BI

- Proceso con IA en 8 fases (inventario, análisis, tabla y SP incremental, contrato, endpoint, dashboard, conciliación, despliegue) definido en las skills de [`.claude/skills/`](../.claude/skills/): [`migrar-bi`](../.claude/skills/migrar-bi/SKILL.md) coordina y [`analizar-bi`](../.claude/skills/analizar-bi/SKILL.md), [`crear-tabla-incremental`](../.claude/skills/crear-tabla-incremental/SKILL.md), [`crear-endpoint`](../.claude/skills/crear-endpoint/SKILL.md) y [`crear-dashboard`](../.claude/skills/crear-dashboard/SKILL.md) ejecutan cada fase.
- Cada BI migrado tiene su ficha en `llm-wiki/bi/<slug>.md` ([plantilla](../.claude/skills/analizar-bi/plantilla-ficha-bi.md)). Fichas:
  - [Notas crédito](bi/notas-credito.md): piloto, migrado (fase 7 cerrada el 2026-10-28; Power BI se retira el 2026-11-06).
  - [Facturación diaria: metas, empresas y entregas](bi/facturacion-diaria.md): metas, filtros, detalle y actualización incremental bajo demanda con vigencia de 60 segundos (2026-11-30; activación en SQL Server y despliegue `pendiente`).
  - [Costo actual de producto terminado](bi/costo-actual-pt.md): en migración (fases 1 a 5 cerradas; fase 6 conciliada, a la espera de la aprobación de Contabilidad; fase 7 prevista para el 2026-11-10). Usa el query optimizado del desarrollador, con reglas corregidas y la explosión de todos los niveles (D9).
  - [Moldes](bi/moldes.md): en migración (fase 1 completada el 2026-11-17; a la espera de validación de reglas y confirmación de tablas en Supabase).
  - [NS Plantas](bi/ns-plantas.md): migrado (fase 7 cerrada el 2026-12-03; aprobado por Manufactura el 2026-12-11; dashboard `/ns-plantas` en producción con 5 plantas; documentado en VibeWorkFlow; Power BI en retiro).
  - [PKT](bi/pkt.md): en migración, fase 1 cerrada el 2026-11-19 (validada por Dirección Financiera); fases 2 a 5 hechas (tabla, endpoint `/api/v1/pkt` y páginas `/pkt` y `/pkt/graficas`); fase 6 cerrada el 2026-11-23 (conciliación aprobada por Dirección Financiera); fase 7 (despliegue) en curso. PKT consolidado Firplak + Viventta con saldos contables de SAP y ventas de `Informe_ventas`. Prioridad baja.
  - [Liberación](bi/liberacion.md): en migración (fase 7: tablas, envío de razones desde Supabase, API y dashboard listos; conciliación de septiembre a noviembre de 2026 igual al Power BI; en `main` y con permiso asignado; conciliación firmada por Logística el 2026-11-25; faltan las respuestas a las 16 preguntas y retirar el Power BI).
  - [Inventario disponible](bi/inventario-disponible.md): en migración (fases 2 y 4 hechas y validadas con la base real: tabla `Informe_inventario_disponible` y endpoint `/api/v1/inventario-disponible`; dashboard `/inventario-disponible` en `main`, con el ajuste visual y la descarga Excel del 2026-12-03; pendientes: job de 15 minutos, pull request de la API, permisos, conciliación y despliegue).
  - [Facturas sin aprobar](bi/facturas-sin-aprobar.md): en migración, fase 7 (2026-12-11; dueño Contabilidad, prioridad baja). Informe `aprobacion-facturas` construido en `/aprobacion-facturas` (réplica del Power BI) y `/aprobacion-facturas/tiempos` (réplica del resumen operativo de la app de Contabilidad), leyendo el Supabase "Otros desarrollos, visitantes y proveedores" con Route Handlers (patrón Moldes). Conciliación hecha y aprobada por Contabilidad (2026-12-11); pendientes: revisión visual con sesión y fase 7 (despliegue, VibeWorkFlow y retiro del Power BI).

### Proyectos

- [Consolidado comercial SAP](proyectos/consolidado-comercial.md): ofertas + OV + tránsito + facturación neta desde SAP B1 (proyecto nuevo, cerrado el 2026-11-24; en producción en `/consolidado-comercial`).
- [Estados Financieros](proyectos/estados-financieros.md): balance mensual en 5 niveles y detalle de cuentas 14 y 74 en `Planos_Symphony` para la app de Estados Financieros (scripts escritos el 2026-11-19; ejecución y endpoints `pendientes`).
- [Informe de junta del canal propio B2C](proyectos/informe-junta-canal-propio.md): facturación (venta vs. año anterior y presupuesto, asesores, categorías, salas) y colocación desde el CRM (razones de cierre, ganadas vs. perdidas, ticket promedio) para la junta de Comercial (levantamiento del 2026-12-11; hojas 1 y 2 en pull request el 2026-12-14; correcciones y preguntas de la solicitante `pendientes`).
- [Indicadores de la app de Manufactura](proyectos/indicadores-manufactura.md): traspaso del Tablero de Control de la app de Manufactura a `/manufactura`, un informe por pestaña, en solo lectura y con solo datos reales. Módulos: [Tiempo Real](proyectos/manufactura/tiempo-real.md), [Productividad](proyectos/manufactura/productividad.md), [Paros](proyectos/manufactura/paros.md), [Calidad](proyectos/manufactura/calidad.md), [Sistema de Producción](proyectos/manufactura/sistema-produccion.md), [RMOLD](proyectos/manufactura/rmold.md), [Variación](proyectos/manufactura/variacion.md) y [Supervisores](proyectos/manufactura/supervisores.md). Pendientes: Tablero de Control, Calidad FV e IFI general (Semáforo y SharePoint) y SAP de Variación.
- [Semáforo de producción](proyectos/semaforo-produccion.md): SP `dbo.SEMAFORO` (liberación, producción y entrega por OP) llevado a tabla de reporte + job para la API; problemas de lógica L1–L12, rendimiento y contrato propuesto de `/api/v1/semaforo-produccion` (2026-11-23, scripts sin ejecutar).

### Decisiones

- [ADR-001: tabla de reportes](decisions/ADR-001-reporting-table.md): por qué la API consulta una tabla preparada en lugar de una vista pesada.

### Ingesta

- [Inventario del repositorio](sources/repository-inventory.md): mapa de todo el código, configuración, documentación y assets.
- [Contexto de chats](sources/chat-history.md): decisiones, problemas resueltos y pendientes reconstruidos de las conversaciones.

## Fuentes primarias

- Frontend: [`app/`](../app/), [`components/FacturacionDashboard.tsx`](../components/FacturacionDashboard.tsx), [`app/api/facturacion-diaria/route.ts`](../app/api/facturacion-diaria/route.ts) y [`app/api/entregas/route.ts`](../app/api/entregas/route.ts).
- API: [repositorio Firplak Reporting API](https://github.com/Firplak/firplak-reporting-api), especialmente `src/server.ts`, `src/db.ts` y `src/types.ts`.
- Contrato de configuración: [`.env.example`](../.env.example) y `.env.example` del [repositorio de la API](https://github.com/Firplak/firplak-reporting-api/blob/main/.env.example).

## Hechos y pendientes

| Tema | Estado | Evidencia |
|---|---|---|
| Tabla de reportes | Confirmado: `Planos_Symphony.dbo.Informe_ventas` | [Flujo de datos](architecture/data-flow.md) |
| Notas crédito | Confirmado: `TipoDocumento = Nota Crédito` y columnas `CodigoTipoNC`/`TiposNC` | [Flujo de datos](architecture/data-flow.md) |
| API pública | Configurada mediante `api.firplak.com:8443` | [Reporting API](components/reporting-api.md) |
| Actualización periódica de las tablas | `Informe_ventas`: `SP_Generar_Informe_Ventas`, jobs `BI - Ventas carga incremental`/`completa`, bitácora `Cargas_Log`; incremental cada 15 min (6:00–20:00) y completa a las 2:00 | [Flujo de datos](architecture/data-flow.md#carga) |
| Tabla de entregas | Confirmada: `Planos_Symphony.dbo.Informe_entregas` | [Reporting API](components/reporting-api.md) |
| Índices SQL | Recomendados; validar en SQL Server | [ADR-001](decisions/ADR-001-reporting-table.md) |
