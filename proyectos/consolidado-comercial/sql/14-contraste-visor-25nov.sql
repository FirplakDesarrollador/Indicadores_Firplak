-- Consolidado comercial SAP: contraste de B (OV pendientes) con el Visor OV de Logística del 25-nov (AM).
-- Ficha: llm-wiki/proyectos/consolidado-comercial.md (contraste con el Visor del 25-nov).
-- Listas sacadas del cruce OV + artículo entre la hoja "OV PENDIENTES" del Visor y el consolidado del 26-nov 09:30.
--
-- Servidor ITPLAKINFO. SOLO LECTURA. Ejecutar todo el archivo (F5) en SSMS. Pestañas 1 y 2.
-- Compatibilidad 100: sin STRING_SPLIT; las listas van como tablas de valores.

USE Firplak_SA;
SET NOCOUNT ON;

GO

-- 1. OV que están en el consolidado y NO en el Visor, con número anterior al corte (51 OV).
--    Hipótesis: el Visor solo trae "Abierto AUTORIZADO" (Confirmed = Y) y el consolidado todas las abiertas.
SELECT '1_SoloConsolidado' AS Consulta, H.DocNum, CAST(H.DocDate AS date) AS FechaOV, CAST(H.CreateDate AS date) AS Creada, H.DocTime AS HoraCreada,
       H.Confirmed AS Autorizada, H.DocStatus, H.CANCELED, CAST(H.U_TipoPedidos AS nvarchar(10)) AS TipoOV, H.CardName, G.GroupName AS Canal,
       COUNT(*) AS LineasAbiertas, SUM(CASE WHEN L.Quantity <> 0 THEN L.LineTotal * L.OpenQty / L.Quantity ELSE 0 END) AS Saldo
FROM (VALUES (143035), (146853), (147808), (148583), (149493), (150248), (150265), (150270), (150660), (154097), (154769), (157377), (158030), (158272), (158729), (160165), (161763), (161813), (162077), (162186), (162854), (163288), (163610), (164467), (164997), (165139), (165176), (165243), (165323), (165439), (165471), (165600), (165675), (165751), (165775), (165792), (165842), (165847), (165903), (166009), (166034), (166038), (166044), (166057), (166060), (166071), (166074), (166075), (166078), (166079), (2003636)) AS X(DocNum)
JOIN dbo.ORDR H ON H.DocNum = X.DocNum
JOIN dbo.RDR1 L ON L.DocEntry = H.DocEntry AND L.LineStatus = 'O'
LEFT JOIN dbo.OCRD C ON C.CardCode = H.CardCode
LEFT JOIN dbo.OCRG G ON G.GroupCode = C.GroupCode
GROUP BY H.DocNum, H.DocDate, H.CreateDate, H.DocTime, H.Confirmed, H.DocStatus, H.CANCELED, CAST(H.U_TipoPedidos AS nvarchar(10)), H.CardName, G.GroupName
ORDER BY H.Confirmed, H.DocNum;

GO

-- 2. OV que estaban en el Visor y ya NO están abiertas en el consolidado (50 OV): ¿se entregaron o cerraron después del corte?
SELECT '2_SoloVisor' AS Consulta, H.DocNum, H.DocStatus, H.CANCELED, H.Confirmed AS Autorizada, CAST(H.UpdateDate AS date) AS Actualizada,
       SUM(CASE WHEN L.LineStatus = 'O' THEN 1 ELSE 0 END) AS LineasAbiertasHoy, COUNT(*) AS Lineas,
       (SELECT MAX(CAST(E.CreateDate AS date)) FROM dbo.DLN1 DL JOIN dbo.ODLN E ON E.DocEntry = DL.DocEntry
         WHERE DL.BaseType = 17 AND DL.BaseEntry = H.DocEntry) AS UltimaEntregaCreada,
       (SELECT MAX(E.DocTime) FROM dbo.DLN1 DL JOIN dbo.ODLN E ON E.DocEntry = DL.DocEntry
         WHERE DL.BaseType = 17 AND DL.BaseEntry = H.DocEntry AND E.CreateDate = (SELECT MAX(E2.CreateDate) FROM dbo.DLN1 DL2 JOIN dbo.ODLN E2 ON E2.DocEntry = DL2.DocEntry WHERE DL2.BaseType = 17 AND DL2.BaseEntry = H.DocEntry)) AS HoraUltimaEntrega,
       (SELECT MAX(CAST(F.CreateDate AS date)) FROM dbo.INV1 FL JOIN dbo.OINV F ON F.DocEntry = FL.DocEntry
         WHERE FL.BaseType = 17 AND FL.BaseEntry = H.DocEntry) AS UltimaFacturaDirectaCreada
FROM (VALUES (161015), (162923), (164119), (164510), (165401), (165559), (165632), (165687), (165700), (165711), (165716), (165736), (165749), (165758), (165796), (165817), (165818), (165819), (165824), (165852), (165865), (165871), (165872), (165873), (165874), (165877), (165892), (165893), (165906), (165922), (165930), (165980), (165993), (165994), (166007), (166018), (166020), (166021), (166022), (166029), (166030), (166040), (166041), (166045), (166054), (166055), (166058), (166068), (166073), (2003552)) AS X(DocNum)
JOIN dbo.ORDR H ON H.DocNum = X.DocNum
JOIN dbo.RDR1 L ON L.DocEntry = H.DocEntry
GROUP BY H.DocEntry, H.DocNum, H.DocStatus, H.CANCELED, H.Confirmed, H.UpdateDate
ORDER BY UltimaEntregaCreada, H.DocNum;
