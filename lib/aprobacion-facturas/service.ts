// Facturas: réplica de la página del Power BI "BI Facturas sin aprobar" sobre public.Registro_Facturas.
// Reglas en llm-wiki/bi/facturas-sin-aprobar.md (secciones 1 y 3).
import { addDays, colombiaDate, daysBetween } from "@/lib/aprobacion-facturas/dates";
import { fetchAll, quote } from "@/lib/aprobacion-facturas/supabase";
import {
  blankValue,
  type InvoiceApprovalFilterOptions,
  type InvoiceApprovalPayload,
  type InvoiceApprovalQuery,
  type InvoiceApprovalRow,
} from "@/lib/aprobacion-facturas/types";

const table = "Registro_Facturas";
const columns = "ID,Proveedor,Nro_Factura,Creado,FechaAprobacion,FechaProcesado,DigitadoPor,Responsable_de_Autorizar,Aprobacion_Doliente";
const optionsTtlMs = 5 * 60 * 1000;

type RawInvoice = {
  ID: number;
  Proveedor: string | null;
  Nro_Factura: string | null;
  Creado: string | null;
  FechaAprobacion: string | null;
  FechaProcesado: string | null;
  DigitadoPor: string | null;
  Responsable_de_Autorizar: string | null;
  Aprobacion_Doliente: string | null;
};

type RawOptions = Pick<RawInvoice, "Aprobacion_Doliente" | "DigitadoPor" | "Responsable_de_Autorizar"> & { Gestion_Contabilidad: string | null };

// El responsable se guarda a veces con espacios al final ("Daniela Patiño Isaza "): se muestra y se agrupa sin ellos.
function clean(value: string | null) {
  const text = value?.trim();
  return text ? text : null;
}

// Condición de un filtro de lista: los valores elegidos y, si se eligió "(En blanco)", las filas sin dato.
function listCondition(column: string, values: string[], variants: (value: string) => string[] = (value) => [value]) {
  const real = values.filter((value) => value !== blankValue).flatMap(variants);
  const parts: string[] = [];
  if (real.length) parts.push(`${column}.in.(${real.map(quote).join(",")})`);
  if (values.includes(blankValue)) parts.push(`${column}.is.null`, `${column}.eq.""`);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : `or(${parts.join(",")})`;
}

function buildQuery(query: InvoiceApprovalQuery) {
  const conditions: string[] = [];
  // Creado es texto con formatos mezclados: la consulta trae un día de margen y el corte exacto por fecha de Colombia se hace después.
  if (query.desde) conditions.push(`Creado.gte.${quote(addDays(query.desde, -1))}`);
  if (query.hasta) conditions.push(`Creado.lt.${quote(addDays(query.hasta, 2))}`);
  const lists = [
    listCondition("Aprobacion_Doliente", query.estado),
    listCondition("Gestion_Contabilidad", query.gestion),
    listCondition("Responsable_de_Autorizar", query.responsable, (value) => [value, `${value} `, ` ${value}`]),
    listCondition("DigitadoPor", query.digitadoPor),
  ];
  conditions.push(...lists.filter((condition): condition is string => condition !== null));
  const params = new URLSearchParams({ select: columns, order: "ID.desc" });
  if (conditions.length) params.set("and", `(${conditions.join(",")})`);
  return params.toString();
}

function inRange(value: number | null, min: number | null, max: number | null) {
  if (min === null && max === null) return true;
  if (value === null) return false;
  return (min === null || value >= min) && (max === null || value <= max);
}

function toRow(raw: RawInvoice): InvoiceApprovalRow {
  const creado = colombiaDate(raw.Creado);
  const fechaAprobacion = colombiaDate(raw.FechaAprobacion);
  const fechaProcesado = colombiaDate(raw.FechaProcesado);
  return {
    id: raw.ID,
    proveedor: clean(raw.Proveedor),
    nroFactura: clean(raw.Nro_Factura),
    creado,
    fechaAprobacion,
    diasAprobacion: daysBetween(creado, fechaAprobacion),
    fechaProcesado,
    diasCausacion: daysBetween(fechaAprobacion, fechaProcesado),
    digitadoPor: clean(raw.DigitadoPor),
    responsable: clean(raw.Responsable_de_Autorizar),
    estado: clean(raw.Aprobacion_Doliente),
  };
}

