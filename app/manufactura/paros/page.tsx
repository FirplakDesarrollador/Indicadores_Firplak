import ManufacturaShell from "@/components/manufactura/ManufacturaShell";
import TablaParos from "@/components/manufactura/paros/TablaParos";

// Módulo Paros (informe manufactura-paros): copia de la tabla BD_PAROS de la app de Manufactura, que allí es la subpestaña
// "Editar Tablas" de Productividad. Aquí solo consulta: los paros se corrigen en la app. Ver llm-wiki/proyectos/manufactura/paros.md.
export default function ParosPage() {
  return <ManufacturaShell activeHref="/manufactura/paros" title="Paros">
    <TablaParos />
  </ManufacturaShell>;
}
