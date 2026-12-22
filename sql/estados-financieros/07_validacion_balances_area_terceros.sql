/*
  Estados Financieros: validación del balance Local, IFRS y de terceros (06_balances_area_terceros.sql)
  contra los queries originales de Contabilidad. SOLO LECTURA.

  Cada bloque corre el query original sobre SAP (Firplak_SA) para el rango @FechaIni a @FechaFin y lo compara,
  cuenta por cuenta (y proveedor por proveedor en terceros), con lo que calculan las tablas de Planos_Symphony.
  Muestra primero el resumen (filas y diferencias) y después solo las filas que no coinciden.
  Esperado: 0 filas con diferencia en los tres bloques.

  Desde el 2026-12-17 el bloque Local/IFRS usa la regla nueva del 06: asientos sin U_HBT_AreVal cuentan como
  Común salvo que U_OK1_IFRS sea 'L' o 'I'. El query original de Contabilidad solo tomaba U_OK1_IFRS 'L'/'I'/'C' y
  dejaba fuera los demás (en Firplak, asientos de 2012 a 2024: cambia el saldo inicial, no los movimientos de 2026).
  Para ver ese impacto: 08_impacto_asientos_sin_area.sql.

  Lee la historia completa de SAP (como los queries originales): correrlo fuera de horas pico.
  Para Viventta, cambiar Firplak_SA por DBViventta y N'Firplak' por N'Viventta'.
*/

USE [Planos_Symphony];

DECLARE @FechaIni date = '20260101';
DECLARE @FechaFin date = '20261130';
DECLARE @FechaFinExclusiva date = DATEADD(DAY, 1, @FechaFin);
DECLARE @Empresa nvarchar(20) = N'Firplak';

IF OBJECT_ID('tempdb..#Orig') IS NOT NULL DROP TABLE #Orig;
IF OBJECT_ID('tempdb..#Nuevo') IS NOT NULL DROP TABLE #Nuevo;
IF OBJECT_ID('tempdb..#OrigT') IS NOT NULL DROP TABLE #OrigT;
IF OBJECT_ID('tempdb..#NuevoT') IS NOT NULL DROP TABLE #NuevoT;

/* ───────────── 1. Local y 2. IFRS ───────────── */
-- Original: el query de Contabilidad tal cual (por área), sin el filtro final de filas en cero
SELECT A.Area, J.Account AS Cuenta,
       SUM(CASE WHEN J.RefDate < @FechaIni THEN J.Debit - J.Credit ELSE 0 END) AS SaldoInicial,
       SUM(CASE WHEN J.RefDate >= @FechaIni THEN J.Debit ELSE 0 END) AS Debitos,
       SUM(CASE WHEN J.RefDate >= @FechaIni THEN J.Credit ELSE 0 END) AS Creditos
INTO #Orig
FROM Firplak_SA.dbo.JDT1 J WITH (NOLOCK)
    INNER JOIN Firplak_SA.dbo.OJDT O WITH (NOLOCK) ON J.TransId = O.TransId
    INNER JOIN (SELECT 'Local' AS Area UNION ALL SELECT 'IFRS') A
        ON (A.Area = 'Local' AND (O.U_HBT_AreVal IN ('Local', 'Comun') OR (ISNULL(O.U_HBT_AreVal, '') = '' AND ISNULL(O.U_OK1_IFRS, '') <> 'I')))
        OR (A.Area = 'IFRS'  AND (O.U_HBT_AreVal IN ('IFRS', 'Comun')  OR (ISNULL(O.U_HBT_AreVal, '') = '' AND ISNULL(O.U_OK1_IFRS, '') <> 'L')))
WHERE J.RefDate < @FechaFinExclusiva
GROUP BY A.Area, J.Account
OPTION (MAXDOP 2);

