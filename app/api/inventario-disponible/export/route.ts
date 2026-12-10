import { NextRequest, NextResponse } from "next/server";
import { inventoryExportFileName } from "@/lib/inventario-disponible/download";
import { buildInventoryWorkbook } from "@/lib/inventario-disponible/excel";
import { loadFilteredInventory } from "@/lib/inventario-disponible/load";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };
const xlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Misma sesión y permiso que /api/inventario-disponible: el middleware cubre este prefijo.
// REPORTING_API_TOKEN se usa solo dentro de loadFilteredInventory, en el servidor.
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const loaded = await loadFilteredInventory(params, request.signal);
    if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.status, headers: noStore });

    const fileName = inventoryExportFileName(loaded.sheet);
    const body = await buildInventoryWorkbook(loaded.sheet, loaded.rows);
    return new NextResponse(body, {
      status: 200,
      headers: {
        ...noStore,
        "Content-Type": xlsxContentType,
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    console.error("No fue posible generar el Excel del inventario disponible", error);
    return NextResponse.json(
      { error: "No fue posible generar el Excel del inventario disponible." },
      { status: 502, headers: noStore },
    );
  }
}
