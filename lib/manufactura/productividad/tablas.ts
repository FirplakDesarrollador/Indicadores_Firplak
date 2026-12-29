// Tablas del Supabase de Manufactura que lee el módulo Productividad (lib/manufactura/app/productividad/datos.ts:
// cargarDias, cargarParos, cargarActivas y cargarParametros), por su proxy /api/manufactura/productividad/sb.
// Solo lectura (GET y HEAD). Ver llm-wiki/proyectos/manufactura/productividad.md.
export const tablasProductividad: ReadonlySet<string> = new Set<string>([
  "prod_dia_planta",
  "prod_parametros",
  "prod_paros",
  "prod_plantas_activas",
]);
