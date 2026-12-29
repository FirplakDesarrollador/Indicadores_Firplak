import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import RmoldDashboard from "@/components/manufactura/rmold/RmoldDashboard";

// Módulo RMOLD (informe manufactura-rmold): copia de la pestaña "RMOLD" del Tablero de Control de la app de Manufactura.
// Solo lectura: sin "Registrar cierre". Ver llm-wiki/proyectos/manufactura/rmold.md.
export default function RmoldPage() {
  return <ManufacturaShell activeHref="/manufactura/rmold" title="RMOLD">
    <RmoldDashboard />
  </ManufacturaShell>;
}
