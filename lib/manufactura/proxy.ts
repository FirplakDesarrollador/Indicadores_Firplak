import { NextRequest, NextResponse } from "next/server";

// Proxy de solo lectura a un PostgREST de Supabase para los componentes copiados de la app de Manufactura.
// Lo usan los proxies de cada módulo: /api/manufactura/<módulo>/sb (Supabase de Manufactura) y /th (Talento Humano).
// Solo GET y HEAD sobre /rest/v1/<tabla> de la lista permitida: sin escrituras, sin RPC, sin auth ni storage.
// Con `columnas`, además, el select solo puede pedir esas columnas (datos personales de Talento Humano).

export type ConfigProxy = { url: string; key: string };
export type ReglasProxy = {
  nombre: string;
  config: () => ConfigProxy;
  tablas: ReadonlySet<string>;
  columnas?: Readonly<Record<string, readonly string[]>>;
};
export type ContextoProxy = { params: Promise<{ path: string[] }> };

const noStore = { "Cache-Control": "no-store, max-age=0" };
const headersPermitidos = ["accept", "accept-profile", "range", "range-unit"];

function error(status: number, message: string) {
  return NextResponse.json({ message, code: "PORTAL_PROXY", details: null, hint: null }, { status, headers: noStore });
}

// Columnas de un select de PostgREST ("a, b, c"); null si trae *, alias, casts o tablas relacionadas.
function columnasDelSelect(select: string | null) {
  if (!select) return null;
  const partes = select.split(",").map((parte) => parte.trim()).filter(Boolean);
  return partes.every((parte) => /^[A-Za-z_][A-Za-z0-9_ ]*$/.test(parte)) ? partes : null;
}

async function reenviar(reglas: ReglasProxy, request: NextRequest, path: string[], method: "GET" | "HEAD") {
  if (path.length !== 3 || path[0] !== "rest" || path[1] !== "v1") return error(404, "Ruta no permitida.");
  const tabla = decodeURIComponent(path[2]);
  if (!reglas.tablas.has(tabla)) return error(403, `La tabla ${tabla} no está habilitada para el portal.`);

  const permitidas = reglas.columnas?.[tabla];
  if (permitidas) {
    const pedidas = columnasDelSelect(request.nextUrl.searchParams.get("select"));
    if (!pedidas || pedidas.some((columna) => !permitidas.includes(columna))) {
      return error(403, `En ${tabla} solo se pueden leer estas columnas: ${permitidas.join(", ")}.`);
    }
  }

  let config: ConfigProxy;
  try {
    config = reglas.config();
  } catch (e) {
    console.error(e);
    return error(500, `El portal no tiene configurado el Supabase de ${reglas.nombre}.`);
  }

  const headers: Record<string, string> = { apikey: config.key, Authorization: `Bearer ${config.key}` };
  for (const name of headersPermitidos) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  // Prefer solo para el conteo (count=exact|planned|estimated); cualquier otra preferencia se descarta.
  const conteo = request.headers.get("prefer")?.match(/count=(exact|planned|estimated)/)?.[0];
  if (conteo) headers.Prefer = conteo;

  const url = `${config.url}/rest/v1/${encodeURIComponent(tabla)}${request.nextUrl.search}`;
  const respuesta = await fetch(url, { method, headers, cache: "no-store", signal: AbortSignal.timeout(60000) });

  const salida = new Headers(noStore);
  for (const name of ["content-type", "content-range", "preference-applied"]) {
    const value = respuesta.headers.get(name);
    if (value) salida.set(name, value);
  }
  return new NextResponse(method === "HEAD" ? null : respuesta.body, { status: respuesta.status, headers: salida });
}

// Handlers de la ruta [...path]: GET y HEAD leen; el resto responde 405.
export function crearProxyLectura(reglas: ReglasProxy) {
  const soloLectura = async () => error(405, "El portal solo lee los datos de Manufactura.");
  return {
    GET: async (request: NextRequest, { params }: ContextoProxy) => reenviar(reglas, request, (await params).path, "GET"),
    HEAD: async (request: NextRequest, { params }: ContextoProxy) => reenviar(reglas, request, (await params).path, "HEAD"),
    POST: soloLectura,
    PATCH: soloLectura,
    PUT: soloLectura,
    DELETE: soloLectura,
  };
}
