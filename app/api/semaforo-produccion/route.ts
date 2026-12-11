import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  const baseUrl = process.env.REPORTING_API_URL?.replace(/\/+$/, "");
  if (!baseUrl) return NextResponse.json({ error: "La API de informes no está configurada." }, { status: 503, headers: noStore });
  try {
    const target = new URL(`${baseUrl}/api/v1/semaforo-produccion`);
    request.nextUrl.searchParams.forEach((value, key) => target.searchParams.set(key, value));
    const headers = new Headers({ Accept: "application/json" });
    const token = process.env.REPORTING_API_TOKEN;
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(target, {
      headers, cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
    });
    if (!response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return NextResponse.json({ error: "La API de informes devolvió una respuesta no válida." }, { status: 502, headers: noStore });
    }
    const payload = await response.json();
    return NextResponse.json(payload, { status: response.status, headers: noStore });
  } catch {
    return NextResponse.json({ error: "No fue posible consultar el semáforo de producción. Intenta de nuevo." }, { status: 502, headers: noStore });
  }
}
