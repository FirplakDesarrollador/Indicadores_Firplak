// Tablas del Supabase de Manufactura que lee el módulo Paros (cargarParos de lib/manufactura/app/productividad/datos.ts),
// por su proxy /api/manufactura/paros/sb. Solo lectura (GET y HEAD). Ver llm-wiki/proyectos/manufactura/paros.md.
export const tablasParos: ReadonlySet<string> = new Set<string>([
  "prod_paros",
]);
