// Lo que lee el módulo Supervisores por sus proxies de solo lectura (GET y HEAD). Es información reservada: todo va
// con el permiso manufactura-supervisores. Ver llm-wiki/proyectos/manufactura/supervisores.md.

// Supabase de Manufactura, por /api/manufactura/supervisores/sb
export const tablasSupervisores: ReadonlySet<string> = new Set<string>([
  // Configuración y valores registrados (cargarConfig)
  "sup_personas",
  "sup_plantas",
  "sup_hora_hora",
  "sup_pesos",
  "sup_valores",
  // Fuentes de la app (cargarFuentes)
  "Hora_Hora",
  "OPT",
  "sp_reglas_versiones",
  "sp_ee_sup_semanal",
  "usuarios",
  // Productividad (cargarDias, cargarActivas, cargarParametros)
  "prod_dia_planta",
  "prod_plantas_activas",
  "prod_parametros",
  // Variación (cargarVariacion; la producción sale de prod_dia_planta)
  "variacion_mensual",
  // Plantas de la Nomenclatura (cargarPlantasSP) e inactividad de personas (cargarAusentesSP)
  "nomenclatura_plantas",
  "sp_inactividad_persona",
]);

// Talento Humano, por /api/manufactura/supervisores/th: las columnas que piden datos.ts y ausenciasSP.ts. Datos de personas.
export const columnasTalentoHumanoSupervisores: Readonly<Record<string, readonly string[]>> = {
  empleados: ["id", "nombreCompleto", "cargo", "planta", "jefe", "nivelCargo", "activo", "primer_ingreso", "correo_electronico"],
  query_vacaciones: ["Cedula", "FechaInicial", "FechaFinal", "Aprobacion_Jefe"],
  query_hilu: ["cedula", "fh_cargo", "fh_completado", "fi_completado", "fl_completado", "fu_completado", "fl_fecha_finalizacion_fase", "fu_fecha_finalizacion_fase"],
};
