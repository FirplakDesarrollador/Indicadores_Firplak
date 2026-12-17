import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import TablaParos from "@/components/manufactura/app/productividad/TablaParos";

// Pestaña "Paros" del Tablero de Control de la app de Manufactura (BD_PAROS). Solo consulta: se corrige en la app.
export default function ParosPage() {
  return <ManufacturaShell activeHref="/manufactura/paros" title="Paros">
    <TablaParos />
  </ManufacturaShell>;
}
