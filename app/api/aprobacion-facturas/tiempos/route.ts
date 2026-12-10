import { NextRequest, NextResponse } from "next/server";
import { todayInColombia } from "@/lib/aprobacion-facturas/dates";
import { getOperationalSummary } from "@/lib/aprobacion-facturas/tiempos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const today = todayInColombia();
  const rawYear = params.get("anio")?.trim() || today.slice(0, 4);
  const rawMonth = params.get("mes")?.trim() || today.slice(5, 7);
  if (!/^\d{4}$/.test(rawYear) || !/^\d{1,2}$/.test(rawMonth) || Number(rawMonth) < 1 || Number(rawMonth) > 12) {
    return NextResponse.json({ error: "anio debe tener 4 dígitos y mes debe estar entre 1 y 12." }, { status: 400, headers: noStore });
  }
  try {
    return NextResponse.json(await getOperationalSummary(Number(rawYear), Number(rawMonth)), { headers: noStore });
  } catch (error) {
    console.error("No fue posible cargar el resumen operativo de Contabilidad", error);
    return NextResponse.json({ error: "No fue posible consultar el resumen operativo en Supabase." }, { status: 500, headers: noStore });
  }
}
