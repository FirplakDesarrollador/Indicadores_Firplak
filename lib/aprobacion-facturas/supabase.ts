// Lectura del Supabase de la app de Contabilidad (proyecto "Otros desarrollos, visitantes y proveedores").
// Solo servidor: usa la service role (decisión D3 de llm-wiki/bi/facturas-sin-aprobar.md). El portal solo lee.
const pageSize = 1000;
const parallelPages = 6;
const timeoutMs = 30000;

function config() {
  const url = (process.env.SUPABASE_CONTABILIDAD_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY || "";
  if (!url || !key) {
    throw new Error("Faltan SUPABASE_CONTABILIDAD_URL o SUPABASE_CONTABILIDAD_SERVICE_ROLE_KEY en las variables de entorno.");
  }
  return { url, key };
}

function headers(key: string, extra?: Record<string, string>) {
  return { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json", ...extra };
}

function totalFrom(contentRange: string | null) {
  const total = Number(contentRange?.split("/")[1]);
  return Number.isFinite(total) ? total : null;
}

async function request(table: string, query: string, extra?: Record<string, string>) {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/${encodeURIComponent(table)}?${query}`, {
    headers: headers(key, extra),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok && response.status !== 206) {
    const body = await response.text().catch(() => "");
    throw new Error(`Error consultando ${table} en Supabase (${response.status}): ${body.slice(0, 200)}`);
  }
  return response;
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

// Conteo exacto sin traer filas (como select con count: "exact" y head: true en la app).
export async function countRows(table: string, filters: string) {
  const response = await request(table, `select=*&limit=1${filters ? `&${filters}` : ""}`, { Prefer: "count=exact" });
  return totalFrom(response.headers.get("content-range")) ?? 0;
}

// Valor entre comillas para filtros de PostgREST (in, eq dentro de and/or): escapa \ y ".
export function quote(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
