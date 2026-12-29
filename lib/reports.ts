import { Activity, Boxes, Building2, ClipboardCheck, Clock, Factory, FileCheck, FileMinus, Gauge, Hammer, Handshake, Layers, OctagonPause, Presentation, ReceiptText, ShieldCheck, Target, TrendingUp, UsersRound, Warehouse, Wrench, type LucideIcon } from "lucide-react";

// Catálogo de informes del portal. El slug es el que se guarda en public.report_permissions.
// Un informe nuevo no lo ve nadie hasta que un administrador lo agrega a un cargo o lo asigna a una persona en /admin/permisos.

// Áreas que agrupan los informes en el portal y en la administración, en este orden.
export const reportAreas = [
  { id: "ventas", label: "Informes de ventas", short: "Ventas" },
  // Contabilidad y finanzas van juntas (decisión del desarrollador, 2026-11-23).
  { id: "contabilidad-finanzas", label: "Informes de contabilidad y finanzas", short: "Contabilidad y finanzas" },
  { id: "operaciones", label: "Informes de operaciones", short: "Operaciones" },
  // Un informe por indicador del Tablero de Control de la app de Manufactura (pedido del 2026-12-23).
  { id: "manufactura", label: "Indicadores de manufactura", short: "Manufactura" },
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
    // Módulo Tiempo Real del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/tiempo-real.md.
    slug: "manufactura-tiempo-real",
    area: "manufactura",
    title: "Tiempo real",
    subtitle: "Hora a hora de las plantas: producción del día contra la meta",
    href: "/manufactura/tiempo-real",
    icon: Clock,
    pagePaths: ["/manufactura/tiempo-real"],
    apiPaths: ["/api/manufactura/tiempo-real"],
  },
  {
    // Módulo Productividad del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/productividad.md.
    slug: "manufactura-productividad",
    area: "manufactura",
    title: "Productividad",
    subtitle: "Productividad, pérdidas y paros por planta frente a la meta",
    href: "/manufactura/productividad",
    icon: TrendingUp,
    pagePaths: ["/manufactura/productividad"],
    apiPaths: ["/api/manufactura/productividad"],
  },
  {
    // Módulo Paros del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/paros.md.
    // En la app es "Editar Tablas" y solo lo ven sus editores; aquí es solo consulta.
    slug: "manufactura-paros",
    area: "manufactura",
    title: "Paros",
    subtitle: "Base de paros de las plantas (BD_PAROS) con filtros y búsqueda",
    href: "/manufactura/paros",
    icon: OctagonPause,
    pagePaths: ["/manufactura/paros"],
    apiPaths: ["/api/manufactura/paros"],
  },
  {
    // Módulo Calidad del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/calidad.md.
    // Sin Calidad FV ni IFI general (dependen de SharePoint, pendientes).
    slug: "manufactura-calidad",
    area: "manufactura",
    title: "Calidad",
    subtitle: "Calidad IFI de MS y RMOLD, saldos y destrucciones y plan de vigilancia",
    href: "/manufactura/calidad",
    icon: ShieldCheck,
    pagePaths: ["/manufactura/calidad"],
    apiPaths: ["/api/manufactura/calidad"],
  },
  {
    // Módulo Sistema de Producción del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/sistema-produccion.md.
    slug: "manufactura-sistema-produccion",
    area: "manufactura",
    title: "Sistema de Producción",
    subtitle: "Cumplimiento de las herramientas del sistema de producción por planta y persona",
    href: "/manufactura/sistema-produccion",
    icon: Building2,
    pagePaths: ["/manufactura/sistema-produccion"],
    apiPaths: ["/api/manufactura/sistema-produccion"],
  },
  {
    // Módulo RMOLD del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/rmold.md.
    slug: "manufactura-rmold",
    area: "manufactura",
    title: "RMOLD",
    subtitle: "Cierres diarios de la planta de moldes: producción, productividad, nivel de servicio y paros",
    href: "/manufactura/rmold",
    icon: Hammer,
    pagePaths: ["/manufactura/rmold"],
    apiPaths: ["/api/manufactura/rmold"],
  },
  {
    // Módulo Variación del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/variacion.md.
    // Lee lo que la app ya trajo de SAP y guardó en Supabase; sin "Traer de SAP".
    slug: "manufactura-variacion",
    area: "manufactura",
    title: "Variación",
    subtitle: "Ajuste de inventario, destrucción y entregas de indirectos por planta frente a la producción",
    href: "/manufactura/variacion",
    icon: Activity,
    pagePaths: ["/manufactura/variacion"],
    apiPaths: ["/api/manufactura/variacion"],
  },
  {
    // Módulo Supervisores del traspaso de la app de Manufactura: llm-wiki/proyectos/manufactura/supervisores.md.
    // Información reservada (en la app, puedeVerSupervisores): asignarlo solo a quien deba verla.
    slug: "manufactura-supervisores",
    area: "manufactura",
    title: "Indicadores Supervisores",
    subtitle: "Nota mensual de cada supervisor por indicador, con sus pesos y su meta",
    href: "/manufactura/supervisores",
    icon: UsersRound,
    pagePaths: ["/manufactura/supervisores"],
    apiPaths: ["/api/manufactura/supervisores"],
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
