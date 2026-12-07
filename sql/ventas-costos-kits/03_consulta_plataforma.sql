/*
  Nuevo informe: Ventas y costos con kits. Revisar y ejecutar por el desarrollador.
  Generado por build-procedure.mjs desde 02_consolidacion_kits.sql.
  Instala un procedimiento de LECTURA en Planos_Symphony; no modifica SAP.
  No hay tabla de carga ni job: consulta bajo demanda, rango máximo de 31 días.
  Requiere permisos de lectura sobre las fuentes SAP además de EXECUTE del SP,
  o firma del módulo configurada por DBA. No habilitar TRUSTWORTHY para resolverlo.
  Conserva los INNER JOIN de dimensiones del query original. Devuelve el conteo
  de filas excluidas por esos joins, para que el portal advierta al usuario.
  Rollback: retirar permiso del informe y revertir API/frontend. El SP puede
  quedar sin uso; eliminarlo solo tras verificar que no tiene consumidores.
*/
USE [Planos_Symphony];
GO
CREATE OR ALTER PROCEDURE dbo.SP_Consultar_Ventas_Costos_Kits
    @FechaIni date,
    @FechaFin date,
    @DocNum int = NULL,
    @Buscar nvarchar(100) = N'',
    @Tipo varchar(10) = 'todos',
    @Revision varchar(12) = 'todos',
    @Pagina int = 1,
    @Tamano int = 50
AS
BEGIN
SET NOCOUNT ON;
IF @FechaIni IS NULL OR @FechaFin IS NULL OR @FechaIni > @FechaFin
   OR DATEDIFF(day, @FechaIni, @FechaFin) > 30
   OR @FechaFin >= '99991231'
    THROW 50001, N'El rango debe tener entre 1 y 31 días.', 1;
IF @Pagina IS NULL OR @Pagina < 1 OR @Pagina > 1000000
   OR @Tamano IS NULL OR @Tamano < 1 OR @Tamano > 100
    THROW 50002, N'Paginación inválida.', 1;
IF @Tipo IS NULL OR @Tipo NOT IN ('todos', 'kits', 'articulos')
   OR @Revision IS NULL OR @Revision NOT IN ('todos', 'pendientes', 'confirmados')
    THROW 50003, N'Filtros inválidos.', 1;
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
FROM FIRPLAK_SA.dbo.OINV h
INNER JOIN FIRPLAK_SA.dbo.INV1 d ON d.DocEntry = h.DocEntry
WHERE h.Series <> 88 AND h.CANCELED = 'N'
  AND h.DocDate >= @FechaIni
  AND h.DocDate < DATEADD(day, 1, CONVERT(datetime2, @FechaFin))
  AND (@DocNum IS NULL OR h.DocNum = @DocNum);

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


/* Enriquecer DESPUÉS de agrupar para que los joins de catálogos no separen
   componentes de su kit. Se conservan las dimensiones y reglas del query origen. */
SELECT c.*,
       CASE WHEN ISNULL(DATALENGTH(d.U_TIENDAS), 0) = 0 THEN senior.SlpName ELSE tiendaSenior.SlpName END AS VendedorSenior,
       CASE WHEN ISNULL(DATALENGTH(d.U_TIENDAS), 0) = 0 THEN junior.Name ELSE tiendaJunior.Name END AS VendedorJunior,
       CASE WHEN ISNULL(DATALENGTH(d.U_TIENDAS), 0) = 0 THEN zona.Descript ELSE tiendaZona.Descript END AS Zona,
       CASE WHEN ISNULL(DATALENGTH(d.U_TIENDAS), 0) = 0 THEN territorio.Descript ELSE tiendaTerritorio.Descript END AS Territorio,
       grupo.GroupName AS GrupoCliente, subgrupo.Name AS SubgrupoCliente,
       d.U_TIENDAS AS CodigoPuntoVenta, tienda.CardName AS PuntoVenta,
       CASE WHEN ISNULL(DATALENGTH(d.U_TIENDAS), 0) = 0 THEN cliente.U_CENTRODECTOS ELSE tienda.U_CENTRODECTOS END AS CentroCostos,
       grupoArticulo.ItmsGrpNam AS GrupoArticulo, articulo.U_GRUPO AS Familia,
       obra.Name AS Obra, direccion.CityS AS Ciudad, cliente.Phone1 AS Telefono
