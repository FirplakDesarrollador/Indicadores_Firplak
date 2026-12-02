// DATOS DE DEMOSTRACIÓN. No son cifras del inventario real.
// Solo sirven para ver la interfaz sin la Reporting API: el proxy los usa únicamente si NODE_ENV no es "production"
// y INVENTARIO_DISPONIBLE_DEMO=true (ver app/api/inventario-disponible/route.ts). Los códigos y descripciones son ficticios.
// El orden de magnitud sigue la carga validada el 2026-12-01: PT-01 685 referencias / 7.226 u;
// SALA 1.534 filas / 789 artículos / 3.783 u (Disponible 919 filas / 2.865 u; Exhibición 615 filas / 918 u).
// Borrar este archivo antes de producción es seguro: el proxy lo importa de forma dinámica y solo en demo.
import type {
  InventoryBreakdownItem,
  InventoryFilterOptions,
  InventoryPayload,
  InventoryRoomType,
  InventoryRow,
  InventorySheet,
  InventorySummary,
  InventoryWarehouseOption,
} from "./types";
import { inventoryRoomTypes, inventorySheets } from "./types";

// Generador pseudoaleatorio con semilla fija: los mismos datos en cada arranque.
function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20261201);
const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

const prefixes: Array<{ prefix: string; family: string; product: string }> = [
  { prefix: "VBAN", family: "BAÑO", product: "Mueble de baño" },
  { prefix: "CBAN", family: "BAÑO", product: "Combo de baño" },
  { prefix: "VCOC", family: "COCINAS", product: "Módulo de cocina" },
  { prefix: "CCOC", family: "COCINAS", product: "Combo de cocina" },
  { prefix: "CGRI", family: "GRIFERIA", product: "Grifería" },
  { prefix: "VROP", family: "ROPAS", product: "Lavadero" },
  { prefix: "CROP", family: "ROPAS", product: "Combo de lavadero" },
  { prefix: "VTIN", family: "BAÑERA", product: "Bañera" },
  { prefix: "VHEM", family: "HIDRO", product: "Hidromasaje" },
  { prefix: "VHPT", family: "HIDRO", product: "Hidromasaje" },
];
const prefixWeights = [30, 6, 16, 4, 14, 8, 3, 3, 3, 2];
const tocTypes = ["MTOSTD", "MTS", "PTO", "PTS"];
const tocWeights = [48, 20, 28, 4];

function weighted<T>(items: T[], weights: number[]) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let target = random() * total;
  for (let index = 0; index < items.length; index += 1) {
    target -= weights[index];
    if (target <= 0) return items[index];
  }
  return items[items.length - 1];
}

type DemoArticle = { code: string; description: string; family: string; toc: string };

function makeArticles(count: number, tag: string): DemoArticle[] {
  return Array.from({ length: count }, (_, index) => {
    const base = weighted(prefixes, prefixWeights);
    const number = String(index + 1).padStart(4, "0");
    return {
      code: `${base.prefix}-${tag}${number}`,
      description: `DEMO · ${base.product} ${tag}${number}`,
      family: base.family,
      toc: weighted(tocTypes, tocWeights),
    };
  });
}

// Reparte `total` unidades enteras entre `count` filas (mínimo 1 por fila), con más peso en pocas filas.
function distribute(count: number, total: number) {
  const units = Array.from({ length: count }, () => 1);
  for (let extra = total - count; extra > 0; extra -= 1) {
    const index = Math.floor(Math.pow(random(), 2) * count);
    units[index] += 1;
  }
  return units;
}

const warehouses: InventoryWarehouseOption[] = [
  { code: "PT-01", name: "Producto Terminado Disponible", city: null, roomType: null },
  { code: "PT-10", name: "Sala Disponible FPK Home Medellín", city: "Medellín", roomType: "Disponible" },
  { code: "PT-11", name: "Sala Disponible FPK Home Cali", city: "Cali", roomType: "Disponible" },
  { code: "PT-12", name: "Sala Disponible FPK Home Bogota", city: "Bogotá", roomType: "Disponible" },
  { code: "CN-01", name: "Sala Exhibición FPK Home Medellín", city: "Medellín", roomType: "Exhibicion" },
  { code: "CN-03", name: "Sala Exhibición FPK Home Cali", city: "Cali", roomType: "Exhibicion" },
  { code: "PT-13", name: "Sala Exhibición FPK Home Bogotá", city: "Bogotá", roomType: "Exhibicion" },
];
const warehouseByCode = new Map(warehouses.map((warehouse) => [warehouse.code, warehouse]));

function toRow(article: DemoArticle, code: string, available: number): InventoryRow {
  const warehouse = warehouseByCode.get(code)!;
  return {
    itemCode: article.code,
    item: article.description,
    warehouse: warehouse.code,
    warehouseName: warehouse.name,
    city: warehouse.city,
    sheet: code === "PT-01" ? "PT-01" : "SALA",
    roomType: warehouse.roomType,
    tocType: article.toc,
    family: article.family,
    available,
  };
}

