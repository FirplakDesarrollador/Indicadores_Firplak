import { NextResponse } from "next/server";
import { supabaseManufactura } from "@/lib/manufactura/server";
import type { CuadroPlantaHoraHora } from "@/lib/manufactura/tiempo-real/horaAHora";

// Copia de app/api/indicadores/hora-a-hora/route.ts de la app de Manufactura (2026-12-17, commit a42d8b6).
// Cambios por decisión del desarrollador ("solo lo real, con sin dato"), ver llm-wiki/proyectos/indicadores-manufactura.md:
// - RTM, MBL, CEFI y RMOLD: la app muestra curvas fijas escritas en el código; aquí van sin dato.
// - Calidad de todas las plantas: la app muestra porcentajes fijos (92, 88,5, 95, 94,2, 91,5, 96); aquí, sin dato.
// - FV sin registros: la app inventa una curva; aquí el real es 0 (no hubo piezas). Si la consulta falla, sin dato.
// - FV: la app filtra solo "desde" la fecha (contaba días posteriores); aquí se cuenta solo el día elegido.
// - MS: la vista trazabilidad_dia es la del día en curso; para otra fecha se usa query_trazabilidad_ms.
// - cedi_fecha y vaciado_fecha se guardan en UTC sin zona (verificado el 2026-12-17: los 116 de CEDI de hoy dicen 13 h
//   y trazabilidad_dia los pone en la hora 8). El día de Colombia es de 05:00 a 05:00 UTC y la hora se pasa a Colombia.
//   La app leía esa hora como local, así que en Vercel (UTC) corría 5 horas los totales del día y la curva.
// Las metas del día (500, 28, 15, 250, 200 y 24) son las mismas de la app.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]; // Turno operativo típico 6:00 a 17:00
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CON_ZONA = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

// Milisegundos UTC de una fecha de Supabase: con zona se respeta; sin zona es UTC.
function msUtc(valor: string) {
  return Date.parse(CON_ZONA.test(valor) ? valor : `${valor}Z`);
}

function hoyColombia() {
  return new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
}

