import { getEspecialesDelPeriodo } from "@/lib/moldes/service";
import type { MoldOrderRow } from "@/lib/moldes/types";

/**
 * Registro diario de reparación especial (App_Moldes: DailySpecialIndicators + dailyIndicators.service.ts).
 *
 * Todas las lecturas y escrituras de `indicadores_fabricacion_moldes` se hacen con la sesión
 * del responsable (clave anon + JWT del usuario), nunca con la service role: así siguen
 * aplicando las políticas RLS y el trigger `atribuir_guardado_indicadores_moldes`, que solo
 * permiten guardar a las cuentas de `responsables_indicadores_moldes` (Sara Aguilar y Brian Sánchez).
 */

export const DAILY_TABLE = "indicadores_fabricacion_moldes";
export const DAILY_TYPE = "REPARACION_ESPECIAL";
export const DAILY_PLANT = "PRINCIPAL";
export const MAX_DAILY_RANGE_DAYS = 62;

export class DailyAuthError extends Error {
  constructor(message: string, readonly status = 401) {
    super(message);
  }
}

function getAuthConfig() {
  const url = (process.env.SUPABASE_MOLDES_URL || "").replace(/\/+$/, "");
  const anonKey = process.env.SUPABASE_MOLDES_ANON_KEY || "";
  if (!url || !anonKey) {
    throw new Error("Faltan SUPABASE_MOLDES_URL o SUPABASE_MOLDES_ANON_KEY para el registro diario.");
  }
  return { url, anonKey };
}

function userHeaders(anonKey: string, token: string, extra?: Record<string, string>) {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    ...extra,
  };
}

export function readBearerToken(header: string | null): string {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new DailyAuthError("Inicia sesión con tu cuenta autorizada.");
  return match[1].trim();
}

export function isIsoDate(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));
}

export function datesInRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const cur = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cur <= last) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

/** Inicia sesión en Supabase Auth y verifica que la cuenta sea responsable autorizada. */
export async function signInResponsible(email: string, password: string) {
  const { url, anonKey } = getAuthConfig();
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new DailyAuthError("No se pudo iniciar sesión. Verifica el correo y la contraseña de tu cuenta autorizada.");
  }
  const session = (await res.json()) as { access_token: string; expires_in: number };
  const nombre = await getResponsibleName(session.access_token);
  return { accessToken: session.access_token, expiresIn: session.expires_in, nombre };
}

