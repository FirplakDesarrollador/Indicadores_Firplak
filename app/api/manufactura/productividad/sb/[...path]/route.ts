import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { tablasProductividad } from "@/lib/manufactura/productividad/tablas";
import { manufacturaConfig } from "@/lib/manufactura/server";

// Proxy de solo lectura del módulo Productividad: lib/manufactura/client.ts manda aquí las consultas cuando la página
// abierta es /manufactura/productividad. El middleware exige el permiso manufactura-productividad (lib/reports.ts).
// Solo las tablas de lib/manufactura/productividad/tablas.ts; reglas en lib/manufactura/proxy.ts.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasProductividad,
});
