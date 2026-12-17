import { crearProxyLectura } from "@/lib/manufactura/proxy";
import { columnasTalentoHumano, talentoHumanoConfig } from "@/lib/manufactura/talentoHumano";

// Proxy de solo lectura al Supabase de Talento Humano ("TH y TI") para los componentes copiados de la app de
// Manufactura (lib/manufactura/clientTalentoHumano.ts). Solo las tablas y columnas que la app lee.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const { GET, HEAD, POST, PATCH, PUT, DELETE } = crearProxyLectura({
  nombre: "Talento Humano",
  config: talentoHumanoConfig,
  tablas: new Set(Object.keys(columnasTalentoHumano)),
  columnas: columnasTalentoHumano,
});
