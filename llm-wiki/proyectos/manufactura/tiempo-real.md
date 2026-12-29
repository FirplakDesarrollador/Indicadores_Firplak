---
status: draft
updated: 2026-12-23
sources:
  - ../../../app/manufactura/tiempo-real/page.tsx
  - ../../../app/api/manufactura/tiempo-real/hora-a-hora/route.ts
  - ../../../components/manufactura/tiempo-real/HoraAHoraPlantasView.tsx
  - ../../../lib/manufactura/tiempo-real/
  - ../../../lib/reports.ts
  - "App de Manufactura (commit a42d8b6): components/indicadores/HoraAHoraPlantasView.tsx y app/api/indicadores/hora-a-hora/route.ts"
---

# Módulo Tiempo Real

Primer módulo del [traspaso de la app de Manufactura](../indicadores-manufactura.md). Es la pestaña "Tiempo Real" del Tablero de Control de la app: el hora a hora de cada planta, con la producción del día contra la meta.

## En el portal

| Pieza | Archivo |
|---|---|
| Informe (permiso) | `manufactura-tiempo-real`, área Manufactura, en [`lib/reports.ts`](../../../lib/reports.ts) |
| Página | [`/manufactura/tiempo-real`](../../../app/manufactura/tiempo-real/page.tsx) |
| API | [`/api/manufactura/tiempo-real/hora-a-hora`](../../../app/api/manufactura/tiempo-real/hora-a-hora/route.ts), lee en el servidor con la service role ([`lib/manufactura/server.ts`](../../../lib/manufactura/server.ts)) |
| Componente | [`components/manufactura/tiempo-real/HoraAHoraPlantasView.tsx`](../../../components/manufactura/tiempo-real/HoraAHoraPlantasView.tsx) |
| Contrato y fecha | [`lib/manufactura/tiempo-real/horaAHora.ts`](../../../lib/manufactura/tiempo-real/horaAHora.ts) y [`fechas.ts`](../../../lib/manufactura/tiempo-real/fechas.ts) |

- No usa el proxy de Supabase del navegador: toda la lectura está en su API.
- El middleware protege la página y la API con el mismo permiso. Nadie lo ve hasta asignarlo en `/admin/permisos`.
- Como en la app, abre en el día hábil anterior: lunes muestra el viernes; domingo, el viernes; los demás días, ayer. Se calcula en hora de Colombia.

## Diferencias con la app

Hallazgo en la app (2026-12-17): la mayor parte de Tiempo Real son valores fijos. Por la decisión D4 del proyecto ("solo lo real, con sin dato"):

| Dato | En la app | En el portal |
|---|---|---|
| MS, real por hora | `trazabilidad_dia` (fila `CEDI`, sin filtrar por fecha) o, si no está, `query_trazabilidad_ms` del día | `trazabilidad_dia` solo si la fecha es hoy, porque es la vista del día en curso (verificado el 2026-12-17); si no, `query_trazabilidad_ms` del día |
| FV, real por hora | `query_trazabilidad_fv` desde la fecha, **sin límite superior**: contaba días posteriores. Sin registros, una curva inventada | Solo el día elegido; sin registros, 0; si la consulta falla, sin dato |
| RTM, MBL, CEFI y RMOLD | Curvas fijas escritas en el código | Sin dato |
| Calidad de las 6 plantas | Fija (92; 88,5; 95; 94,2; 91,5; 96) | Sin dato |
| Día y hora de cada registro | `cedi_fecha` y `vaciado_fecha` se guardan **en UTC sin zona**, y la app las lee como hora local: filtra el día de 00:00 a 23:59 UTC y, en Vercel, pone la hora en UTC (5 horas corrida) | Día de Colombia = de 05:00 a 05:00 UTC; hora pasada a Colombia. Verificado el 2026-12-17: los 116 de CEDI de ese día decían 13 h y `trazabilidad_dia` los ponía en la hora 8 |
| Metas del día | 500, 28, 15, 250, 200 y 24, fijas | Las mismas |
| Error al cargar | Aviso flotante (`sonner`) | Mensaje en la misma vista |

## Validación

- 2026-12-17, `GET` de la ruta con las variables de `.env.local`: respuesta 200 en 0,3 a 1,6 s. MS del 16-dic: 469 entregas (con el corte de la app eran 255), en las horas 9, 10, 13 y 15. FV del 16-dic: 20. Domingo 13-dic: 0.
- 2026-12-23, ya como módulo aparte (ruta nueva): 200 en 0,3 a 0,5 s. 16-dic: MS 469 y FV 20, igual que antes. 22-dic: MS 356 (71 %) y FV 9 (32 %).
- 2026-12-23, permisos por ruta (`reportForPath`): `/manufactura/tiempo-real` y `/api/manufactura/tiempo-real/hora-a-hora` caen en `manufactura-tiempo-real`.
- `npx tsc --noEmit` y `npm run lint` sin errores.
- `pendiente`: revisión visual con sesión en el portal.

## Diagnóstico y rollback

- Respuesta 500 con "SUPABASE_MANUFACTURA_URL…": faltan las variables en `.env.local` o en el servidor.
- 403 en la página o la API: el usuario no tiene `manufactura-tiempo-real` en `/admin/permisos`.
- Rollback: quitar el informe de [`lib/reports.ts`](../../../lib/reports.ts) y las carpetas del módulo. No hay tablas ni escrituras que revertir.
