import { columnasTalentoHumanoCalidad } from "@/lib/manufactura/calidad/tablas";
import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { talentoHumanoConfig } from "@/lib/manufactura/talentoHumano";

// Proxy de solo lectura del módulo Calidad al Supabase de Talento Humano: solo nombre y planta de los empleados
// (Plan de Vigilancia). El middleware exige el permiso manufactura-calidad.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Talento Humano",
  config: talentoHumanoConfig,
  tablas: new Set(Object.keys(columnasTalentoHumanoCalidad)),
  columnas: columnasTalentoHumanoCalidad,
});
