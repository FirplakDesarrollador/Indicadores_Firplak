import { Boxes, ClipboardCheck, Factory, FileCheck, FileMinus, Gauge, Handshake, Layers, Presentation, ReceiptText, SlidersHorizontal, Target, Warehouse, Wrench, type LucideIcon } from "lucide-react";

// Catálogo de informes del portal. El slug es el que se guarda en public.report_permissions.
// Un informe nuevo no lo ve nadie hasta que un administrador lo agrega a un cargo o lo asigna a una persona en /admin/permisos.

// Áreas que agrupan los informes en el portal y en la administración, en este orden.
export const reportAreas = [
  { id: "ventas", label: "Informes de ventas", short: "Ventas" },
  // Contabilidad y finanzas van juntas (decisión del desarrollador, 2026-11-23).
  { id: "contabilidad-finanzas", label: "Informes de contabilidad y finanzas", short: "Contabilidad y finanzas" },
  { id: "operaciones", label: "Informes de operaciones", short: "Operaciones" },
  { id: "logistica", label: "Informes de logística", short: "Logística" },
] as const;

export type ReportArea = (typeof reportAreas)[number]["id"];

export type ReportDefinition = {
  slug: string;
  area: ReportArea;
  title: string;
  subtitle: string;
  href: string;
  icon: LucideIcon;
  pagePaths: string[];
  apiPaths: string[];
  // Herramienta de gestión: se asigna en /admin/permisos como un informe, pero no tiene card en el portal;
  // se abre desde el menú del perfil.
  tool?: boolean;
  // Abierto a todos los usuarios con sesión, sin asignarlo a un cargo ni a una persona.
  everyone?: boolean;
};

