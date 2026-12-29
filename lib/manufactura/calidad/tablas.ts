// Lo que lee el módulo Calidad por sus proxies de solo lectura (GET y HEAD). Ver llm-wiki/proyectos/manufactura/calidad.md.
// Calidad FV y Calidad IFI general no están: dependen de la lista de SharePoint de FV y quedan pendientes.

// Supabase de Manufactura, por /api/manufactura/calidad/sb
export const tablasCalidad: ReadonlySet<string> = new Set<string>([
  // Calidad IFI · MS y RMOLD (msCalidad.ts con plantasCalidadConfig.ts: reportes, catálogo de defectos y referencias)
  "ms_reporte_defectos",
  "ms_defectos",
  "productos_defectos_ms",
  "rmold_reporte_defectos",
  "rmold_defectos",
  "rmold_referencias",
  // Saldos y Destrucciones (saldosDestrucciones.ts y CalidadSaldosDashboard)
  "calidad_costos_sku",
  "calidad_saldos_destrucciones",
  "trazabilidad_ms",
  // Nombre de quien registró (IndicadoresCalidadView)
  "usuarios",
  // Plan de Vigilancia (vigilanciaIndicadores.ts: una tabla por proceso)
  "pv_pintura_ms",
  "pv_vaciado_ms",
  "pv_inspeccion_ms",
  "pv_otros_ms",
  "pv_pintura_fv",
  "pv_vaciado_fv",
  "pv_inspeccion_fv",
  "pv_corte_mbl",
  "pv_enchape_mbl",
  "pv_taladros",
  "pv_inspeccion_mbl",
  "pv_otros_mbl",
  "pv_corte_cefi",
  "pv_enchape_cefi",
  "pv_otros_cefi",
  "pv_moldes",
]);

// Talento Humano, por /api/manufactura/calidad/th: solo nombre y planta de los empleados (SelectorOperarioTH).
export const columnasTalentoHumanoCalidad: Readonly<Record<string, readonly string[]>> = {
  empleados: ["nombreCompleto", "planta"],
};