function diaSiguiente(fecha: string) {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Hora de Colombia (0 a 23) de una fecha de Supabase.
function horaColombia(valor: string) {
  const ms = msUtc(valor);
  return Number.isNaN(ms) ? null : new Date(ms - 5 * 3600000).getUTCHours();
}

function enDia(valor: string | null | undefined, fecha: string) {
  if (!valor) return false;
  const ms = msUtc(valor);
  return !Number.isNaN(ms) && new Date(ms - 5 * 3600000).toISOString().slice(0, 10) === fecha;
}

function bloque(base: Omit<CuadroPlantaHoraHora, "realDia" | "cumplimientoPct" | "puntos">, horasReales: Record<number, number> | null): CuadroPlantaHoraHora {
  let acum = 0;
  const puntos = HOURS.map((h, idx) => {
    const metaAcum = Math.round((base.metaDia / HOURS.length) * (idx + 1));
    if (!horasReales) return { hora: `${h}:00`, metaAcum, realAcum: null, realHora: null };
    acum += horasReales[h] || 0;
    return { hora: `${h}:00`, metaAcum, realAcum: acum, realHora: horasReales[h] || 0 };
  });
  return {
    ...base,
    realDia: horasReales ? acum : null,
    cumplimientoPct: horasReales ? Math.round((acum / base.metaDia) * 100) : null,
    puntos,
  };
}

function horasEnCero() {
  const horas: Record<number, number> = {};
  HOURS.forEach((h) => { horas[h] = 0; });
  return horas;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fecha = searchParams.get("fecha") || hoyColombia();
  if (!FECHA.test(fecha)) return NextResponse.json({ error: "fecha debe tener el formato AAAA-MM-DD." }, { status: 400 });
  // Día de Colombia en UTC sin zona, como se guardan las columnas.
  const desde = `${fecha}T05:00:00`;
  const hasta = `${diaSiguiente(fecha)}T05:00:00`;

  try {
    const supabase = supabaseManufactura();

    // =========================================================
    // 1. MÁRMOL SINTÉTICO (MS) - BASADO EN ENTREGAS (CEDI)
    // =========================================================
    let msHorasReales: Record<number, number> | null = null;
    if (fecha === hoyColombia()) {
      const { data: tdData, error } = await supabase.from("trazabilidad_dia").select("*");
      const cediRow = error ? undefined : tdData?.find((r) => r.proceso === "CEDI");
      if (cediRow) {
        msHorasReales = horasEnCero();
        HOURS.forEach((h) => { msHorasReales![h] = Number(cediRow[`h${h}`]) || 0; });
      }
    }
    if (!msHorasReales) {
      const { data: cediMs, error } = await supabase
        .from("query_trazabilidad_ms")
        .select("cedi_fecha")
        .gte("cedi_fecha", desde)
        .lt("cedi_fecha", hasta)
        .limit(2000);
      if (!error && cediMs) {
        msHorasReales = horasEnCero();
        cediMs.forEach((r) => {
          const h = r.cedi_fecha ? horaColombia(String(r.cedi_fecha)) : null;
          if (h !== null && msHorasReales![h] !== undefined) msHorasReales![h]++;
        });
      }
    }

    // =========================================================
    // 2. FIBRA DE VIDRIO (FV)
    // =========================================================
    let fvHorasReales: Record<number, number> | null = null;
    const { data: fvRows, error: fvError } = await supabase
      .from("query_trazabilidad_fv")
      .select("cedi_fecha, vaciado_fecha")
      .or(`and(cedi_fecha.gte."${desde}",cedi_fecha.lt."${hasta}"),and(vaciado_fecha.gte."${desde}",vaciado_fecha.lt."${hasta}")`)
      .limit(1000);
    if (!fvError && fvRows) {
      fvHorasReales = horasEnCero();
      fvRows.forEach((r) => {
        const dateStr = enDia(r.cedi_fecha, fecha) ? r.cedi_fecha : r.vaciado_fecha;
        const h = dateStr ? horaColombia(String(dateStr)) : null;
        if (h !== null && fvHorasReales![h] !== undefined) fvHorasReales![h]++;
      });
    }

    const bloques: CuadroPlantaHoraHora[] = [
      // Fila 1 (Arriba): Mármol (MS), Fibra (FV), RTM
      bloque({ key: "MS", nombre: "Mármol Sintético (MS)", subtitulo: "Entregas CEDI Acumuladas", calidad: null, metaDia: 500, unidad: "uds" }, msHorasReales),
      bloque({ key: "FV", nombre: "Fibra de Vidrio (FV)", subtitulo: "Piezas Fabricadas Acumuladas", calidad: null, metaDia: 28, unidad: "uds" }, fvHorasReales),
      bloque({ key: "RTM", nombre: "RTM / Cuarzo", subtitulo: "Piezas Terminadas Acumuladas", calidad: null, metaDia: 15, unidad: "uds" }, null),
      // Fila 2 (Abajo): Muebles (MBL), CEFI, Reparación Moldes (RMOLD)
      bloque({ key: "MBL", nombre: "Muebles (MBL)", subtitulo: "Muebles Producidos Acumulados", calidad: null, metaDia: 250, unidad: "uds" }, null),
      bloque({ key: "CEFI", nombre: "CEFI", subtitulo: "Módulos CEFI Acumulados", calidad: null, metaDia: 200, unidad: "uds" }, null),
      bloque({ key: "RMOLD", nombre: "Reparación Moldes (R-MOLD)", subtitulo: "Moldes Intervenidos Acumulados", calidad: null, metaDia: 24, unidad: "moldes" }, null),
    ];

    return NextResponse.json({ success: true, fecha, bloques }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Error generando cuadro de mando hora a hora:", error);
    return NextResponse.json({ error: "No fue posible consultar el Supabase de Manufactura." }, { status: 500 });
  }
}
