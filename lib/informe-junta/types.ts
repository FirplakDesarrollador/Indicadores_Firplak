// Contrato de GET /api/informe-junta/colocacion (hoja 2 del informe de junta del canal propio).
// Reglas en llm-wiki/proyectos/informe-junta-canal-propio.md (D1 a D4).

// Físico / Online según CRM_Canales_Vendedores.Tipo_Canal; Otros = dueño que no está en esa tabla (D2).
export type Medio = "Fisico" | "Online" | "Otros";
export type MedioFiltro = Medio | "todos";

export type ColocacionQuery = {
  anios: number[];
  meses: number[];
  semanas: number[];
  medio: MedioFiltro;
  asesores: string[];
  razones: string[];
};

export type ColocacionSummary = {
  ganadas: number;
  perdidas: number;
  valorGanado: number;
  // valorGanado / ganadas; null si no hay ganadas.
  ticketPromedio: number | null;
  // Cerradas del canal propio sin fecha_cierre_estimada o con fecha futura: no entran en ningún mes (H7).
  sinFechaCierre: number;
};

export type RazonPareto = { razon: string; perdidas: number; participacion: number; acumulado: number };

export type ColocacionPayload = {
  updatedAt: string;
  // Meses del periodo en orden (AAAA-MM). El mes en curso es el último del año actual.
  meses: string[];
  summary: ColocacionSummary;
  razones: {
    // Todas las razones de las perdidas, de mayor a menor, con su participación acumulada.
    pareto: RazonPareto[];
    // Razones que se grafican: las del 80 % (D3) o las elegidas en el filtro.
    enGrafica: string[];
    // Una fila por mes: perdidas de cada razón de enGrafica (mismo orden) y el resto en "otras".
    porMes: Array<{ mes: string; valores: number[]; otras: number }>;
    criterio: "pareto" | "filtro";
  };
  ganadasPerdidas: Array<{ mes: string; ganadas: number; perdidas: number; valorGanado: number }>;
  // Tabla antes de C2 (2026-12-22): oportunidades por mes de creación (created_at, día de Colombia), con los filtros
  // de año, mes, medio y asesor de la hoja aplicados al mes de creación. ingresadas = todas las del canal creadas ese
  // mes (abiertas o cerradas) y su monto; ganadas y perdidas = las que ya se cerraron. Tasa de cierre = ganadas / ingresadas.
  cerradasPorCreacion: Array<{ mes: string; ingresadas: number; valorIngresado: number; ganadas: number; valorGanado: number; perdidas: number }>;
  // C5: cerradas ganadas por semana ISO de cierre (año ISO). Solo semanas con ganadas.
  // porMedio separa la semana por medio del asesor, para el selector de canal de C5 (revisión del 2026-12-16).
  ganadasPorSemana: Array<{ anio: number; semana: number; ganadas: number; valor: number; porMedio: Record<Medio, { ganadas: number; valor: number }> }>;
  // Cerradas ganadas de cada mes de cierre por asesor, con su medio (revisión del 2026-12-14). Solo meses con ganadas.
  asesoresPorMes: Array<{
    mes: string;
    ganadas: number;
    valor: number;
    asesores: Array<{ id: string; nombre: string; medio: Medio; ganadas: number; valor: number }>;
  }>;
  ticket: {
    anios: number[];
    // Una fila por mes del año (1 a 12) con el ticket de cada año (mismo orden que anios).
    porMes: Array<{ mes: number; valores: Array<{ ganadas: number; valor: number; ticket: number | null }> }>;
  };
  filterOptions: {
    anios: number[];
    asesores: Array<{ id: string; nombre: string; medio: Medio }>;
    razones: string[];
  };
};

// Contrato de GET /api/informe-junta/facturacion (proxy de /api/v1/informe-junta/facturacion de la Reporting API),
// hoja 1 del informe de junta. Implementación en reporting-api/src/informe-junta.ts.
export type JuntaSubgroup = "Firplak Home" | "E-commerce";

export type JuntaComparison = {
  sales: number;
  previousSales: number;
  // (venta - anterior) / |anterior|; null si el año anterior no tiene venta.
  variation: number | null;
  // null mientras no esté cargada la tabla de presupuesto.
  budget: number | null;
  compliance: number | null;
  // Clientes facturados distintos (CodCliente con alguna línea de valor positivo).
  customers: number;
  previousCustomers: number;
  // Ticket promedio = venta / clientes facturados; null sin clientes.
  ticket: number | null;
  previousTicket: number | null;
};

export type JuntaBillingPayload = {
  // Periodo actual y de comparación, cortado en el mismo mes y día (D5).
  period: { from: string; to: string; compareFrom: string; compareTo: string; lastMonth: number };
  year: number;
  compareYear: number;
  months: number[];
  summary: JuntaComparison & { bySubgroup: Array<JuntaComparison & { subgroup: JuntaSubgroup }> };
  byMonth: Array<JuntaComparison & { month: number }>;
  advisors: Array<{ subgroup: JuntaSubgroup; advisor: string; sales: number; share: number | null }>;
  // Solo las categorías del filtro (por defecto Indoor, Outdoor, Cocina, Bañeras, Ropas y Baño), por subgrupo.
  // units y previousUnits = suma de Cantidad tal como viene en Informe_ventas (F6 en unidades).
  categories: Array<{ month: number; subgroup: JuntaSubgroup; category: string; sales: number; previousSales: number; units: number; previousUnits: number }>;
  // Firplak Home por sala, mes y categoría (todas las categorías) del periodo actual.
  rooms: Array<{ room: string; month: number; category: string; sales: number }>;
  filterOptions: {
    years: number[];
    subgroups: JuntaSubgroup[];
    advisors: Array<{ subgroup: JuntaSubgroup; advisor: string }>;
    rooms: string[];
    categories: string[];
    defaultCategories: string[];
  };
  budgetLoaded: boolean;
  // El presupuesto del mes en curso viene prorrateado por días (factor = día / días del mes; 1 si el mes está completo).
  budgetProration: { month: number; day: number; daysInMonth: number; factor: number };
  source: "sql-server";
  updatedAt: string;
};

// Contrato de GET /api/informe-junta/colocacion/creadas (C4): oportunidades del canal propio que ingresan
// al CRM por fecha de creación (created_at en hora de Colombia), en el rango elegido.
export type Agrupacion = "dia" | "semana" | "mes";
export type CreadasQuery = { desde: string; hasta: string; agrupar: Agrupacion; medio: MedioFiltro; asesores: string[] };
export type CreadasPayload = {
  updatedAt: string;
  desde: string;
  hasta: string;
  agrupar: Agrupacion;
  total: number;
  // Un punto por día, semana ISO o mes del rango, con ceros donde no hubo ingresos.
  puntos: Array<{ clave: string; desde: string; total: number; Online: number; Fisico: number; Otros: number }>;
};
