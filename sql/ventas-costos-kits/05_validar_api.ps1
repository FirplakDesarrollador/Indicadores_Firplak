<#
  Prueba de lectura después de publicar la versión nueva de la Reporting API.
  No lee archivos .env ni imprime el token.
  Requiere REPORTING_API_TOKEN en el entorno de la sesión del desarrollador.
  BaseUrl puede recibirse por parámetro o desde REPORTING_API_URL.
  Ejecutar contra el backend (no contra el proxy Next.js, que requiere sesión Microsoft).
#>
param([string]$BaseUrl = $env:REPORTING_API_URL)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($BaseUrl)) { throw 'Indique -BaseUrl con la URL de la Reporting API.' }
if ([string]::IsNullOrWhiteSpace($env:REPORTING_API_TOKEN)) { throw 'Falta REPORTING_API_TOKEN en el entorno de esta sesión.' }
$kitsTarget = $BaseUrl.TrimEnd('/') + '/api/v1/ventas-costos-kits?fechaDesde=2026-12-07&fechaHasta=2026-12-07&docNum=172779'
try {
    $kitsResult = Invoke-RestMethod -Method Get -Uri $kitsTarget -Headers @{ Authorization = 'Bearer ' + $env:REPORTING_API_TOKEN } -TimeoutSec 65
} catch {
    throw 'Falló la consulta al endpoint. Revise versión desplegada, token, permisos SQL y logs de la API.'
}
if ($null -eq $kitsResult.summary -or $null -eq $kitsResult.pagination) { throw 'La respuesta no tiene el contrato esperado.' }
$kitsRows = @($kitsResult.rows)
if ($kitsRows.Count -ne 1 -or $kitsRows[0].docEntry -ne 170228 -or $kitsRows[0].line -ne 0) { throw 'Se esperaba una fila comercial para DocEntry 170228, línea 0.' }
if ($null -eq $kitsRows[0].cost -or [math]::Abs([double]$kitsRows[0].cost - 260129.94) -gt 0.01) { throw 'El costo no coincide con la muestra conciliada.' }
if ($null -eq $kitsRows[0].difference -or [math]::Abs([double]$kitsRows[0].difference - 240207.06) -gt 0.01) { throw 'La diferencia no coincide con la muestra conciliada.' }
if ($kitsRows[0].pending -ne $false -or @($kitsRows[0].components).Count -ne 2) { throw 'Estado o componentes distintos de la muestra conciliada.' }
if ($kitsResult.summary.total -ne 1 -or $kitsResult.summary.pending -ne 0 -or $kitsResult.summary.excludedByDimensions -ne 0) { throw 'El resumen no coincide con la muestra conciliada.' }
if ($null -eq $kitsResult.summary.sales -or [math]::Abs([double]$kitsResult.summary.sales - 500337) -gt 0.01 -or
    $null -eq $kitsResult.summary.cost -or [math]::Abs([double]$kitsResult.summary.cost - 260129.94) -gt 0.01) { throw 'Los totales no coinciden con la muestra conciliada.' }
Write-Output 'API validada: una fila comercial, dos componentes y valores iguales a SQL Server.'
