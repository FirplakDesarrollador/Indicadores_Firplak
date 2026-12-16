/*
  NS Plantas: unificar las plantas en 5 (definición de Manufactura del 2026-12-03).
  Ficha: llm-wiki/bi/ns-plantas.md (respuesta 8).

    MUEBLES  <- MBL, MBLM, PTTM, ESPGAB, MBLP
    FIBRA    <- FV, FVH, FVHM, FVHMP, FVHMPM, FVM      (sin cambio)
    MARMOL   <- PA, PAM, PC, PCM                       (sin cambio)
    RTM      <- RTM, RTMM                              (sin cambio)
    CEFI     <- MBL CEFI, PFZ-CEMA
    (En blanco) <- sin familia en SAP                  (sin cambio)

  La regla vive en dbo.sp_Actualizar_Informe_ns_plantas (01_informe_ns_plantas.sql). No cambia el
  esquema, la API ni el frontend: las plantas salen de la columna Planta.

  Pasos (SOLO el desarrollador, fuera de las 6:00 y las 17:00 para no cruzarse con el job):
    1) Ejecutar 01_informe_ns_plantas.sql completo. Es seguro repetirlo: las tablas se crean solo si
       no existen y los dos SP se borran y se vuelven a crear con la regla nueva.
    2) Ejecutar este script: carga completa para reescribir la Planta de toda la historia.
    3) Revisar la verificación de abajo.

  Rollback: volver a la versión anterior de 01_informe_ns_plantas.sql (git), ejecutarlo y repetir
  el paso 2.
*/

USE [Planos_Symphony];
GO

/* ── 2. Carga completa (reconstruye el calendario y recarga toda la historia) ── */
EXEC dbo.sp_Actualizar_Informe_ns_plantas @CargaCompleta = 1;
GO

/* ── 3. Verificación (solo lectura) ── */

-- 3.1 La carga terminó sin error.
SELECT TOP (1) Proceso, Modo, Inicio, Fin, Eliminados, Insertados, Error
FROM dbo.Cargas_Log
WHERE Proceso = N'Informe_ns_plantas'
ORDER BY Inicio DESC;

-- 3.2 Familias por planta. Esperado: solo FIBRA, MARMOL, MUEBLES, RTM, CEFI y, si hay OP sin familia,
--     (En blanco). Si aparece otra planta es una familia nueva de SAP que hay que asignar.
SELECT Planta, Familia, COUNT_BIG(1) AS OP
FROM dbo.Informe_ns_plantas
GROUP BY Planta, Familia
ORDER BY Planta, Familia;

-- 3.3 Nivel de servicio del mes en curso por planta (OP con fecha ideal vencida), para comparar
--     con las tarjetas del dashboard.
SELECT Planta,
       COUNT_BIG(1) AS Vencidas,
       SUM(CASE WHEN FechaCierreAjustada <= FechaIdealEntrega THEN 1 ELSE 0 END) AS Cumplio,
       CAST(100.0 * SUM(CASE WHEN FechaCierreAjustada <= FechaIdealEntrega THEN 1 ELSE 0 END) / COUNT_BIG(1) AS decimal(5, 2)) AS PctCumplimiento
FROM dbo.Informe_ns_plantas
WHERE FechaIdealEntrega >= DATEADD(MONTH, DATEDIFF(MONTH, 0, GETDATE()), 0)
  AND FechaIdealEntrega < CAST(GETDATE() AS date)
GROUP BY Planta WITH ROLLUP
ORDER BY Planta;
