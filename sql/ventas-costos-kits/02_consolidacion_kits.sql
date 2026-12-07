/*
  Prototipo de consolidación. Ejecutar en FIRPLAK_SA; solo lee SAP.
  Únicamente crea tablas temporales en esta sesión.
  Muestra confirmada: factura 172779, kit S seguido de componentes I,
  PrntLnNum NULL y costo en el encabezado.

  La asociación S/I consecutiva es una hipótesis para el resto de facturas.
  No usar todavía para publicar cifras definitivas sin conciliar el periodo.
  1er resultado: una fila por kit/artículo y casos que requieren revisión.
  2do resultado: líneas originales, para explicar la consolidación.

  El costo del encabezado tiene prioridad cuando sus componentes cuestan cero.
  Si solo los componentes tienen costo, se propone su suma y se marca REVISAR.
  Si ambos tienen costo o hay estructura ambigua, el costo y margen quedan NULL.
  No se reconstruyen costos históricos con la lista de materiales actual.
*/
SET NOCOUNT ON;
DECLARE @FechaIni date = '20261207';
DECLARE @FechaFin date = '20261207';
DECLARE @DocEntry int = 170228; -- NULL para consultar todo el periodo.

IF @FechaIni IS NULL OR @FechaFin IS NULL OR @FechaIni > @FechaFin
    THROW 50001, N'Indique un rango de fechas válido.', 1;

IF OBJECT_ID('tempdb..#KitLineas') IS NOT NULL DROP TABLE #KitLineas;
IF OBJECT_ID('tempdb..#KitVinculos') IS NOT NULL DROP TABLE #KitVinculos;
IF OBJECT_ID('tempdb..#KitCostos') IS NOT NULL DROP TABLE #KitCostos;

-- Conservar todas las líneas durante la identificación: TaxOnly no debe unir
-- accidentalmente un componente con un encabezado anterior.
SELECT h.DocEntry, h.DocNum, h.Series, h.DocDate, h.CardCode, h.CardName,
       d.LineNum, d.VisOrder, d.TreeType, d.PrntLnNum,
       d.ItemCode, d.Dscription, d.Quantity, d.LineTotal, d.DiscPrcnt,
       d.GrossBuyPr, d.Currency, d.Rate, d.TaxOnly,
       d.Quantity * d.GrossBuyPr AS CostoOriginal,
       ROW_NUMBER() OVER (
           PARTITION BY h.DocEntry
           ORDER BY COALESCE(d.VisOrder, d.LineNum), d.LineNum
       ) AS Posicion
INTO #KitLineas
FROM dbo.OINV h
INNER JOIN dbo.INV1 d ON d.DocEntry = h.DocEntry
WHERE h.Series <> 88 AND h.CANCELED = 'N'
  AND h.DocDate >= @FechaIni
  AND h.DocDate < DATEADD(day, 1, CONVERT(datetime2, @FechaFin))
  AND (@DocEntry IS NULL OR h.DocEntry = @DocEntry);

;WITH Orden AS (
    SELECT l.*,
           MAX(CASE WHEN ISNULL(l.TreeType, '') <> 'I' THEN l.Posicion END)
               OVER (PARTITION BY l.DocEntry ORDER BY l.Posicion
                     ROWS UNBOUNDED PRECEDING) AS PosicionAncla
    FROM #KitLineas l
)
SELECT l.*,
       CASE WHEN l.TreeType = 'I' AND a.TreeType = 'S'
                  AND l.PrntLnNum IS NULL AND a.TaxOnly = 'N'
            THEN a.LineNum END AS LineaKit,
       CASE WHEN l.TreeType = 'I' AND a.TreeType = 'S'
                  AND l.PrntLnNum IS NULL AND a.TaxOnly = 'N'
            THEN a.LineNum ELSE l.LineNum END AS LineaInforme,
       CASE WHEN l.TreeType = 'I' AND
                      (a.TreeType IS NULL OR a.TreeType <> 'S'
                       OR l.PrntLnNum IS NOT NULL OR ISNULL(a.TaxOnly, '') <> 'N')
            THEN 1 ELSE 0 END AS EstructuraPendiente
INTO #KitVinculos
FROM Orden l
LEFT JOIN #KitLineas a ON a.DocEntry = l.DocEntry AND a.Posicion = l.PosicionAncla;

