/*
  Informe de junta del canal propio: validación de la homologación de categorías (solo lectura).
  Regla de la solicitante (2026-12-14), implementada en reporting-api/src/informe-junta.ts (juntaCategorySql):
    - Hidromasajes (GrupoArticulo HEM y HPT): Outdoor si el grupo es multipersonal ("MUL" en la descripción), Indoor el resto.
    - Lo demás por Familia: MPDIRECT = Acc. hidros; BAÑO; CLOSET y COCINAS = Cocina; ESPEJOS; GRIFERIA;
      CUIDYMNTTOHIDROS, INDIPROD y PRODUCCN = Mantenimiento de agua; OTRASMP y PLOMERIA = Plomería;
      QUARTZSTONE = Quarz; REPUESTO; ROPAS; SERVICIOS; BAÑERAS; el resto = Otros.

  Qué revisar:
    1. Que "Otros" sea pequeño. Si una familia importante cae ahí, probablemente viene escrita distinto
       (tilde, espacios, plural) y hay que agregarla a la regla.
    2. Que Indoor y Outdoor del e-commerce en 2026 cuadren con el informe manual (Indoor ~1 059 M, Outdoor ~500 M).
  Ajusta el nombre de la base si tu conexión no apunta a la de reportes.
*/

WITH base AS (
  SELECT
    YEAR(v.FechaContabilizacion) AS Anio,
    CASE WHEN LTRIM(RTRIM(v.SubgrupoCliente)) = N'Firplak Home' THEN N'Firplak Home' ELSE N'E-commerce' END AS Subgrupo,
    LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia))) AS Familia,
    LTRIM(RTRIM(v.GrupoArticulo)) AS GrupoArticulo,
    CASE
      WHEN LEFT(LTRIM(v.GrupoArticulo), 3) IN (N'HEM', N'HPT') AND UPPER(v.GrupoArticulo) LIKE N'%MUL%' THEN N'Outdoor'
      WHEN LEFT(LTRIM(v.GrupoArticulo), 3) IN (N'HEM', N'HPT') THEN N'Indoor'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'MPDIRECT' THEN N'Acc. hidros'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) IN (N'BAÑO', N'BANO') THEN N'Baño'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) IN (N'CLOSET', N'CLOSETS', N'COCINA', N'COCINAS') THEN N'Cocina'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'ESPEJOS' THEN N'Espejos'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'GRIFERIA' THEN N'Grifería'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) IN (N'CUIDYMNTTOHIDROS', N'INDIPROD', N'PRODUCCN') THEN N'Mantenimiento de agua'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) IN (N'OTRASMP', N'PLOMERIA') THEN N'Plomería'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'QUARTZSTONE' THEN N'Quarz'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'REPUESTO' THEN N'Repuesto'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'ROPAS' THEN N'Ropas'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) = N'SERVICIOS' THEN N'Servicios'
      WHEN UPPER(LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia)))) IN (N'BAÑERA', N'BAÑERAS', N'BANERA', N'BANERAS') THEN N'Bañeras'
      ELSE N'Otros'
    END AS Categoria,
    v.ValorTotal
  FROM dbo.Informe_ventas AS v
  WHERE LTRIM(RTRIM(CONVERT(nvarchar(20), v.Empresa))) = N'Firplak'
    AND LTRIM(RTRIM(v.GrupoCliente)) = N'Canal B2C'
    AND LTRIM(RTRIM(v.SubgrupoCliente)) IN (N'Firplak Home', N'e-commerce')
    AND v.FechaContabilizacion >= '2025-01-01'
)
-- 1. Categoría por año y subgrupo (millones).
SELECT Anio, Subgrupo, Categoria, CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM base
GROUP BY Anio, Subgrupo, Categoria
ORDER BY Anio, Subgrupo, NetoMillones DESC;

