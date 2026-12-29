import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { manufacturaConfig } from "@/lib/manufactura/server";
import { tablasSupervisores } from "@/lib/manufactura/supervisores/tablas";

// Proxy de solo lectura del módulo Supervisores al Supabase de Manufactura (lib/manufactura/proxyPorModulo.ts manda aquí
// las consultas cuando la página abierta es /manufactura/supervisores). Permiso manufactura-supervisores.
// Las tablas sup_* solo se pueden leer por aquí: son información reservada.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasSupervisores,
});
