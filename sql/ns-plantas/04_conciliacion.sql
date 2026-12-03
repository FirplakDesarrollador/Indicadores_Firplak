/*
  NS Plantas: conciliación con el Power BI (fase 6). SOLO LECTURA.
  Ficha: llm-wiki/bi/ns-plantas.md (sección 6).

  Periodos: los dos meses anteriores y el mes en curso (al 2026-12-03: octubre, noviembre y diciembre).
  Reglas, iguales a las de la API (GET /api/v1/ns-plantas):
    medida    = fecha ideal anterior a hoy (solo estas cuentan en el %)
    cumplió   = cierre ajustado (sábado -> viernes) en o antes de la fecha ideal
    incumplió = cierre ajustado después de la fecha ideal, o sin cierre con la fecha ideal vencida
    NS        = cumplidas / medidas

  Cómo comparar, el mismo día:
    1) Esperar a que termine la carga de las 17:00 (resultado 0) y actualizar el Power BI enseguida.
       Una OP que se cierre entre una carga y la otra cambia las cifras.
    2) En el Power BI, QUITAR el rango de fechas "última semana" (viene por defecto) y elegir año y mes.
       Para cada planta, en "Familia" elegir sus grupos:
         MUEBLES = MUEBLE + ESPGAB + MBLP      CEFI = MBL CEFI + PFZ-CEMA
         FIBRA, MARMOL y RTM = el grupo del mismo nombre
    3) Correr este script y anotar en la ficha los valores del portal y del Power BI.

  Diferencia esperada: el Power BI solo trae las OP creadas en los últimos 12 meses (CreateDate);
  el portal tiene toda la historia. El resultado 5 cuenta las OP que el Power BI no tiene.
  En los meses cerrados el "TOTAL INCUMPLIO" del Power BI es igual a las incumplidas del portal;
  en el mes en curso el Power BI suma ahí también las OP en curso, así que se compara el %.
*/

USE [Planos_Symphony];
GO

DECLARE @Hoy date = CAST(GETDATE() AS date);
DECLARE @Hasta date = DATEADD(MONTH, 1, DATEFROMPARTS(YEAR(@Hoy), MONTH(@Hoy), 1));   -- primer día del mes siguiente
DECLARE @Desde date = DATEADD(MONTH, -3, @Hasta);                                     -- primer día de hace dos meses
DECLARE @VentanaBI date = CAST(DATEADD(YEAR, -1, GETDATE()) AS date);                 -- creación mínima en el Power BI

-- 0) Última carga: comparar solo si terminó sin error y después de ella se actualizó el Power BI.
SELECT TOP (1) Modo, Inicio, Fin, Eliminados, Insertados, Error
FROM dbo.Cargas_Log
WHERE Proceso = N'Informe_ns_plantas'
ORDER BY Inicio DESC;

-- Base de los tres meses: una fila por OP con su cumplimiento.
SELECT
    DATEFROMPARTS(YEAR(t.FechaIdealEntrega), MONTH(t.FechaIdealEntrega), 1) AS Mes,
    t.FechaIdealEntrega,
    t.Planta,
    t.Familia,
    t.DocNum,
    t.FechaCreacion,
    t.RazonRetraso,
    CASE WHEN t.FechaIdealEntrega < @Hoy THEN 1 ELSE 0 END AS Medida,
    CASE
        WHEN t.FechaCierreAjustada > t.FechaIdealEntrega
          OR (t.FechaCierreAjustada IS NULL AND t.FechaIdealEntrega < @Hoy) THEN 'incumplio'
        WHEN t.FechaCierreAjustada IS NULL THEN 'enCurso'
        ELSE 'cumplio'
    END AS Cumplimiento
INTO #conc
FROM dbo.Informe_ns_plantas AS t
WHERE t.FechaIdealEntrega >= @Desde
  AND t.FechaIdealEntrega < @Hasta;

