import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { columnasTalentoHumanoSupervisores } from "@/lib/manufactura/supervisores/tablas";
import { talentoHumanoConfig } from "@/lib/manufactura/talentoHumano";

// Proxy de solo lectura del módulo Supervisores al Supabase de Talento Humano: empleados, vacaciones y HILU, solo con
// las columnas de lib/manufactura/supervisores/tablas.ts. Permiso manufactura-supervisores.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Talento Humano",
  config: talentoHumanoConfig,
  tablas: new Set(Object.keys(columnasTalentoHumanoSupervisores)),
  columnas: columnasTalentoHumanoSupervisores,
});
