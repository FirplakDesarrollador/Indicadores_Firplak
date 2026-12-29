import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { manufacturaConfig } from "@/lib/manufactura/server";
import { tablasVariacion } from "@/lib/manufactura/variacion/tablas";

// Proxy de solo lectura del módulo Variación (lib/manufactura/proxyPorModulo.ts manda aquí las consultas cuando la página
// abierta es /manufactura/variacion). El middleware exige el permiso manufactura-variacion (lib/reports.ts).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasVariacion,
});
