import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store, max-age=0" };
const allowedParams = ["fechaDesde", "fechaHasta", "docNum", "buscar", "tipo", "revision", "page", "pageSize"];

export async function GET(request: NextRequest) {
  const base = process.env.REPORTING_API_URL?.replace(/\/+$/, "");
  if (!base) return NextResponse.json({ error: "La API de informes no está configurada." }, { status: 503, headers: noStore });
  try {
    const url = new URL(`${base}/api/v1/ventas-costos-kits`);
    for (const key of allowedParams) {
      const value = request.nextUrl.searchParams.get(key);
      if (value !== null) url.searchParams.set(key, value);
    }
    const headers = new Headers({ Accept: "application/json" });
    if (process.env.REPORTING_API_TOKEN) headers.set("Authorization", `Bearer ${process.env.REPORTING_API_TOKEN}`);
    const response = await fetch(url, {
      headers, cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
    });
    const body: unknown = await response.json().catch(() => ({ error: "La API de informes devolvió una respuesta inválida." }));
    return NextResponse.json(body, { status: response.status, headers: noStore });
  } catch (error) {
    console.error("No fue posible consultar ventas y costos con kits", error);
    return NextResponse.json({ error: "No fue posible consultar el informe. Intenta nuevamente." }, { status: 502, headers: noStore });
  }
}
