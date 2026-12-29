import { Activity, BarChart3, Boxes, Building2, CalendarRange, ChartColumnStacked, ClipboardList, Clock, Factory, FileCheck, FileMinus, Gauge, Hammer, Handshake, ListOrdered, OctagonPause, ShieldCheck, Table2, Target, TrendingUp, Truck, UsersRound, Warehouse, Wrench, type LucideIcon } from "lucide-react";

export type DashboardNavItem = { href: string; label: string; icon: LucideIcon };
export type DashboardNavGroup = { label: string; items: DashboardNavItem[] };

// Cada reporte muestra en el menú lateral su vista principal y sus detalles.
export const billingNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/facturacion-diaria", label: "Facturación y entregas", icon: TrendingUp }] },
  {
    label: "ANÁLISIS",
    items: [
      { href: "/facturacion-diaria/detalle", label: "Detalle de facturas", icon: Table2 },
      { href: "/facturacion-diaria/entregas", label: "Detalle de entregas", icon: Truck },
    ],
  },
];

// Metas: se abre desde el menú del perfil (informe metas-comerciales) y se vuelve a facturación desde aquí.
export const targetsNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/metas-comerciales", label: "Metas comerciales", icon: Target }] },
  { label: "INFORMES", items: [{ href: "/facturacion-diaria", label: "Facturación y entregas", icon: TrendingUp }] },
];

export const creditNoteNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/notas-credito", label: "Notas crédito", icon: FileMinus }] },
  { label: "ANÁLISIS", items: [{ href: "/notas-credito/detalle", label: "Detalle de notas crédito", icon: Table2 }] },
];

export const commercialNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/consolidado-comercial", label: "Consolidado comercial", icon: Handshake }] },
  { label: "ANÁLISIS", items: [{ href: "/consolidado-comercial/detalle", label: "Detalle de ofertas, OV y tránsito", icon: Table2 }] },
];

// Costo de PT tiene una sola vista: el detalle es la lista de materiales del producto elegido.
export const productCostNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/costo-actual-pt", label: "Costo de producto", icon: Boxes }] },
];

export const moldesNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/moldes", label: "Indicadores de moldes", icon: Wrench }] },
  { label: "ANÁLISIS", items: [{ href: "/moldes/detalle", label: "Historial y auditoría", icon: Table2 }] },
];

export const nsPlantsNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/ns-plantas", label: "Nivel de servicio", icon: Factory }] },
  { label: "ANÁLISIS", items: [{ href: "/ns-plantas/detalle", label: "Detalle de órdenes", icon: Table2 }] },
];

// PKT: la matriz con las tarjetas en la vista principal y las gráficas en su propia página.
export const pktNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/pkt", label: "PKT", icon: Gauge }] },
  { label: "ANÁLISIS", items: [{ href: "/pkt/graficas", label: "Gráficas del PKT", icon: BarChart3 }] },
];

// Las 5 páginas del Power BI, en el mismo orden.
export const releaseNavigation: DashboardNavGroup[] = [
  {
    label: "MENÚ PRINCIPAL",
    items: [
      { href: "/liberacion", label: "Cumplimiento liberación", icon: ChartColumnStacked },
      { href: "/liberacion/acumulado", label: "Cumplimiento acumulado", icon: CalendarRange },
    ],
  },
  {
    label: "ANÁLISIS",
    items: [
      { href: "/liberacion/razones-dia", label: "Razones por día", icon: ListOrdered },
      { href: "/liberacion/razones", label: "Razones de incumplimiento", icon: BarChart3 },
      { href: "/liberacion/control", label: "Control", icon: ClipboardList },
    ],
  },
];

// Inventario disponible: una sola vista con las hojas PT-01 y Salas como pestañas.
export const inventoryNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/inventario-disponible", label: "Inventario disponible", icon: Warehouse }] },
];

// Aprobación de facturas: el Power BI "BI Facturas sin aprobar" y el resumen operativo de la app de Contabilidad.
export const invoiceApprovalNavigation: DashboardNavGroup[] = [
  { label: "MENÚ PRINCIPAL", items: [{ href: "/aprobacion-facturas", label: "Facturas sin aprobar", icon: FileCheck }] },
  { label: "ANÁLISIS", items: [{ href: "/aprobacion-facturas/tiempos", label: "Tiempos de aprobación", icon: Clock }] },
];

// Informe de junta del canal propio: hoja 1 (facturación de Informe_ventas) y hoja 2 (colocación desde el CRM).
export const juntaNavigation: DashboardNavGroup[] = [
  {
    label: "MENÚ PRINCIPAL",
    items: [
      { href: "/informe-junta", label: "Facturación", icon: TrendingUp },
      { href: "/informe-junta/colocacion", label: "Colocación (CRM)", icon: Handshake },
    ],
  },
];

// Tablero de Control de la app de Manufactura (llm-wiki/proyectos/indicadores-manufactura.md): las pestañas de la app,
// en el mismo orden, a medida que se traspasan. No se traspasan Control de Piso ni Ausentismo (iframes de Power BI),
// Nivel de Servicio (ya está en /ns-plantas) ni Mantenimiento (en construcción en la app).
export const manufacturaNavigation: DashboardNavGroup[] = [
  {
    label: "TABLERO DE CONTROL",
    items: [
      { href: "/manufactura/tiempo-real", label: "Tiempo Real", icon: Clock },
      { href: "/manufactura/productividad", label: "Productividad", icon: TrendingUp },
      { href: "/manufactura/paros", label: "Paros", icon: OctagonPause },
      { href: "/manufactura/calidad", label: "Calidad", icon: ShieldCheck },
      { href: "/manufactura/sistema-produccion", label: "Sistema de Producción", icon: Building2 },
      { href: "/manufactura/rmold", label: "RMOLD", icon: Hammer },
      { href: "/manufactura/variacion", label: "Variación", icon: Activity },
      { href: "/manufactura/supervisores", label: "Supervisores", icon: UsersRound },
    ],
  },
];

export const adminNavigation: DashboardNavGroup[] = [
  { label: "ADMINISTRACIÓN", items: [{ href: "/admin/permisos", label: "Permisos de informes", icon: ShieldCheck }] },
];
