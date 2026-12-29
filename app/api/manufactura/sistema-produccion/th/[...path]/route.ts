import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { columnasTalentoHumanoSP } from "@/lib/manufactura/sistema-produccion/tablas";
import { talentoHumanoConfig } from "@/lib/manufactura/talentoHumano";

// Proxy de solo lectura del módulo Sistema de Producción al Supabase de Talento Humano: empleados, vacaciones y HILU,
// solo con las columnas de lib/manufactura/sistema-produccion/tablas.ts. Permiso manufactura-sistema-produccion.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Talento Humano",
  config: talentoHumanoConfig,
  tablas: new Set(Object.keys(columnasTalentoHumanoSP)),
  columnas: columnasTalentoHumanoSP,
});
