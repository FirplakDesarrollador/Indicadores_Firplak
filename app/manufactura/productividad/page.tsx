import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import ProductividadView from "@/components/manufactura/productividad/ProductividadView";

// Módulo Productividad (informe manufactura-productividad): copia de la pestaña "Productividad" del Tablero de Control
// de la app de Manufactura. Solo lectura. Ver llm-wiki/proyectos/manufactura/productividad.md.
export default function ProductividadPage() {
  return <ManufacturaShell activeHref="/manufactura/productividad" title="Productividad">
    <ProductividadView />
  </ManufacturaShell>;
}
