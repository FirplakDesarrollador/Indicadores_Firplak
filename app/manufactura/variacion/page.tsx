import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import VariacionDashboard from "@/components/manufactura/app/indicadores/VariacionDashboard";

// Pestaña "Variación" del Tablero de Control de la app de Manufactura. Lee lo que la app ya trajo de SAP y guardó en
// Supabase; solo lectura: sin "Traer de SAP" ni edición de valores.
export default function VariacionPage() {
  return <ManufacturaShell activeHref="/manufactura/variacion" title="Variación">
    <VariacionDashboard />
  </ManufacturaShell>;
}
