/*
  BI Inventario disponible: tabla de reporte y SP de carga completa.
  Ficha: llm-wiki/bi/inventario-disponible.md (sección 2).

  Origen: FIRPLAK_SA (SAP Business One: OITM, OITW, OWHS, OITB), solo lectura. Destino: Planos_Symphony.
  Grano: una fila por artículo y bodega, solo con disponible mayor que cero. Es una foto del stock de ahora:
  no hay fecha de negocio ni histórico. FechaActualizacion es la hora de la carga (la API la devuelve como updatedAt).

  Reglas (dueña de negocio: Mayerly Marín Galeano; decisiones del desarrollador, 2026-12-01):
    - Disponible = OnHand - IsCommited (así se escribe en SAP), solo si es mayor que 0.
    - Solo artículos vendibles: OITM.SellItem = 'Y'.
    - Hoja PT-01: bodega PT-01 y SOLO los códigos con los prefijos del BI original:
      VROP, VH, VBAN, VCOC, CGRI, VTIN, CROP, CBAN y CCOC.
    - Hoja SALA: Sala Disponible (PT-10 Medellín, PT-11 Cali, PT-12 Bogotá) y
      Sala Exhibición (CN-01 Medellín, CN-03 Cali, PT-13 Bogotá). SIN filtro de prefijos.
    - Familia: OITM.U_Grupo; HIDROPOR e HIDROEMP se agrupan como HIDRO.
    - Tipo TOC: OITM.U_TypeOC (MTOSTD hecho a pedido, MTS hecho para stock,
      PTO comprado o comercializado a pedido, PTS comprado o comercializado desde stock).

  Estrategia: recarga completa (TRUNCATE + INSERT en una transacción) cada 15 minutos. El volumen es bajo
  (~2.200 filas), así que no hace falta el intercambio por SWITCH de costo PT.

  IMPORTANTE: el desarrollador ya ejecutó una versión de este SP en ITPLAKINFO (carga 397: 2.219 filas).
  Este archivo es la versión del repositorio. Antes de dar por cerrada la fase, compara con lo desplegado:
      SELECT OBJECT_DEFINITION(OBJECT_ID(N'Planos_Symphony.dbo.sp_Actualizar_Informe_inventario_disponible'));
  y deja en el repositorio la definición que realmente corre.

  Revisión y ejecución: SOLO el desarrollador, en SSMS. Orden: 1) bitácora y tabla  2) SP  3) primera carga
  4) validación (03_conciliacion.sql)  5) job (02_job_inventario_disponible.sql).
  Rollback: ver el final de este archivo.
*/

USE [Planos_Symphony];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

/* ───────────── 1. Bitácora de cargas (plantilla del repositorio; no se crea si ya existe) ───────────── */
IF OBJECT_ID(N'dbo.Bitacora_Cargas_Informes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Bitacora_Cargas_Informes (
        Id               bigint IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Bitacora_Cargas_Informes PRIMARY KEY,
        Informe          sysname        NOT NULL,
        Inicio           datetime2(0)   NOT NULL,
        Fin              datetime2(0)   NULL,
        FechaDesde       date           NULL,
        FilasEliminadas  int            NULL,
        FilasInsertadas  int            NULL,
        Estado           varchar(20)    NOT NULL,   -- EN_CURSO | OK | ERROR
        Mensaje          nvarchar(4000) NULL
    );
END
GO

