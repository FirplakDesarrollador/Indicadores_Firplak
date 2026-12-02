// Contrato de GET /api/v1/inventario-disponible (llm-wiki/bi/inventario-disponible.md, sección 3).
// Foto del stock disponible (OnHand - IsCommited > 0); sin periodo ni fechas de negocio.
export type InventorySheet = "PT-01" | "SALA";
export type InventoryRoomType = "Disponible" | "Exhibicion";

export const inventorySheets: InventorySheet[] = ["PT-01", "SALA"];
export const inventoryRoomTypes: InventoryRoomType[] = ["Disponible", "Exhibicion"];

export type InventoryRow = {
  itemCode: string;
  item: string;
  warehouse: string;
  warehouseName: string;
  city: string | null;
  sheet: InventorySheet;
  roomType: InventoryRoomType | null;
  tocType: string | null;
  family: string | null;
  available: number;
};

export type InventoryBreakdownItem = { name: string; items: number; units: number };

export type InventorySummary = {
  units: number;
  // Artículos distintos del filtro (en salas, un artículo en varias bodegas cuenta una vez).
  items: number;
  // Filas artículo × bodega del filtro; igual a pagination.total.
  rows: number;
  byTocType: InventoryBreakdownItem[];
  byFamily: InventoryBreakdownItem[];
  // Solo con tipoHoja=SALA.
  byCity: InventoryBreakdownItem[];
};

export type InventoryWarehouseOption = { code: string; name: string; city: string | null; roomType: InventoryRoomType | null };

// Solo respetan tipoHoja: no se reducen al elegir otros filtros.
export type InventoryFilterOptions = {
  families: string[];
  tocTypes: string[];
  cities: string[];
  warehouses: InventoryWarehouseOption[];
};

export type InventoryPayload = {
  rows: InventoryRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  summary: InventorySummary;
  filterOptions: InventoryFilterOptions;
  // "demo" solo lo devuelve el proxy en desarrollo con INVENTARIO_DISPONIBLE_DEMO=true; la API real siempre envía "sql-server".
  source: "sql-server" | "demo";
  // FechaActualizacion de la última carga completa de la tabla.
  updatedAt: string;
};