-- Costo consolidado por OCURRENCIA del kit: DocEntry + LineNum del encabezado.
;WITH Componentes AS (
    SELECT DocEntry, LineaKit,
           COUNT(*) AS Componentes,
           SUM(CASE WHEN CostoOriginal <> 0 THEN 1 ELSE 0 END) AS ComponentesConCosto,
           SUM(CASE WHEN CostoOriginal IS NULL THEN 1 ELSE 0 END) AS ComponentesSinDato,
           SUM(CostoOriginal) AS CostoComponentes,
           SUM(CASE WHEN LineTotal <> 0 OR LineTotal IS NULL THEN 1 ELSE 0 END) AS VentasEnComponentes,
           SUM(CASE WHEN ISNULL(TaxOnly, '') <> 'N' THEN 1 ELSE 0 END) AS ComponentesExcluidos
    FROM #KitVinculos
    WHERE LineaKit IS NOT NULL
    GROUP BY DocEntry, LineaKit
), Evaluacion AS (
    SELECT h.*,
           ISNULL(c.Componentes, 0) AS Componentes,
           c.CostoComponentes,
           CASE
               WHEN h.EstructuraPendiente = 1 OR h.PrntLnNum IS NOT NULL THEN 'ESTRUCTURA PENDIENTE'
               -- P identifica un artículo con lista de producción, no un kit de venta.
               -- Se conserva su costo facturado, igual que en una línea N.
               WHEN h.TreeType IS NULL OR h.TreeType NOT IN ('S', 'I', 'N', 'P')
                   THEN 'TIPO DE ARBOL PENDIENTE'
               WHEN h.CostoOriginal IS NULL THEN 'COSTO SIN DATO'
               WHEN h.LineTotal IS NULL THEN 'VENTA SIN DATO'
               WHEN h.TreeType <> 'S' THEN 'ARTICULO'
               WHEN ISNULL(c.Componentes, 0) = 0 THEN 'KIT SIN COMPONENTES'
               WHEN c.ComponentesExcluidos > 0 THEN 'COMPONENTES EXCLUIDOS POR TAXONLY'
               WHEN c.VentasEnComponentes > 0 THEN 'VENTA EN COMPONENTES'
               WHEN c.ComponentesSinDato > 0 THEN 'COSTO DE COMPONENTES SIN DATO'
               WHEN h.CostoOriginal <> 0 AND c.ComponentesConCosto > 0
                   THEN 'COSTO EN KIT Y COMPONENTES'
               WHEN h.CostoOriginal <> 0 THEN 'COSTO EN ENCABEZADO'
               WHEN c.ComponentesConCosto > 0 THEN 'REVISAR COSTO DESDE COMPONENTES'
               ELSE 'KIT SIN COSTO'
           END AS EstadoCosto
    FROM #KitVinculos h
    LEFT JOIN Componentes c ON c.DocEntry = h.DocEntry AND c.LineaKit = h.LineNum
    WHERE h.LineaKit IS NULL AND h.TaxOnly = 'N'
)
SELECT e.*,
       CASE WHEN e.EstadoCosto IN ('ARTICULO', 'COSTO EN ENCABEZADO')
                 THEN e.CostoOriginal
            WHEN e.EstadoCosto = 'REVISAR COSTO DESDE COMPONENTES'
                 THEN e.CostoComponentes
       END AS CostoInforme,
       CASE WHEN e.EstadoCosto IN ('ARTICULO', 'COSTO EN ENCABEZADO')
            THEN 0 ELSE 1 END AS RequiereRevision
INTO #KitCostos
FROM Evaluacion e;

SELECT DocEntry, DocNum, Series, DocDate, CardCode, CardName,
       LineNum AS LineaInforme, TreeType, ItemCode, Dscription, Quantity,
       LineTotal AS Venta, DiscPrcnt, Currency, Rate,
       CostoOriginal AS CostoEncabezadoOriginal, CostoComponentes,
       CostoInforme, LineTotal - CostoInforme AS DiferenciaVentaCosto,
       100.0 * (LineTotal - CostoInforme) / NULLIF(LineTotal, 0) AS PorcentajeSobreVenta,
       Componentes, EstadoCosto, RequiereRevision
FROM #KitCostos
ORDER BY DocEntry, Posicion;

-- Trazabilidad: estos costos originales NO son otra base para sumar al informe.
SELECT v.DocEntry, v.DocNum, v.Series, v.LineNum, v.VisOrder, v.TreeType,
       v.PrntLnNum, v.LineaKit, v.LineaInforme, v.ItemCode, v.Dscription,
       v.Quantity, v.LineTotal, v.GrossBuyPr, v.CostoOriginal, v.TaxOnly,
       v.Currency, v.Rate, v.EstructuraPendiente,
       c.EstadoCosto AS EstadoDeLaFilaComercial,
       CASE WHEN v.LineaKit IS NOT NULL AND v.TaxOnly = 'N' THEN 1 ELSE 0 END AS SoloDetalle
FROM #KitVinculos v
LEFT JOIN #KitCostos c ON c.DocEntry = v.DocEntry AND c.LineNum = v.LineaInforme
ORDER BY v.DocEntry, v.Posicion;

DROP TABLE #KitCostos;
DROP TABLE #KitVinculos;
DROP TABLE #KitLineas;
