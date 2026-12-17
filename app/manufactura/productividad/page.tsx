import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import ProductividadView from "@/components/manufactura/app/productividad/ProductividadView";

// Pestaña "Productividad" del Tablero de Control de la app de Manufactura (solo lectura: sin "Registrar día").
export default function ProductividadPage() {
  return <ManufacturaShell activeHref="/manufactura/productividad" title="Productividad">
    <ProductividadView />
  </ManufacturaShell>;
}
