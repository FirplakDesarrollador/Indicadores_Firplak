import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { manufacturaConfig } from "@/lib/manufactura/server";
import { tablasSistemaProduccion } from "@/lib/manufactura/sistema-produccion/tablas";

// Proxy de solo lectura del módulo Sistema de Producción al Supabase de Manufactura (lib/manufactura/proxyPorModulo.ts
// manda aquí las consultas cuando la página abierta es /manufactura/sistema-produccion). Permiso manufactura-sistema-produccion.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Manufactura",
  config: manufacturaConfig,
  tablas: tablasSistemaProduccion,
});
