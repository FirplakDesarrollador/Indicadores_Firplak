// Contrato aprobado el 2026-12-10: llm-wiki/bi/facturas-sin-aprobar.md, sección 3.

// Valor de los filtros para las filas sin dato (como "(En blanco)" en el Power BI).
export const blankValue = "(En blanco)";

export type InvoiceApprovalRow = {
  id: number;
  proveedor: string | null;
  nroFactura: string | null;
  creado: string | null;
  fechaAprobacion: string | null;
  diasAprobacion: number | null;
  fechaProcesado: string | null;
  diasCausacion: number | null;
  digitadoPor: string | null;
  responsable: string | null;
  estado: string | null;
};

export type InvoiceApprovalSummary = {
  facturas: number;
  porResponsable: Array<{ responsable: string; facturas: number }>;
  maxCausacionPorDigitador: Array<{ digitadoPor: string; maxDias: number }>;
};

export type InvoiceApprovalFilterOptions = {
  estados: string[];
  gestiones: string[];
  responsables: string[];
  digitadores: string[];
};

export type InvoiceApprovalPayload = {
  rows: InvoiceApprovalRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  summary: InvoiceApprovalSummary;
  filterOptions: InvoiceApprovalFilterOptions;
  source: "supabase";
  updatedAt: string;
};

export type InvoiceApprovalQuery = {
  desde: string | null;
  hasta: string | null;
  estado: string[];
  gestion: string[];
  responsable: string[];
  digitadoPor: string[];
  diasAprobacionMin: number | null;
  diasAprobacionMax: number | null;
  diasCausacionMin: number | null;
  diasCausacionMax: number | null;
  page: number;
  pageSize: number;
};

export type OperationalModuleName = "Aprobación de facturas" | "Aprobación de documentos" | "Radicados de importación" | "Facturas Viventta";

export type OperationalModule = { modulo: OperationalModuleName; porAprobar: number; porProcesar: number; vencidas: number };

export type TypistCount = { nombre: string; digitadas: number };

export type HistoryModule = {
  modulo: string;
  nuevas: number;
  nuevasMes: number;
  gestionadas: number;
  gestionadasMes: number;
  porAprobar: number;
  vencidas: number;
  porProcesar: number;
  digitadasMes: number;
  digitadores: TypistCount[];
};

export type HistoryDay = {
  fecha: string;
  nuevas: number;
  nuevasMes: number;
  gestionadas: number;
  gestionadasMes: number;
  porAprobar: number;
  vencidas: number;
  porProcesar: number;
  digitadas: number;
  digitadasMes: number;
  digitadores: TypistCount[];
  modulos: HistoryModule[];
};

export type OperationalPayload = {
  modulos: OperationalModule[];
  totales: { porAprobar: number; porProcesar: number; vencidas: number };
  porPersona: Array<{ responsable: string; porAprobar: number; vencidas: number }>;
  historial: HistoryDay[];
  periodo: { anio: number; mes: number };
  source: "supabase";
  updatedAt: string;
};
