// Tablas del Supabase de Manufactura que lee el módulo Variación (lib/manufactura/app/variacion/datos.ts: cargarVariacion,
// cargarProduccion y cargarDetalle), por su proxy /api/manufactura/variacion/sb. Solo lectura (GET y HEAD).
// Es lo que la app ya trajo de SAP y guardó; "Traer de SAP" no está en el portal. Ver llm-wiki/proyectos/manufactura/variacion.md.
export const tablasVariacion: ReadonlySet<string> = new Set<string>([
  "variacion_mensual",
  "variacion_detalle",
  // Piezas, kilos, muebles y metros por mes (cargarProduccion)
  "prod_dia_planta",
]);
