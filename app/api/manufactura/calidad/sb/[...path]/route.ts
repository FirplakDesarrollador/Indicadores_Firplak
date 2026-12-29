import { tablasCalidad } from "@/lib/manufactura/calidad/tablas";
import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { manufacturaConfig } from "@/lib/manufactura/server";

// Proxy de solo lectura del módulo Calidad al Supabase de Manufactura (lib/manufactura/proxyPorModulo.ts manda aquí
// las consultas cuando la página abierta es /manufactura/calidad). El middleware exige el permiso manufactura-calidad.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasCalidad,
});
