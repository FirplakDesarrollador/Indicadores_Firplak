/*
  Solo lectura. Ejecutar en FIRPLAK_SA.
  Muestra aportada: DocEntry 170228, DocNum 172779, serie 310.
  Campos confirmados por los metadatos compartidos el 2026-12-07.
  No filtrar líneas con venta cero: incluyen los componentes del kit.
  No asumir el significado de PrntLnNum ni los valores de TreeType sin revisar la salida.
  StockPrice/StockSum se muestran para comparar; no sustituyen automáticamente GrossBuyPr.
*/
DECLARE @DocEntry int = 170228;

SELECT h.DocEntry, h.DocNum, h.Series, h.DocDate, h.CANCELED,
       d.LineNum, d.VisOrder, d.TreeType, d.PrntLnNum,
       d.ItemCode, d.Dscription, d.Quantity,
       d.Currency, d.Rate, d.TaxOnly,
       d.LineTotal AS VentaLinea,
       d.GrossBuyPr AS CostoUnitarioFactura,
       d.Quantity * d.GrossBuyPr AS CostoTotalLinea,
       d.LineTotal - d.Quantity * d.GrossBuyPr AS DiferenciaVentaCosto,
       100.0 * (d.LineTotal - d.Quantity * d.GrossBuyPr)
           / NULLIF(d.LineTotal, 0) AS PorcentajeSobreVenta,
       d.StockPrice, d.StockSum
FROM dbo.OINV h
INNER JOIN dbo.INV1 d ON d.DocEntry = h.DocEntry
WHERE h.DocEntry = @DocEntry
ORDER BY d.VisOrder, d.LineNum;
