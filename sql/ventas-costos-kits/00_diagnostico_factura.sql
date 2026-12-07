/*
  Consulta SAP: ventas y costos con kits. Diagnóstico de solo lectura.
  Ejecutar en FIRPLAK_SA. No modifica datos ni objetos.
  Reemplazar NULL por un número real de factura (OINV.DocNum).
  Si el número se repite entre series, se devuelven todas las coincidencias.
  No determina parentesco por código ni usa la lista de materiales actual:
  primero se debe verificar la estructura que quedó guardada en la factura.
*/
DECLARE @DocNum int = NULL;

-- Estructura disponible: confirmar campos de tipo de árbol, orden y parentesco.
SELECT t.name AS Tabla, c.column_id AS Orden, c.name AS Columna,
       ty.name AS Tipo, c.max_length AS Longitud, c.is_nullable AS PermiteNull
FROM sys.tables t
INNER JOIN sys.schemas s ON s.schema_id = t.schema_id
INNER JOIN sys.columns c ON c.object_id = t.object_id
INNER JOIN sys.types ty ON ty.user_type_id = c.user_type_id
WHERE s.name = N'dbo' AND t.name IN (N'OINV', N'INV1')
ORDER BY t.name, c.column_id;

IF @DocNum IS NULL
BEGIN
    PRINT N'Indique @DocNum para inspeccionar las líneas reales de una factura con kit.';
    RETURN;
END;

-- Campos confirmados por la consulta proporcionada por el desarrollador.
SELECT h.DocEntry, h.DocNum, h.DocDate, h.Series, h.CANCELED,
       d.ItemCode, d.Dscription, d.Quantity, d.LineTotal, d.DiscPrcnt,
       d.GrossBuyPr AS CostoUnitarioFactura,
       d.Quantity * d.GrossBuyPr AS CostoExtendidoSinConsolidar
FROM dbo.OINV h
INNER JOIN dbo.INV1 d ON d.DocEntry = h.DocEntry
WHERE h.DocNum = @DocNum;

-- Confirmación condicional: no asumir que estos campos existen en esta instalación.
IF COL_LENGTH(N'dbo.INV1', N'LineNum') IS NOT NULL
   AND COL_LENGTH(N'dbo.INV1', N'VisOrder') IS NOT NULL
   AND COL_LENGTH(N'dbo.INV1', N'TreeType') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        SELECT h.DocEntry, h.DocNum, h.Series,
               d.LineNum, d.VisOrder, d.TreeType,
               d.ItemCode, d.Dscription, d.Quantity, d.LineTotal,
               d.GrossBuyPr, d.Quantity * d.GrossBuyPr AS CostoExtendidoSinConsolidar
        FROM dbo.OINV h
        INNER JOIN dbo.INV1 d ON d.DocEntry = h.DocEntry
        WHERE h.DocNum = @Numero
        ORDER BY h.DocEntry, d.VisOrder, d.LineNum;',
        N'@Numero int', @Numero = @DocNum;
END
ELSE
    PRINT N'Faltan campos esperados de diagnóstico. Revisar el resultado de estructura antes de definir la agrupación.';
