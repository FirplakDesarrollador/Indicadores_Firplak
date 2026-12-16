// Lectura del CRM en el Supabase "Servicios y comercial" (tablas CRM_*).
// Solo servidor: usa la service role (decisión D4 de llm-wiki/proyectos/informe-junta-canal-propio.md). El portal solo lee.
const pageSize = 1000;
const parallelPages = 6;
const timeoutMs = 30000;

// Falta de configuración del despliegue: las rutas la devuelven como 503 con el nombre de las variables.
export class CrmConfigError extends Error {}
// Supabase rechazó la consulta (401 = clave equivocada, 404 = URL o tabla equivocada…). El mensaje no lleva la clave.
export class CrmRequestError extends Error {
  constructor(readonly table: string, readonly status: number, detail: string) {
    super(`Error consultando ${table} en Supabase (${status}): ${detail}`);
  }
}

// Quita espacios, saltos de línea y comillas que suelen colarse al pegar el valor en Vercel.
const clean = (value: string | undefined) => (value || "").trim().replace(/^["']+|["']+$/g, "").trim();

function config() {
  const url = clean(process.env.SUPABASE_COMERCIAL_URL).replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
  const key = clean(process.env.SUPABASE_COMERCIAL_SERVICE_ROLE_KEY);
  if (!url || !key) {
    throw new CrmConfigError("Faltan las variables SUPABASE_COMERCIAL_URL y SUPABASE_COMERCIAL_SERVICE_ROLE_KEY en el despliegue del portal.");
  }
  if (!/^https:\/\/[^/\s]+$/.test(url)) {
    throw new CrmConfigError("SUPABASE_COMERCIAL_URL no es válida: debe ser https://<proyecto>.supabase.co, sin rutas.");
  }
  return { url, key };
}

async function request(table: string, query: string, extra?: Record<string, string>) {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/${encodeURIComponent(table)}?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json", ...extra },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok && response.status !== 206) {
    const body = await response.text().catch(() => "");
    throw new CrmRequestError(table, response.status, body.slice(0, 200));
  }
  return response;
}

function totalFrom(contentRange: string | null) {
  const total = Number(contentRange?.split("/")[1]);
  return Number.isFinite(total) ? total : null;
}

// Todas las filas de la consulta, en bloques de 1 000 (el máximo de PostgREST por petición).
// Con limit explícito hace una sola petición.
export async function fetchAll<T>(table: string, query: string): Promise<T[]> {
  if (/(?:^|&)limit=/.test(query)) return (await (await request(table, query)).json()) as T[];
  const first = await request(table, query, { Range: `0-${pageSize - 1}`, Prefer: "count=exact" });
  const rows = (await first.json()) as T[];
  const total = totalFrom(first.headers.get("content-range"));
  if (!total || total <= rows.length) return rows;

  const offsets: number[] = [];
  for (let start = pageSize; start < total; start += pageSize) offsets.push(start);
  for (let index = 0; index < offsets.length; index += parallelPages) {
    const pages = await Promise.all(offsets.slice(index, index + parallelPages).map(async (start) => {
      const response = await request(table, query, { Range: `${start}-${Math.min(start + pageSize, total) - 1}` });
      return (await response.json()) as T[];
    }));
    for (const page of pages) rows.push(...page);
  }
  return rows;
}

// Conteo exacto sin traer filas.
export async function countRows(table: string, filters: string) {
  const response = await request(table, `select=id&limit=1${filters ? `&${filters}` : ""}`, { Prefer: "count=exact" });
  return totalFrom(response.headers.get("content-range")) ?? 0;
}

// Respuesta de error de las rutas del CRM: dice la causa probable sin exponer la clave.
export function crmErrorResponse(error: unknown, context: string) {
  if (error instanceof CrmConfigError) return { status: 503, message: error.message };
  if (error instanceof CrmRequestError) {
    const cause = error.status === 401 || error.status === 403
      ? "revisa SUPABASE_COMERCIAL_SERVICE_ROLE_KEY: debe ser la service_role (JWT que empieza por eyJ) del proyecto Servicios y comercial"
      : error.status === 404 ? "revisa SUPABASE_COMERCIAL_URL: debe ser la URL del proyecto Servicios y comercial" : "revisa el estado de Supabase";
    return { status: 502, message: `El CRM en Supabase respondió ${error.status} al consultar ${error.table}: ${cause}.` };
  }
  console.error(context, error);
  const detail = error instanceof Error ? [error.name, error.message, (error.cause as { code?: string } | undefined)?.code].filter(Boolean).join(" · ") : String(error);
  const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
  return {
    status: timeout ? 504 : 500,
    message: timeout ? "Supabase no respondió a tiempo. Intenta de nuevo." : `No fue posible consultar el CRM en Supabase (${detail.slice(0, 160)}).`,
  };
}
