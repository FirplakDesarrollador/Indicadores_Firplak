import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import VariacionDashboard from "@/components/manufactura/variacion/VariacionDashboard";

// Módulo Variación (informe manufactura-variacion): copia de la pestaña "Variación" del Tablero de Control de la app de
// Manufactura. Lee lo que la app ya trajo de SAP y guardó en Supabase; solo lectura: sin "Traer de SAP" ni edición de
// valores. Ver llm-wiki/proyectos/manufactura/variacion.md.
export default function VariacionPage() {
  return <ManufacturaShell activeHref="/manufactura/variacion" title="Variación">
    <VariacionDashboard />
  </ManufacturaShell>;
}
