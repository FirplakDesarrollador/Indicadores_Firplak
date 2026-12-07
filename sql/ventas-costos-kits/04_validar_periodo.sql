/*
  Solo lectura. Ejecutar después de instalar 03_consulta_plataforma.sql.
  La factura 172779 ya fue conciliada por el desarrollador.
  Esta prueba amplía el rango y muestra los casos pendientes y el filtro confirmados.
  Registrar tiempos, total, pending y excludedByDimensions antes de activar el informe.
  El tiempo de una conexión administrativa no sustituye la prueba del login de la API.
  Después de la corrección de TreeType P, reinstalar primero 03_consulta_plataforma.sql.
  No asumir que las 203 filas pendientes anteriores eran todas P: revisar el nuevo resumen.
*/
USE [Planos_Symphony];
GO
SET STATISTICS TIME ON;
DECLARE @Desde date = '20261201', @Hasta date = '20261207';

-- Resultado 1 de cada llamada: resumen del filtro completo, independiente de la página.
EXEC dbo.SP_Consultar_Ventas_Costos_Kits
    @FechaIni = @Desde, @FechaFin = @Hasta, @Tamano = 10;

-- Inspeccionar filas ambiguas; las tarjetas de este filtro deben quedar en cero.
EXEC dbo.SP_Consultar_Ventas_Costos_Kits
    @FechaIni = @Desde, @FechaFin = @Hasta, @Revision = 'pendientes', @Tamano = 10;

-- Mismo subtotal confirmado que la primera llamada, aunque cambie total/pending.
EXEC dbo.SP_Consultar_Ventas_Costos_Kits
    @FechaIni = @Desde, @FechaFin = @Hasta, @Revision = 'confirmados', @Tamano = 10;
SET STATISTICS TIME OFF;