-- Nuevo: las mismas cifras desde Informe_mov_area_diario
SELECT A.Area, m.Cuenta,
       SUM(CASE WHEN m.Fecha < @FechaIni THEN m.Debito - m.Credito ELSE 0 END) AS SaldoInicial,
       SUM(CASE WHEN m.Fecha >= @FechaIni THEN m.Debito ELSE 0 END) AS Debitos,
       SUM(CASE WHEN m.Fecha >= @FechaIni THEN m.Credito ELSE 0 END) AS Creditos
INTO #Nuevo
FROM dbo.Informe_mov_area_diario m
    INNER JOIN (SELECT 'Local' AS Area UNION ALL SELECT 'IFRS') A
        ON (A.Area = 'Local' AND m.EsLocal = 1) OR (A.Area = 'IFRS' AND m.EsIFRS = 1)
WHERE m.Empresa = @Empresa AND m.Fecha <= @FechaFin
GROUP BY A.Area, m.Cuenta;

-- Resumen por área: cuentas, diferencias y totales de cada lado
SELECT ISNULL(o.Area, n.Area) AS Area,
       COUNT(1) AS Cuentas,
       SUM(CASE WHEN ABS(ISNULL(o.SaldoInicial, 0) - ISNULL(n.SaldoInicial, 0)) > 0.01
                  OR ABS(ISNULL(o.Debitos, 0) - ISNULL(n.Debitos, 0)) > 0.01
                  OR ABS(ISNULL(o.Creditos, 0) - ISNULL(n.Creditos, 0)) > 0.01 THEN 1 ELSE 0 END) AS CuentasConDiferencia,
       SUM(ISNULL(o.Debitos, 0)) AS DebitosOriginal, SUM(ISNULL(n.Debitos, 0)) AS DebitosNuevo,
       SUM(ISNULL(o.Creditos, 0)) AS CreditosOriginal, SUM(ISNULL(n.Creditos, 0)) AS CreditosNuevo,
       SUM(ISNULL(o.SaldoInicial, 0)) AS SaldoInicialOriginal, SUM(ISNULL(n.SaldoInicial, 0)) AS SaldoInicialNuevo
FROM #Orig o
    FULL JOIN #Nuevo n ON n.Area = o.Area AND n.Cuenta = o.Cuenta COLLATE DATABASE_DEFAULT
GROUP BY ISNULL(o.Area, n.Area)
ORDER BY Area;

-- Detalle: solo las cuentas que no coinciden
SELECT ISNULL(o.Area, n.Area) AS Area, ISNULL(o.Cuenta, n.Cuenta) AS Cuenta,
       o.SaldoInicial AS SaldoInicialOriginal, n.SaldoInicial AS SaldoInicialNuevo,
       o.Debitos AS DebitosOriginal, n.Debitos AS DebitosNuevo,
       o.Creditos AS CreditosOriginal, n.Creditos AS CreditosNuevo
FROM #Orig o
    FULL JOIN #Nuevo n ON n.Area = o.Area AND n.Cuenta = o.Cuenta COLLATE DATABASE_DEFAULT
WHERE ABS(ISNULL(o.SaldoInicial, 0) - ISNULL(n.SaldoInicial, 0)) > 0.01
   OR ABS(ISNULL(o.Debitos, 0) - ISNULL(n.Debitos, 0)) > 0.01
   OR ABS(ISNULL(o.Creditos, 0) - ISNULL(n.Creditos, 0)) > 0.01
ORDER BY Area, Cuenta;

/* ───────────── 3. Terceros ───────────── */
-- Original: el query de Contabilidad tal cual, sin el filtro final de filas en cero
SELECT b.Account AS Cuenta, b.CardCode AS CodigoTercero, b.SaldoInicial, b.Debitos, b.Creditos
INTO #OrigT
FROM (
    SELECT J.Account,
           COALESCE(NULLIF(J.U_HBT_Tercero, ''), J.ShortName) AS CardCode,
           SUM(CASE WHEN J.RefDate < @FechaIni THEN J.Debit - J.Credit ELSE 0 END) AS SaldoInicial,
           SUM(CASE WHEN J.RefDate >= @FechaIni THEN J.Debit ELSE 0 END) AS Debitos,
           SUM(CASE WHEN J.RefDate >= @FechaIni THEN J.Credit ELSE 0 END) AS Creditos
    FROM Firplak_SA.dbo.JDT1 J WITH (NOLOCK)
    WHERE J.RefDate < @FechaFinExclusiva
      AND (NULLIF(J.U_HBT_Tercero, '') IS NOT NULL OR J.ShortName <> J.Account)
    GROUP BY J.Account, COALESCE(NULLIF(J.U_HBT_Tercero, ''), J.ShortName)
) b
    INNER JOIN Firplak_SA.dbo.OCRD P WITH (NOLOCK) ON b.CardCode = P.CardCode AND P.CardType = 'S'
