// C4 de la hoja 2: oportunidades del canal propio que ingresan al CRM, por fecha de creación (revisión de la
// solicitante del 2026-12-14: gráfica de línea con un rango de tiempo elegible). Una oportunidad es del canal
// propio si su fase es del canal PROPIO, abierta o cerrada. Medio del asesor según D2.
import { bogotaToday, isoWeekOf, medioByOwnerFrom, type CanalVendedor } from "./colocacion";
import { fetchAll } from "./supabase";
import type { Agrupacion, CreadasPayload, CreadasQuery, Medio } from "./types";

const canal = "PROPIO";
const notDeleted = "or(is_deleted.is.null,is_deleted.eq.false)";
// Colombia no tiene horario de verano: el día local va de 00:00 a 24:00 en UTC-5.
const bogotaOffset = "-05:00";

type Creada = { owner_user_id: string | null; created_at: string };

const dayMs = 86400000;
const parseDay = (value: string) => Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)));
const formatDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function bucketOf(day: string, agrupar: Agrupacion) {
  if (agrupar === "dia") return { clave: day, desde: day };
  if (agrupar === "mes") return { clave: day.slice(0, 7), desde: `${day.slice(0, 7)}-01` };
  const ms = parseDay(day);
  const weekday = new Date(ms).getUTCDay() || 7;
  const monday = formatDay(ms - (weekday - 1) * dayMs);
  const week = isoWeekOf(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)));
  return { clave: `${week.year}-S${String(week.week).padStart(2, "0")}`, desde: monday };
}

// Fecha de Colombia de un timestamp de Supabase.
function bogotaDay(timestamp: string) {
  return formatDay(new Date(timestamp).getTime() - 5 * 3600000);
}

export function defaultCreadasRange(today = bogotaToday()) {
  // Por defecto los últimos 90 días.
  return { desde: formatDay(parseDay(today) - 89 * dayMs), hasta: today };
}

export async function getCreadas(query: CreadasQuery): Promise<CreadasPayload> {
  const [fases, vendedores] = await Promise.all([
    fetchAll<{ id: number }>("CRM_FasesOportunidad", `select=id&canal_id=eq.${canal}`),
    fetchAll<CanalVendedor>("CRM_Canales_Vendedores", `select=vendedor_id,Tipo_Canal,created_at&canal_id=eq.${canal}`),
  ]);
  const faseIds = fases.map((fase) => fase.id).join(",");
  if (!faseIds) throw new Error("El CRM no tiene fases para el canal propio.");
  const medioByOwner = medioByOwnerFrom(vendedores);

  const hastaExclusive = formatDay(parseDay(query.hasta) + dayMs);
  const filtro = `fase_id=in.(${faseIds})&and=(${notDeleted})`
    + `&created_at=gte.${encodeURIComponent(`${query.desde}T00:00:00${bogotaOffset}`)}`
    + `&created_at=lt.${encodeURIComponent(`${hastaExclusive}T00:00:00${bogotaOffset}`)}`;
  const creadas = await fetchAll<Creada>("CRM_Oportunidades", `select=owner_user_id,created_at&${filtro}`);

  // Todos los puntos del rango, aunque no tengan ingresos.
  const puntos = new Map<string, CreadasPayload["puntos"][number]>();
  for (let ms = parseDay(query.desde); ms <= parseDay(query.hasta); ms += dayMs) {
    const bucket = bucketOf(formatDay(ms), query.agrupar);
    if (!puntos.has(bucket.clave)) puntos.set(bucket.clave, { ...bucket, total: 0, Online: 0, Fisico: 0, Otros: 0 });
  }

  const asesores = new Set(query.asesores);
  let total = 0;
  for (const row of creadas) {
    const owner = row.owner_user_id ?? "";
    const medio: Medio = medioByOwner.get(owner) ?? "Otros";
    if (query.medio !== "todos" && medio !== query.medio) continue;
    if (asesores.size && !asesores.has(owner)) continue;
    const punto = puntos.get(bucketOf(bogotaDay(row.created_at), query.agrupar).clave);
    if (!punto) continue;
    punto.total += 1;
    punto[medio] += 1;
    total += 1;
  }

  return { updatedAt: new Date().toISOString(), desde: query.desde, hasta: query.hasta, agrupar: query.agrupar, total, puntos: Array.from(puntos.values()) };
}
