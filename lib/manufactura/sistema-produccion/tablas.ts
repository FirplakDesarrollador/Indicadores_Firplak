// Lo que lee el módulo Sistema de Producción por sus proxies de solo lectura (GET y HEAD).
// Ver llm-wiki/proyectos/manufactura/sistema-produccion.md.

// Supabase de Manufactura, por /api/manufactura/sistema-produccion/sb (CumplimientoSPDashboard y lib de sistema-produccion)
export const tablasSistemaProduccion: ReadonlySet<string> = new Set<string>([
  "Hora_Hora",
  "OPT",
  "cat_procesos",
  "cat_responsables",
  "hdt_steps",
  "hdts",
  "nomenclatura_plantas",
  "opt_registros",
  "plantas",
  "registro_asistencia",
  // La bitácora se pide con plantillas_actividades embebida (PostgREST la une en la base, no es otra ruta)
  "seguimiento_bitacora",
  "sp_cumplimiento_historico",
  "sp_ee_semanal",
  "sp_ee_sup_semanal",
  "sp_inactividad_persona",
  "sp_reglas_medicion",
  "sp_reglas_versiones",
  "sp_te_semanal",
  "usuarios",
]);

// Talento Humano, por /api/manufactura/sistema-produccion/th: solo las columnas que pide el tablero
// (ausenciasSP, entrenamientoEstandarizado y CumplimientoSPDashboard). Son datos de personas.
export const columnasTalentoHumanoSP: Readonly<Record<string, readonly string[]>> = {
  empleados: ["id", "nombreCompleto", "correo_electronico", "cargo", "planta", "jefe", "nivelCargo", "activo"],
  query_vacaciones: ["Cedula", "FechaInicial", "FechaFinal", "Aprobacion_Jefe"],
  query_hilu: ["cedula", "fh_cargo", "fh_completado", "fi_completado", "fl_completado", "fu_completado"],
};
