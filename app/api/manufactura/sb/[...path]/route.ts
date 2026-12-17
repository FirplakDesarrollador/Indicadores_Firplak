import { manufacturaConfig } from "@/lib/manufactura/server";
import { tablasLecturaManufactura } from "@/lib/manufactura/tablas";
import { crearProxyLectura } from "@/lib/manufactura/proxy";

// Proxy de solo lectura al Supabase de Manufactura para los componentes copiados de la app (lib/manufactura/client.ts):
// sus consultas llegan aquí como /api/manufactura/sb/rest/v1/<tabla>. El middleware ya exige sesión y permiso del
// informe (apiPaths de tablero-manufactura en lib/reports.ts). Reglas en lib/manufactura/proxy.ts.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasLecturaManufactura,
});
