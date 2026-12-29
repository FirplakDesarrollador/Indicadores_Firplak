// Tablas del Supabase de Manufactura que lee el módulo RMOLD (cargarRmold de lib/manufactura/rmold/rmold.ts), por su
// proxy /api/manufactura/rmold/sb. Solo lectura (GET y HEAD). Ver llm-wiki/proyectos/manufactura/rmold.md.
export const tablasRmold: ReadonlySet<string> = new Set<string>([
  "rmold_meta_personas",
  "rmold_paros",
  "rmold_registros",
]);
