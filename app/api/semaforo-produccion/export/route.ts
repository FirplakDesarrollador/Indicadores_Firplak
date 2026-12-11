import type { NextRequest } from "next/server";
import { proxyXlsxExport } from "@/lib/dashboard/xlsxExportProxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export function GET(request: NextRequest) {
  return proxyXlsxExport(request, {
    apiPath: "/api/v1/semaforo-produccion/export",
    fileName: "semaforo-produccion.xlsx",
    label: "el semáforo de producción",
    timeoutMs: (maxDuration - 10) * 1000,
  });
}
