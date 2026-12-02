import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  try {
    // Modo demostración: solo en desarrollo y con INVENTARIO_DISPONIBLE_DEMO=true. En producción nunca se usa.
    if (process.env.NODE_ENV !== "production" && process.env.INVENTARIO_DISPONIBLE_DEMO === "true") {
      const { buildDemoInventory } = await import("@/lib/inventario-disponible/demo-data");
      const demo = buildDemoInventory(request.nextUrl.searchParams);
      return NextResponse.json(demo.status === 200 ? demo.payload : { error: demo.error }, { status: demo.status, headers: noStore });
    }

    const reportingApiUrl = process.env.REPORTING_API_URL?.replace(/\/+$/, "");
    if (reportingApiUrl) {
      const target = new URL(`${reportingApiUrl}/api/v1/inventario-disponible`);
      request.nextUrl.searchParams.forEach((value, key) => target.searchParams.set(key, value));
      const headers = new Headers({ Accept: "application/json" });
      const apiToken = process.env.REPORTING_API_TOKEN;
      if (apiToken) headers.set("Authorization", `Bearer ${apiToken}`);

      const response = await fetch(target, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      });
      const payload = await response.json().catch(() => ({ error: "Respuesta inválida de la API de informes." }));
      return NextResponse.json(payload, { status: response.status, headers: noStore });
    }

    return NextResponse.json(
      { error: "REPORTING_API_URL no está configurada. La aplicación requiere la API de informes." },
      { status: 503, headers: noStore },
    );
  } catch (error) {
    console.error("No fue posible cargar el inventario disponible", error);
    return NextResponse.json(
      { error: "No fue posible consultar el inventario disponible en SQL Server." },
      { status: 502 },
    );
  }
}
