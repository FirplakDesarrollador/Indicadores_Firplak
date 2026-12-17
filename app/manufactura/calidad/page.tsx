import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import IndicadoresCalidadView from "@/components/manufactura/app/calidad/IndicadoresCalidadView";

// Pestaña "Calidad" del Tablero de Control de la app de Manufactura, con sus subpestañas (Calidad IFI, Saldos y
// Destrucciones, Plan de Vigilancia). Solo lectura; FV e IFI general esperan la definición de SharePoint.
export default function CalidadPage() {
  return <ManufacturaShell activeHref="/manufactura/calidad" title="Calidad">
    <IndicadoresCalidadView showMainHeader={false} />
  </ManufacturaShell>;
}
