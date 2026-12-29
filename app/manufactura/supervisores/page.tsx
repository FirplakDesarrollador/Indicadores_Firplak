import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import SupervisoresDashboard from "@/components/manufactura/supervisores/SupervisoresDashboard";

// Módulo Supervisores (informe manufactura-supervisores): copia de "Indicadores Supervisores" del Tablero de Control de la
// app de Manufactura. Información reservada: la ve solo quien tenga el permiso. Solo lectura, sin cerrar mes, configurar
// ni editar. La calidad IFI depende de SharePoint y queda pendiente. Ver llm-wiki/proyectos/manufactura/supervisores.md.
export default function SupervisoresPage() {
  return <ManufacturaShell activeHref="/manufactura/supervisores" title="Indicadores Supervisores">
    <SupervisoresDashboard />
  </ManufacturaShell>;
}
