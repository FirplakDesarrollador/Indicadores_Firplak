"use client";

import { createClient } from "@supabase/supabase-js";

// Cliente supabase-js para los componentes copiados de la app de Manufactura: mismas consultas (supabase.from(...)),
// pero contra el proxy de solo lectura del portal (app/api/manufactura/sb), que agrega la llave en el servidor.
// La llave de aquí no es secreta: el proxy la ignora. Sin sesión propia: la sesión es la del portal (cookie).
const origen = typeof window === "undefined" ? "http://localhost" : window.location.origin;

export const supabase = createClient(`${origen}/api/manufactura/sb`, "portal-proxy", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
