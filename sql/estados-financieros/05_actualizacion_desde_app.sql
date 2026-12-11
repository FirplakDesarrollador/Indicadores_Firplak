/*
  Estados Financieros: actualizar los datos desde la app (botón "Actualizar datos").
  Proyecto: llm-wiki/proyectos/estados-financieros.md

  Pedido del desarrollador (2026-12-10): que cualquier usuario de la app pueda correr los SP sin esperar
  al job de las 5:00.

  Por qué una cola y no ejecutar los SP desde la API (como sql/facturacion-diaria/02_refresh_bajo_demanda.sql):
  sp_Actualizar_Informe_balance y sp_Actualizar_Informe_cuentas_14_74 leen Firplak_SA y DBViventta con
  sp_executesql, y el SQL dinámico corre con los permisos de quien llama. El usuario de la API no tiene
  acceso a las bases de SAP (ni debe tenerlo). Con la cola, la API solo deja una solicitud y el SQL Server
  Agent, que ya corre estos SP todos los días, la atiende con sus propios permisos.

    1. dbo.Informe_estados_financieros_solicitudes: una fila por solicitud (PENDIENTE, EN_CURSO, OK, ERROR).
    2. dbo.sp_Solicitar_Actualizacion_Estados_Financieros: lo llama la API. No crea otra solicitud si ya hay
       una pendiente o en curso, ni si la última terminó bien hace menos de @VigenciaSegundos (5 min): en
       esos casos devuelve esa misma solicitud.
    3. dbo.sp_Estado_Actualizacion_Estados_Financieros: lo llama la API para seguir la solicitud.
    4. dbo.sp_Atender_Solicitudes_Estados_Financieros: lo corre el job cada minuto. Si hay solicitudes
       pendientes, corre la carga incremental de las dos empresas (cuentas 14 y 74 y balance) y las cierra.
    5. Job "BI - Estados financieros solicitudes app": cada minuto, todo el día.

  La carga es la misma incremental del job de las 5:00 (segundos). Si coincide con otra carga, los SP ya
  tienen su propio bloqueo (sp_getapplock) y la omiten; queda registrada en dbo.Cargas_Log.

  Permisos: la API solo necesita EXECUTE sobre los SP 2 y 3 (sección 6). Los SP escriben y leen la tabla
  de solicitudes con encadenamiento de propiedad, sin permisos sobre la tabla.

  Compatibilidad: nivel 100. Sin CTE, APPLY, TRY_CONVERT, CREATE OR ALTER ni THROW.

  Revisión y ejecución: SOLO el desarrollador.
  Orden: 1) tabla y SP  2) job (sección 5, en msdb)  3) permisos (sección 6)  4) prueba (sección 7)
  Rollback: borrar el job (sección 5), los tres SP y la tabla. No toca los SP ni las tablas de los informes.
*/

USE [Planos_Symphony];
GO

/* ───────────── 1. Tabla de solicitudes ───────────── */
IF OBJECT_ID(N'dbo.Informe_estados_financieros_solicitudes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Informe_estados_financieros_solicitudes (
        Id             int             IDENTITY(1, 1) NOT NULL,
        SolicitadoPor  nvarchar(200)   NULL,       -- Correo del usuario de la app
        SolicitadoEn   datetime2(0)    NOT NULL,
        Estado         varchar(12)     NOT NULL,   -- PENDIENTE | EN_CURSO | OK | ERROR
        Inicio         datetime2(0)    NULL,
        Fin            datetime2(0)    NULL,
        Mensaje        nvarchar(4000)  NULL,
        CONSTRAINT PK_Informe_estados_financieros_solicitudes PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT CK_Informe_estados_financieros_solicitudes_Estado
            CHECK (Estado IN ('PENDIENTE', 'EN_CURSO', 'OK', 'ERROR'))
    );

    CREATE NONCLUSTERED INDEX IX_Informe_estados_financieros_solicitudes_Estado
        ON dbo.Informe_estados_financieros_solicitudes (Estado, Id);
END
GO