INTO #KitDimensionadas
FROM #KitCostos c
INNER JOIN FIRPLAK_SA.dbo.OINV h ON h.DocEntry = c.DocEntry
INNER JOIN FIRPLAK_SA.dbo.INV1 d ON d.DocEntry = c.DocEntry AND d.LineNum = c.LineNum
INNER JOIN FIRPLAK_SA.dbo.INV12 direccion ON direccion.DocEntry = h.DocEntry
INNER JOIN FIRPLAK_SA.dbo.OCRD cliente ON cliente.CardCode = h.CardCode
INNER JOIN FIRPLAK_SA.dbo.OTER territorio ON territorio.TerritryID = cliente.Territory
INNER JOIN FIRPLAK_SA.dbo.OTER zona ON zona.TerritryID = territorio.Parent
INNER JOIN FIRPLAK_SA.dbo.OCRG grupo ON grupo.GroupCode = cliente.GroupCode
INNER JOIN FIRPLAK_SA.dbo.OSLP senior ON senior.SlpCode = h.SlpCode
INNER JOIN FIRPLAK_SA.dbo.[@FIR_SUBGRUPOCLIENTE] subgrupo ON subgrupo.Code = cliente.U_SUBGROUPCODE
LEFT JOIN FIRPLAK_SA.dbo.OCPR obra ON obra.CntctCode = h.CntctCode
LEFT JOIN FIRPLAK_SA.dbo.[@FIR_VENDEDORJUNIOR] junior ON junior.Code = cliente.U_VENDEDORJUNIOR
LEFT JOIN FIRPLAK_SA.dbo.OCRD tienda ON tienda.CardCode = d.U_TIENDAS
LEFT JOIN FIRPLAK_SA.dbo.OSLP tiendaSenior ON tiendaSenior.SlpCode = tienda.SlpCode
LEFT JOIN FIRPLAK_SA.dbo.[@FIR_VENDEDORJUNIOR] tiendaJunior ON tiendaJunior.Code = tienda.U_VENDEDORJUNIOR
LEFT JOIN FIRPLAK_SA.dbo.OTER tiendaTerritorio ON tiendaTerritorio.TerritryID = tienda.Territory
LEFT JOIN FIRPLAK_SA.dbo.OTER tiendaZona ON tiendaZona.TerritryID = tiendaTerritorio.Parent
LEFT JOIN FIRPLAK_SA.dbo.OITM articulo ON articulo.ItemCode = c.ItemCode
LEFT JOIN FIRPLAK_SA.dbo.OITB grupoArticulo ON grupoArticulo.ItmsGrpCod = articulo.ItmsGrpCod;

-- Fallar en lugar de duplicar montos si un catálogo produce más de una fila.
CREATE UNIQUE CLUSTERED INDEX IX_KitDimensionadas ON #KitDimensionadas (DocEntry, LineNum);

SELECT *, ROW_NUMBER() OVER (ORDER BY DocDate DESC, DocEntry DESC, Posicion) AS Fila
INTO #KitFiltradas
FROM #KitDimensionadas
WHERE (@Tipo = 'todos' OR (@Tipo = 'kits' AND TreeType = 'S') OR (@Tipo = 'articulos' AND TreeType <> 'S'))
  AND (@Revision = 'todos' OR (@Revision = 'pendientes' AND RequiereRevision = 1) OR (@Revision = 'confirmados' AND RequiereRevision = 0))
  AND (ISNULL(@Buscar, '') = '' OR CHARINDEX(@Buscar, CONCAT(ItemCode, ' ', Dscription, ' ', CardCode, ' ', CardName,
       ' ', VendedorSenior, ' ', VendedorJunior, ' ', Zona, ' ', Territorio, ' ', GrupoCliente, ' ', SubgrupoCliente,
       ' ', CodigoPuntoVenta, ' ', PuntoVenta, ' ', CentroCostos, ' ', GrupoArticulo, ' ', Familia,
       ' ', Obra, ' ', Ciudad, ' ', Telefono)) > 0);

-- Totales SOLO de filas confirmadas; no presentar una suma parcial como total general.
SELECT COUNT(*) AS total,
       ISNULL(SUM(CASE WHEN RequiereRevision = 1 THEN 1 ELSE 0 END), 0) AS pending,
       ISNULL(SUM(CASE WHEN TreeType = 'S' THEN 1 ELSE 0 END), 0) AS kits,
       ISNULL(SUM(CASE WHEN RequiereRevision = 0 THEN LineTotal ELSE 0 END), 0) AS sales,
       ISNULL(SUM(CASE WHEN RequiereRevision = 0 THEN CostoInforme ELSE 0 END), 0) AS cost,
       ISNULL(SUM(CASE WHEN RequiereRevision = 0 THEN LineTotal - CostoInforme ELSE 0 END), 0) AS difference,
       (SELECT COUNT(*) FROM #KitCostos c WHERE NOT EXISTS (
           SELECT 1 FROM #KitDimensionadas d WHERE d.DocEntry = c.DocEntry AND d.LineNum = c.LineNum
       )) AS excludedByDimensions
FROM #KitFiltradas;

SELECT * INTO #KitPagina FROM #KitFiltradas
WHERE Fila > CONVERT(bigint, @Pagina - 1) * @Tamano AND Fila <= CONVERT(bigint, @Pagina) * @Tamano;

SELECT * FROM #KitPagina ORDER BY Fila;
SELECT v.DocEntry, v.LineaInforme, v.LineNum, v.VisOrder, v.TreeType,
       v.ItemCode, v.Dscription, v.Quantity, v.LineTotal, v.GrossBuyPr,
       v.CostoOriginal, v.TaxOnly
FROM #KitVinculos v
INNER JOIN #KitPagina p ON p.DocEntry = v.DocEntry AND p.LineNum = v.LineaKit
ORDER BY v.DocEntry, v.LineaInforme, v.Posicion;
END;
GO

/* Prueba tras instalar:
EXEC dbo.SP_Consultar_Ventas_Costos_Kits
    @FechaIni = '20261207', @FechaFin = '20261207', @DocNum = 172779;
Esperado: total=1, pending=0, sales=500337, cost=260129.94,
difference=240207.06; 1 fila comercial y 2 componentes.
No se otorgan permisos automáticamente ni se ejecuta el SP durante la instalación.
*/