const sortEs = (a: string, b: string) => a.localeCompare(b, "es");

function distinct(values: Array<string | null>) {
  const set = new Set<string>();
  let hasBlank = false;
  for (const value of values) {
    const text = clean(value);
    if (text) set.add(text);
    else hasBlank = true;
  }
  const list = Array.from(set).sort(sortEs);
  return hasBlank ? [...list, blankValue] : list;
}

let optionsCache: { at: number; value: InvoiceApprovalFilterOptions } | null = null;

// Opciones de toda la tabla, como los segmentadores del Power BI. Se guardan 5 minutos para no leer la tabla en cada consulta.
async function filterOptions(): Promise<InvoiceApprovalFilterOptions> {
  if (optionsCache && Date.now() - optionsCache.at < optionsTtlMs) return optionsCache.value;
  const rows = await fetchAll<RawOptions>(table, "select=Aprobacion_Doliente,Gestion_Contabilidad,DigitadoPor,Responsable_de_Autorizar");
  const value = {
    estados: distinct(rows.map((row) => row.Aprobacion_Doliente)),
    gestiones: distinct(rows.map((row) => row.Gestion_Contabilidad)),
    responsables: distinct(rows.map((row) => row.Responsable_de_Autorizar)),
    digitadores: distinct(rows.map((row) => row.DigitadoPor)),
  };
  optionsCache = { at: Date.now(), value };
  return value;
}

export async function getInvoiceApproval(query: InvoiceApprovalQuery): Promise<InvoiceApprovalPayload> {
  const [raw, options] = await Promise.all([fetchAll<RawInvoice>(table, buildQuery(query)), filterOptions()]);

  // Filtros que Supabase no puede aplicar: fecha exacta de Colombia y días (columnas calculadas). Siempre en el servidor.
  const filtered = raw.map(toRow).filter((row) => {
    if (query.desde && (!row.creado || row.creado < query.desde)) return false;
    if (query.hasta && (!row.creado || row.creado > query.hasta)) return false;
    return inRange(row.diasAprobacion, query.diasAprobacionMin, query.diasAprobacionMax)
      && inRange(row.diasCausacion, query.diasCausacionMin, query.diasCausacionMax);
  });

  // Tabla del Power BI: por fecha de registro, de la más reciente a la más antigua.
  filtered.sort((a, b) => (b.creado ?? "").localeCompare(a.creado ?? "") || b.id - a.id);

  // Gráfica 1: conteo de Aprobacion_Doliente no vacío por responsable.
  const byResponsible = new Map<string, number>();
  for (const row of filtered) {
    if (!row.estado) continue;
    const key = row.responsable ?? blankValue;
    byResponsible.set(key, (byResponsible.get(key) ?? 0) + 1);
  }

  // Gráfica 2: máximo de días de causación por digitador, sin las filas sin digitador.
  const byTypist = new Map<string, number>();
  for (const row of filtered) {
    if (!row.digitadoPor || row.diasCausacion === null) continue;
    const current = byTypist.get(row.digitadoPor);
    if (current === undefined || row.diasCausacion > current) byTypist.set(row.digitadoPor, row.diasCausacion);
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, totalPages);
  const start = (page - 1) * query.pageSize;

  return {
    rows: filtered.slice(start, start + query.pageSize),
    pagination: { page, pageSize: query.pageSize, total, totalPages },
    summary: {
      facturas: total,
      porResponsable: Array.from(byResponsible, ([responsable, facturas]) => ({ responsable, facturas }))
        .sort((a, b) => b.facturas - a.facturas || sortEs(a.responsable, b.responsable)),
      maxCausacionPorDigitador: Array.from(byTypist, ([digitadoPor, maxDias]) => ({ digitadoPor, maxDias }))
        .sort((a, b) => b.maxDias - a.maxDias || sortEs(a.digitadoPor, b.digitadoPor)),
    },
    filterOptions: options,
    source: "supabase",
    updatedAt: new Date().toISOString(),
  };
}
