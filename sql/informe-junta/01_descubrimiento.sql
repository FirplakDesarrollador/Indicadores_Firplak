/* Informe de junta del canal propio, hoja 1 (facturación): descubrimiento sobre Informe_ventas.
   Solo lectura. Ficha: llm-wiki/proyectos/informe-junta-canal-propio.md
   Ejecutar en Planos_Symphony y pegar los 6 resultados. */
USE Planos_Symphony;
SET NOCOUNT ON;

DECLARE @desde date = '2025-01-01';

-- 1. Subgrupos de cliente: ubicar Firplak Home (106-01) y e-commerce (106-02), en código o en nombre.
SELECT LTRIM(RTRIM(GrupoCliente)) AS GrupoCliente, LTRIM(RTRIM(SubgrupoCliente)) AS SubgrupoCliente,
       COUNT(*) AS Lineas, CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM dbo.Informe_ventas
WHERE Empresa = 'Firplak' AND FechaContabilizacion >= @desde
GROUP BY LTRIM(RTRIM(GrupoCliente)), LTRIM(RTRIM(SubgrupoCliente))
ORDER BY GrupoCliente, SubgrupoCliente;

-- Del 2 al 6: solo el canal propio (por código o por nombre que contenga Home o commerce).
IF OBJECT_ID('tempdb..#cp') IS NOT NULL DROP TABLE #cp;
SELECT v.*
INTO #cp
FROM dbo.Informe_ventas AS v
WHERE v.Empresa = 'Firplak' AND v.FechaContabilizacion >= @desde
  AND (LTRIM(RTRIM(v.SubgrupoCliente)) IN ('106-01', '106-02')
       OR v.SubgrupoCliente LIKE '%home%' OR v.SubgrupoCliente LIKE '%commerce%');

-- 2. Salas: punto de venta y centro de costos por subgrupo.
SELECT LTRIM(RTRIM(SubgrupoCliente)) AS SubgrupoCliente, CodigoPuntoVenta, DescripcionPuntoVenta, CentroCostos,
       COUNT(*) AS Lineas, CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM #cp
GROUP BY LTRIM(RTRIM(SubgrupoCliente)), CodigoPuntoVenta, DescripcionPuntoVenta, CentroCostos
ORDER BY SubgrupoCliente, NetoMillones DESC;

-- 3. Categorías: grupo de artículo y familia (para homologar indoor, outdoor, cocina, tina y griferías).
SELECT GrupoArticulo, Familia, COUNT(*) AS Lineas, CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM #cp
GROUP BY GrupoArticulo, Familia
ORDER BY NetoMillones DESC;

-- 4. Asesores (VendedorSenior) por subgrupo.
SELECT LTRIM(RTRIM(SubgrupoCliente)) AS SubgrupoCliente, VendedorSenior, COUNT(*) AS Lineas,
       CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM #cp
GROUP BY LTRIM(RTRIM(SubgrupoCliente)), VendedorSenior
ORDER BY SubgrupoCliente, NetoMillones DESC;

-- 5. Venta neta por mes y subgrupo (para cuadrar con la presentación de la solicitante: 716 M / 795 M).
SELECT YEAR(FechaContabilizacion) AS Anio, MONTH(FechaContabilizacion) AS Mes, LTRIM(RTRIM(SubgrupoCliente)) AS SubgrupoCliente,
       CAST(SUM(CASE WHEN TipoDocumento = 'Factura' THEN ValorTotal ELSE 0 END) / 1e6 AS decimal(18, 1)) AS FacturadoMillones,
       CAST(SUM(CASE WHEN TipoDocumento <> 'Factura' THEN ValorTotal ELSE 0 END) / 1e6 AS decimal(18, 1)) AS NotasCreditoMillones,
       CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM #cp
GROUP BY YEAR(FechaContabilizacion), MONTH(FechaContabilizacion), LTRIM(RTRIM(SubgrupoCliente))
ORDER BY Anio, Mes, SubgrupoCliente;

-- 6. Tipos de documento y de venta (para excluir donaciones u otros).
SELECT TipoDocumento, TipoVentas, COUNT(*) AS Lineas, CAST(SUM(ValorTotal) / 1e6 AS decimal(18, 1)) AS NetoMillones
FROM #cp
GROUP BY TipoDocumento, TipoVentas
ORDER BY TipoDocumento, NetoMillones DESC;

DROP TABLE #cp;
