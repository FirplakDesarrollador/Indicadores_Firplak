/*
  Job de SQL Server Agent: recarga completa del inventario disponible cada 15 minutos.
  Ficha: llm-wiki/bi/inventario-disponible.md (sección 2).

  Requisitos: dbo.sp_Actualizar_Informe_inventario_disponible ya creado (01_informe_inventario_disponible.sql) y una
  primera carga correcta. Lo ejecuta el desarrollador con permisos en msdb. SIN este job la tabla queda
  congelada: el dashboard muestra la hora de la última carga y avisa si pasan más de 45 minutos.

  Propietario: el login que ejecuta el script. Si los demás jobs de BI usan otro (sa o una cuenta de servicio),
  cámbialo en @owner_login_name.

  Rollback:  EXEC msdb.dbo.sp_delete_job @job_name = N'BI - Inventario disponible carga completa', @delete_unused_schedule = 1;
*/

USE [msdb];
GO

DECLARE @JobId binary(16);
DECLARE @Rc int;

IF EXISTS (SELECT 1 FROM msdb.dbo.sysjobs WHERE name = N'BI - Inventario disponible carga completa')
BEGIN
    RAISERROR (N'El job "BI - Inventario disponible carga completa" ya existe. Bórralo primero (ver rollback) o revisa su configuración.', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;

EXEC @Rc = msdb.dbo.sp_add_job
    @job_name     = N'BI - Inventario disponible carga completa',
    @enabled      = 1,
    @description  = N'Recarga Planos_Symphony.dbo.Informe_inventario_disponible (stock disponible de PT-01 y de las salas desde FIRPLAK_SA). Carga completa cada 15 minutos. Bitácora en dbo.Bitacora_Cargas_Informes.',
    @category_name = N'[Uncategorized (Local)]',
    -- @owner_login_name = N'sa',
    @notify_level_eventlog = 2,   -- Registra en el log de eventos de Windows si falla
    @job_id       = @JobId OUTPUT;
IF @Rc <> 0 GOTO Error;

EXEC @Rc = msdb.dbo.sp_add_jobstep
    @job_id            = @JobId,
    @step_name         = N'Actualizar Informe_inventario_disponible',
    @step_id           = 1,
    @subsystem         = N'TSQL',
    @database_name     = N'Planos_Symphony',
    @command           = N'EXEC dbo.sp_Actualizar_Informe_inventario_disponible;',
    @retry_attempts    = 0,        -- La siguiente ejecución es en 15 minutos; el error queda en la bitácora
    @on_success_action = 1,        -- Terminar con éxito
    @on_fail_action    = 2;        -- Terminar con error
IF @Rc <> 0 GOTO Error;

EXEC @Rc = msdb.dbo.sp_add_jobschedule
    @job_id               = @JobId,
    @name                 = N'Cada 15 minutos',
    @enabled              = 1,
    @freq_type            = 4,     -- Diario
    @freq_interval        = 1,     -- Todos los días
    @freq_subday_type     = 4,     -- Unidad: minutos
    @freq_subday_interval = 15,    -- Cada 15 minutos
    @active_start_time    = 0,     -- 00:00:00 (HHMMSS)
    @active_end_time      = 235959;
IF @Rc <> 0 GOTO Error;

EXEC @Rc = msdb.dbo.sp_add_jobserver
    @job_id      = @JobId,
    @server_name = N'(local)';
IF @Rc <> 0 GOTO Error;

COMMIT TRANSACTION;
PRINT N'Job "BI - Inventario disponible carga completa" creado.';
GOTO Fin;

Error:
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    RAISERROR (N'No se pudo crear el job; no quedó nada a medias.', 16, 1);

Fin:
GO

/* ───────────── Verificación (solo lectura) ───────────── */
-- Configuración y próxima ejecución
-- SELECT j.name, j.enabled, s.name AS horario, js.next_run_date, js.next_run_time
-- FROM msdb.dbo.sysjobs j
-- INNER JOIN msdb.dbo.sysjobschedules js ON js.job_id = j.job_id
-- INNER JOIN msdb.dbo.sysschedules s ON s.schedule_id = js.schedule_id
-- WHERE j.name = N'BI - Inventario disponible carga completa';

-- Ejecución manual de prueba (opcional)
-- EXEC msdb.dbo.sp_start_job @job_name = N'BI - Inventario disponible carga completa';

-- Últimas cargas registradas por el SP
-- SELECT TOP (5) * FROM Planos_Symphony.dbo.Bitacora_Cargas_Informes
-- WHERE Informe = N'Informe_inventario_disponible' ORDER BY Inicio DESC;
