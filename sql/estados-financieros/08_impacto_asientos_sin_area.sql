/*
  Estados Financieros: impacto de tratar como Común los asientos sin área de valoración (cambio 2026-12-17 en
  sp_Actualizar_Informe_balance_areas, script 06).

  Asientos afectados: OJDT.U_HBT_AreVal vacío/NULL y OJDT.U_OK1_IFRS vacío, NULL o distinto de 'L', 'I' y 'C'.
  Antes no entraban en ningún libro; con el cambio entran en Local y en IFRS.

  Solo lectura. Correr antes de recargar para ver qué cambia.

  Resultado 2026-12-17: Firplak, 5.550 asientos de 2012 a 2024 (casi todos de 2012 y 2013), con U_OK1_IFRS vacío
  y débito = crédito cada año; ninguno en 2025 ni 2026. Viventta no tiene la columna U_OK1_IFRS: 668 asientos sin
  área en 2025 y 2026, todos en 0.
*/

USE [Planos_Symphony];
GO

-- 1. Firplak: asientos y valores afectados por año y por valor de U_OK1_IFRS
SELECT YEAR(T.RefDate)                         AS Anio,
       ISNULL(NULLIF(CAST(T.U_OK1_IFRS AS nvarchar(10)), ''), '(vacío)') AS U_OK1_IFRS,
       COUNT(DISTINCT T.TransId)               AS Asientos,
       COUNT(1)                                AS Lineas,
       SUM(ISNULL(J.Debit, 0))                 AS Debito,
       SUM(ISNULL(J.Credit, 0))                AS Credito
FROM Firplak_SA.dbo.OJDT AS T WITH (NOLOCK)
    INNER JOIN Firplak_SA.dbo.JDT1 AS J WITH (NOLOCK) ON J.TransId = T.TransId
WHERE ISNULL(T.U_HBT_AreVal, '') = ''
  AND ISNULL(T.U_OK1_IFRS, '') NOT IN ('L', 'I', 'C')
GROUP BY YEAR(T.RefDate), ISNULL(NULLIF(CAST(T.U_OK1_IFRS AS nvarchar(10)), ''), '(vacío)')
ORDER BY Anio DESC, U_OK1_IFRS;

-- 2. Firplak: los asientos afectados de 2026 (para revisarlos con Contabilidad)
SELECT T.TransId, T.Number AS Asiento, CAST(T.RefDate AS date) AS Fecha, T.TransType, T.Memo,
       T.U_OK1_IFRS, SUM(ISNULL(J.Debit, 0)) AS Debito, SUM(ISNULL(J.Credit, 0)) AS Credito
FROM Firplak_SA.dbo.OJDT AS T WITH (NOLOCK)
    INNER JOIN Firplak_SA.dbo.JDT1 AS J WITH (NOLOCK) ON J.TransId = T.TransId
WHERE ISNULL(T.U_HBT_AreVal, '') = ''
  AND ISNULL(T.U_OK1_IFRS, '') NOT IN ('L', 'I', 'C')
  AND T.RefDate >= '20260101'
GROUP BY T.TransId, T.Number, CAST(T.RefDate AS date), T.TransType, T.Memo, T.U_OK1_IFRS
ORDER BY Fecha, T.TransId;

-- 3. Viventta: lo mismo por año. Si DBViventta no tiene U_OK1_IFRS, cuentan todos los asientos sin área.
DECLARE @Sql nvarchar(max);
IF EXISTS (SELECT 1 FROM DBViventta.sys.columns
           WHERE object_id = OBJECT_ID(N'DBViventta.dbo.OJDT') AND name = N'U_OK1_IFRS')
    SET @Sql = N'
SELECT YEAR(T.RefDate) AS Anio, ISNULL(NULLIF(CAST(T.U_OK1_IFRS AS nvarchar(10)), ''''), ''(vacío)'') AS U_OK1_IFRS,
       COUNT(DISTINCT T.TransId) AS Asientos, COUNT(1) AS Lineas,
       SUM(ISNULL(J.Debit, 0)) AS Debito, SUM(ISNULL(J.Credit, 0)) AS Credito
FROM DBViventta.dbo.OJDT AS T WITH (NOLOCK)
    INNER JOIN DBViventta.dbo.JDT1 AS J WITH (NOLOCK) ON J.TransId = T.TransId
WHERE ISNULL(T.U_HBT_AreVal, '''') = '''' AND ISNULL(T.U_OK1_IFRS, '''') NOT IN (''L'', ''I'', ''C'')
GROUP BY YEAR(T.RefDate), ISNULL(NULLIF(CAST(T.U_OK1_IFRS AS nvarchar(10)), ''''), ''(vacío)'')
ORDER BY Anio DESC, U_OK1_IFRS;';
ELSE
    SET @Sql = N'
SELECT YEAR(T.RefDate) AS Anio, ''(sin columna)'' AS U_OK1_IFRS,
       COUNT(DISTINCT T.TransId) AS Asientos, COUNT(1) AS Lineas,
       SUM(ISNULL(J.Debit, 0)) AS Debito, SUM(ISNULL(J.Credit, 0)) AS Credito
FROM DBViventta.dbo.OJDT AS T WITH (NOLOCK)
    INNER JOIN DBViventta.dbo.JDT1 AS J WITH (NOLOCK) ON J.TransId = T.TransId
WHERE ISNULL(T.U_HBT_AreVal, '''') = ''''
GROUP BY YEAR(T.RefDate)
ORDER BY Anio DESC;';
EXEC sp_executesql @Sql;
