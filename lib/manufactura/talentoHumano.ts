// Supabase de Talento Humano que lee la app de Manufactura (lib/supabase_talento_humano.ts de la app). Es el proyecto
// "TH y TI" (jdtjtkncptwqdhlxmzds), el mismo del Planner: verificado el 2026-12-17 comparando la URL de la app.
// Por eso usa las variables SUPABASE_PLANNER_* que el portal ya tiene. Solo servidor.
export function talentoHumanoConfig() {
  const url = (process.env.SUPABASE_PLANNER_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_PLANNER_SERVICE_ROLE_KEY || "";
  if (!url || !key) throw new Error("Faltan SUPABASE_PLANNER_URL o SUPABASE_PLANNER_SERVICE_ROLE_KEY en las variables de entorno.");
  return { url, key };
}

// Tablas y columnas que leen las pestañas traspasadas. Son datos de personas: el proxy no deja pedir otras.
export const columnasTalentoHumano: Readonly<Record<string, readonly string[]>> = {
  // Sistema de Producción (CumplimientoSPDashboard, ausenciasSP, entrenamientoEstandarizado, trabajoEstandarizado)
  empleados: ["id", "nombreCompleto", "correo_electronico", "cargo", "planta", "jefe", "nivelCargo", "activo"],
  query_vacaciones: ["Cedula", "FechaInicial", "FechaFinal", "Aprobacion_Jefe"],
  query_hilu: ["cedula", "fh_cargo", "fh_completado", "fi_completado", "fl_completado", "fu_completado"],
};
