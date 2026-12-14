import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

// Proxy de GET /api/v1/informe-junta/facturacion (Reporting API). Usa append: mes, subgrupo, asesor, sala y categoria se repiten.
export async function GET(request: NextRequest) {
  const reportingApiUrl = process.env.REPORTING_API_URL?.replace(/\/+$/, "");
  if (!reportingApiUrl) {
    return NextResponse.json({ error: "REPORTING_API_URL no está configurada. La aplicación requiere la API de informes." }, { status: 503, headers: noStore });
  }
  try {
    const target = new URL(`${reportingApiUrl}/api/v1/informe-junta/facturacion`);
    request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));
    const headers = new Headers({ Accept: "application/json" });
    const apiToken = process.env.REPORTING_API_TOKEN;
    if (apiToken) headers.set("Authorization", `Bearer ${apiToken}`);

    const response = await fetch(target, { headers, cache: "no-store", signal: AbortSignal.timeout(60000) });
    const payload = await response.json().catch(() => ({ error: "Respuesta inválida de la API de informes." }));
    // Mientras la API no tenga desplegado el endpoint, responde 404.
    if (response.status === 404) {
      return NextResponse.json({ error: "La API de informes aún no tiene el endpoint de facturación del informe de junta. Hay que desplegar la versión nueva." }, { status: 502, headers: noStore });
    }
    return NextResponse.json(payload, { status: response.status, headers: noStore });
  } catch (error) {
    console.error("No fue posible cargar la facturación del informe de junta", error);
    return NextResponse.json({ error: "No fue posible consultar la facturación del canal propio en SQL Server." }, { status: 502, headers: noStore });
  }
}
