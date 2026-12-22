// Filtros de texto, orden y resumen del inventario disponible.
// La Reporting API solo documenta un `search` (código O descripción) y no un orden.
// El proxy aplica código y descripción por separado, sin mayúsculas ni tildes, y ordena
// por disponible descendente antes de paginar. `search` se conserva por compatibilidad.
import type { InventoryBreakdownItem, InventoryRow, InventorySheet, InventorySummary } from "./types";

export type InventoryTextQuery = { codigo: string; descripcion: string; search: string };

export function foldText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function textQueryFrom(params: URLSearchParams): InventoryTextQuery {
  return {
    codigo: (params.get("codigo") ?? "").trim(),
    descripcion: (params.get("descripcion") ?? "").trim(),
    search: (params.get("search") ?? "").trim(),
  };
}

export function matchesText(row: InventoryRow, query: InventoryTextQuery) {
  const code = foldText(row.itemCode);
  const description = foldText(row.item ?? "");
  if (query.codigo && !code.includes(foldText(query.codigo))) return false;
  if (query.descripcion && !description.includes(foldText(query.descripcion))) return false;
  if (query.search) {
    const needle = foldText(query.search);
    if (!code.includes(needle) && !description.includes(needle)) return false;
  }
  return true;
}

// Empate estable: código y bodega, para que la paginación no mezcle filas iguales.
export function sortByAvailableDesc(rows: InventoryRow[]) {
  return [...rows].sort((a, b) => b.available - a.available
    || a.itemCode.localeCompare(b.itemCode, "es")
    || a.warehouse.localeCompare(b.warehouse, "es"));
}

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

export function summarizeInventory(rows: InventoryRow[], sheet: InventorySheet): InventorySummary {
  return {
    units: rows.reduce((sum, row) => sum + row.available, 0),
    items: new Set(rows.map((row) => row.itemCode)).size,
    rows: rows.length,
    byTocType: breakdown(rows, (row) => row.tocType),
    byFamily: breakdown(rows, (row) => row.family),
    byCity: sheet === "SALA" ? breakdown(rows, (row) => row.city) : [],
  };
}

export function parsePage(params: URLSearchParams, fallbackSize = 50) {
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const requested = Number.parseInt(params.get("pageSize") ?? String(fallbackSize), 10);
  const pageSize = Math.min(200, Math.max(1, requested || fallbackSize));
  return { page, pageSize };
}

export function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  return {
    rows: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    pagination: { page: safePage, pageSize, total, totalPages },
  };
}

// Familia y tipo TOC admiten varios valores (parámetro repetido: ?tipoToc=PTO&tipoToc=MTS).
// La Reporting API acepta uno solo, así que el proxy los aplica aquí sobre todas las filas de la hoja.
export function listParam(params: URLSearchParams, key: string) {
  return [...new Set(params.getAll(key).map((value) => value.trim()).filter(Boolean))];
}

function matchesList(value: string | null, allowed: string[]) {
  return !allowed.length || (value !== null && allowed.includes(value));
}

export function applyInventoryView(rows: InventoryRow[], params: URLSearchParams, sheet: InventorySheet) {
  const families = listParam(params, "familia");
  const tocTypes = listParam(params, "tipoToc");
  const text = textQueryFrom(params);
  const filtered = sortByAvailableDesc(rows.filter((row) => matchesList(row.family, families) && matchesList(row.tocType, tocTypes) && matchesText(row, text)));
  return { rows: filtered, summary: summarizeInventory(filtered, sheet) };
}
