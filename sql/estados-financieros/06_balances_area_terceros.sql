/*
  Estados Financieros: balance por área de valoración (Local e IFRS) y balance de terceros (proveedores),
  por empresa (Firplak y Viventta).
  Proyecto: llm-wiki/proyectos/estados-financieros.md

  Base: tres queries de Contabilidad (pegados por el desarrollador el 2026-12-10), con fecha inicial y final
  como parámetros ([%0] y [%1]). Aquí no se corren en SAP en cada consulta: se guardan los movimientos por
  día y la API calcula cualquier rango de fechas (saldo inicial = todo lo anterior a la fecha inicial).

  Reglas que se conservan:
    - Local: OJDT.U_HBT_AreVal IN ('Local', 'Comun'), o U_HBT_AreVal vacío/NULL y OJDT.U_OK1_IFRS distinto de 'I'.
    - IFRS:  OJDT.U_HBT_AreVal IN ('IFRS', 'Comun'),  o U_HBT_AreVal vacío/NULL y OJDT.U_OK1_IFRS distinto de 'L'.
      Un asiento 'Comun' cuenta en los dos. Con U_HBT_AreVal vacío, U_OK1_IFRS 'L' es Local, 'I' es IFRS y 'C' es
      Común; vacío, NULL u otro valor también se trata como Común (entra en los dos libros, igual que en el balance
      de SAP). Si una base no tiene la columna U_OK1_IFRS, los asientos sin área son Común.
      Cambio 2026-12-17: antes, con U_HBT_AreVal vacío, solo contaban U_OK1_IFRS 'L', 'I' y 'C' (como los queries
      originales) y el resto quedaba fuera de los dos libros.
    - Terceros: líneas con JDT1.U_HBT_Tercero informado o con ShortName distinto de la cuenta; el tercero es
      U_HBT_Tercero o, si está vacío, ShortName. Solo proveedores (OCRD.CardType = 'S'), con NIT y grupo (OCRG).
      Sin filtro de área de valoración: suma Local e IFRS (confirmado como intencional por el desarrollador,
      2026-12-10).
    - Débito y crédito sin redondear; saldo inicial, movimiento y saldo final los calcula la API.

  Diferencia con los queries, sin efecto en las cifras: el día se toma de OJDT.RefDate (cabecera) y no de
  JDT1.RefDate (línea), para leer SAP por el índice OJDT_REFDATE; es la misma regla de Informe_balance (en
  Firplak coinciden en todas las líneas de 2025-2026).

  Objetos:
    - dbo.Informe_mov_area_diario: débito y crédito por empresa, día, cuenta y área (EsLocal, EsIFRS).
    - dbo.Informe_mov_terceros_diario: débito y crédito por empresa, día, cuenta y proveedor.
    - dbo.Informe_terceros: proveedores (código, NIT, nombre, grupo). Se recarga en cada corrida.
    - dbo.Informe_cuentas_contables: nombre de cada cuenta (OACT). Se recarga en cada corrida.
    - dbo.Informe_mov_areas_control: último asiento leído por empresa (para la incremental).
    - dbo.sp_Actualizar_Informe_balance_areas: carga incremental (días recientes y días tocados por
      asientos nuevos) o completa (mes por mes). Sin @Empresa, las dos empresas.
    - Se agrega a los jobs de 03 (diario 5:00 y domingo 3:00) y al botón "Actualizar datos" (05).

  Permisos: la API lee las tablas con db_datareader (el usuario informes ya lo tiene). No hay SP nuevos para la API.

  Compatibilidad: nivel 100. Sin CTE, APPLY, TRY_CONVERT, CREATE OR ALTER ni THROW.
  Revisión y ejecución: SOLO el desarrollador.
  Orden: 1) tablas y SP  2) primera carga completa (sección 4)  3) validación (sección 5)  4) jobs y botón (sección 6)
  Rollback: quitar el paso de los jobs (sección 6), volver a crear sp_Atender con la versión de 05 y borrar el SP
  y las cinco tablas. No toca las tablas ni los SP del balance de 5 niveles.
*/

USE [Planos_Symphony];
GO

