import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { tablasRmold } from "@/lib/manufactura/rmold/tablas";
import { manufacturaConfig } from "@/lib/manufactura/server";

// Proxy de solo lectura del módulo RMOLD (lib/manufactura/proxyPorModulo.ts manda aquí las consultas cuando la página
// abierta es /manufactura/rmold). El middleware exige el permiso manufactura-rmold (lib/reports.ts).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasRmold,
});
