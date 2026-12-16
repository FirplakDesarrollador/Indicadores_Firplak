/*
  Conciliación del inventario disponible (solo lectura). Ficha: llm-wiki/bi/inventario-disponible.md (sección 6).
  Corre en Planos_Symphony. Compara la tabla de reporte con la regla directa sobre SAP (FIRPLAK_SA) y con lo que
  devuelve la API/dashboard. Una diferencia mayor a una unidad de redondeo es un hallazgo: documenta la causa en la ficha.
*/

USE [Planos_Symphony];
GO

/* 1. Totales de la tabla por hoja y tipo de sala (lo que ve el dashboard sin filtros). */
SELECT TipoHoja,
       TipoSala,
       COUNT(*)                         AS Filas,
       COUNT(DISTINCT CodigoArticulo)   AS Referencias,
       SUM(Disponible)                  AS Unidades,
       MAX(FechaActualizacion)          AS UltimaCarga
FROM dbo.Informe_inventario_disponible
GROUP BY TipoHoja, TipoSala
ORDER BY TipoHoja, TipoSala;

/* 2. Lo mismo calculado directo en SAP con las reglas del SP. Debe coincidir con la consulta 1
      salvo por los movimientos de stock entre la última carga y esta consulta. */
SELECT CASE WHEN T1.WhsCode = N'PT-01' THEN N'PT-01' ELSE N'SALA' END AS TipoHoja,
       COUNT(*)                       AS Filas,
       COUNT(DISTINCT T0.ItemCode)    AS Referencias,
       SUM(T1.OnHand - T1.IsCommited) AS Unidades
FROM FIRPLAK_SA.dbo.OITM AS T0
INNER JOIN FIRPLAK_SA.dbo.OITW AS T1 ON T0.ItemCode = T1.ItemCode
WHERE T0.SellItem = N'Y'
  AND (T1.OnHand - T1.IsCommited) > 0
  AND (
        (T1.WhsCode = N'PT-01' AND (
            T0.ItemCode LIKE N'VROP%' OR T0.ItemCode LIKE N'VH%'   OR T0.ItemCode LIKE N'VBAN%'
            OR T0.ItemCode LIKE N'VCOC%' OR T0.ItemCode LIKE N'CGRI%' OR T0.ItemCode LIKE N'VTIN%'
            OR T0.ItemCode LIKE N'CROP%' OR T0.ItemCode LIKE N'CBAN%' OR T0.ItemCode LIKE N'CCOC%'))
        OR T1.WhsCode IN (N'PT-10', N'PT-11', N'PT-12', N'CN-01', N'CN-03', N'PT-13')
  )
GROUP BY CASE WHEN T1.WhsCode = N'PT-01' THEN N'PT-01' ELSE N'SALA' END;

/* 3. Desglose por tipo TOC y por familia: son las dos listas de barras del dashboard (usar la hoja que se concilia). */
SELECT TipoHoja, TipoTOC, COUNT(DISTINCT CodigoArticulo) AS Referencias, SUM(Disponible) AS Unidades
FROM dbo.Informe_inventario_disponible
GROUP BY TipoHoja, TipoTOC
ORDER BY TipoHoja, Unidades DESC;

SELECT TipoHoja, Familia, COUNT(DISTINCT CodigoArticulo) AS Referencias, SUM(Disponible) AS Unidades
FROM dbo.Informe_inventario_disponible
GROUP BY TipoHoja, Familia
ORDER BY TipoHoja, Unidades DESC;

/* 4. Salas por ciudad y bodega. */
SELECT Ciudad, TipoSala, CodigoBodega, NombreBodega, COUNT(*) AS Filas, SUM(Disponible) AS Unidades
FROM dbo.Informe_inventario_disponible
WHERE TipoHoja = N'SALA'
GROUP BY Ciudad, TipoSala, CodigoBodega, NombreBodega
ORDER BY Ciudad, TipoSala, CodigoBodega;

/* 5. Controles de calidad: las tres deben devolver 0 filas. */
SELECT * FROM dbo.Informe_inventario_disponible WHERE Disponible <= 0;                    -- nunca debe haber ceros ni negativos
SELECT CodigoArticulo, CodigoBodega, COUNT(*) AS Repeticiones
FROM dbo.Informe_inventario_disponible GROUP BY CodigoArticulo, CodigoBodega HAVING COUNT(*) > 1;
SELECT TOP (20) * FROM dbo.Informe_inventario_disponible                                  -- PT-01 solo con los prefijos del BI
WHERE TipoHoja = N'PT-01'
  AND NOT (CodigoArticulo LIKE N'VROP%' OR CodigoArticulo LIKE N'VH%'   OR CodigoArticulo LIKE N'VBAN%'
        OR CodigoArticulo LIKE N'VCOC%' OR CodigoArticulo LIKE N'CGRI%' OR CodigoArticulo LIKE N'VTIN%'
        OR CodigoArticulo LIKE N'CROP%' OR CodigoArticulo LIKE N'CBAN%' OR CodigoArticulo LIKE N'CCOC%');

/* 6. Historial de cargas: estado de las últimas ejecuciones. */
SELECT TOP (20) Id, Inicio, Fin, FilasEliminadas, FilasInsertadas, Estado, Mensaje
FROM dbo.Bitacora_Cargas_Informes
WHERE Informe = N'Informe_inventario_disponible'
ORDER BY Inicio DESC;
