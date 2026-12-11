// Contrato de reporting-api/src/types.ts. Una fila por OP, al corte de loadedAt.
export type SemaforoRow = {
  docEntry: number;
  opNumber: number;
  salesOrder: number | null;
  customer: string;
  orderType: string;
  distributionDays: number | null;
  itemCode: string;
  itemName: string;
  plant: string;
  family: string;
  workOrderType: string;
  status: string;
  warehouse: string;
  lotNumber: string;
  lot: string;
  moldCode: string;
  mold: string;
  moldCapacity: number | null;
  plannedQty: number | null;
  pendingQty: number | null;
  lotPendingQty: number | null;
  availablePt01: number | null;
  buffer: number | null;
  createdAt: string;
  recommendedReleaseDate: string;
  releaseDate: string;
  releaseConsumption: number | null;
  releasePct: number | null;
  releaseColor: string;
  releaseCompliance: string;
  lotDueDate: string;
  recommendedDeliveryDate: string;
  idealProductionDate: string;
  closeDate: string;
  productionConsumption: number | null;
  productionPct: number | null;
  productionColor: string;
  plantCompliance: string;
  firplakDelayDays: number | null;
  firplakPct: number | null;
  firplakColor: string;
  firplakCompliance: string;
  itemPromisedDate: string;
  moldLoadDate: string;
};

export type SemaforoIndicator = {
  byColor: Record<string, number>;
  compliant: number;
  nonCompliant: number;
  pct: number | null;
};

export type SemaforoSummary = {
  ops: number;
  pendingQty: number;
  release: SemaforoIndicator;
  production: SemaforoIndicator;
  firplak: SemaforoIndicator;
  byPlant: Array<{ plant: string; ops: number; black: number; red: number; yellow: number; green: number }>;
};

export type SemaforoFilterOptions = {
  plantas: string[];
  familias: string[];
  tiposOrden: string[];
  estados: string[];
  bodegas: string[];
};

export type SemaforoPayload = {
  rows: SemaforoRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  summary: SemaforoSummary;
  filterOptions?: SemaforoFilterOptions;
  source: "sql-server";
  loadedAt: string | null;
  updatedAt: string;
  error?: string;
};