-- 1) Total por mes: tarjeta "NIVEL DE SERVICIO" y matriz (TOTAL OP, TOTAL CUMPLIÓ, TOTAL INCUMPLIO).
--    TotalOP incluye las OP en curso, como el "TOTAL OP" del Power BI.
SELECT Mes,
       COUNT_BIG(1) AS TotalOP,
       SUM(Medida) AS Medidas,
       SUM(CASE WHEN Medida = 1 AND Cumplimiento = 'cumplio' THEN 1 ELSE 0 END) AS Cumplidas,
       SUM(CASE WHEN Cumplimiento = 'incumplio' THEN 1 ELSE 0 END) AS Incumplidas,
       SUM(CASE WHEN Cumplimiento = 'enCurso' THEN 1 ELSE 0 END) AS EnCurso,
       CAST(100.0 * SUM(CASE WHEN Medida = 1 AND Cumplimiento = 'cumplio' THEN 1 ELSE 0 END)
            / NULLIF(SUM(Medida), 0) AS decimal(5, 2)) AS NivelServicio
FROM #conc
GROUP BY Mes
ORDER BY Mes;

-- 2) Nivel de servicio por planta y mes (tarjetas por planta del portal; en el Power BI, filtro "Familia").
SELECT Mes, Planta,
       SUM(Medida) AS Medidas,
       SUM(CASE WHEN Medida = 1 AND Cumplimiento = 'cumplio' THEN 1 ELSE 0 END) AS Cumplidas,
       CAST(100.0 * SUM(CASE WHEN Medida = 1 AND Cumplimiento = 'cumplio' THEN 1 ELSE 0 END)
            / NULLIF(SUM(Medida), 0) AS decimal(5, 2)) AS NivelServicio
FROM #conc
GROUP BY Mes, Planta
ORDER BY Mes, Planta;

-- 3) Incumplidas por razón de retraso y mes (barras "razón de retraso" de la página "Duplicado de NS PLantas").
--    NULL = "Sin razón de atraso" en el portal; el Power BI no muestra los vacíos.
SELECT Mes, RazonRetraso, COUNT_BIG(1) AS Incumplidas
FROM #conc
WHERE Cumplimiento = 'incumplio'
GROUP BY Mes, RazonRetraso
ORDER BY Mes, Incumplidas DESC, RazonRetraso;

-- 4) Nivel de servicio por día (gráfica de líneas), para ubicar el día de una diferencia.
SELECT FechaIdealEntrega AS Dia,
       COUNT_BIG(1) AS Medidas,
       SUM(CASE WHEN Cumplimiento = 'cumplio' THEN 1 ELSE 0 END) AS Cumplidas,
       CAST(100.0 * SUM(CASE WHEN Cumplimiento = 'cumplio' THEN 1 ELSE 0 END) / COUNT_BIG(1) AS decimal(5, 2)) AS NivelServicio
FROM #conc
WHERE Medida = 1
GROUP BY FechaIdealEntrega
ORDER BY FechaIdealEntrega;

-- 5) OP del portal que el Power BI no trae (creadas antes de su ventana de 12 meses), por mes.
--    Si una diferencia del resultado 1 coincide con estas OP, la causa es la ventana del Power BI.
SELECT Mes,
       COUNT_BIG(1) AS OPFueraVentanaBI,
       SUM(Medida) AS Medidas,
       SUM(CASE WHEN Medida = 1 AND Cumplimiento = 'cumplio' THEN 1 ELSE 0 END) AS Cumplidas
FROM #conc
WHERE FechaCreacion < @VentanaBI
GROUP BY Mes
ORDER BY Mes;

-- 6) Detalle de las OP del resultado 5, para buscarlas en SAP.
SELECT Mes, DocNum, FechaCreacion, FechaIdealEntrega, Planta, Cumplimiento
FROM #conc
WHERE FechaCreacion < @VentanaBI
ORDER BY Mes, DocNum;

DROP TABLE #conc;
