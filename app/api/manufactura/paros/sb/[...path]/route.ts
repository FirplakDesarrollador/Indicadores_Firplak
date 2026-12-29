import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { tablasParos } from "@/lib/manufactura/paros/tablas";
import { manufacturaConfig } from "@/lib/manufactura/server";

// Proxy de solo lectura del módulo Paros: lib/manufactura/client.ts manda aquí las consultas cuando la página abierta es
// /manufactura/paros. El middleware exige el permiso manufactura-paros (lib/reports.ts).
// Solo las tablas de lib/manufactura/paros/tablas.ts; reglas en lib/manufactura/proxy.ts.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasParos,
});