// Una sala: artículos del grupo, uno por bodega como mínimo y `extraPairs` en una segunda bodega.
function roomRows(articles: DemoArticle[], codes: string[], totalRows: number, totalUnits: number) {
  const pairs: Array<[DemoArticle, string]> = articles.map((article) => [article, pick(codes)]);
  const extras = shuffle(articles).slice(0, totalRows - articles.length);
  for (const article of extras) {
    const first = pairs.find(([candidate]) => candidate === article)![1];
    pairs.push([article, pick(codes.filter((code) => code !== first))]);
  }
  const units = distribute(pairs.length, totalUnits);
  return pairs.map(([article, code], index) => toRow(article, code, units[index]));
}

function buildRows(): InventoryRow[] {
  const ptArticles = makeArticles(685, "P");
  const ptUnits = distribute(ptArticles.length, 7226);
  const ptRows = ptArticles.map((article, index) => toRow(article, "PT-01", ptUnits[index]));

  // 789 artículos de sala: 596 en Sala Disponible, 450 en Sala Exhibición y 257 en ambas (como en la carga validada).
  const roomArticles = makeArticles(789, "S");
  const availableRows = roomRows(roomArticles.slice(0, 596), ["PT-10", "PT-11", "PT-12"], 919, 2865);
  const exhibitionRows = roomRows(roomArticles.slice(339), ["CN-01", "CN-03", "PT-13"], 615, 918);

  return [...ptRows, ...availableRows, ...exhibitionRows].sort(
    (a, b) => (a.family ?? "").localeCompare(b.family ?? "", "es") || a.itemCode.localeCompare(b.itemCode) || a.warehouse.localeCompare(b.warehouse),
  );
}

let cachedRows: InventoryRow[] | null = null;
const demoRows = () => (cachedRows ??= buildRows());

function breakdown(rows: InventoryRow[], key: (row: InventoryRow) => string | null): InventoryBreakdownItem[] {
  const groups = new Map<string, { items: Set<string>; units: number }>();
  for (const row of rows) {
    const name = key(row);
    if (!name) continue;
    const group = groups.get(name) ?? { items: new Set<string>(), units: 0 };
    group.items.add(row.itemCode);
    group.units += row.available;
    groups.set(name, group);
  }
  return [...groups.entries()]
    .map(([name, group]) => ({ name, items: group.items.size, units: group.units }))
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, "es"));
}

export type DemoResult = { status: 200; payload: InventoryPayload } | { status: 400; error: string };

// Replica en memoria las reglas de la API real: 400 con valores inválidos, filtros sobre todo el conjunto, resumen sobre todo el filtro.
export function buildDemoInventory(params: URLSearchParams): DemoResult {
  const sheet = params.get("tipoHoja") || "PT-01";
  if (!inventorySheets.includes(sheet as InventorySheet)) return { status: 400, error: "tipoHoja no válido. Valores permitidos: PT-01, SALA" };
  const roomType = params.get("tipoSala") || "";
  if (roomType && !inventoryRoomTypes.includes(roomType as InventoryRoomType)) return { status: 400, error: "tipoSala no válido. Valores permitidos: Disponible, Exhibicion" };

  const sheetRows = demoRows().filter((row) => row.sheet === sheet);
  const warehouse = params.get("bodega") || "";
  const city = params.get("ciudad") || "";
  const family = params.get("familia") || "";
  const toc = params.get("tipoToc") || "";
  const search = (params.get("search") || "").trim().toLowerCase();

  const filtered = sheetRows.filter((row) =>
    (sheet !== "SALA" || !roomType || row.roomType === roomType)
    && (!warehouse || row.warehouse === warehouse)
    && (!city || row.city === city)
    && (!family || row.family === family)
    && (!toc || row.tocType === toc)
    && (!search || row.itemCode.toLowerCase().includes(search) || row.item.toLowerCase().includes(search)));

  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(params.get("pageSize") ?? "50", 10) || 50));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  const summary: InventorySummary = {
    units: filtered.reduce((sum, row) => sum + row.available, 0),
    items: new Set(filtered.map((row) => row.itemCode)).size,
    rows: filtered.length,
    byTocType: breakdown(filtered, (row) => row.tocType),
    byFamily: breakdown(filtered, (row) => row.family),
    byCity: sheet === "SALA" ? breakdown(filtered, (row) => row.city) : [],
  };
  const sorted = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "es"));
  const filterOptions: InventoryFilterOptions = {
    families: sorted(sheetRows.map((row) => row.family)),
    tocTypes: sorted(sheetRows.map((row) => row.tocType)),
    cities: sheet === "SALA" ? sorted(sheetRows.map((row) => row.city)) : [],
    warehouses: warehouses.filter((candidate) => (sheet === "PT-01" ? candidate.code === "PT-01" : candidate.code !== "PT-01")),
  };

  // Hora de la última carga ficticia: el cuarto de hora anterior al momento de la consulta.
  const quarter = 15 * 60 * 1000;
  const updatedAt = new Date(Math.floor(Date.now() / quarter) * quarter).toISOString();

  return {
    status: 200,
    payload: {
      rows: filtered.slice((page - 1) * pageSize, page * pageSize),
      pagination: { page, pageSize, total: filtered.length, totalPages },
      summary,
      filterOptions,
      source: "demo",
      updatedAt,
    },
  };
}
