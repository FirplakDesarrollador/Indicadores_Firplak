import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import IndicadoresCalidadView from "@/components/manufactura/calidad/IndicadoresCalidadView";

// Módulo Calidad (informe manufactura-calidad): copia de la pestaña "Calidad" del Tablero de Control de la app de
// Manufactura, con Calidad IFI de MS y RMOLD, Saldos y Destrucciones y Plan de Vigilancia. Solo lectura.
// Calidad FV y Calidad IFI general dependen de SharePoint y quedan pendientes. Ver llm-wiki/proyectos/manufactura/calidad.md.
export default function CalidadPage() {
  return <ManufacturaShell activeHref="/manufactura/calidad" title="Calidad">
    <IndicadoresCalidadView showMainHeader={false} />
  </ManufacturaShell>;
}