export const reports: ReportDefinition[] = [
  {
    slug: "facturacion-diaria",
    area: "ventas",
    title: "Facturación y entregas diaria",
    subtitle: "Indicadores comerciales y operativos",
    href: "/facturacion-diaria",
    icon: ReceiptText,
    pagePaths: ["/facturacion-diaria"],
    apiPaths: ["/api/facturacion-diaria", "/api/entregas"],
  },
  {
    // Edición de metas mensuales y días laborales. Las metas se guardan en Supabase (commercial_targets) y su RLS
    // usa este mismo slug: quien ve facturacion-diaria solo las lee; quien tiene metas-comerciales las edita.
    slug: "metas-comerciales",
    area: "ventas",
    title: "Metas comerciales",
    subtitle: "Metas mensuales de facturación y entregas por empresa",
    href: "/metas-comerciales",
    icon: Target,
    pagePaths: ["/metas-comerciales"],
    apiPaths: [],
    tool: true,
  },
  {
    slug: "notas-credito",
    area: "ventas",
    title: "Notas crédito",
    subtitle: "Notas crédito frente a la facturación y sus causas",
    href: "/notas-credito",
    icon: FileMinus,
    pagePaths: ["/notas-credito"],
    apiPaths: ["/api/notas-credito"],
  },
  {
    // Proyecto nuevo (no es migración de BI): llm-wiki/proyectos/consolidado-comercial.md.
    slug: "consolidado-comercial",
    area: "ventas",
    title: "Consolidado comercial",
    subtitle: "Ofertas, OV pendientes, tránsito y facturación neta",
    href: "/consolidado-comercial",
    icon: Handshake,
    pagePaths: ["/consolidado-comercial"],
    apiPaths: ["/api/consolidado-comercial"],
  },
  {
    // Proyecto nuevo (no es migración de BI): llm-wiki/proyectos/informe-junta-canal-propio.md.
    // Hoja 1 (facturación, /informe-junta, Reporting API) y hoja 2 (colocación desde el CRM, /informe-junta/colocacion).
    slug: "informe-junta-canal-propio",
    area: "ventas",
    title: "Informe de junta canal propio",
    subtitle: "Facturación y colocación del canal propio B2C",
    href: "/informe-junta",
    icon: Presentation,
    pagePaths: ["/informe-junta"],
    apiPaths: ["/api/informe-junta"],
  },
  {
    slug: "costo-actual-pt",
    area: "contabilidad-finanzas",
    title: "Costo de producto terminado",
    subtitle: "Costo actual en MP, MO y CIF por lista de materiales",
    href: "/costo-actual-pt",
    icon: Boxes,
    pagePaths: ["/costo-actual-pt"],
    // Incluye /api/costo-actual-pt/export (la descarga en CSV).
    apiPaths: ["/api/costo-actual-pt"],
  },
  {
    slug: "carga",
    area: "operaciones",
    title: "Dashboard de gestión",
    subtitle: "Desempeño del personal, control de capacidad operativa y límites WIPL",
    href: "/carga",
    icon: Layers,
    pagePaths: ["/carga", "/planner", "/gestion"],
    apiPaths: ["/api/carga"],
  },
  {
    slug: "moldes",
    area: "operaciones",
    title: "Indicadores de moldes",
    subtitle: "Nivel de servicio, disponibilidad, defectos, vueltas y programación",
    href: "/moldes",
    icon: Wrench,
    pagePaths: ["/moldes"],
    apiPaths: ["/api/moldes"],
  },
  {
    // Migración del Power BI "BI NS plantas" (dueño: Manufactura): llm-wiki/bi/ns-plantas.md.
    slug: "ns-plantas",
    area: "operaciones",
    title: "Nivel de servicio de plantas",
    subtitle: "Cumplimiento de las órdenes de fabricación frente a su fecha ideal",
    href: "/ns-plantas",
    icon: Factory,
    pagePaths: ["/ns-plantas"],
    apiPaths: ["/api/ns-plantas"],
  },
  {
    // Traspaso del Tablero de Control de la app de Manufactura (proyecto, no migración de BI):
    // llm-wiki/proyectos/indicadores-manufactura.md. Solo lectura; /api/manufactura incluye el proxy /api/manufactura/sb.
    slug: "tablero-manufactura",
    area: "operaciones",
    title: "Tablero de Control de Manufactura",
    subtitle: "Indicadores de las plantas traspasados de la app de Manufactura",
    href: "/manufactura",
    icon: SlidersHorizontal,
    pagePaths: ["/manufactura"],
    apiPaths: ["/api/manufactura"],
  },
  {
    // Migración del Power BI "PKT" (dueño: Dirección Financiera): llm-wiki/bi/pkt.md.
    slug: "pkt",
    area: "contabilidad-finanzas",
    title: "PKT",
    subtitle: "Productividad del capital de trabajo de Firplak y Viventta",
    href: "/pkt",
    icon: Gauge,
    pagePaths: ["/pkt", "/pkt/graficas"],
    apiPaths: ["/api/pkt"],
  },
  {
    // Migración del Power BI "BI Facturas sin aprobar" + resumen operativo de la app de Contabilidad (dueño: Contabilidad):
    // llm-wiki/bi/facturas-sin-aprobar.md. Lee el Supabase de la app; /api/aprobacion-facturas cubre también /tiempos.
    slug: "aprobacion-facturas",
    area: "contabilidad-finanzas",
    title: "Aprobación de facturas",
    subtitle: "Facturas sin aprobar y tiempos de aprobación y causación",
    href: "/aprobacion-facturas",
    icon: FileCheck,
    pagePaths: ["/aprobacion-facturas"],
    apiPaths: ["/api/aprobacion-facturas"],
  },
  {
    // Migración del Power BI "PBI liberacion act" (dueño: Logística): llm-wiki/bi/liberacion.md.
    slug: "liberacion",
    area: "logistica",
    title: "Liberación de órdenes",
    subtitle: "Órdenes de producción liberadas a tiempo y razones de incumplimiento",
    href: "/liberacion",
    icon: ClipboardCheck,
    pagePaths: ["/liberacion"],
    apiPaths: ["/api/liberacion"],
  },
  {
    // Migración del Power BI "Inventario disponible" (dueña: Mayerly Marín Galeano): llm-wiki/bi/inventario-disponible.md.
    slug: "inventario-disponible",
    area: "logistica",
    title: "Inventario disponible",
    subtitle: "Unidades disponibles de producto terminado en PT-01 y en las salas",
    href: "/inventario-disponible",
    icon: Warehouse,
    pagePaths: ["/inventario-disponible"],
    apiPaths: ["/api/inventario-disponible"],
    // Abierto a todo el mundo (pedido del 2026-12-17).
    everyone: true,
  },
];

// Informes agrupados por área; omite las áreas que aún no tienen informes.
export function groupReportsByArea<T extends { area: ReportArea }>(items: T[]) {
  return reportAreas
    .map((area) => ({ ...area, items: items.filter((item) => item.area === area.id) }))
    .filter((group) => group.items.length > 0);
}

export const adminPath = "/admin";

function matchesPath(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function reportForPath(pathname: string) {
  return reports.find((report) => [...report.pagePaths, ...report.apiPaths].some((prefix) => matchesPath(pathname, prefix)));
}

export function isAdminPath(pathname: string) {
  return matchesPath(pathname, adminPath);
}
