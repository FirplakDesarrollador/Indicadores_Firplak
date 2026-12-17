import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Supabase de la app de Manufactura, solo en el servidor y con la service role. El portal solo lee
// (decisión del desarrollador, 2026-12-17: llm-wiki/proyectos/indicadores-manufactura.md).
export function manufacturaConfig() {
  const url = (process.env.SUPABASE_MANUFACTURA_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_MANUFACTURA_SERVICE_ROLE_KEY || "";
  if (!url || !key) {
    throw new Error("Faltan SUPABASE_MANUFACTURA_URL o SUPABASE_MANUFACTURA_SERVICE_ROLE_KEY en las variables de entorno.");
  }
  return { url, key };
}

let client: SupabaseClient | null = null;

// Mismo nombre que en la app (`supabase` de @/lib/supabase) para que las rutas copiadas cambien solo el import.
export function supabaseManufactura() {
  if (!client) {
    const { url, key } = manufacturaConfig();
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}
