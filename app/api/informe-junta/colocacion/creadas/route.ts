import { NextRequest, NextResponse } from "next/server";
import { defaultCreadasRange, getCreadas } from "@/lib/informe-junta/creadas";
import { CrmConfigError, CrmRequestError } from "@/lib/informe-junta/supabase";
import type { Agrupacion, CreadasQuery, MedioFiltro } from "@/lib/informe-junta/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };
const medios: MedioFiltro[] = ["todos", "Fisico", "Online", "Otros"];
const agrupaciones: Agrupacion[] = ["dia", "semana", "mes"];
// Hasta tres años de rango; por día, hasta uno, para que la gráfica siga siendo legible.
const maxDays = 1096;
const maxDaysByDay = 366;

class InvalidParam extends Error {}

function day(params: URLSearchParams, name: string, fallback: string) {
  const value = params.get(name)?.trim() || fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw new InvalidParam(`${name} debe ser una fecha AAAA-MM-DD.`);
  return value;
}

function parseQuery(params: URLSearchParams): CreadasQuery {
  const defaults = defaultCreadasRange();
  const desde = day(params, "desde", defaults.desde);
  const hasta = day(params, "hasta", defaults.hasta);
  const days = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000 + 1;
  if (days < 1) throw new InvalidParam("desde debe ser anterior o igual a hasta.");
  const agrupar = (params.get("agrupar")?.trim() || "semana") as Agrupacion;
  if (!agrupaciones.includes(agrupar)) throw new InvalidParam("agrupar debe ser dia, semana o mes.");
  if (days > maxDays) throw new InvalidParam("El rango admite hasta tres años.");
  if (agrupar === "dia" && days > maxDaysByDay) throw new InvalidParam("Por día, el rango admite hasta un año.");
  const medio = (params.get("medio")?.trim() || "todos") as MedioFiltro;
  if (!medios.includes(medio)) throw new InvalidParam("medio debe ser todos, Fisico, Online u Otros.");
  const asesores = Array.from(new Set(params.getAll("asesor").map((value) => value.trim()).filter(Boolean)));
  return { desde, hasta, agrupar, medio, asesores };
}

export async function GET(request: NextRequest) {
  let query: CreadasQuery;
  try {
    query = parseQuery(request.nextUrl.searchParams);
  } catch (error) {
    if (error instanceof InvalidParam) return NextResponse.json({ error: error.message }, { status: 400, headers: noStore });
    throw error;
  }
  try {
    return NextResponse.json(await getCreadas(query), { headers: noStore });
  } catch (error) {
    if (error instanceof CrmConfigError) return NextResponse.json({ error: error.message }, { status: 503, headers: noStore });
    if (error instanceof CrmRequestError) {
      const cause = error.status === 401 || error.status === 403 ? "revisa SUPABASE_COMERCIAL_SERVICE_ROLE_KEY (debe ser la service role del proyecto Servicios y comercial)"
        : error.status === 404 ? "revisa SUPABASE_COMERCIAL_URL (debe ser la URL del proyecto Servicios y comercial)" : "revisa el estado de Supabase";
      return NextResponse.json({ error: `El CRM en Supabase respondió ${error.status} al consultar ${error.table}: ${cause}.` }, { status: 502, headers: noStore });
    }
    console.error("No fue posible cargar las oportunidades creadas del CRM", error);
    return NextResponse.json({ error: "No fue posible consultar el CRM en Supabase." }, { status: 500, headers: noStore });
  }
}
