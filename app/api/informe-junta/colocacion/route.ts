import { NextRequest, NextResponse } from "next/server";
import { getColocacion } from "@/lib/informe-junta/colocacion";
import { CrmConfigError, CrmRequestError } from "@/lib/informe-junta/supabase";
import type { ColocacionQuery, MedioFiltro } from "@/lib/informe-junta/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };
const medios: MedioFiltro[] = ["todos", "Fisico", "Online", "Otros"];

class InvalidParam extends Error {}

function list(params: URLSearchParams, name: string) {
  return Array.from(new Set(params.getAll(name).map((value) => value.trim()).filter(Boolean)));
}

function intList(params: URLSearchParams, name: string, min: number, max: number) {
  return list(params, name).map((value) => {
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) throw new InvalidParam(`${name} debe ser un entero entre ${min} y ${max}.`);
    return Number(value);
  });
}

function parseQuery(params: URLSearchParams): ColocacionQuery {
  const medio = (params.get("medio")?.trim() || "todos") as MedioFiltro;
  if (!medios.includes(medio)) throw new InvalidParam("medio debe ser todos, Fisico, Online u Otros.");
  return {
    anios: intList(params, "anio", 2015, 2100),
    meses: intList(params, "mes", 1, 12),
    semanas: intList(params, "semana", 1, 53),
    medio,
    asesores: list(params, "asesor"),
    razones: list(params, "razon"),
  };
}

export async function GET(request: NextRequest) {
  let query: ColocacionQuery;
  try {
    query = parseQuery(request.nextUrl.searchParams);
  } catch (error) {
    if (error instanceof InvalidParam) return NextResponse.json({ error: error.message }, { status: 400, headers: noStore });
    throw error;
  }
  try {
    return NextResponse.json(await getColocacion(query), { headers: noStore });
  } catch (error) {
    if (error instanceof CrmConfigError) return NextResponse.json({ error: error.message }, { status: 503, headers: noStore });
    if (error instanceof CrmRequestError) {
      const cause = error.status === 401 || error.status === 403 ? "revisa SUPABASE_COMERCIAL_SERVICE_ROLE_KEY (debe ser la service role del proyecto Servicios y comercial)"
        : error.status === 404 ? "revisa SUPABASE_COMERCIAL_URL (debe ser la URL del proyecto Servicios y comercial)" : "revisa el estado de Supabase";
      return NextResponse.json({ error: `El CRM en Supabase respondió ${error.status} al consultar ${error.table}: ${cause}.` }, { status: 502, headers: noStore });
    }
    console.error("No fue posible cargar la colocación del CRM", error);
    return NextResponse.json({ error: "No fue posible consultar el CRM en Supabase." }, { status: 500, headers: noStore });
  }
}
