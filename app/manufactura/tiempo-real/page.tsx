import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import HoraAHoraPlantasView from "@/components/manufactura/tiempo-real/HoraAHoraPlantasView";
import { fechaHabilAnteriorISO } from "@/lib/manufactura/tiempo-real/fechas";

export const dynamic = "force-dynamic";

// Módulo Tiempo Real (informe manufactura-tiempo-real), copia de la pestaña "Tiempo Real" del Tablero de Control de la app de Manufactura. Como en la app, abre en el día hábil anterior.
export default function TiempoRealPage() {
  return <ManufacturaShell activeHref="/manufactura/tiempo-real" title="Tiempo Real">
    <HoraAHoraPlantasView fecha={fechaHabilAnteriorISO()} />
  </ManufacturaShell>;
}
