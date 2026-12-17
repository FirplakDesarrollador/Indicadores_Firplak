import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import CumplimientoSPDashboard from "@/components/manufactura/app/sistema-produccion/CumplimientoSPDashboard";

// Pestaña "Sistema de Producción" del Tablero de Control de la app de Manufactura. En la app se muestra con altoPx 547
// (recuadro de 820 px de pantalla); aquí igual. Solo lectura: no guarda la foto semanal de TE y EE.
export default function SistemaProduccionPage() {
  return <ManufacturaShell activeHref="/manufactura/sistema-produccion" title="Sistema de Producción">
    <CumplimientoSPDashboard altoPx={547} />
  </ManufacturaShell>;
}
