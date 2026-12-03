import { NextRequest, NextResponse } from "next/server";
import { loadFilteredInventory } from "@/lib/inventario-disponible/load";
import { paginateRows, parsePage } from "@/lib/inventario-disponible/query";
import type { InventoryPayload } from "@/lib/inventario-disponible/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const loaded = await loadFilteredInventory(params, request.signal);
    if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.status, headers: noStore });

    // El orden (disponible descendente) y los textos ya están aplicados sobre todas las filas.
    const { page, pageSize } = parsePage(params);
    const paged = paginateRows(loaded.rows, page, pageSize);
    const payload: InventoryPayload = {
      rows: paged.rows,
      pagination: paged.pagination,
      summary: loaded.summary,
      filterOptions: loaded.filterOptions,
      source: loaded.source,
      updatedAt: loaded.updatedAt,
    };
    return NextResponse.json(payload, { status: 200, headers: noStore });
  } catch (error) {
    console.error("No fue posible cargar el inventario disponible", error);
    return NextResponse.json(
      { error: "No fue posible consultar el inventario disponible en SQL Server." },
      { status: 502 },
    );
  }
}
