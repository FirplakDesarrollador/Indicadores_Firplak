"use client";

import { createClient } from "@supabase/supabase-js";
import { fetchPorModulo, origenPortal } from "@/lib/manufactura/proxyPorModulo";

// Cliente supabase-js para los componentes copiados de la app de Manufactura: mismas consultas (supabase.from(...)),
// pero contra el proxy de solo lectura del módulo de la página abierta, que agrega la llave en el servidor
// (lib/manufactura/proxyPorModulo.ts reescribe /api/manufactura/sb a /api/manufactura/<módulo>/sb).
// La llave de aquí no es secreta: el proxy la ignora. Sin sesión propia: la sesión es la del portal (cookie).
export const supabase = createClient(`${origenPortal}/api/manufactura/sb`, "portal-proxy", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fetchPorModulo("sb") },
});