/* ───────────── 2. Solicitar (lo llama la API) ───────────── */
IF OBJECT_ID(N'dbo.sp_Solicitar_Actualizacion_Estados_Financieros', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_Solicitar_Actualizacion_Estados_Financieros;
GO

CREATE PROCEDURE dbo.sp_Solicitar_Actualizacion_Estados_Financieros
    @Usuario          nvarchar(200) = NULL,
    @VigenciaSegundos int = 300     -- No repetir si la última terminó bien hace menos de esto
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Id int;
    DECLARE @Nueva bit = 0;
    DECLARE @Bloqueo int;

    IF @VigenciaSegundos IS NULL OR @VigenciaSegundos < 0 OR @VigenciaSegundos > 3600
    BEGIN
        RAISERROR (N'Vigencia inválida: debe estar entre 0 y 3600 segundos.', 16, 1);
        RETURN;
    END

    BEGIN TRANSACTION;

        -- Dos clics al mismo tiempo no crean dos solicitudes
        EXEC @Bloqueo = sp_getapplock
            @Resource = N'EstadosFinancieros:Solicitud', @LockMode = N'Exclusive',
            @LockOwner = N'Transaction', @LockTimeout = 10000;
        IF @Bloqueo < 0
        BEGIN
            ROLLBACK TRANSACTION;
            RAISERROR (N'No fue posible registrar la solicitud; intente de nuevo.', 16, 1);
            RETURN;
        END

        -- Ya hay una pendiente o en curso: se devuelve esa
        SELECT TOP (1) @Id = s.Id
        FROM dbo.Informe_estados_financieros_solicitudes s
        WHERE s.Estado IN ('PENDIENTE', 'EN_CURSO')
        ORDER BY s.Id DESC;

        -- La última terminó bien hace poco: se devuelve esa
        IF @Id IS NULL
            SELECT TOP (1) @Id = s.Id
            FROM dbo.Informe_estados_financieros_solicitudes s
            WHERE s.Estado = 'OK' AND s.Fin >= DATEADD(SECOND, -@VigenciaSegundos, sysdatetime())
            ORDER BY s.Id DESC;

        IF @Id IS NULL
        BEGIN
            INSERT INTO dbo.Informe_estados_financieros_solicitudes (SolicitadoPor, SolicitadoEn, Estado)
            VALUES (NULLIF(LTRIM(RTRIM(@Usuario)), N''), sysdatetime(), 'PENDIENTE');
            SET @Id = SCOPE_IDENTITY();
            SET @Nueva = 1;
        END

    COMMIT TRANSACTION;

    -- Horas en ISO 8601 con el desfase del servidor (igual que loadedAt en la API)
    SELECT s.Id, s.SolicitadoPor, CONVERT(varchar(33), TODATETIMEOFFSET(s.SolicitadoEn, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS SolicitadoEn, s.Estado,
           CONVERT(varchar(33), TODATETIMEOFFSET(s.Inicio, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS Inicio, CONVERT(varchar(33), TODATETIMEOFFSET(s.Fin, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS Fin, s.Mensaje, @Nueva AS Nueva
    FROM dbo.Informe_estados_financieros_solicitudes s
    WHERE s.Id = @Id;
END
GO

/* ───────────── 3. Estado (lo llama la API) ───────────── */
IF OBJECT_ID(N'dbo.sp_Estado_Actualizacion_Estados_Financieros', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_Estado_Actualizacion_Estados_Financieros;
GO

CREATE PROCEDURE dbo.sp_Estado_Actualizacion_Estados_Financieros
    @Id int = NULL   -- NULL = la última solicitud
AS
BEGIN
    SET NOCOUNT ON;

    -- 1: la solicitud
    SELECT TOP (1) s.Id, s.SolicitadoPor, CONVERT(varchar(33), TODATETIMEOFFSET(s.SolicitadoEn, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS SolicitadoEn, s.Estado,
           CONVERT(varchar(33), TODATETIMEOFFSET(s.Inicio, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS Inicio, CONVERT(varchar(33), TODATETIMEOFFSET(s.Fin, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS Fin, s.Mensaje
    FROM dbo.Informe_estados_financieros_solicitudes s
    WHERE @Id IS NULL OR s.Id = @Id
    ORDER BY s.Id DESC;

    -- 2: hora de la última carga del balance por empresa
    SELECT b.Empresa, CONVERT(varchar(33), TODATETIMEOFFSET(MAX(b.FechaCarga), DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 126) AS FechaCarga
    FROM dbo.Informe_balance b
    GROUP BY b.Empresa;
END
GO

/* ───────────── 4. Atender (lo corre el job cada minuto) ───────────── */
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

    -- La misma carga incremental del job de las 5:00, para las dos empresas. Si una parte falla se intenta
    -- la otra; el detalle queda también en dbo.Cargas_Log.
    BEGIN TRY
        EXEC dbo.sp_Actualizar_Informe_cuentas_14_74;
    END TRY
    BEGIN CATCH
        SET @Error = N'Cuentas 14 y 74: ' + LEFT(ERROR_MESSAGE(), 1900);
    END CATCH

    BEGIN TRY
        EXEC dbo.sp_Actualizar_Informe_balance;
    END TRY
    BEGIN CATCH
        SET @Error = ISNULL(@Error + N' | ', N'') + N'Balance: ' + LEFT(ERROR_MESSAGE(), 1900);
    END CATCH

    UPDATE dbo.Informe_estados_financieros_solicitudes
    SET Estado = CASE WHEN @Error IS NULL THEN 'OK' ELSE 'ERROR' END,
        Fin = sysdatetime(),
        Mensaje = @Error
    WHERE Estado = 'EN_CURSO' AND Inicio = @Inicio;
END
GO

/* ───────────── 5. Job (lo crea el desarrollador con permisos en msdb) ─────────────
   Rollback:
     EXEC msdb.dbo.sp_delete_job @job_name = N'BI - Estados financieros solicitudes app', @delete_unused_schedule = 1;
*/
USE [msdb];
GO

DECLARE @Job binary(16);
DECLARE @Rc int;

IF EXISTS (SELECT 1 FROM msdb.dbo.sysjobs WHERE name = N'BI - Estados financieros solicitudes app')
BEGIN
    RAISERROR (N'Ya existe el job de solicitudes de Estados financieros. Bórrelo primero (ver rollback) o revise su configuración.', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;

EXEC @Rc = msdb.dbo.sp_add_job
    @job_name      = N'BI - Estados financieros solicitudes app',
    @enabled       = 1,
    @description   = N'Atiende las solicitudes del botón "Actualizar datos" de la app de Estados Financieros (Planos_Symphony.dbo.Informe_estados_financieros_solicitudes): corre la carga incremental de cuentas 14 y 74 y balance. Si no hay solicitudes, no hace nada.',
    @category_name = N'[Uncategorized (Local)]',
    -- @owner_login_name = N'sa',   -- El mismo propietario de los demás jobs de BI
    @notify_level_eventlog = 2,
    @job_id        = @Job OUTPUT;
IF @Rc <> 0 GOTO Error;

EXEC @Rc = msdb.dbo.sp_add_jobstep
    @job_id            = @Job,
    @step_name         = N'Atender solicitudes',
    @step_id           = 1,
    @subsystem         = N'TSQL',
    @database_name     = N'Planos_Symphony',
    @command           = N'EXEC dbo.sp_Atender_Solicitudes_Estados_Financieros;',
    @on_success_action = 1,
    @on_fail_action    = 2;
IF @Rc <> 0 GOTO Error;

EXEC @Rc = msdb.dbo.sp_add_jobschedule
    @job_id               = @Job,
    @name                 = N'Estados financieros solicitudes cada minuto',
    @enabled              = 1,
    @freq_type            = 4,   -- Diario
    @freq_interval        = 1,
    @freq_subday_type     = 4,   -- Cada N minutos
    @freq_subday_interval = 1,
    @active_start_time    = 0;   -- Desde las 00:00:00
IF @Rc <> 0 GOTO Error;

EXEC @Rc = msdb.dbo.sp_add_jobserver @job_id = @Job, @server_name = N'(local)';
IF @Rc <> 0 GOTO Error;

COMMIT TRANSACTION;
PRINT N'Job de solicitudes de Estados financieros creado.';
GOTO Fin;

Error:
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    RAISERROR (N'No se pudo crear el job de solicitudes; no quedó nada a medias.', 16, 1);

Fin:
GO

/* ───────────── 6. Permisos de la API ─────────────
   Usuario de la API en Planos_Symphony: el de REPORT_DB_USER del .env del servidor (la wiki lo nombra
   [informes]; confirmarlo con: SELECT name FROM Planos_Symphony.sys.database_principals WHERE type IN ('S','U');).
*/
USE [Planos_Symphony];
GO
-- GRANT EXECUTE ON OBJECT::dbo.sp_Solicitar_Actualizacion_Estados_Financieros TO [informes];
-- GRANT EXECUTE ON OBJECT::dbo.sp_Estado_Actualizacion_Estados_Financieros TO [informes];

/* ───────────── 7. Prueba (antes de desplegar la API) ───────────── */
-- Crear una solicitud (Nueva = 1) y repetirla (Nueva = 0, misma Id):
-- EXEC dbo.sp_Solicitar_Actualizacion_Estados_Financieros @Usuario = N'prueba';
-- EXEC dbo.sp_Solicitar_Actualizacion_Estados_Financieros @Usuario = N'prueba';
-- En menos de un minuto el job la atiende; seguirla hasta Estado = OK:
-- EXEC dbo.sp_Estado_Actualizacion_Estados_Financieros;
-- Detalle de la carga:
-- SELECT TOP (6) Proceso, Modo, Inicio, Fin, Insertados, Error FROM dbo.Cargas_Log
-- WHERE Proceso LIKE N'Informe_balance%' OR Proceso LIKE N'Informe_cuentas_14_74%' ORDER BY Inicio DESC;