/** Devuelve el nombre del responsable dueño del token, o lanza si no está autorizado. */
export async function getResponsibleName(token: string): Promise<string> {
  const { url, anonKey } = getAuthConfig();
  const userRes = await fetch(`${url}/auth/v1/user`, {
    headers: userHeaders(anonKey, token),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!userRes.ok) throw new DailyAuthError("La sesión expiró. Vuelve a iniciar sesión.");
  const user = (await userRes.json()) as { id?: string };
  if (!user.id) throw new DailyAuthError("La sesión expiró. Vuelve a iniciar sesión.");

  const res = await fetch(
    `${url}/rest/v1/responsables_indicadores_moldes?select=nombre&user_id=eq.${encodeURIComponent(user.id)}`,
    { headers: userHeaders(anonKey, token), cache: "no-store", signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok) throw new Error("No se pudo verificar el permiso del responsable.");
  const rows = (await res.json()) as Array<{ nombre: string }>;
  if (!rows[0]?.nombre) {
    throw new DailyAuthError("Esta cuenta no tiene permiso para guardar indicadores.", 403);
  }
  return rows[0].nombre;
}

export async function signOutResponsible(token: string) {
  const { url, anonKey } = getAuthConfig();
  await fetch(`${url}/auth/v1/logout?scope=local`, {
    method: "POST",
    headers: userHeaders(anonKey, token),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  }).catch(() => undefined);
}

/** Operarios guardados por fecha en el rango (con la sesión del responsable). */
export async function loadSavedOperators(token: string, start: string, end: string) {
  const { url, anonKey } = getAuthConfig();
  const qs = [
    "select=fecha,operarios_activos",
    `planta=eq.${DAILY_PLANT}`,
    `tipo_reparacion=eq.${DAILY_TYPE}`,
    `fecha=gte.${start}`,
    `fecha=lte.${end}`,
  ].join("&");
  const res = await fetch(`${url}/rest/v1/${DAILY_TABLE}?${qs}`, {
    headers: userHeaders(anonKey, token),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 401) throw new DailyAuthError("La sesión expiró. Vuelve a iniciar sesión.");
  if (!res.ok) throw new Error(`No se pudieron recuperar los operarios guardados (${res.status}).`);
  const rows = (await res.json()) as Array<{ fecha: string; operarios_activos: number | null }>;
  return Object.fromEntries(rows.map((r) => [r.fecha.slice(0, 10), r.operarios_activos]));
}

/** Ecuaciones de App_Moldes aplicadas a cada día del período. */
export function buildDailyRows(
  committed: MoldOrderRow[],
  delivered: MoldOrderRow[],
  dates: string[],
  operators: Record<string, number>,
  responsible: string,
) {
  const calculatedAt = new Date().toISOString();
  return dates.map((fecha) => {
    const ops = operators[fecha];
    const comp = committed.filter((r) => r.expectedDate === fecha);
    const entr = delivered.filter((r) => r.deliveryDate === fecha);
    const fulfilled = comp.filter(
      (r) => r.deliveryDate && r.expectedDate && r.deliveryDate <= r.expectedDate,
    ).length;
    return {
      fecha,
      planta: DAILY_PLANT,
      tipo_reparacion: DAILY_TYPE,
      operarios_activos: ops,
      moldes_comprometidos: comp.length,
      moldes_entregados: entr.length,
      entregados_anticipados: entr.filter((r) => r.expectedDate && r.deliveryDate! < r.expectedDate).length,
      entregados_en_fecha: entr.filter((r) => r.expectedDate && r.deliveryDate === r.expectedDate).length,
      entregados_tarde: entr.filter((r) => r.expectedDate && r.deliveryDate! > r.expectedDate).length,
      entregados_sin_fecha_esperada: entr.filter((r) => !r.expectedDate).length,
      comprometidos_cumplidos: fulfilled,
      comprometidos_pendientes: comp.filter((r) => !r.deliveryDate).length,
      nivel_servicio_pct: comp.length > 0 ? (fulfilled / comp.length) * 100 : 0,
      productividad: ops > 0 ? entr.length / ops : 0,
      // El trigger de Supabase sobrescribe estos dos campos con la cuenta verificada.
      actualizado_por: responsible,
      calculado_en: calculatedAt,
    };
  });
}

/** Calcula y guarda (upsert por fecha, planta y tipo) los indicadores diarios del período. */
export async function saveDailyIndicators(
  token: string,
  start: string,
  end: string,
  operators: Record<string, number>,
) {
  const responsible = await getResponsibleName(token);
  const dates = datesInRange(start, end);
  const { committed, delivered } = await getEspecialesDelPeriodo(start, end);
  const rows = buildDailyRows(committed, delivered, dates, operators, responsible);

  const { url, anonKey } = getAuthConfig();
  const res = await fetch(`${url}/rest/v1/${DAILY_TABLE}?on_conflict=fecha,planta,tipo_reparacion`, {
    method: "POST",
    headers: userHeaders(anonKey, token, {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    }),
    body: JSON.stringify(rows),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 401) throw new DailyAuthError("La sesión expiró. Vuelve a iniciar sesión.");
  if (res.status === 403) throw new DailyAuthError("Esta cuenta no tiene permiso para guardar indicadores.", 403);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`No se pudieron guardar los indicadores (${res.status}): ${body.slice(0, 200)}`);
  }
  return { saved: rows.length, responsible, rows };
}
