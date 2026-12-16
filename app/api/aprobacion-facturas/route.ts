import { NextRequest, NextResponse } from "next/server";
import { isIsoDate } from "@/lib/aprobacion-facturas/dates";
import { getInvoiceApproval } from "@/lib/aprobacion-facturas/service";
import type { InvoiceApprovalQuery } from "@/lib/aprobacion-facturas/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

class InvalidParam extends Error {}

function optionalInt(params: URLSearchParams, name: string) {
  const raw = params.get(name)?.trim();
  if (!raw) return null;
  if (!/^-?\d+$/.test(raw)) throw new InvalidParam(`${name} debe ser un número entero.`);
  return Number(raw);
}

function optionalDate(params: URLSearchParams, name: string) {
  const raw = params.get(name)?.trim();
  if (!raw) return null;
  if (!isIsoDate(raw)) throw new InvalidParam(`${name} debe tener el formato AAAA-MM-DD.`);
  return raw;
}

function list(params: URLSearchParams, name: string) {
  return Array.from(new Set(params.getAll(name).map((value) => value.trim()).filter(Boolean)));
}

function checkRange(min: number | null, max: number | null, label: string) {
  if (min !== null && max !== null && min > max) throw new InvalidParam(`El mínimo de ${label} no puede ser mayor que el máximo.`);
}

function parseQuery(params: URLSearchParams): InvoiceApprovalQuery {
  const desde = optionalDate(params, "desde");
  const hasta = optionalDate(params, "hasta");
  if (desde && hasta && desde > hasta) throw new InvalidParam("desde no puede ser mayor que hasta.");
  const query: InvoiceApprovalQuery = {
    desde,
    hasta,
    estado: list(params, "estado"),
    gestion: list(params, "gestion"),
    responsable: list(params, "responsable"),
    digitadoPor: list(params, "digitadoPor"),
    diasAprobacionMin: optionalInt(params, "diasAprobacionMin"),
    diasAprobacionMax: optionalInt(params, "diasAprobacionMax"),
    diasCausacionMin: optionalInt(params, "diasCausacionMin"),
    diasCausacionMax: optionalInt(params, "diasCausacionMax"),
    page: Math.max(1, optionalInt(params, "page") ?? 1),
    pageSize: Math.min(200, Math.max(1, optionalInt(params, "pageSize") ?? 50)),
  };
  checkRange(query.diasAprobacionMin, query.diasAprobacionMax, "días de aprobación");
  checkRange(query.diasCausacionMin, query.diasCausacionMax, "días de causación");
  return query;
}

export async function GET(request: NextRequest) {
  let query: InvoiceApprovalQuery;
  try {
    query = parseQuery(request.nextUrl.searchParams);
  } catch (error) {
    if (error instanceof InvalidParam) return NextResponse.json({ error: error.message }, { status: 400, headers: noStore });
    throw error;
  }
  try {
    return NextResponse.json(await getInvoiceApproval(query), { headers: noStore });
  } catch (error) {
    console.error("No fue posible cargar las facturas por aprobar", error);
    return NextResponse.json({ error: "No fue posible consultar las facturas en Supabase." }, { status: 500, headers: noStore });
  }
}
