import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import RmoldDashboard from "@/components/manufactura/app/indicadores/RmoldDashboard";

// Pestaña "RMOLD" del Tablero de Control de la app de Manufactura (solo lectura: sin "Registrar cierre").
export default function RmoldPage() {
  return <ManufacturaShell activeHref="/manufactura/rmold" title="RMOLD">
    <RmoldDashboard />
  </ManufacturaShell>;
}
