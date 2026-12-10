/* Ejecutar en Planos_Symphony con una cuenta administradora.
   Requiere los SP existentes y sus contratos @Modo, @DiasAtras.
   Antes de activar la API, pasar TODOS los jobs/manuales a los wrappers del final.
   No modifica consultas, reglas de negocio ni horarios de los jobs.
*/
USE [Planos_Symphony];
GO
IF OBJECT_ID(N'dbo.Informe_comercial_refresh', N'U') IS NULL
    CREATE TABLE dbo.Informe_comercial_refresh (
        Reporte nvarchar(20) NOT NULL PRIMARY KEY,
        LoadedAt datetime2(3) NOT NULL
    );
GO
CREATE OR ALTER PROCEDURE dbo.sp_Refrescar_Informe_Comercial
    @Reporte nvarchar(20),
    @VigenciaSegundos int = 60,
    @Modo varchar(12) = 'INCREMENTAL',
    @DiasAtras int = 1,
    @LoadedAt datetime2(3) = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF @Reporte IS NULL OR @Reporte NOT IN (N'Ventas', N'Entregas')
        THROW 50001, N'Reporte comercial inválido.', 1;
    IF @VigenciaSegundos IS NULL OR @VigenciaSegundos < 0 OR @VigenciaSegundos > 3600
        THROW 50001, N'Vigencia inválida.', 1;
    IF @Modo IS NULL OR @Modo NOT IN ('COMPLETA', 'INCREMENTAL') OR @DiasAtras IS NULL OR @DiasAtras < 0
        THROW 50001, N'Modo o ventana inválidos.', 1;
    -- Una completa siempre se ejecuta. El modo de la API es exclusivamente incremental.
    IF @Modo = 'COMPLETA' SET @VigenciaSegundos = 0;
    IF @@TRANCOUNT <> 0 THROW 50001, N'Ejecutar fuera de una transacción existente.', 1;
    DECLARE @LockResult int, @Resource nvarchar(255) = N'InformeComercial:' + @Reporte;
    BEGIN TRY
        BEGIN TRANSACTION;
        EXEC @LockResult = sys.sp_getapplock @Resource = @Resource,
            @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 15000;
        IF @LockResult < 0 THROW 50002, N'No fue posible esperar la actualización comercial.', 1;
        SET @LoadedAt = NULL;
        SELECT @LoadedAt = LoadedAt FROM dbo.Informe_comercial_refresh WHERE Reporte = @Reporte;
        -- Releer la vigencia DESPUÉS del bloqueo, también entre procesos o servidores API.
        IF @VigenciaSegundos = 0 OR @LoadedAt IS NULL
            OR @LoadedAt <= DATEADD(SECOND, -@VigenciaSegundos, SYSUTCDATETIME())
        BEGIN
            IF @Reporte = N'Ventas'
                EXEC dbo.SP_Generar_Informe_Ventas @Modo = @Modo, @DiasAtras = @DiasAtras;
            ELSE
                EXEC dbo.SP_Generar_Informe_Entregas @Modo = @Modo, @DiasAtras = @DiasAtras;
            SET @LoadedAt = SYSUTCDATETIME();
            UPDATE dbo.Informe_comercial_refresh SET LoadedAt = @LoadedAt WHERE Reporte = @Reporte;
            IF @@ROWCOUNT = 0
                INSERT dbo.Informe_comercial_refresh (Reporte, LoadedAt) VALUES (@Reporte, @LoadedAt);
        END;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO
-- Entradas para SQL Agent: fuerza la carga programada y comparte el mismo bloqueo.
CREATE OR ALTER PROCEDURE dbo.sp_Cargar_Ventas_Coordinado
    @Modo varchar(12) = 'INCREMENTAL', @DiasAtras int = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_Refrescar_Informe_Comercial @Reporte = N'Ventas',
        @VigenciaSegundos = 0, @Modo = @Modo, @DiasAtras = @DiasAtras;
END;
GO
CREATE OR ALTER PROCEDURE dbo.sp_Cargar_Entregas_Coordinado
    @Modo varchar(12) = 'INCREMENTAL', @DiasAtras int = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_Refrescar_Informe_Comercial @Reporte = N'Entregas',
        @VigenciaSegundos = 0, @Modo = @Modo, @DiasAtras = @DiasAtras;
END;
GO
-- Cuenta de la API documentada en la wiki. Confirmar su nombre en este servidor.
-- GRANT EXECUTE ON OBJECT::dbo.sp_Refrescar_Informe_Comercial TO [informes];

-- Inventario de TODOS los pasos a respaldar y cambiar (incluye variantes de formato):
SELECT j.name AS Job, s.step_id, s.step_name, s.database_name, s.command
FROM msdb.dbo.sysjobs j JOIN msdb.dbo.sysjobsteps s ON s.job_id = j.job_id
WHERE s.command LIKE N'%SP_Generar_Informe_Ventas%'
   OR s.command LIKE N'%SP_Generar_Informe_Entregas%';
/* En cada paso, conservar parámetros, base y horarios y reemplazar solamente:
   dbo.SP_Generar_Informe_Ventas   -> dbo.sp_Cargar_Ventas_Coordinado
   dbo.SP_Generar_Informe_Entregas -> dbo.sp_Cargar_Entregas_Coordinado
   Aplicar también a invocaciones manuales. El SELECT anterior debe quedar vacío
   antes de REPORT_COMMERCIAL_REFRESH_ENABLED=true.
*/