-- 2. Qué cae en "Otros" y cómo quedaron los hidromasajes, por familia y grupo (para corregir la regla si hace falta).
WITH base AS (
  SELECT
    LTRIM(RTRIM(CONVERT(nvarchar(100), v.Familia))) AS Familia,
    LTRIM(RTRIM(v.GrupoArticulo)) AS GrupoArticulo,
    v.ValorTotal
  FROM dbo.Informe_ventas AS v
  WHERE LTRIM(RTRIM(CONVERT(nvarchar(20), v.Empresa))) = N'Firplak'
    AND LTRIM(RTRIM(v.GrupoCliente)) = N'Canal B2C'
    AND LTRIM(RTRIM(v.SubgrupoCliente)) IN (N'Firplak Home', N'e-commerce')
    AND v.FechaContabilizacion >= '2025-01-01'
)
SELECT
  Familia,
  GrupoArticulo,
  CASE
    WHEN LEFT(GrupoArticulo, 3) IN (N'HEM', N'HPT') AND UPPER(GrupoArticulo) LIKE N'%MUL%' THEN N'Outdoor'
    WHEN LEFT(GrupoArticulo, 3) IN (N'HEM', N'HPT') THEN N'Indoor'
    WHEN UPPER(Familia) IN (N'MPDIRECT', N'BAÑO', N'BANO', N'CLOSET', N'CLOSETS', N'COCINA', N'COCINAS', N'ESPEJOS', N'GRIFERIA', N'CUIDYMNTTOHIDROS', N'INDIPROD',
      N'PRODUCCN', N'OTRASMP', N'PLOMERIA', N'QUARTZSTONE', N'REPUESTO', N'ROPAS', N'SERVICIOS', N'BAÑERA', N'BAÑERAS', N'BANERA', N'BANERAS') THEN N'(por familia)'
    ELSE N'Otros'
  END AS Resultado,
  COUNT(*) AS Lineas,
  CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM base
GROUP BY Familia, GrupoArticulo
HAVING LEFT(GrupoArticulo, 3) IN (N'HEM', N'HPT')
  OR UPPER(Familia) NOT IN (N'MPDIRECT', N'BAÑO', N'BANO', N'CLOSET', N'CLOSETS', N'COCINA', N'COCINAS', N'ESPEJOS', N'GRIFERIA', N'CUIDYMNTTOHIDROS', N'INDIPROD',
    N'PRODUCCN', N'OTRASMP', N'PLOMERIA', N'QUARTZSTONE', N'REPUESTO', N'ROPAS', N'SERVICIOS', N'BAÑERA', N'BAÑERAS', N'BANERA', N'BANERAS')
  OR Familia IS NULL
ORDER BY Resultado, NetoMillones DESC;

-- 3. F6 en unidades: signo de Cantidad en las líneas con valor negativo (notas crédito) de indoor y outdoor.
--    Si las notas crédito traen Cantidad positiva, las unidades de F6 quedarían infladas y hay que restarlas.
--    Unidades = SUM(Cantidad) tal como viene, igual que una tabla dinámica del informe manual.
SELECT
  CASE WHEN v.ValorTotal < 0 THEN N'Valor negativo' ELSE N'Valor positivo o cero' END AS TipoLinea,
  CASE WHEN v.Cantidad < 0 THEN N'Cantidad negativa' WHEN v.Cantidad = 0 THEN N'Cantidad cero' ELSE N'Cantidad positiva' END AS SignoCantidad,
  COUNT(*) AS Lineas,
  SUM(v.Cantidad) AS Unidades,
  CAST(SUM(v.ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM dbo.Informe_ventas AS v
WHERE LTRIM(RTRIM(CONVERT(nvarchar(20), v.Empresa))) = N'Firplak'
  AND LTRIM(RTRIM(v.GrupoCliente)) = N'Canal B2C'
  AND LTRIM(RTRIM(v.SubgrupoCliente)) IN (N'Firplak Home', N'e-commerce')
  AND v.FechaContabilizacion >= '2025-01-01'
  AND LEFT(LTRIM(v.GrupoArticulo), 3) IN (N'HEM', N'HPT')
GROUP BY
  CASE WHEN v.ValorTotal < 0 THEN N'Valor negativo' ELSE N'Valor positivo o cero' END,
  CASE WHEN v.Cantidad < 0 THEN N'Cantidad negativa' WHEN v.Cantidad = 0 THEN N'Cantidad cero' ELSE N'Cantidad positiva' END
ORDER BY 1, 2;