OPTION (MAXDOP 2);

-- Nuevo: desde Informe_mov_terceros_diario
SELECT m.Cuenta, m.CodigoTercero,
       SUM(CASE WHEN m.Fecha < @FechaIni THEN m.Debito - m.Credito ELSE 0 END) AS SaldoInicial,
       SUM(CASE WHEN m.Fecha >= @FechaIni THEN m.Debito ELSE 0 END) AS Debitos,
       SUM(CASE WHEN m.Fecha >= @FechaIni THEN m.Credito ELSE 0 END) AS Creditos
INTO #NuevoT
FROM dbo.Informe_mov_terceros_diario m
WHERE m.Empresa = @Empresa AND m.Fecha <= @FechaFin
GROUP BY m.Cuenta, m.CodigoTercero;

-- Resumen
SELECT COUNT(1) AS Filas,
       SUM(CASE WHEN ABS(ISNULL(o.SaldoInicial, 0) - ISNULL(n.SaldoInicial, 0)) > 0.01
                  OR ABS(ISNULL(o.Debitos, 0) - ISNULL(n.Debitos, 0)) > 0.01
                  OR ABS(ISNULL(o.Creditos, 0) - ISNULL(n.Creditos, 0)) > 0.01 THEN 1 ELSE 0 END) AS FilasConDiferencia,
       SUM(ISNULL(o.Debitos, 0)) AS DebitosOriginal, SUM(ISNULL(n.Debitos, 0)) AS DebitosNuevo,
       SUM(ISNULL(o.Creditos, 0)) AS CreditosOriginal, SUM(ISNULL(n.Creditos, 0)) AS CreditosNuevo,
       SUM(ISNULL(o.SaldoInicial, 0)) AS SaldoInicialOriginal, SUM(ISNULL(n.SaldoInicial, 0)) AS SaldoInicialNuevo
FROM #OrigT o
    FULL JOIN #NuevoT n ON n.Cuenta = o.Cuenta COLLATE DATABASE_DEFAULT AND n.CodigoTercero = o.CodigoTercero COLLATE DATABASE_DEFAULT;

-- Detalle: las primeras 200 filas que no coinciden
SELECT TOP (200) ISNULL(o.Cuenta, n.Cuenta) AS Cuenta, ISNULL(o.CodigoTercero, n.CodigoTercero) AS CodigoTercero,
       o.SaldoInicial AS SaldoInicialOriginal, n.SaldoInicial AS SaldoInicialNuevo,
       o.Debitos AS DebitosOriginal, n.Debitos AS DebitosNuevo,
       o.Creditos AS CreditosOriginal, n.Creditos AS CreditosNuevo
FROM #OrigT o
    FULL JOIN #NuevoT n ON n.Cuenta = o.Cuenta COLLATE DATABASE_DEFAULT AND n.CodigoTercero = o.CodigoTercero COLLATE DATABASE_DEFAULT
WHERE ABS(ISNULL(o.SaldoInicial, 0) - ISNULL(n.SaldoInicial, 0)) > 0.01
   OR ABS(ISNULL(o.Debitos, 0) - ISNULL(n.Debitos, 0)) > 0.01
   OR ABS(ISNULL(o.Creditos, 0) - ISNULL(n.Creditos, 0)) > 0.01
ORDER BY Cuenta, CodigoTercero;

DROP TABLE #Orig, #Nuevo, #OrigT, #NuevoT;
