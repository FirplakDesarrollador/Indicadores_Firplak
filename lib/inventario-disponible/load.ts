import { applyInventoryView } from "./query";
import type { InventoryFilterOptions, InventoryPayload, InventoryRow, InventorySheet } from "./types";

// Familia y tipo TOC no se envían a la API: admiten varios valores y se filtran en applyInventoryView.
const structuralKeys = ["tipoHoja", "tipoSala", "bodega", "ciudad"] as const;
const listKeys = ["familia", "tipoToc"] as const;

function withoutListFilters(params: URLSearchParams) {
  const copy = new URLSearchParams(params);
  for (const key of listKeys) copy.delete(key);
  return copy;
}
const upstreamPageSize = 500;
const maxRows = 20_000;

export type InventoryLoad =
  | {
    ok: true;
    sheet: InventorySheet;
    rows: InventoryRow[];
    summary: InventoryPayload["summary"];
    filterOptions: InventoryFilterOptions;
    source: InventoryPayload["source"];
    updatedAt: string;
  }
  | { ok: false; status: number; error: string };

const emptyOptions: InventoryFilterOptions = { families: [], tocTypes: [], cities: [], warehouses: [] };

function sheetFrom(params: URLSearchParams): InventorySheet {
  return params.get("tipoHoja") === "SALA" ? "SALA" : "PT-01";
}

function errorText(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload && typeof (payload as { error?: unknown }).error === "string") {
    return (payload as { error: string }).error;
  }
  return fallback;
}

// Trae todas las filas del filtro estructural (hoja y, en salas, ciudad, tipo y bodega).
// Código y descripción se aplican después, sobre el conjunto completo, para poder combinarlos y ordenar antes de paginar.
async function fetchUpstreamRows(params: URLSearchParams, signal?: AbortSignal): Promise<
  | { ok: true; rows: InventoryRow[]; filterOptions: InventoryFilterOptions; source: InventoryPayload["source"]; updatedAt: string }
  | { ok: false; status: number; error: string }
> {
  const reportingApiUrl = process.env.REPORTING_API_URL?.replace(/\/+$/, "");
  if (!reportingApiUrl) {
    return { ok: false, status: 503, error: "REPORTING_API_URL no está configurada. La aplicación requiere la API de informes." };
  }

  const headers = new Headers({ Accept: "application/json" });
  const apiToken = process.env.REPORTING_API_TOKEN;
  if (apiToken) headers.set("Authorization", `Bearer ${apiToken}`);

  const structural = new URLSearchParams();
  for (const key of structuralKeys) {
    const value = params.get(key);
    if (value) structural.set(key, value);
  }

  const rows: InventoryRow[] = [];
  let filterOptions = emptyOptions;
  let updatedAt = "";
  let source: InventoryPayload["source"] = "sql-server";
  let pageSize = upstreamPageSize;
  let pageLimit = Math.ceil(maxRows / pageSize);

  for (let page = 1; page <= pageLimit; page += 1) {
    const target = new URL(`${reportingApiUrl}/api/v1/inventario-disponible`);
    structural.forEach((value, key) => target.searchParams.set(key, value));
    target.searchParams.set("page", String(page));
    target.searchParams.set("pageSize", String(pageSize));

    let response: Response;
    try {
      response = await fetch(target, {
        headers,
        cache: "no-store",
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
      });
    } catch (error) {
      console.error("No fue posible cargar el inventario disponible", error);
      return { ok: false, status: 502, error: "No fue posible consultar el inventario disponible en SQL Server." };
    }

    const payload: unknown = await response.json().catch(() => ({ error: "Respuesta inválida de la API de informes." }));
    if (!response.ok) {
      // Algunas versiones rechazan un pageSize grande. Un 400 en la primera página se reintenta con 50.
      if (response.status === 400 && page === 1 && pageSize !== 50) {
        pageSize = 50;
        pageLimit = Math.ceil(maxRows / pageSize);
        page = 0;
        continue;
      }
      return { ok: false, status: response.status, error: errorText(payload, "No fue posible consultar el inventario disponible.") };
    }

    const body = payload as Partial<InventoryPayload>;
    const batch = Array.isArray(body.rows) ? body.rows : [];
    if (page === 1) {
      filterOptions = body.filterOptions ?? emptyOptions;
      updatedAt = body.updatedAt ?? "";
      source = body.source ?? "sql-server";
    }
    rows.push(...batch);

    const total = body.pagination?.total;
    const totalPages = body.pagination?.totalPages ?? 1;
    if (batch.length === 0) break;
    if (typeof total === "number" && rows.length >= total) break;
    if (page >= totalPages) break;
    if (page >= pageLimit && typeof total === "number" && rows.length < total) {
      return { ok: false, status: 502, error: "El inventario disponible tiene más filas de las que se pudieron consultar." };
    }
  }

  return { ok: true, rows, filterOptions, source, updatedAt };
}

export async function loadFilteredInventory(params: URLSearchParams, signal?: AbortSignal): Promise<InventoryLoad> {
  if (process.env.NODE_ENV !== "production" && process.env.INVENTARIO_DISPONIBLE_DEMO === "true") {
    const { queryDemoInventory } = await import("./demo-data");
    const demo = queryDemoInventory(withoutListFilters(params));
    if ("error" in demo) return { ok: false, status: demo.status, error: demo.error };
    const view = applyInventoryView(demo.rows, params, demo.sheet);
    return { ok: true, sheet: demo.sheet, rows: view.rows, summary: view.summary, filterOptions: demo.filterOptions, source: "demo", updatedAt: demo.updatedAt };
  }

  const upstream = await fetchUpstreamRows(params, signal);
  if (!upstream.ok) return upstream;
  const sheet = sheetFrom(params);
  const view = applyInventoryView(upstream.rows, params, sheet);
  return {
    ok: true,
    sheet,
    rows: view.rows,
    summary: view.summary,
    filterOptions: upstream.filterOptions,
    source: upstream.source,
    updatedAt: upstream.updatedAt,
  };
}