/* ───────────── 1. Tablas ───────────── */
IF OBJECT_ID(N'dbo.Informe_mov_area_diario', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_mov_area_diario (
        Empresa     nvarchar(20)    NOT NULL,
        Fecha       date            NOT NULL,   -- OJDT.RefDate
        Cuenta      nvarchar(15)    NOT NULL,   -- JDT1.Account
        EsLocal     bit             NOT NULL,
        EsIFRS      bit             NOT NULL,
        Debito      decimal(19, 6)  NOT NULL,
        Credito     decimal(19, 6)  NOT NULL,
        FechaCarga  datetime2(0)    NOT NULL,
        CONSTRAINT PK_Informe_mov_area_diario PRIMARY KEY CLUSTERED (Empresa, Fecha, Cuenta, EsLocal, EsIFRS)
    );
END
GO

IF OBJECT_ID(N'dbo.Informe_mov_terceros_diario', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_mov_terceros_diario (
        Empresa        nvarchar(20)    NOT NULL,
        Fecha          date            NOT NULL,
        Cuenta         nvarchar(15)    NOT NULL,
        CodigoTercero  nvarchar(50)    NOT NULL,   -- U_HBT_Tercero o ShortName
        Debito         decimal(19, 6)  NOT NULL,
        Credito        decimal(19, 6)  NOT NULL,
        FechaCarga     datetime2(0)    NOT NULL,
        CONSTRAINT PK_Informe_mov_terceros_diario PRIMARY KEY CLUSTERED (Empresa, Fecha, Cuenta, CodigoTercero)
    );

    -- Consulta de un proveedor en el tiempo
    CREATE NONCLUSTERED INDEX IX_Informe_mov_terceros_diario_Tercero
        ON dbo.Informe_mov_terceros_diario (Empresa, CodigoTercero, Cuenta, Fecha)
        INCLUDE (Debito, Credito);
END
GO

IF OBJECT_ID(N'dbo.Informe_terceros', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_terceros (
        Empresa        nvarchar(20)   NOT NULL,
        CodigoTercero  nvarchar(50)   NOT NULL,   -- OCRD.CardCode
        NIT            nvarchar(50)   NULL,       -- OCRD.LicTradNum
        Nombre         nvarchar(200)  NULL,       -- OCRD.CardName
        Grupo          nvarchar(100)  NULL,       -- OCRG.GroupName
        FechaCarga     datetime2(0)   NOT NULL,
        CONSTRAINT PK_Informe_terceros PRIMARY KEY CLUSTERED (Empresa, CodigoTercero)
    );
END
GO

IF OBJECT_ID(N'dbo.Informe_cuentas_contables', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_cuentas_contables (
        Empresa     nvarchar(20)   NOT NULL,
        Cuenta      nvarchar(15)   NOT NULL,   -- OACT.AcctCode
        Nombre      nvarchar(200)  NULL,       -- OACT.AcctName
        FechaCarga  datetime2(0)   NOT NULL,
        CONSTRAINT PK_Informe_cuentas_contables PRIMARY KEY CLUSTERED (Empresa, Cuenta)
    );
END
GO

IF OBJECT_ID(N'dbo.Informe_mov_areas_control', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_mov_areas_control (
        Empresa        nvarchar(20)  NOT NULL,
        UltimoTransId  int           NOT NULL,
        FechaCarga     datetime2(0)  NOT NULL,
        CONSTRAINT PK_Informe_mov_areas_control PRIMARY KEY (Empresa)
    );
END
GO

/* ───────────── 2. SP de actualización ───────────── */
IF OBJECT_ID(N'dbo.sp_Actualizar_Informe_balance_areas', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_Actualizar_Informe_balance_areas;
GO

CREATE PROCEDURE dbo.sp_Actualizar_Informe_balance_areas
    @CargaCompleta bit          = 0,     -- 1 = toda la historia de SAP, mes por mes (primera carga y domingo)
    @DiasVentana   int          = 7,     -- Incremental: días recientes que siempre se vuelven a leer
    @Empresa       nvarchar(20) = NULL   -- Firplak | Viventta; NULL = las dos
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    /* ── Sin empresa: una corrida por empresa. Si una falla, se intenta la otra y al final se informa. ── */
    IF @Empresa IS NULL
    BEGIN
        DECLARE @ErrorEmpresas nvarchar(4000);

        BEGIN TRY
            EXEC dbo.sp_Actualizar_Informe_balance_areas @CargaCompleta, @DiasVentana, N'Firplak';
        END TRY
        BEGIN CATCH
            SET @ErrorEmpresas = N'Firplak: ' + LEFT(ERROR_MESSAGE(), 1900);
        END CATCH

        BEGIN TRY
            EXEC dbo.sp_Actualizar_Informe_balance_areas @CargaCompleta, @DiasVentana, N'Viventta';
        END TRY
        BEGIN CATCH
            SET @ErrorEmpresas = ISNULL(@ErrorEmpresas + N' | ', N'') + N'Viventta: ' + LEFT(ERROR_MESSAGE(), 1900);
        END CATCH

        IF @ErrorEmpresas IS NOT NULL RAISERROR (N'%s', 16, 1, @ErrorEmpresas);
        RETURN;
    END

    DECLARE @Db sysname = CASE @Empresa WHEN N'Firplak' THEN N'Firplak_SA' WHEN N'Viventta' THEN N'DBViventta' END;
    IF @Db IS NULL
    BEGIN
        RAISERROR (N'Empresa no válida: use Firplak o Viventta.', 16, 1);
        RETURN;
    END

    DECLARE @Proceso        nvarchar(100) = N'Informe_balance_areas' + CASE WHEN @Empresa = N'Firplak' THEN N'' ELSE N'_' + @Empresa END;
    DECLARE @Recurso        nvarchar(255) = N'sp_Actualizar_Informe_balance_areas_' + @Empresa;
    DECLARE @Inicio         datetime2(0) = sysdatetime();
    DECLARE @Modo           nvarchar(20) = CASE WHEN @CargaCompleta = 1 THEN N'COMPLETA' ELSE N'INCREMENTAL' END;
    DECLARE @Hoy            date = CAST(GETDATE() AS date);
    DECLARE @UltimoTransId  int;
    DECLARE @MaxTransId     int;
    DECLARE @PrimerDia      date;
    DECLARE @MesCarga       date;
    DECLARE @TieneOk1       int;
    DECLARE @ExprOk1        nvarchar(100);
    DECLARE @Select         nvarchar(max);
    DECLARE @Sql            nvarchar(max);
    DECLARE @Eliminados     int = 0;
    DECLARE @Insertados     int = 0;
    DECLARE @Bloqueo        int;
    DECLARE @Error          nvarchar(4000);

    EXEC @Bloqueo = sp_getapplock
        @Resource = @Recurso, @LockMode = N'Exclusive', @LockOwner = N'Session', @LockTimeout = 0;
    IF @Bloqueo < 0
    BEGIN
        INSERT INTO dbo.Cargas_Log (Proceso, Modo, Inicio, Fin, Eliminados, Insertados, Error)
        VALUES (@Proceso, @Modo, @Inicio, sysdatetime(), 0, 0, N'Omitida: ya hay una carga en curso.');
        RETURN;
    END

    BEGIN TRY
        IF OBJECT_ID('tempdb..#Dias') IS NOT NULL DROP TABLE #Dias;
        IF OBJECT_ID('tempdb..#Det') IS NOT NULL DROP TABLE #Det;
        IF OBJECT_ID('tempdb..#Terceros') IS NOT NULL DROP TABLE #Terceros;
        IF OBJECT_ID('tempdb..#Cuentas') IS NOT NULL DROP TABLE #Cuentas;

        CREATE TABLE #Dias (Fecha date NOT NULL PRIMARY KEY);
        -- Detalle por día, cuenta, tercero (NULL si la línea no lleva tercero) y área
        CREATE TABLE #Det (
            Fecha          date            NOT NULL,
            Cuenta         nvarchar(15)    COLLATE DATABASE_DEFAULT NOT NULL,
            CodigoTercero  nvarchar(50)    COLLATE DATABASE_DEFAULT NULL,
            EsLocal        bit             NOT NULL,
            EsIFRS         bit             NOT NULL,
            Debito         decimal(19, 6)  NOT NULL,
            Credito        decimal(19, 6)  NOT NULL
        );
        CREATE TABLE #Terceros (
            CodigoTercero  nvarchar(50)   COLLATE DATABASE_DEFAULT NOT NULL PRIMARY KEY,
            NIT            nvarchar(50)   COLLATE DATABASE_DEFAULT NULL,
            Nombre         nvarchar(200)  COLLATE DATABASE_DEFAULT NULL,
            Grupo          nvarchar(100)  COLLATE DATABASE_DEFAULT NULL
        );
        CREATE TABLE #Cuentas (
            Cuenta  nvarchar(15)   COLLATE DATABASE_DEFAULT NOT NULL PRIMARY KEY,
            Nombre  nvarchar(200)  COLLATE DATABASE_DEFAULT NULL
        );

        -- U_OK1_IFRS: si la base no tiene la columna, los asientos sin área son Común (NULL no es 'L' ni 'I')
        SET @Sql = REPLACE(N'SELECT @TieneOk1 = COUNT(1) FROM {db}.sys.columns
                             WHERE object_id = OBJECT_ID(N''{dbtxt}.dbo.OJDT'') AND name = N''U_OK1_IFRS'';',
                           N'{db}', QUOTENAME(@Db));
        SET @Sql = REPLACE(@Sql, N'{dbtxt}', @Db);
        EXEC sp_executesql @Sql, N'@TieneOk1 int OUTPUT', @TieneOk1 = @TieneOk1 OUTPUT;
        SET @ExprOk1 = CASE WHEN @TieneOk1 > 0 THEN N'T.U_OK1_IFRS' ELSE N'CAST(NULL AS nvarchar(10))' END;

        SET @Sql = REPLACE(N'SELECT @MaxTransId = MAX(TransId) FROM {db}.dbo.OJDT WITH (NOLOCK);', N'{db}', QUOTENAME(@Db));
        EXEC sp_executesql @Sql, N'@MaxTransId int OUTPUT', @MaxTransId = @MaxTransId OUTPUT;

        -- Lectura de movimientos: el mismo SELECT para la completa (por mes) y la incremental (por días).
        -- {desde} lo reemplaza cada modo.
        SET @Select = N'
            INSERT INTO #Det (Fecha, Cuenta, CodigoTercero, EsLocal, EsIFRS, Debito, Credito)
            SELECT
                CAST(T.RefDate AS date),
                J.Account,
                CASE WHEN NULLIF(J.U_HBT_Tercero, '''') IS NOT NULL OR J.ShortName <> J.Account
                     THEN COALESCE(NULLIF(J.U_HBT_Tercero, ''''), J.ShortName) END,
                CASE WHEN T.U_HBT_AreVal IN (''Local'', ''Comun'')
                       OR (ISNULL(T.U_HBT_AreVal, '''') = '''' AND ISNULL({ok1}, '''') <> ''I'') THEN 1 ELSE 0 END,
                CASE WHEN T.U_HBT_AreVal IN (''IFRS'', ''Comun'')
                       OR (ISNULL(T.U_HBT_AreVal, '''') = '''' AND ISNULL({ok1}, '''') <> ''L'') THEN 1 ELSE 0 END,
                SUM(ISNULL(J.Debit, 0)),
                SUM(ISNULL(J.Credit, 0))
            {desde}
                INNER JOIN {db}.dbo.JDT1 J WITH (NOLOCK) ON J.TransId = T.TransId
            WHERE T.TransId <= @MaxTransId {filtro}
            GROUP BY
                CAST(T.RefDate AS date),
                J.Account,
                CASE WHEN NULLIF(J.U_HBT_Tercero, '''') IS NOT NULL OR J.ShortName <> J.Account
                     THEN COALESCE(NULLIF(J.U_HBT_Tercero, ''''), J.ShortName) END,
                CASE WHEN T.U_HBT_AreVal IN (''Local'', ''Comun'')
                       OR (ISNULL(T.U_HBT_AreVal, '''') = '''' AND ISNULL({ok1}, '''') <> ''I'') THEN 1 ELSE 0 END,
                CASE WHEN T.U_HBT_AreVal IN (''IFRS'', ''Comun'')
                       OR (ISNULL(T.U_HBT_AreVal, '''') = '''' AND ISNULL({ok1}, '''') <> ''L'') THEN 1 ELSE 0 END
            OPTION (MAXDOP 2, RECOMPILE);';
        SET @Select = REPLACE(@Select, N'{ok1}', @ExprOk1);

        /* ── Paso 1. Movimientos ── */
        IF @CargaCompleta = 1
        BEGIN
            SET @Sql = REPLACE(N'SELECT @PrimerDia = MIN(RefDate) FROM {db}.dbo.OJDT WITH (NOLOCK);', N'{db}', QUOTENAME(@Db));
            EXEC sp_executesql @Sql, N'@PrimerDia date OUTPUT', @PrimerDia = @PrimerDia OUTPUT;
            SET @MesCarga = DATEADD(DAY, 1 - DAY(@PrimerDia), @PrimerDia);

            SET @Sql = REPLACE(REPLACE(REPLACE(@Select,
                N'{desde}', N'FROM {db}.dbo.OJDT T WITH (NOLOCK)'),
                N'{filtro}', N'AND T.RefDate >= @MesCarga AND T.RefDate < DATEADD(MONTH, 1, @MesCarga) AND T.RefDate <= @Hoy'),
                N'{db}', QUOTENAME(@Db));

            -- Un mes por consulta para no tener una lectura larga sobre SAP
            WHILE @MesCarga <= @Hoy
            BEGIN
                EXEC sp_executesql @Sql, N'@MesCarga date, @Hoy date, @MaxTransId int',
                    @MesCarga = @MesCarga, @Hoy = @Hoy, @MaxTransId = @MaxTransId;
                SET @MesCarga = DATEADD(MONTH, 1, @MesCarga);
            END

            IF NOT EXISTS (SELECT 1 FROM #Det)
                RAISERROR (N'La carga completa no devolvió movimientos; se conserva la carga anterior.', 16, 1);
        END
        ELSE
        BEGIN
            SELECT @UltimoTransId = UltimoTransId FROM dbo.Informe_mov_areas_control WHERE Empresa = @Empresa;
            IF @UltimoTransId IS NULL
                RAISERROR (N'No hay carga previa de esta empresa: ejecute primero con @CargaCompleta = 1.', 16, 1);

            -- Días recientes y días tocados por asientos nuevos, aunque tengan fecha atrás
            SET @Sql = REPLACE(N'
                INSERT INTO #Dias (Fecha)
                SELECT CAST(T.RefDate AS date)
                FROM {db}.dbo.OJDT T WITH (NOLOCK)
                WHERE T.RefDate >= DATEADD(DAY, -@DiasVentana, @Hoy) AND T.RefDate <= @Hoy
                GROUP BY CAST(T.RefDate AS date);

                INSERT INTO #Dias (Fecha)
                SELECT CAST(T.RefDate AS date)
                FROM {db}.dbo.OJDT T WITH (NOLOCK)
                WHERE T.TransId > @UltimoTransId AND T.TransId <= @MaxTransId AND T.RefDate <= @Hoy
                    AND NOT EXISTS (SELECT 1 FROM #Dias d WHERE d.Fecha = CAST(T.RefDate AS date))
                GROUP BY CAST(T.RefDate AS date);', N'{db}', QUOTENAME(@Db));
            EXEC sp_executesql @Sql, N'@DiasVentana int, @Hoy date, @UltimoTransId int, @MaxTransId int',
                @DiasVentana = @DiasVentana, @Hoy = @Hoy, @UltimoTransId = @UltimoTransId, @MaxTransId = @MaxTransId;

            SET @Sql = REPLACE(REPLACE(REPLACE(@Select,
                N'{desde}', N'FROM #Dias d INNER JOIN {db}.dbo.OJDT T WITH (NOLOCK)
                                ON T.RefDate >= d.Fecha AND T.RefDate < DATEADD(DAY, 1, d.Fecha)'),
                N'{filtro}', N''),
                N'{db}', QUOTENAME(@Db));
            EXEC sp_executesql @Sql, N'@MaxTransId int', @MaxTransId = @MaxTransId;
        END

        /* ── Paso 2. Proveedores y nombres de cuentas (se recargan completos) ── */
        SET @Sql = REPLACE(N'
            INSERT INTO #Terceros (CodigoTercero, NIT, Nombre, Grupo)
            SELECT P.CardCode, P.LicTradNum, P.CardName, G.GroupName
            FROM {db}.dbo.OCRD P WITH (NOLOCK)
                LEFT JOIN {db}.dbo.OCRG G WITH (NOLOCK) ON G.GroupCode = P.GroupCode
            WHERE P.CardType = ''S'';

            INSERT INTO #Cuentas (Cuenta, Nombre)
            SELECT A.AcctCode, A.AcctName
            FROM {db}.dbo.OACT A WITH (NOLOCK);', N'{db}', QUOTENAME(@Db));
        EXEC sp_executesql @Sql;

        /* ── Paso 3. Guardar ── */
        BEGIN TRANSACTION;

            IF @CargaCompleta = 1
            BEGIN
                DELETE FROM dbo.Informe_mov_area_diario WHERE Empresa = @Empresa;
                SET @Eliminados = @@ROWCOUNT;
                DELETE FROM dbo.Informe_mov_terceros_diario WHERE Empresa = @Empresa;
                SET @Eliminados = @Eliminados + @@ROWCOUNT;
            END
            ELSE
            BEGIN
                DELETE m FROM dbo.Informe_mov_area_diario m INNER JOIN #Dias d ON d.Fecha = m.Fecha WHERE m.Empresa = @Empresa;
                SET @Eliminados = @@ROWCOUNT;
                DELETE m FROM dbo.Informe_mov_terceros_diario m INNER JOIN #Dias d ON d.Fecha = m.Fecha WHERE m.Empresa = @Empresa;
                SET @Eliminados = @Eliminados + @@ROWCOUNT;
            END

            -- Por área: solo movimientos que cuentan en Local o en IFRS
            INSERT INTO dbo.Informe_mov_area_diario (Empresa, Fecha, Cuenta, EsLocal, EsIFRS, Debito, Credito, FechaCarga)
            SELECT @Empresa, d.Fecha, d.Cuenta, d.EsLocal, d.EsIFRS, SUM(d.Debito), SUM(d.Credito), @Inicio
            FROM #Det d
            WHERE d.EsLocal = 1 OR d.EsIFRS = 1
            GROUP BY d.Fecha, d.Cuenta, d.EsLocal, d.EsIFRS;
            SET @Insertados = @@ROWCOUNT;

            -- Por proveedor: todas las áreas (como el query de Contabilidad)
            INSERT INTO dbo.Informe_mov_terceros_diario (Empresa, Fecha, Cuenta, CodigoTercero, Debito, Credito, FechaCarga)
            SELECT @Empresa, d.Fecha, d.Cuenta, d.CodigoTercero, SUM(d.Debito), SUM(d.Credito), @Inicio
            FROM #Det d
                INNER JOIN #Terceros t ON t.CodigoTercero = d.CodigoTercero
            GROUP BY d.Fecha, d.Cuenta, d.CodigoTercero;
            SET @Insertados = @Insertados + @@ROWCOUNT;

            DELETE FROM dbo.Informe_terceros WHERE Empresa = @Empresa;
            INSERT INTO dbo.Informe_terceros (Empresa, CodigoTercero, NIT, Nombre, Grupo, FechaCarga)
            SELECT @Empresa, CodigoTercero, NULLIF(LTRIM(RTRIM(NIT)), N''), NULLIF(LTRIM(RTRIM(Nombre)), N''),
                   NULLIF(LTRIM(RTRIM(Grupo)), N''), @Inicio
            FROM #Terceros;

            DELETE FROM dbo.Informe_cuentas_contables WHERE Empresa = @Empresa;
            INSERT INTO dbo.Informe_cuentas_contables (Empresa, Cuenta, Nombre, FechaCarga)
            SELECT @Empresa, Cuenta, Nombre, @Inicio FROM #Cuentas;

            IF EXISTS (SELECT 1 FROM dbo.Informe_mov_areas_control WHERE Empresa = @Empresa)
                UPDATE dbo.Informe_mov_areas_control SET UltimoTransId = @MaxTransId, FechaCarga = @Inicio WHERE Empresa = @Empresa;
            ELSE
                INSERT INTO dbo.Informe_mov_areas_control (Empresa, UltimoTransId, FechaCarga) VALUES (@Empresa, @MaxTransId, @Inicio);

        COMMIT TRANSACTION;

        INSERT INTO dbo.Cargas_Log (Proceso, Modo, Inicio, Fin, Eliminados, Insertados, Error)
        VALUES (@Proceso, @Modo, @Inicio, sysdatetime(), @Eliminados, @Insertados, NULL);

        DROP TABLE #Dias, #Det, #Terceros, #Cuentas;
        EXEC sp_releaseapplock @Resource = @Recurso, @LockOwner = N'Session';
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        SET @Error = LEFT(ERROR_MESSAGE(), 4000);

        INSERT INTO dbo.Cargas_Log (Proceso, Modo, Inicio, Fin, Eliminados, Insertados, Error)
        VALUES (@Proceso, @Modo, @Inicio, sysdatetime(), 0, 0, @Error);

        EXEC sp_releaseapplock @Resource = @Recurso, @LockOwner = N'Session';
        RAISERROR (N'%s', 16, 1, @Error);
    END CATCH
END
GO

/* ───────────── 3. Botón "Actualizar datos": también recarga estos balances ───────────── */
IF OBJECT_ID(N'dbo.sp_Atender_Solicitudes_Estados_Financieros', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_Atender_Solicitudes_Estados_Financieros;
GO

CREATE PROCEDURE dbo.sp_Atender_Solicitudes_Estados_Financieros
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Inicio datetime2(0) = sysdatetime();
    DECLARE @Error nvarchar(4000);

    -- Solicitudes que quedaron en curso por una corrida que se cortó (p. ej. reinicio del servidor)
    UPDATE dbo.Informe_estados_financieros_solicitudes
    SET Estado = 'ERROR', Fin = sysdatetime(), Mensaje = N'La actualización no terminó (más de 30 minutos en curso).'
    WHERE Estado = 'EN_CURSO' AND Inicio < DATEADD(MINUTE, -30, sysdatetime());

    IF NOT EXISTS (SELECT 1 FROM dbo.Informe_estados_financieros_solicitudes WHERE Estado = 'PENDIENTE')
        RETURN;

    -- Todas las pendientes se atienden con una sola corrida
    UPDATE dbo.Informe_estados_financieros_solicitudes
    SET Estado = 'EN_CURSO', Inicio = @Inicio
    WHERE Estado = 'PENDIENTE';

    -- La misma carga incremental del job de las 5:00, para las dos empresas. Si una parte falla se intentan
    -- las demás; el detalle queda también en dbo.Cargas_Log.
    BEGIN TRY
        EXEC dbo.sp_Actualizar_Informe_cuentas_14_74;
    END TRY
    BEGIN CATCH
        SET @Error = N'Cuentas 14 y 74: ' + LEFT(ERROR_MESSAGE(), 1200);
    END CATCH

    BEGIN TRY
        EXEC dbo.sp_Actualizar_Informe_balance;
    END TRY
    BEGIN CATCH
        SET @Error = ISNULL(@Error + N' | ', N'') + N'Balance: ' + LEFT(ERROR_MESSAGE(), 1200);
    END CATCH

    BEGIN TRY
        EXEC dbo.sp_Actualizar_Informe_balance_areas;
    END TRY
    BEGIN CATCH
        SET @Error = ISNULL(@Error + N' | ', N'') + N'Balance Local/IFRS y terceros: ' + LEFT(ERROR_MESSAGE(), 1200);
    END CATCH

    UPDATE dbo.Informe_estados_financieros_solicitudes
    SET Estado = CASE WHEN @Error IS NULL THEN 'OK' ELSE 'ERROR' END,
        Fin = sysdatetime(),
        Mensaje = @Error
    WHERE Estado = 'EN_CURSO' AND Inicio = @Inicio;
END
GO

/* ───────────── 4. Primera carga completa (la ejecuta el desarrollador, de noche si es posible) ─────────────
   Lee toda la historia de SAP mes por mes (como la completa del balance). Antes de terminarla, el botón
   "Actualizar datos" registra un error en la parte de estos balances ("No hay carga previa"); el resto sí carga.
*/
-- EXEC dbo.sp_Actualizar_Informe_balance_areas @CargaCompleta = 1;
-- O una empresa a la vez (Viventta tarda segundos):
-- EXEC dbo.sp_Actualizar_Informe_balance_areas @CargaCompleta = 1, @Empresa = N'Viventta';

/* ───────────── 5. Validación (solo lectura): comparar con los queries de Contabilidad ─────────────
   Correr el query original con @FechaIni = '20260101' y @FechaFin = '20261130' y comparar con:
*/
-- 5.1 Últimas cargas: Error debe ser NULL
-- SELECT TOP (4) Proceso, Modo, Inicio, Fin, Eliminados, Insertados, Error FROM dbo.Cargas_Log
-- WHERE Proceso LIKE N'Informe_balance_areas%' ORDER BY Inicio DESC;

-- 5.2 Balance Local de Firplak, 2026-01-01 a 2026-11-30 (para IFRS cambie EsLocal por EsIFRS)
-- SELECT m.Cuenta, c.Nombre,
--        SUM(CASE WHEN m.Fecha < '20260101' THEN m.Debito - m.Credito ELSE 0 END) AS SaldoInicial,
--        SUM(CASE WHEN m.Fecha >= '20260101' THEN m.Debito ELSE 0 END) AS Debitos,
--        SUM(CASE WHEN m.Fecha >= '20260101' THEN m.Credito ELSE 0 END) AS Creditos
-- FROM dbo.Informe_mov_area_diario m
--     INNER JOIN dbo.Informe_cuentas_contables c ON c.Empresa = m.Empresa AND c.Cuenta = m.Cuenta
-- WHERE m.Empresa = N'Firplak' AND m.EsLocal = 1 AND m.Fecha <= '20261130'
-- GROUP BY m.Cuenta, c.Nombre ORDER BY m.Cuenta;

-- 5.3 Totales del balance de terceros de Firplak en el mismo rango (filas, débitos y créditos)
-- SELECT COUNT_BIG(1) AS Filas, SUM(SaldoInicial) AS SaldoInicial, SUM(Debitos) AS Debitos, SUM(Creditos) AS Creditos
-- FROM (
--     SELECT m.Cuenta, m.CodigoTercero,
--            SUM(CASE WHEN m.Fecha < '20260101' THEN m.Debito - m.Credito ELSE 0 END) AS SaldoInicial,
--            SUM(CASE WHEN m.Fecha >= '20260101' THEN m.Debito ELSE 0 END) AS Debitos,
--            SUM(CASE WHEN m.Fecha >= '20260101' THEN m.Credito ELSE 0 END) AS Creditos
--     FROM dbo.Informe_mov_terceros_diario m
--     WHERE m.Empresa = N'Firplak' AND m.Fecha <= '20261130'
--     GROUP BY m.Cuenta, m.CodigoTercero
-- ) b
-- WHERE b.SaldoInicial <> 0 OR b.Debitos <> 0 OR b.Creditos <> 0;

/* ───────────── 6. Jobs: agregar el paso a los dos jobs de Estados Financieros (en msdb) ─────────────
   El paso 2 (balance) deja de terminar el job y sigue al paso 3. Si el paso 3 falla, el job queda en error.
   Rollback: EXEC msdb.dbo.sp_delete_jobstep @job_name = N'<job>', @step_id = 3; y devolver el paso 2 a
             @on_success_action = 1, @on_fail_action = 2.
*/
USE [msdb];
GO

DECLARE @Job nvarchar(128);
DECLARE @Completa bit;
DECLARE @Comando nvarchar(200);
DECLARE @Rc int;

DECLARE jobs CURSOR LOCAL FAST_FORWARD FOR
    SELECT N'BI - Estados financieros carga incremental', 0
    UNION ALL SELECT N'BI - Estados financieros carga completa', 1;
OPEN jobs;
FETCH NEXT FROM jobs INTO @Job, @Completa;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM msdb.dbo.sysjobs j JOIN msdb.dbo.sysjobsteps s ON s.job_id = j.job_id
                   WHERE j.name = @Job AND s.command LIKE N'%sp_Actualizar_Informe_balance_areas%')
    BEGIN
        -- EXEC no acepta expresiones como parámetro: el comando se arma antes
        SET @Comando = CASE WHEN @Completa = 1
                            THEN N'EXEC dbo.sp_Actualizar_Informe_balance_areas @CargaCompleta = 1;'
                            ELSE N'EXEC dbo.sp_Actualizar_Informe_balance_areas;' END;
        EXEC @Rc = msdb.dbo.sp_update_jobstep @job_name = @Job, @step_id = 2,
            @on_success_action = 3, @on_fail_action = 3;
        IF @Rc = 0
            EXEC @Rc = msdb.dbo.sp_add_jobstep
                @job_name          = @Job,
                @step_name         = N'Balance Local/IFRS y terceros',
                @step_id           = 3,
                @subsystem         = N'TSQL',
                @database_name     = N'Planos_Symphony',
                @command           = @Comando,
                @retry_attempts    = 1,
                @retry_interval    = 5,
                @on_success_action = 1,
                @on_fail_action    = 2;
        IF @Rc <> 0 RAISERROR (N'No se pudo agregar el paso al job %s.', 16, 1, @Job);
        ELSE PRINT N'Paso agregado al job ' + @Job;
    END
    FETCH NEXT FROM jobs INTO @Job, @Completa;
END
CLOSE jobs;
DEALLOCATE jobs;
GO

/* Verificación de los jobs
SELECT j.name, s.step_id, s.step_name, s.command, s.on_success_action, s.on_fail_action
FROM msdb.dbo.sysjobs j JOIN msdb.dbo.sysjobsteps s ON s.job_id = j.job_id
WHERE j.name LIKE N'BI - Estados financieros carga%' ORDER BY j.name, s.step_id;
*/
