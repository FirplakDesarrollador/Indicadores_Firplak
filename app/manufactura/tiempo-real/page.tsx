import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import HoraAHoraPlantasView from "@/components/manufactura/app/indicadores/HoraAHoraPlantasView";
import { fechaHabilAnteriorISO } from "@/lib/manufactura/fechas";

export const dynamic = "force-dynamic";

// Pestaña "Tiempo Real" del Tablero de Control de la app de Manufactura. Como en la app, abre en el día hábil anterior.
export default function TiempoRealPage() {
  return <ManufacturaShell activeHref="/manufactura/tiempo-real" title="Tiempo Real">
    <HoraAHoraPlantasView fecha={fechaHabilAnteriorISO()} />
  </ManufacturaShell>;
}