/* ───────────── 2. Tabla de reporte ───────────── */
IF OBJECT_ID(N'dbo.Informe_inventario_disponible', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_inventario_disponible (
        TipoHoja             nvarchar(10)   NOT NULL,   -- PT-01 | SALA
        TipoSala             nvarchar(20)   NULL,       -- Disponible | Exhibicion; nulo en PT-01
        CodigoArticulo       nvarchar(50)   NOT NULL,   -- OITM.ItemCode
        DescripcionArticulo  nvarchar(200)  NULL,       -- OITM.ItemName
        CodigoBodega         nvarchar(20)   NOT NULL,   -- OITW.WhsCode
        NombreBodega         nvarchar(100)  NULL,       -- OWHS.WhsName
        Ciudad               nvarchar(50)   NULL,       -- Medellín | Cali | Bogotá en las salas; nulo en PT-01
        TipoTOC              nvarchar(50)   NULL,       -- OITM.U_TypeOC: MTOSTD | MTS | PTO | PTS
        Familia              nvarchar(100)  NULL,       -- OITM.U_Grupo (HIDROPOR e HIDROEMP como HIDRO)
        Disponible           decimal(38, 6) NOT NULL,   -- OnHand - IsCommited, siempre mayor que 0
        FechaActualizacion   datetime2(0)   NOT NULL
            CONSTRAINT DF_Informe_inventario_disponible_Fecha DEFAULT (SYSDATETIME()),
        CONSTRAINT PK_Informe_inventario_disponible PRIMARY KEY CLUSTERED (CodigoArticulo, CodigoBodega)
    );

    -- Filtros de la API: hoja + sala/ciudad, hoja + familia y hoja + tipo TOC.
    CREATE NONCLUSTERED INDEX IX_Informe_inventario_disponible_HojaSalaCiudad
        ON dbo.Informe_inventario_disponible (TipoHoja, TipoSala, Ciudad) INCLUDE (Disponible);
    CREATE NONCLUSTERED INDEX IX_Informe_inventario_disponible_Familia
        ON dbo.Informe_inventario_disponible (TipoHoja, Familia);
    CREATE NONCLUSTERED INDEX IX_Informe_inventario_disponible_TipoTOC
        ON dbo.Informe_inventario_disponible (TipoHoja, TipoTOC);
END
GO

/* ───────────── 3. SP de recarga completa ───────────── */
CREATE OR ALTER PROCEDURE dbo.sp_Actualizar_Informe_inventario_disponible
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @BitacoraId bigint;
    DECLARE @Eliminadas int = 0;
    DECLARE @Insertadas int = 0;
    DECLARE @Ahora      datetime2(0) = SYSDATETIME();
    DECLARE @Error      nvarchar(4000);

    INSERT INTO dbo.Bitacora_Cargas_Informes (Informe, Inicio, Estado)
    VALUES (N'Informe_inventario_disponible', @Ahora, 'EN_CURSO');
    SET @BitacoraId = SCOPE_IDENTITY();

    BEGIN TRY
        BEGIN TRANSACTION;

        -- Recarga completa: es una foto del stock, sin fecha de documento. Si una FK o los permisos impiden
        -- el TRUNCATE, sustituirlo por DELETE FROM dbo.Informe_inventario_disponible;
        TRUNCATE TABLE dbo.Informe_inventario_disponible;
        SET @Eliminadas = @@ROWCOUNT;

        INSERT INTO dbo.Informe_inventario_disponible (
            TipoHoja, TipoSala, CodigoArticulo, DescripcionArticulo, CodigoBodega, NombreBodega,
            Ciudad, TipoTOC, Familia, Disponible, FechaActualizacion
        )
        SELECT
            CASE WHEN T1.WhsCode = N'PT-01' THEN N'PT-01' ELSE N'SALA' END AS TipoHoja,
            CASE
                WHEN T1.WhsCode IN (N'PT-10', N'PT-11', N'PT-12') THEN N'Disponible'
                WHEN T1.WhsCode IN (N'CN-01', N'CN-03', N'PT-13') THEN N'Exhibicion'
                ELSE NULL
            END AS TipoSala,
            T0.ItemCode AS CodigoArticulo,
            T0.ItemName AS DescripcionArticulo,
            T1.WhsCode  AS CodigoBodega,
            T2.WhsName  AS NombreBodega,
            -- Las ciudades salen del código de bodega: no dependen de que OWHS.City esté diligenciada.
            CASE T1.WhsCode
                WHEN N'PT-10' THEN N'Medellín' WHEN N'CN-01' THEN N'Medellín'
                WHEN N'PT-11' THEN N'Cali'     WHEN N'CN-03' THEN N'Cali'
                WHEN N'PT-12' THEN N'Bogotá'   WHEN N'PT-13' THEN N'Bogotá'
                ELSE NULL
            END AS Ciudad,
            LTRIM(RTRIM(T0.U_TypeOC)) AS TipoTOC,
            CASE
                WHEN T0.U_Grupo IN (N'HIDROPOR', N'HIDROEMP') THEN N'HIDRO'
                ELSE LTRIM(RTRIM(T0.U_Grupo))
            END AS Familia,
            T1.OnHand - T1.IsCommited AS Disponible,
            @Ahora AS FechaActualizacion
        FROM FIRPLAK_SA.dbo.OITM AS T0
        INNER JOIN FIRPLAK_SA.dbo.OITW AS T1 ON T0.ItemCode = T1.ItemCode
        INNER JOIN FIRPLAK_SA.dbo.OWHS AS T2 ON T1.WhsCode = T2.WhsCode
        INNER JOIN FIRPLAK_SA.dbo.OITB AS T3 ON T0.ItmsGrpCod = T3.ItmsGrpCod   -- igual que el BI; no alimenta ninguna columna
        WHERE T0.SellItem = N'Y'
          AND (T1.OnHand - T1.IsCommited) > 0
          AND (
                -- Hoja PT-01: solo los prefijos del BI original.
                (
                    T1.WhsCode = N'PT-01'
                    AND (
                        T0.ItemCode LIKE N'VROP%' OR T0.ItemCode LIKE N'VH%'   OR T0.ItemCode LIKE N'VBAN%'
                        OR T0.ItemCode LIKE N'VCOC%' OR T0.ItemCode LIKE N'CGRI%' OR T0.ItemCode LIKE N'VTIN%'
                        OR T0.ItemCode LIKE N'CROP%' OR T0.ItemCode LIKE N'CBAN%' OR T0.ItemCode LIKE N'CCOC%'
                    )
                )
                -- Hoja SALA: sala disponible y sala exhibición, sin filtro de prefijos.
                OR T1.WhsCode IN (N'PT-10', N'PT-11', N'PT-12', N'CN-01', N'CN-03', N'PT-13')
          );

        SET @Insertadas = @@ROWCOUNT;

        COMMIT TRANSACTION;

        UPDATE dbo.Bitacora_Cargas_Informes
        SET Fin = SYSDATETIME(), FilasEliminadas = @Eliminadas, FilasInsertadas = @Insertadas, Estado = 'OK'
        WHERE Id = @BitacoraId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        SET @Error = LEFT(ERROR_MESSAGE(), 4000);

        UPDATE dbo.Bitacora_Cargas_Informes
        SET Fin = SYSDATETIME(), Estado = 'ERROR', Mensaje = @Error
        WHERE Id = @BitacoraId;

        RAISERROR (N'%s', 16, 1, @Error);
    END CATCH
END
GO

/* ───────────── 4. Primera carga (la ejecuta el desarrollador) ─────────────
   EXEC dbo.sp_Actualizar_Informe_inventario_disponible;
   Cifras de referencia de la carga validada el 2026-12-01 (se mueven con el stock):
     PT-01: 685 filas / 685 referencias / 7.226 unidades
     SALA:  1.534 filas / 789 referencias / 3.783 unidades (Disponible 919 / 2.865; Exhibición 615 / 918)
*/

/* ───────────── Rollback (solo si hay que deshacer la migración) ─────────────
   EXEC msdb.dbo.sp_delete_job @job_name = N'BI - Inventario disponible carga completa', @delete_unused_schedule = 1;
   DROP PROCEDURE IF EXISTS dbo.sp_Actualizar_Informe_inventario_disponible;
   DROP TABLE IF EXISTS dbo.Informe_inventario_disponible;
   -- No borres dbo.Bitacora_Cargas_Informes: la comparten otros informes.
*/
